import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getKitchenAuthContext } from "@/lib/kitchen-auth";
import { safeErrorResponse } from "@/lib/api-security";
import { getKitchenWastages, recordKitchenWastage } from "@/services/kitchen-inventory.service";

export const dynamic = "force-dynamic";

const wastageSchema = z.object({
  requestedOutletId: z.string().trim().max(100).optional(),
  inventoryItemId: z.string().trim().min(1, "Inventory item ID is required.").max(100),
  quantityWasted: z.coerce.number().finite().positive("Quantity wasted must be greater than zero.").max(1000000),
  reason: z.string().trim().min(1, "Reason for wastage (e.g. Expired, Spoiled) is required.").max(300),
  notes: z.string().trim().max(500).nullable().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const requestedOutletId = searchParams.get("outletId");
    const startDate = searchParams.get("startDate") || undefined;
    const endDate = searchParams.get("endDate") || undefined;
    if (startDate && isNaN(new Date(startDate).getTime())) {
      return NextResponse.json({ success: false, error: "Invalid startDate parameter." }, { status: 400 });
    }
    if (endDate && isNaN(new Date(endDate).getTime())) {
      return NextResponse.json({ success: false, error: "Invalid endDate parameter." }, { status: 400 });
    }

    const parsedPage = parseInt(searchParams.get("page") || "1", 10);
    const parsedLimit = parseInt(searchParams.get("limit") || "50", 10);
    const page = Number.isFinite(parsedPage) ? Math.max(1, parsedPage) : 1;
    const limit = Number.isFinite(parsedLimit) ? Math.min(100, Math.max(1, parsedLimit)) : 50;

    const auth = await getKitchenAuthContext(requestedOutletId);
    if (auth.error || !auth.context) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status || 403 });
    }

    const { outletId } = auth.context;
    const result = await getKitchenWastages({
      outletId,
      startDate,
      endDate,
      page,
      limit,
    });

    return NextResponse.json({
      success: true,
      outletId,
      outletName: auth.context.outletName,
      ...result,
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to load wastage records.", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ success: false, error: "Invalid JSON payload." }, { status: 400 });
    }

    const parsed = wastageSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Invalid wastage payload." },
        { status: 400 }
      );
    }

    const { requestedOutletId, inventoryItemId, quantityWasted, reason, notes } = parsed.data;

    const auth = await getKitchenAuthContext(requestedOutletId);
    if (auth.error || !auth.context) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status || 403 });
    }

    const { outletId, userId } = auth.context;

    const result = await recordKitchenWastage({
      outletId,
      inventoryItemId,
      quantityWasted,
      reason,
      notes,
      userId,
    });

    return NextResponse.json({ ...result });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to record wastage.", 500);
  }
}
