import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getKitchenAuthContext } from "@/lib/kitchen-auth";
import { safeErrorResponse } from "@/lib/api-security";
import { receiveKitchenStock } from "@/services/kitchen-inventory.service";

export const dynamic = "force-dynamic";

const restockSchema = z.object({
  requestedOutletId: z.string().trim().max(100).optional(),
  inventoryItemId: z.string().trim().min(1, "Inventory item ID is required.").max(100),
  quantityReceived: z.coerce.number().finite().positive("Received quantity must be greater than zero.").max(1000000),
  costPerUnit: z.coerce.number().finite().min(0, "Cost per unit must be a non-negative number.").max(1000000),
  supplier: z.string().trim().max(120).optional().default("Direct Vendor"),
  batchNumber: z.string().trim().max(80).nullable().optional(),
  expiryDate: z
    .string()
    .trim()
    .max(64)
    .refine((v: string | null | undefined) => !v || !isNaN(new Date(v).getTime()), "Invalid expiryDate")
    .nullable()
    .optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

export async function POST(req: NextRequest) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ success: false, error: "Invalid JSON payload." }, { status: 400 });
    }

    const parsed = restockSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Invalid restock payload." },
        { status: 400 }
      );
    }

    const {
      requestedOutletId,
      inventoryItemId,
      quantityReceived,
      costPerUnit,
      supplier,
      batchNumber,
      expiryDate,
      notes,
    } = parsed.data;

    const auth = await getKitchenAuthContext(requestedOutletId);
    if (auth.error || !auth.context) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status || 403 });
    }

    const { outletId, userId } = auth.context;

    const result = await receiveKitchenStock({
      outletId,
      inventoryItemId,
      quantityReceived,
      costPerUnit,
      supplier: supplier || "Direct Vendor",
      batchNumber,
      expiryDate,
      notes,
      userId,
    });

    return NextResponse.json({ ...result });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to process stock receiving.", 500);
  }
}
