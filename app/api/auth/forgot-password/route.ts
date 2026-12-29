import { NextResponse } from "next/server";
import { forgotPasswordSchema } from "@/lib/validations/auth.schema";
import { createPasswordResetToken } from "@/lib/password-reset";
import { checkDistributedRateLimit, getClientIp } from "@/lib/rate-limit";

export async function POST(request: Request) {
  const clientIp = getClientIp(request);

  // 1. Sliding window rate limiting: max 5 requests per 15 minutes per IP
  const rateLimit = await checkDistributedRateLimit({
    key: `forgot-password:${clientIp}`,
    maxRequests: 5,
    windowMs: 15 * 60 * 1000,
  });

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: "Too many password reset requests. Please wait a few minutes before trying again.",
      },
      {
        status: 429,
        headers: {
          "Retry-After": Math.ceil(rateLimit.resetMs / 1000).toString(),
        },
      }
    );
  }

  try {
    const rawBody = await request.json();
    const parsed = forgotPasswordSchema.safeParse(rawBody);

    if (!parsed.success) {
      const firstError = parsed.error.issues[0]?.message || "Please provide a valid email address.";
      return NextResponse.json({ success: false, error: firstError }, { status: 400 });
    }

    const { email } = parsed.data;
    // Keep fast misses and successful local deliveries on the same response floor.
    const started = Date.now();
    await createPasswordResetToken(email);
    await new Promise(resolve => setTimeout(resolve, Math.max(0, 1000 - (Date.now() - started))));

    // Always return a generic response without leaking emailConfigured, emailNotice, or devToken
    return NextResponse.json({
      success: true,
      message:
        "If an account is associated with this email address, password reset instructions have been sent.",
    });
  } catch (error: any) {
    console.error("Forgot password processing error:", error?.message || error);
    return NextResponse.json(
      {
        success: false,
        error: "Unable to process password reset request right now. Please try again later.",
      },
      { status: 500 }
    );
  }
}
