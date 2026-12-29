import type { Prisma } from "@prisma/client";

type WalletEntry = {
  userId: string;
  type: "TOPUP" | "ORDER_DEBIT" | "CONSULTATION_DEBIT" | "REFUND" | "REVERSAL";
  referenceId: string;
  amount: number;
};

// The preceding balance update holds the user row lock through this transaction.
// A duplicate business reference rolls back the balance change along with the entry.
export async function recordWalletChange(tx: Prisma.TransactionClient, entry: WalletEntry) {
  const { userId, type, referenceId, amount } = entry;
  if (!Number.isFinite(amount) || amount <= 0) throw new RangeError("Invalid wallet amount");
  const { passBalance } = await tx.user.findUniqueOrThrow({
    where: { id: userId },
    select: { passBalance: true },
  });
  const debit = type === "REVERSAL" || type === "ORDER_DEBIT" || type === "CONSULTATION_DEBIT";
  const delta = debit ? -amount : amount;
  const referenceType = {
    TOPUP: "RAZORPAY_PAYMENT",
    ORDER_DEBIT: "ORDER",
    CONSULTATION_DEBIT: "CONSULTATION",
    REFUND: "ORDER",
    REVERSAL: "RAZORPAY_REFUND",
  }[type];

  await tx.walletTransaction.create({
    data: {
      userId,
      type,
      referenceType,
      referenceId,
      amount: delta,
      balanceBefore: Math.round((passBalance - delta) * 100) / 100,
      balanceAfter: Math.round(passBalance * 100) / 100,
      idempotencyKey: `${type}:${referenceId}`,
    },
  });
}
