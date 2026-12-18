/**
 * Gated outbound email transport adapter.
 *
 * Uses native fetch against Resend or SendGrid REST APIs ONLY when:
 * - NODE_ENV !== "test"
 * - EMAIL_FROM is configured
 * - RESEND_API_KEY or SENDGRID_API_KEY is configured
 *
 * Otherwise returns `{ sent: false, reason: "not_configured" }` cleanly
 * without throwing or sending live emails.
 */

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export interface EmailSendResult {
  sent: boolean;
  provider?: "resend" | "sendgrid";
  id?: string;
  reason?: "not_configured" | "delivery_failed";
  error?: string;
}

export function isEmailTransportConfigured(): boolean {
  if (process.env.NODE_ENV === "test") {
    return false;
  }
  const from = process.env.EMAIL_FROM?.trim();
  const hasProvider = Boolean(
    process.env.RESEND_API_KEY?.trim() || process.env.SENDGRID_API_KEY?.trim()
  );
  return Boolean(from && hasProvider);
}

export async function sendEmail(message: EmailMessage): Promise<EmailSendResult> {
  if (process.env.NODE_ENV === "test") {
    return { sent: false, reason: "not_configured" };
  }

  const from = process.env.EMAIL_FROM?.trim();
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const sendgridKey = process.env.SENDGRID_API_KEY?.trim();

  if (!from || (!resendKey && !sendgridKey)) {
    return { sent: false, reason: "not_configured" };
  }

  if (resendKey) {
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [message.to],
          subject: message.subject,
          html: message.html,
          ...(message.text ? { text: message.text } : {}),
        }),
        signal: AbortSignal.timeout(5000),
      });

      if (!response.ok) {
        const errBody = await response.text().catch(() => "");
        return {
          sent: false,
          provider: "resend",
          reason: "delivery_failed",
          error: `Resend API HTTP ${response.status}${errBody ? `: ${errBody.slice(0, 200)}` : ""}`,
        };
      }

      const data = await response.json().catch(() => ({}));
      return {
        sent: true,
        provider: "resend",
        id: typeof data?.id === "string" ? data.id : undefined,
      };
    } catch (error: unknown) {
      return {
        sent: false,
        provider: "resend",
        reason: "delivery_failed",
        error: error instanceof Error ? error.message : "Resend transport error",
      };
    }
  }

  // SendGrid fallback
  try {
    const response = await fetch("https://api.sendgrid.com/v3/mail/send", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${sendgridKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: message.to }] }],
        from: { email: from },
        subject: message.subject,
        content: [
          ...(message.text ? [{ type: "text/plain", value: message.text }] : []),
          { type: "text/html", value: message.html },
        ],
      }),
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => "");
      return {
        sent: false,
        provider: "sendgrid",
        reason: "delivery_failed",
        error: `SendGrid API HTTP ${response.status}${errBody ? `: ${errBody.slice(0, 200)}` : ""}`,
      };
    }

    const messageId = response.headers.get("x-message-id") || undefined;
    return {
      sent: true,
      provider: "sendgrid",
      id: messageId,
    };
  } catch (error: unknown) {
    return {
      sent: false,
      provider: "sendgrid",
      reason: "delivery_failed",
      error: error instanceof Error ? error.message : "SendGrid transport error",
    };
  }
}

export async function sendPasswordResetEmail(params: {
  to: string;
  resetToken: string;
  expiresInMinutes?: number;
}): Promise<EmailSendResult> {
  const expiresInMinutes = params.expiresInMinutes ?? 60;
  const baseUrl = (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXTAUTH_URL ||
    "https://nutriflexs.com"
  ).replace(/\/+$/, "");
  const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(params.resetToken)}`;

  return sendEmail({
    to: params.to,
    subject: "Reset your NutriFlexs password",
    text: `You requested a password reset for your NutriFlexs account. Use this link within ${expiresInMinutes} minutes: ${resetUrl}`,
    html: `
      <div style="font-family: sans-serif; max-width: 520px; margin: 0 auto; color: #111827;">
        <h2 style="color: #1D4D3E;">NutriFlexs Password Reset</h2>
        <p>We received a request to reset the password for your NutriFlexs account.</p>
        <p>
          <a href="${resetUrl}" style="display: inline-block; background: #1D4D3E; color: #ffffff; padding: 12px 20px; border-radius: 8px; text-decoration: none; font-weight: 600;">
            Reset Password
          </a>
        </p>
        <p style="font-size: 13px; color: #4B5563;">
          This link expires in ${expiresInMinutes} minutes and can only be used once.
          If you did not request this, you can safely ignore this email.
        </p>
      </div>
    `.trim(),
  });
}
