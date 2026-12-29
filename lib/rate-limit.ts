/**
 * Rate limiting utilities:
 * - checkRateLimit: synchronous in-memory sliding-window (backward-compatible)
 * - checkDistributedRateLimit: async, Upstash Redis REST API (INCR+EXPIRE pipeline)
 *   with clean fallback to in-memory store and clear diagnostic metadata.
 */

interface RateLimitRecord {
  timestamps: number[];
}

if (process.env.NODE_ENV === "production" &&
    (!process.env.UPSTASH_REDIS_REST_URL?.trim() || !process.env.UPSTASH_REDIS_REST_TOKEN?.trim())) {
  console.warn("[RateLimit] Upstash is unconfigured. Limits apply independently on each server.");
}

const memoryStore = new Map<string, RateLimitRecord>();

// Clean up expired entries every 5 minutes to prevent memory leaks
if (typeof setInterval !== "undefined") {
  setInterval(() => {
    const now = Date.now();
    for (const [key, record] of memoryStore.entries()) {
      // Remove timestamps older than 1 hour
      record.timestamps = record.timestamps.filter((ts) => now - ts < 3600000);
      if (record.timestamps.length === 0) {
        memoryStore.delete(key);
      }
    }
  }, 5 * 60 * 1000).unref?.();
}

export interface RateLimitOptions {
  key: string;
  maxRequests: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetMs: number;
  backend?: "upstash" | "memory";
}

/**
 * Synchronous in-memory sliding-window rate limiter (backward-compatible).
 * Suitable for single-instance Node/Next.js servers.
 */
export function checkRateLimit({
  key,
  maxRequests,
  windowMs,
}: RateLimitOptions): RateLimitResult {
  const now = Date.now();
  let record = memoryStore.get(key);

  if (!record) {
    record = { timestamps: [] };
    memoryStore.set(key, record);
  }

  // Filter timestamps within the window
  record.timestamps = record.timestamps.filter((ts) => now - ts < windowMs);

  if (record.timestamps.length >= maxRequests) {
    const oldestTimestamp = record.timestamps[0];
    const resetMs = Math.max(0, windowMs - (now - oldestTimestamp));
    return {
      allowed: false,
      remaining: 0,
      resetMs,
    };
  }

  // Record this attempt
  record.timestamps.push(now);

  return {
    allowed: true,
    remaining: maxRequests - record.timestamps.length,
    resetMs: windowMs,
  };
}

/**
 * Resets rate limit records for a key upon successful action (in-memory).
 */
export function resetRateLimit(key: string): void {
  memoryStore.delete(key);
}

/**
 * Resets distributed rate limit records for a key in Upstash (if configured) and in-memory.
 */
export async function resetDistributedRateLimit(key: string): Promise<void> {
  resetRateLimit(key);

  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL?.trim().replace(/\/+$/, "");
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (upstashUrl && upstashToken) {
    try {
      await fetch(`${upstashUrl}/del/${encodeURIComponent(key)}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${upstashToken}`,
        },
        signal: AbortSignal.timeout(2000),
      });
    } catch {
      // Non-fatal fallback
    }
  }
}

/**
 * Async distributed rate limiter using Upstash Redis REST API (INCR + EXPIRE pipeline).
 * Falls back to in-memory store when Upstash credentials are not configured.
 * Returns clear diagnostic metadata via `backend` field.
 *
 * Zero paid dependencies — uses native `fetch` only.
 */
export async function checkDistributedRateLimit({
  key,
  maxRequests,
  windowMs,
}: RateLimitOptions): Promise<RateLimitResult> {
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL?.trim().replace(/\/+$/, "");
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (upstashUrl && upstashToken) {
    try {
      const windowSecs = Math.max(1, Math.ceil(windowMs / 1000));

      // Upstash Redis pipeline: INCR then EXPIRE (NX sets TTL only when key has no expiry yet)
      const pipeline = [
        ["INCR", key],
        ["EXPIRE", key, windowSecs, "NX"],
      ];

      const res = await fetch(`${upstashUrl}/pipeline`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${upstashToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(pipeline),
        signal: AbortSignal.timeout(2000),
      });

      if (!res.ok) {
        throw new Error(`Upstash pipeline HTTP ${res.status}`);
      }

      const data = await res.json();
      // Pipeline returns [{result: <incr value>}, {result: <expire result>}]
      const count = Number(data?.[0]?.result);
      if (!Number.isFinite(count)) {
        throw new Error("Unexpected Upstash pipeline response");
      }

      if (count > maxRequests) {
        return {
          allowed: false,
          remaining: 0,
          resetMs: windowMs,
          backend: "upstash",
        };
      }

      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - count),
        resetMs: windowMs,
        backend: "upstash",
      };
    } catch (err) {
      // Non-fatal: log and fall through to in-memory fallback
      console.warn("[RateLimit] Upstash unavailable, falling back to memory store:", err);
    }
  }

  // Memory fallback
  const result = checkRateLimit({ key, maxRequests, windowMs });
  return { ...result, backend: "memory" };
}

function sanitizeIpCandidate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().slice(0, 64);
  if (!trimmed) return null;
  // Accept standard IPv4/IPv6 characters (and optional port/zone suffix)
  if (!/^[a-fA-F0-9.:%_/-]+$/.test(trimmed)) return null;
  return trimmed;
}

type HeaderBag =
  | Headers
  | Record<string, string | string[] | undefined>
  | undefined
  | null;

function readHeader(headers: HeaderBag, name: string): string | null {
  if (!headers) return null;
  if (typeof (headers as Headers).get === "function") {
    return (headers as Headers).get(name);
  }
  const record = headers as Record<string, string | string[] | undefined>;
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(record)) {
    if (k.toLowerCase() === target) {
      if (Array.isArray(v)) return v.join(", ");
      return typeof v === "string" ? v : null;
    }
  }
  return null;
}

/**
 * Extracts a client IP from Next.js Request or NextAuth RequestInternal headers
 * without trusting spoofable leftmost XFF values.
 */
export function getClientIp(
  request?:
    | Request
    | { headers?: HeaderBag; ip?: string }
    | null
): string {
  if (!request) return "127.0.0.1";

  const headers = request.headers;

  // 1. Prefer trusted edge/platform headers set by Vercel or Cloudflare
  const vercelIp = sanitizeIpCandidate(readHeader(headers, "x-vercel-forwarded-for")?.split(",")[0]);
  if (process.env.VERCEL === "1" && vercelIp) return vercelIp;

  const cfIp = sanitizeIpCandidate(readHeader(headers, "cf-connecting-ip"));
  if (process.env.TRUST_CLOUDFLARE === "1" && cfIp) return cfIp;

  // 2. Platform-injected request.ip (e.g. NextRequest on trusted runtimes)
  const reqIp = sanitizeIpCandidate((request as { ip?: string }).ip);
  if (reqIp) return reqIp;

  // 3. Rightmost IP in x-forwarded-for (appended by the nearest trusted proxy, not client-spoofable)
  if (process.env.TRUST_PROXY !== "1") return "127.0.0.1";
  const forwarded = readHeader(headers, "x-forwarded-for");
  if (forwarded) {
    const parts = forwarded
      .split(",")
      .map((p) => sanitizeIpCandidate(p))
      .filter((p): p is string => Boolean(p));
    if (parts.length > 0) {
      return parts[parts.length - 1];
    }
  }

  // 4. Fallback to x-real-ip, then loopback
  const realIp = sanitizeIpCandidate(readHeader(headers, "x-real-ip"));
  if (realIp) return realIp;

  return "127.0.0.1";
}
