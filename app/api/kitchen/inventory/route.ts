import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getKitchenAuthContext } from "@/lib/kitchen-auth";
import { safeErrorResponse } from "@/lib/api-security";
import {
  getKitchenInventoryOverview,
  getKitchenInventoryItems,
  upsertKitchenInventoryItem,
} from "@/services/kitchen-inventory.service";

export const dynamic = "force-dynamic";

const upsertInventorySchema = z.object({
  requestedOutletId: z.string().trim().max(100).optional(),
  ingredientName: z.string().trim().min(1, "Ingredient name is required.").max(120),
  category: z.string().trim().min(1).max(80).optional().default("General"),
  unit: z.string().trim().min(1).max(40).optional().default("kg"),
  quantity: z.coerce.number().finite().min(0, "Valid non-negative quantity is required.").max(1000000),
  lowStockThreshold: z.coerce.number().finite().min(0).max(1000000).optional().default(5),
  maxStockThreshold: z.coerce.number().finite().min(0).max(1000000).nullable().optional(),
  purchasePricePerUnit: z.coerce.number().finite().min(0).max(1000000).optional().default(0),
  supplier: z.string().trim().max(120).nullable().optional(),
  batchNumber: z.string().trim().max(80).nullable().optional(),
  expiryDate: z
    .string()
    .trim()
    .max(64)
    .refine((v: string | null | undefined) => !v || !isNaN(new Date(v).getTime()), "Invalid expiryDate")
    .nullable()
    .optional(),
  storageLocation: z.string().trim().max(120).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const requestedOutletId = searchParams.get("outletId");
    const search = (searchParams.get("search") || "").slice(0, 120);
    const category = searchParams.get("category")?.slice(0, 80) || undefined;
    const statusFilter = (searchParams.get("status") || "all").slice(0, 40);
    const parsedPage = parseInt(searchParams.get("page") || "1", 10);
    const parsedLimit = parseInt(searchParams.get("limit") || "50", 10);
    const page = Number.isFinite(parsedPage) ? Math.max(1, parsedPage) : 1;
    const limit = Number.isFinite(parsedLimit) ? Math.min(100, Math.max(1, parsedLimit)) : 50;

    const auth = await getKitchenAuthContext(requestedOutletId);
    if (auth.error || !auth.context) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status || 403 });
    }

    const { outletId } = auth.context;

    const [itemsResult, overview] = await Promise.all([
      getKitchenInventoryItems({
        outletId,
        search,
        category,
        statusFilter,
        page,
        limit,
      }),
      getKitchenInventoryOverview(outletId),
    ]);

    return NextResponse.json({
      success: true,
      outletId,
      outletName: auth.context.outletName,
      overview,
      ...itemsResult,
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to load kitchen inventory.", 500);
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

    const parsed = upsertInventorySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Invalid inventory item payload." },
        { status: 400 }
      );
    }

    const { requestedOutletId, ...itemData } = parsed.data;

    const auth = await getKitchenAuthContext(requestedOutletId);
    if (auth.error || !auth.context) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status || 403 });
    }

    const { outletId, userId } = auth.context;

    const item = await upsertKitchenInventoryItem({
      outletId,
      ingredientName: itemData.ingredientName,
      category: itemData.category,
      unit: itemData.unit,
      quantity: itemData.quantity,
      lowStockThreshold: itemData.lowStockThreshold,
      maxStockThreshold: itemData.maxStockThreshold ?? null,
      purchasePricePerUnit: itemData.purchasePricePerUnit,
      supplier: itemData.supplier,
      batchNumber: itemData.batchNumber,
      expiryDate: itemData.expiryDate,
      storageLocation: itemData.storageLocation,
      notes: itemData.notes,
      userId,
    });

    return NextResponse.json({ success: true, item });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to save inventory item.", 500);
  }
}
