import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { safeErrorResponse } from "@/lib/api-security";
import {
  cartAddSchema,
  cartMergeSchema,
  cartPromoSchema,
  cartUpdateSchema,
} from "@/lib/validations/cart.schema";
import {
  addCartItem,
  clearCustomerCart,
  getCustomerCart,
  mergeGuestCartItems,
  removeCartItem,
  updateCartItemQuantity,
  updateCartPromoCodes,
} from "@/services/cart.service";

export const dynamic = "force-dynamic";

async function requireCustomerUserId() {
  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as { id?: string; role?: string } | undefined;
  if (!sessionUser?.id) {
    return {
      error: NextResponse.json(
        { success: false, error: "Authentication required" },
        { status: 401 }
      ),
    };
  }
  return { userId: sessionUser.id };
}

export async function GET() {
  try {
    const auth = await requireCustomerUserId();
    if (auth.error) return auth.error;

    const cart = await getCustomerCart(auth.userId);
    return NextResponse.json({ success: true, cart });
  } catch (err) {
    return safeErrorResponse(err, "Failed to load cart", 500);
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireCustomerUserId();
    if (auth.error) return auth.error;

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { success: false, error: "Invalid request payload" },
        { status: 400 }
      );
    }

    // Merge guest cart items on login
    if (Array.isArray(body.items)) {
      const parsedMerge = cartMergeSchema.safeParse(body);
      if (!parsedMerge.success) {
        return NextResponse.json(
          { success: false, error: parsedMerge.error.issues[0]?.message || "Invalid cart items" },
          { status: 400 }
        );
      }
      const cart = await mergeGuestCartItems({
        userId: auth.userId,
        items: parsedMerge.data.items,
        outletId: parsedMerge.data.outletId,
      });
      return NextResponse.json({ success: true, cart });
    }

    const parsedAdd = cartAddSchema.safeParse(body);
    if (!parsedAdd.success) {
      return NextResponse.json(
        { success: false, error: parsedAdd.error.issues[0]?.message || "Invalid cart item" },
        { status: 400 }
      );
    }

    const cart = await addCartItem({
      userId: auth.userId,
      productId: parsedAdd.data.productId,
      quantity: parsedAdd.data.quantity,
      outletId: parsedAdd.data.outletId,
    });

    return NextResponse.json({ success: true, cart });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to update cart";
    if (msg.includes("unavailable")) {
      return NextResponse.json({ success: false, error: msg }, { status: 400 });
    }
    return safeErrorResponse(err, "Failed to update cart", 500);
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireCustomerUserId();
    if (auth.error) return auth.error;

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { success: false, error: "Invalid request payload" },
        { status: 400 }
      );
    }

    // Update promo / outlet metadata if productId is not supplied
    if (!("productId" in body)) {
      const parsedPromo = cartPromoSchema.safeParse(body);
      if (!parsedPromo.success) {
        return NextResponse.json(
          { success: false, error: parsedPromo.error.issues[0]?.message || "Invalid promo update" },
          { status: 400 }
        );
      }

      const cart = await updateCartPromoCodes({
        userId: auth.userId,
        couponCode: parsedPromo.data.couponCode,
        trainerCode: parsedPromo.data.trainerCode,
        outletId: parsedPromo.data.outletId,
      });
      return NextResponse.json({ success: true, cart });
    }

    const parsedUpdate = cartUpdateSchema.safeParse(body);
    if (!parsedUpdate.success) {
      return NextResponse.json(
        { success: false, error: parsedUpdate.error.issues[0]?.message || "Invalid quantity" },
        { status: 400 }
      );
    }

    const cart = await updateCartItemQuantity({
      userId: auth.userId,
      productId: parsedUpdate.data.productId,
      quantity: parsedUpdate.data.quantity,
    });

    return NextResponse.json({ success: true, cart });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to update cart";
    if (
      msg.includes("coupon") ||
      msg.includes("referral") ||
      msg.includes("unavailable") ||
      msg.includes("Minimum") ||
      msg.includes("expired") ||
      msg.includes("belongs") ||
      msg.includes("cannot")
    ) {
      return NextResponse.json({ success: false, error: msg }, { status: 400 });
    }
    return safeErrorResponse(err, "Failed to update cart", 500);
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireCustomerUserId();
    if (auth.error) return auth.error;

    const { searchParams } = new URL(request.url);
    const productId = searchParams.get("productId");

    const cart = productId
      ? await removeCartItem(auth.userId, productId)
      : await clearCustomerCart(auth.userId);

    return NextResponse.json({ success: true, cart });
  } catch (err) {
    return safeErrorResponse(err, "Failed to clear cart", 500);
  }
}
