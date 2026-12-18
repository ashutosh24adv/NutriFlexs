import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getKitchenAuthContext } from "@/lib/kitchen-auth";
import { safeErrorResponse } from "@/lib/api-security";
import { adjustKitchenStock } from "@/services/kitchen-inventory.service";

export const dynamic = "force-dynamic";

const adjustStockSchema = z.object({
  requestedOutletId: z.string().trim().max(100).optional(),
  inventoryItemId: z.string().trim().min(1, "Inventory item ID is required.").max(100),
  adjustmentType: z.enum(["ADD", "DEDUCT", "SET"]).optional().default("SET"),
  quantity: z.coerce.number().finite().min(0, "Adjustment quantity must be non-negative.").max(1000000),
  reason: z.string().trim().min(1, "An audit reason is required for stock adjustments.").max(300),
});

export async function POST(req: NextRequest) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ success: false, error: "Invalid JSON payload." }, { status: 400 });
    }

    const parsed = adjustStockSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Invalid stock adjustment payload." },
        { status: 400 }
      );
    }

    const { requestedOutletId, inventoryItemId, adjustmentType, quantity, reason } = parsed.data;

    const auth = await getKitchenAuthContext(requestedOutletId);
    if (auth.error || !auth.context) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status || 403 });
    }

    const { outletId, userId } = auth.context;

    const result = await adjustKitchenStock({
      outletId,
      inventoryItemId,
      adjustmentType,
      quantity,
      reason,
      userId,
    });

    return NextResponse.json({ ...result });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to adjust stock.", 500);
  }
}
