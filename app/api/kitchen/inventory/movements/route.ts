import { NextRequest, NextResponse } from "next/server";
import { KitchenMovementType } from "@prisma/client";
import { getKitchenAuthContext } from "@/lib/kitchen-auth";
import { safeErrorResponse } from "@/lib/api-security";
import { getKitchenMovements } from "@/services/kitchen-inventory.service";

export const dynamic = "force-dynamic";

const ALLOWED_MOVEMENT_TYPES = new Set<string>(Object.values(KitchenMovementType));

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const requestedOutletId = searchParams.get("outletId");
    const rawMovementType = searchParams.get("movementType") || undefined;
    const movementType =
      rawMovementType && rawMovementType !== "ALL" && !ALLOWED_MOVEMENT_TYPES.has(rawMovementType)
        ? undefined
        : rawMovementType;
    const ingredientId = searchParams.get("ingredientId")?.slice(0, 100) || undefined;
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
    const result = await getKitchenMovements({
      outletId,
      movementType,
      ingredientId,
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
    return safeErrorResponse(error, "Failed to load stock movements.", 500);
  }
}
