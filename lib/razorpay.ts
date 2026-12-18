import crypto from "crypto";

const RAZORPAY_API_BASE = "https://api.razorpay.com/v1";

const DEMO_KEY_IDS = new Set([
  "rzp_test_nutriflexs_demo",
  "rzp_test_placeholder",
  "your_razorpay_key_id",
]);

const DEMO_SECRETS = new Set([
  "demo_secret",
  "placeholder_secret",
  "your_razorpay_key_secret",
  "your_razorpay_webhook_secret",
]);

function isDemoOrEmptyKeyId(keyId: string | undefined | null): boolean {
  const trimmed = typeof keyId === "string" ? keyId.trim() : "";
  if (!trimmed) return true;
  if (DEMO_KEY_IDS.has(trimmed)) return true;
  if (trimmed.toLowerCase().includes("nutriflexs_demo")) return true;
  return false;
}

function isDemoOrEmptySecret(secret: string | undefined | null): boolean {
  const trimmed = typeof secret === "string" ? secret.trim() : "";
  if (!trimmed) return true;
  if (DEMO_SECRETS.has(trimmed)) return true;
  return false;
}

function assertLiveCredentials(keyId: string, keySecret: string): void {
  if (isDemoOrEmptyKeyId(keyId) || isDemoOrEmptySecret(keySecret)) {
    throw new Error(
      "Razorpay credentials are missing or configured with demo/placeholder values. Configure RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET."
    );
  }
}

export interface RazorpayOptions {
  key_id?: string;
  key_secret?: string;
  keyId?: string;
  keySecret?: string;
}

export interface RazorpayOrderCreateParams {
  amount: number; // in paise (positive integer)
  currency?: string;
  receipt?: string;
  notes?: Record<string, any>;
  partial_payment?: boolean;
}

export interface RazorpayOrderResponse {
  id: string;
  entity: string;
  amount: number;
  amount_paid: number;
  amount_due: number;
  currency: string;
  receipt?: string;
  status: string;
  attempts: number;
  notes?: Record<string, any>;
  created_at: number;
  keyId?: string;
}

export interface RazorpayPaymentResponse {
  id: string;
  entity: string;
  amount: number;
  currency: string;
  status: string;
  order_id: string | null;
  method?: string;
  captured?: boolean;
  amount_refunded?: number;
  refund_status?: string | null;
  notes?: Record<string, any>;
  created_at?: number;
}

export interface RazorpayRefundParams {
  amount?: number; // in paise (optional for full refund; positive integer if provided)
  speed?: "normal" | "optimum";
  notes?: Record<string, any>;
  receipt?: string;
}

export interface RazorpayRefundResponse {
  id: string;
  entity: string;
  amount: number;
  currency: string;
  payment_id: string;
  notes?: Record<string, any>;
  receipt?: string | null;
  status: string;
  created_at: number;
}

export interface RazorpayClient {
  keyId?: string;
  orders: {
    create: (params: RazorpayOrderCreateParams) => Promise<RazorpayOrderResponse>;
    fetch: (orderId: string) => Promise<RazorpayOrderResponse>;
  };
  payments: {
    fetch: (paymentId: string) => Promise<RazorpayPaymentResponse>;
    refund: (paymentId: string, params?: RazorpayRefundParams) => Promise<RazorpayRefundResponse>;
  };
}

let _testClient: RazorpayClient | null = null;

/**
 * Registers an explicit test double for Razorpay REST operations in non-production environments.
 * Never bypasses signature verification — tests must sign payloads with real HMAC-SHA256.
 */
export function setRazorpayClientForTest(client: RazorpayClient | null): void {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Razorpay test client injection is not allowed in production");
  }
  _testClient = client;
}

function validateOrderCreateParams(params: RazorpayOrderCreateParams): {
  amount: number;
  currency: "INR";
  receipt?: string;
  notes?: Record<string, any>;
  partial_payment?: boolean;
} {
  if (!Number.isInteger(params.amount) || params.amount <= 0) {
    throw new Error("Razorpay order amount must be a positive integer in paise");
  }
  const currency = params.currency ?? "INR";
  if (currency !== "INR") {
    throw new Error("Only INR currency is supported for Razorpay orders");
  }
  return {
    amount: params.amount,
    currency: "INR",
    ...(params.receipt ? { receipt: params.receipt } : {}),
    ...(params.notes ? { notes: params.notes } : {}),
    ...(params.partial_payment !== undefined ? { partial_payment: params.partial_payment } : {}),
  };
}

class LiveRazorpayClient implements RazorpayClient {
  public readonly keyId: string;
  private readonly authHeader: string;

  constructor(keyId: string, keySecret: string) {
    assertLiveCredentials(keyId, keySecret);
    this.keyId = keyId.trim();
    this.authHeader = Buffer.from(`${this.keyId}:${keySecret.trim()}`).toString("base64");
  }

  private async request<T>(method: string, path: string, body?: object): Promise<T> {
    const res = await fetch(`${RAZORPAY_API_BASE}${path}`, {
      method,
      headers: {
        Authorization: `Basic ${this.authHeader}`,
        "Content-Type": "application/json",
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(15000),
    });

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const description =
        data?.error?.description || data?.error?.reason || res.statusText || "Request failed";
      throw new Error(`Razorpay API error (${res.status}): ${description}`);
    }
    return data as T;
  }

  orders = {
    create: async (params: RazorpayOrderCreateParams): Promise<RazorpayOrderResponse> => {
      const validated = validateOrderCreateParams(params);
      const order = await this.request<RazorpayOrderResponse>("POST", "/orders", validated);
      return { ...order, keyId: this.keyId };
    },
    fetch: async (orderId: string): Promise<RazorpayOrderResponse> => {
      const trimmedId = typeof orderId === "string" ? orderId.trim() : "";
      if (!trimmedId) {
        throw new Error("Razorpay orderId is required");
      }
      const order = await this.request<RazorpayOrderResponse>(
        "GET",
        `/orders/${encodeURIComponent(trimmedId)}`
      );
      return { ...order, keyId: this.keyId };
    },
  };

  payments = {
    fetch: async (paymentId: string): Promise<RazorpayPaymentResponse> => {
      const trimmedId = typeof paymentId === "string" ? paymentId.trim() : "";
      if (!trimmedId) {
        throw new Error("Razorpay paymentId is required");
      }
      return this.request<RazorpayPaymentResponse>(
        "GET",
        `/payments/${encodeURIComponent(trimmedId)}`
      );
    },
    refund: async (
      paymentId: string,
      params?: RazorpayRefundParams
    ): Promise<RazorpayRefundResponse> => {
      const trimmedId = typeof paymentId === "string" ? paymentId.trim() : "";
      if (!trimmedId) {
        throw new Error("Razorpay paymentId is required for refund");
      }
      if (params?.amount !== undefined && (!Number.isInteger(params.amount) || params.amount <= 0)) {
        throw new Error("Razorpay refund amount must be a positive integer in paise");
      }
      return this.request<RazorpayRefundResponse>(
        "POST",
        `/payments/${encodeURIComponent(trimmedId)}/refund`,
        params ?? {}
      );
    },
  };
}

export function getRazorpayClient(): RazorpayClient {
  if (_testClient && process.env.NODE_ENV !== "production") {
    return _testClient;
  }
  const keyId = process.env.RAZORPAY_KEY_ID || "";
  const keySecret = process.env.RAZORPAY_KEY_SECRET || "";
  return new LiveRazorpayClient(keyId, keySecret);
}

export class Razorpay {
  key_id: string;
  key_secret: string;
  orders: {
    create: (params: RazorpayOrderCreateParams) => Promise<RazorpayOrderResponse>;
    fetch: (orderId: string) => Promise<RazorpayOrderResponse>;
  };
  payments: {
    fetch: (paymentId: string) => Promise<RazorpayPaymentResponse>;
    refund: (paymentId: string, params?: RazorpayRefundParams) => Promise<RazorpayRefundResponse>;
  };

  constructor(options: RazorpayOptions = {}) {
    this.key_id = options.key_id || options.keyId || process.env.RAZORPAY_KEY_ID || "";
    this.key_secret = options.key_secret || options.keySecret || process.env.RAZORPAY_KEY_SECRET || "";

    assertLiveCredentials(this.key_id, this.key_secret);

    const client =
      _testClient && process.env.NODE_ENV !== "production"
        ? _testClient
        : new LiveRazorpayClient(this.key_id, this.key_secret);

    this.orders = client.orders;
    this.payments = client.payments;
  }
}

export async function createRazorpayOrder(
  amountInINR: number,
  receipt: string,
  notes?: Record<string, any>
): Promise<RazorpayOrderResponse> {
  if (!Number.isFinite(amountInINR) || amountInINR <= 0) {
    throw new Error("Razorpay order amount must be a positive finite number in INR");
  }
  const amountInPaise = Math.round(amountInINR * 100);
  if (!Number.isInteger(amountInPaise) || amountInPaise <= 0) {
    throw new Error("Razorpay order amount must be a positive integer in paise");
  }

  const client = getRazorpayClient();
  const order = await client.orders.create({
    amount: amountInPaise,
    currency: "INR",
    receipt,
    ...(notes ? { notes } : {}),
  });

  return {
    ...order,
    keyId: order.keyId || client.keyId || process.env.RAZORPAY_KEY_ID,
  };
}

export async function fetchRazorpayOrder(orderId: string): Promise<RazorpayOrderResponse> {
  return getRazorpayClient().orders.fetch(orderId);
}

export async function fetchRazorpayPayment(paymentId: string): Promise<RazorpayPaymentResponse> {
  return getRazorpayClient().payments.fetch(paymentId);
}

export async function refundRazorpayPayment(
  paymentId: string,
  params?: RazorpayRefundParams
): Promise<RazorpayRefundResponse> {
  return getRazorpayClient().payments.refund(paymentId, params);
}

export function verifyRazorpaySignature(
  razorpayOrderId: string,
  razorpayPaymentId: string,
  signature: string
): boolean {
  if (!razorpayOrderId || !razorpayPaymentId || !signature) {
    return false;
  }

  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (isDemoOrEmptySecret(secret)) {
    console.error("[Payment Security] RAZORPAY_KEY_SECRET is missing or placeholder.");
    return false;
  }

  try {
    const body = `${razorpayOrderId}|${razorpayPaymentId}`;
    const expectedSignature = crypto
      .createHmac("sha256", secret!.trim())
      .update(body)
      .digest("hex");

    const expectedBuffer = Buffer.from(expectedSignature, "utf8");
    const signatureBuffer = Buffer.from(signature.trim(), "utf8");

    if (expectedBuffer.length !== signatureBuffer.length) {
      return false;
    }

    return crypto.timingSafeEqual(expectedBuffer, signatureBuffer);
  } catch (err) {
    console.error("[Payment Security] Signature verification error:", err);
    return false;
  }
}

export function verifyRazorpayWebhookSignature(rawBody: string, signature: string): boolean {
  if (typeof rawBody !== "string" || !rawBody || typeof signature !== "string" || !signature) {
    return false;
  }

  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (isDemoOrEmptySecret(webhookSecret)) {
    console.error("[Webhook Security] RAZORPAY_WEBHOOK_SECRET is missing or placeholder.");
    return false;
  }

  try {
    const expectedSignature = crypto
      .createHmac("sha256", webhookSecret!.trim())
      .update(rawBody)
      .digest("hex");

    const expectedBuffer = Buffer.from(expectedSignature, "utf8");
    const signatureBuffer = Buffer.from(signature.trim(), "utf8");

    if (expectedBuffer.length !== signatureBuffer.length) {
      return false;
    }

    return crypto.timingSafeEqual(expectedBuffer, signatureBuffer);
  } catch (err) {
    console.error("[Webhook Security] Webhook signature verification error:", err);
    return false;
  }
}

export default Razorpay;
