import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveAuthUser } from "@/lib/rewards-auth";
import { checkDistributedRateLimit, getClientIp } from "@/lib/rate-limit";
import { safeErrorResponse } from "@/lib/api-security";
import {
  getAICoachContext,
  generateAICoachChatResponse,
  getOrCreateUserConversation,
  saveAIMessage,
} from "@/services/ai-coach.service";

export const dynamic = "force-dynamic";

const chatMessageSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, "Message content cannot be empty.")
    .max(2000, "Message must not exceed 2000 characters."),
  conversationId: z.string().trim().min(1).max(100).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const authUser = await resolveAuthUser(req);
    const userId = authUser?.id;

    if (!userId) {
      return NextResponse.json({
        success: true,
        conversationId: null,
        messages: [],
        todaySummary: null,
        isAuthenticated: false,
      });
    }

    const { searchParams } = new URL(req.url);
    const conversationIdParam = searchParams.get("conversationId") || undefined;

    const [conv, context] = await Promise.all([
      getOrCreateUserConversation(userId, conversationIdParam),
      getAICoachContext(userId),
    ]);

    return NextResponse.json({
      success: true,
      conversationId: conv.id,
      messages: conv.messages,
      todaySummary: context.todaySummary,
      userGoal: context.user.primaryNutritionGoal,
      isAuthenticated: true,
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to load coaching conversation.", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const clientIp = getClientIp(req);
    const rateLimit = await checkDistributedRateLimit({
      key: `ai-coach:${clientIp}`,
      maxRequests: 20,
      windowMs: 5 * 60 * 1000,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: "Too many AI Coach requests. Please wait a moment." },
        {
          status: 429,
          headers: { "Retry-After": Math.ceil(rateLimit.resetMs / 1000).toString() },
        }
      );
    }

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON payload." },
        { status: 400 }
      );
    }

    const parsed = chatMessageSchema.safeParse(rawBody);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || "Invalid message payload.";
      return NextResponse.json(
        { success: false, error: firstIssue },
        { status: 400 }
      );
    }

    const { message, conversationId } = parsed.data;

    const authUser = await resolveAuthUser(req);
    const userId = authUser?.id;

    // 1. Authenticated User Flow (Full Database Context & Message Persistence)
    if (userId) {
      const [conv, context] = await Promise.all([
        getOrCreateUserConversation(userId, conversationId),
        getAICoachContext(userId),
      ]);

      // Save incoming user message
      await saveAIMessage(conv.id, "user", message);

      // Format past messages for context window
      const history = (conv.messages || []).slice(-10).map((m: any) => ({
        role: m.role as "user" | "assistant" | "system",
        content: m.content,
      }));

      history.push({ role: "user", content: message });

      // Generate AI response with context
      const aiResponse = await generateAICoachChatResponse({
        messages: history,
        context,
      });

      // Save assistant message to database
      const savedMsg = await saveAIMessage(
        conv.id,
        "assistant",
        aiResponse.text,
        aiResponse.metadata
      );

      return NextResponse.json({
        success: true,
        conversationId: conv.id,
        message: savedMsg,
        todaySummary: context.todaySummary,
      });
    }

    // 2. Guest User Flow (Instant AI guidance without DB persistence, stricter rate limit)
    const guestLimit = await checkDistributedRateLimit({
      key: `ai-coach-guest:${clientIp}`,
      maxRequests: 10,
      windowMs: 5 * 60 * 1000,
    });
    if (!guestLimit.allowed) {
      return NextResponse.json(
        { success: false, error: "Guest AI Coach limit reached. Sign in or wait a moment." },
        {
          status: 429,
          headers: { "Retry-After": Math.ceil(guestLimit.resetMs / 1000).toString() },
        }
      );
    }

    const guestContext = await getAICoachContext(null);
    const guestResponse = await generateAICoachChatResponse({
      messages: [{ role: "user", content: message }],
      context: guestContext,
    });

    return NextResponse.json({
      success: true,
      conversationId: "guest",
      message: {
        id: "guest-" + Date.now(),
        role: "assistant",
        content: guestResponse.text,
        metadata: guestResponse.metadata,
        createdAt: new Date().toISOString(),
      },
      todaySummary: guestContext.todaySummary,
    });
  } catch (error: unknown) {
    return safeErrorResponse(
      error,
      "AI Coach is momentarily unavailable. Please retry in a moment.",
      500
    );
  }
}
