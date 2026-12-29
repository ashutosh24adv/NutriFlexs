import { recordWalletChange } from "@/lib/wallet-ledger";
import crypto from "crypto";
import {
  prisma,
  withDbRetry,
  withTimedQuery,
} from "@/lib/prisma";
import { getCached, setCached, invalidateCacheByTag } from "@/lib/cache";
import { unstable_cache } from "next/cache";
import { Razorpay, verifyRazorpaySignature } from "@/lib/razorpay";
import {
  ConsultationStatus,
  ConsultationType,
  DietPlanStatus,
  DietitianVerificationStatus,
  MealType,
  PaymentStatus,
  Prisma,
} from "@prisma/client";

export interface DietitianFilterOptions {
  search?: string;
  specialization?: string;
  language?: string;
  maxFee?: number;
  minExperience?: number;
  page?: number;
  limit?: number;
}

const fetchVerifiedDietitiansFromDb = unstable_cache(
  async (optionsJson: string) => {
    const options: DietitianFilterOptions = JSON.parse(optionsJson || "{}");
    const where: Prisma.DietitianProfileWhereInput = {
      isVerified: true,
      verificationStatus: DietitianVerificationStatus.APPROVED,
    };

    if (options?.search?.trim()) {
      const q = options.search.trim().toLowerCase();
      where.OR = [
        { fullName: { contains: q, mode: "insensitive" } },
        { bio: { contains: q, mode: "insensitive" } },
        { qualifications: { contains: q, mode: "insensitive" } },
      ];
    }

    if (options?.specialization && options.specialization !== "all") {
      where.specializations = {
        has: options.specialization,
      };
    }

    if (options?.language && options.language !== "all") {
      where.languages = {
        has: options.language,
      };
    }

    if (options?.maxFee) {
      where.consultationFee = {
        lte: options.maxFee,
      };
    }

    if (options?.minExperience) {
      where.experienceYears = {
        gte: options.minExperience,
      };
    }

    const page = options?.page ? Math.max(1, options.page) : 1;
    const limit = options?.limit ? Math.min(50, Math.max(1, options.limit)) : 50;
    const skip = (page - 1) * limit;

    return await withTimedQuery("dietitians.getVerified", () =>
      withDbRetry(() =>
        prisma.dietitianProfile.findMany({
          where,
          skip,
          take: limit,
          select: {
            id: true,
            fullName: true,
            bio: true,
            qualifications: true,
            experienceYears: true,
            consultationFee: true,
            rating: true,
            reviewCount: true,
            isVerified: true,
            languages: true,
            specializations: true,
            availableFormats: true,
            profileImageUrl: true,
            availabilities: {
              where: { isAvailable: true },
              select: {
                id: true,
                dayOfWeek: true,
                startTime: true,
                endTime: true,
              },
            },
          },
          orderBy: [{ rating: "desc" }, { experienceYears: "desc" }],
        })
      )
    );
  },
  ["nutriflexs-dietitians-v2"],
  { revalidate: 300, tags: ["dietitians"] }
);

export async function getVerifiedDietitians(options?: DietitianFilterOptions) {
  const optionsJson = JSON.stringify(options || {});
  const cacheKey = `dietitians_${optionsJson}`;
  const cached = getCached<any[]>(cacheKey);
  if (cached) return cached;

  const results = await fetchVerifiedDietitiansFromDb(optionsJson);

  setCached(cacheKey, results, 120, ["dietitians"]);
  return results;
}

export function invalidateDietitianCache() {
  invalidateCacheByTag("dietitians");
}

export async function getDietitianById(id: string) {
  return await withDbRetry(() =>
    prisma.dietitianProfile.findUnique({
      where: { id },
      include: {
        availabilities: {
          where: { isAvailable: true },
          orderBy: { dayOfWeek: "asc" },
        },
        reviews: {
          where: { isApproved: true },
          include: {
            customer: {
              select: { name: true, avatar: true },
            },
          },
          orderBy: { createdAt: "desc" },
        },
      },
    })
  );
}

export async function getAvailableSlots(dietitianId: string, targetDate: Date) {
  const dayOfWeek = targetDate.getDay();

  const availabilities = await withDbRetry(() =>
    prisma.dietitianAvailability.findMany({
      where: {
        dietitianProfileId: dietitianId,
        dayOfWeek,
        isAvailable: true,
      },
    })
  );

  if (availabilities.length === 0) {
    return [];
  }

  // Find existing bookings on targetDate
  const startOfDay = new Date(targetDate);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(targetDate);
  endOfDay.setHours(23, 59, 59, 999);

  // Stale PENDING threshold: ignore unpaid PENDING slots older than 15 minutes
  const staleThreshold = new Date(Date.now() - 15 * 60 * 1000);

  const bookedConsultations = await withDbRetry(() =>
    prisma.consultation.findMany({
      where: {
        dietitianId,
        scheduledDate: {
          gte: startOfDay,
          lte: endOfDay,
        },
        OR: [
          // Always block CONFIRMED slots
          { status: ConsultationStatus.CONFIRMED },
          // Block PENDING only if created within last 15 minutes (not stale)
          {
            status: ConsultationStatus.PENDING,
            createdAt: { gte: staleThreshold },
          },
        ],
      },
      select: {
        timeSlot: true,
      },
    })
  );

  const bookedSlots = new Set(bookedConsultations.map((c) => c.timeSlot));

  // Generate slots for each availability window
  const slots: string[] = [];
  for (const avail of availabilities) {
    const [startH, startM] = avail.startTime.split(":").map(Number);
    const [endH, endM] = avail.endTime.split(":").map(Number);

    let currentMinutes = startH * 60 + startM;
    const endMinutes = endH * 60 + endM;
    const duration = avail.slotDurationMinutes || 30;

    while (currentMinutes + duration <= endMinutes) {
      const slotStartH = Math.floor(currentMinutes / 60);
      const slotStartM = currentMinutes % 60;
      const slotEndH = Math.floor((currentMinutes + duration) / 60);
      const slotEndM = (currentMinutes + duration) % 60;

      const formatTime = (h: number, m: number) => {
        const ampm = h >= 12 ? "PM" : "AM";
        const hour12 = h % 12 === 0 ? 12 : h % 12;
        const minStr = m < 10 ? `0${m}` : `${m}`;
        return `${hour12}:${minStr} ${ampm}`;
      };

      const slotStr = `${formatTime(slotStartH, slotStartM)} - ${formatTime(slotEndH, slotEndM)}`;
      const start = new Date(targetDate);
      start.setHours(slotStartH, slotStartM, 0, 0);
      if (start.getTime() > Date.now() && !bookedSlots.has(slotStr)) {
        slots.push(slotStr);
      }

      currentMinutes += duration;
    }
  }

  return slots;
}

export type ConsultationPaymentMethod = "RAZORPAY" | "WALLET";

function buildMeetingDetails(consultationType: ConsultationType) {
  return {
    meetingLink:
      consultationType === ConsultationType.ONLINE
        ? `https://meet.nutriflexs.com/c-${crypto.randomUUID().slice(0, 8)}`
        : null,
    location:
      consultationType === ConsultationType.IN_PERSON
        ? "Indiranagar Cult Kiosk Wellness Suite, Bengaluru"
        : null,
  };
}

function isLiveRazorpayConfigured(): { configured: boolean; keyId: string; keySecret: string } {
  const keyId = process.env.RAZORPAY_KEY_ID || "";
  const keySecret = process.env.RAZORPAY_KEY_SECRET || "";
  const configured = Boolean(
    keyId &&
      keySecret &&
      keyId !== "rzp_test_nutriflexs_demo" &&
      keySecret !== "demo_secret" &&
      !keyId.includes("demo")
  );
  return { configured, keyId, keySecret };
}

export async function bookConsultation(data: {
  customerId: string;
  dietitianId: string;
  scheduledDate: Date;
  timeSlot: string;
  consultationType: ConsultationType;
  primaryConcern: string;
  healthNotes?: string;
  paymentMethod?: ConsultationPaymentMethod;
}) {
  if (!Number.isFinite(data.scheduledDate.getTime()) ||
      !(await getAvailableSlots(data.dietitianId, data.scheduledDate)).includes(data.timeSlot)) {
    throw new Error("This appointment slot is unavailable.");
  }
  const startOfDay = new Date(data.scheduledDate);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(data.scheduledDate);
  endOfDay.setHours(23, 59, 59, 999);

  const requestedMethod: ConsultationPaymentMethod = data.paymentMethod || "RAZORPAY";
  const staleThreshold = new Date(Date.now() - 15 * 60 * 1000);

  const txOutcome = await withDbRetry(async () => {
    return await prisma.$transaction(async (tx) => {
      // 1. Double booking prevention lock (ignores stale unpaid PENDING slots >15 min old)
      const existing = await tx.consultation.findFirst({
        where: {
          dietitianId: data.dietitianId,
          scheduledDate: {
            gte: startOfDay,
            lte: endOfDay,
          },
          timeSlot: data.timeSlot,
          OR: [
            { status: ConsultationStatus.CONFIRMED },
            {
              status: ConsultationStatus.PENDING,
              createdAt: { gte: staleThreshold },
            },
          ],
        },
      });

      if (existing) {
        throw new Error(
          "This appointment slot has just been reserved. Please select another available time slot."
        );
      }

      const dietitian = await tx.dietitianProfile.findUnique({
        where: { id: data.dietitianId },
        select: {
          consultationFee: true,
          fullName: true,
          isVerified: true,
          verificationStatus: true,
        },
      });

      if (
        !dietitian ||
        !dietitian.isVerified ||
        dietitian.verificationStatus !== DietitianVerificationStatus.APPROVED
      ) {
        throw new Error("The selected dietitian profile is currently unavailable for booking.");
      }

      const fee = Math.max(0, Math.round(dietitian.consultationFee || 0));

      if (fee === 0) {
        const meetingDetails = buildMeetingDetails(data.consultationType);
        const consultation = await tx.consultation.create({
          data: {
            customerId: data.customerId,
            dietitianId: data.dietitianId,
            scheduledDate: data.scheduledDate,
            timeSlot: data.timeSlot,
            consultationType: data.consultationType,
            status: ConsultationStatus.CONFIRMED,
            paymentStatus: PaymentStatus.PAID,
            fee: 0,
            primaryConcern: data.primaryConcern,
            healthNotes: data.healthNotes,
            meetingLink: meetingDetails.meetingLink,
            location: meetingDetails.location,
          },
          include: {
            dietitian: true,
            customer: {
              select: { id: true, name: true, email: true },
            },
          },
        });

        await tx.consultationMessage.create({
          data: {
            consultationId: consultation.id,
            senderId: data.customerId,
            content: `Hello ${dietitian.fullName}, I have booked a ${data.consultationType.toLowerCase()} consultation for ${data.timeSlot}. Primary goal/concern: ${data.primaryConcern}`,
          },
        });

        return {
          consultation,
          dietitianName: dietitian.fullName,
          requiresRazorpay: false,
          paymentMethod: "FREE" as const,
          fee,
        };
      }

      if (requestedMethod === "WALLET") {
        const walletDebit = await tx.user.updateMany({
          where: {
            id: data.customerId,
            passBalance: { gte: fee },
          },
          data: {
            passBalance: { decrement: fee },
          },
        });

        if (walletDebit.count === 0) {
          throw new Error(
            `Insufficient wallet balance. Consultation fee is ₹${fee}. Please top up your wallet or pay via Razorpay.`
          );
        }

        const meetingDetails = buildMeetingDetails(data.consultationType);
        const consultation = await tx.consultation.create({
          data: {
            customerId: data.customerId,
            dietitianId: data.dietitianId,
            scheduledDate: data.scheduledDate,
            timeSlot: data.timeSlot,
            consultationType: data.consultationType,
            status: ConsultationStatus.CONFIRMED,
            paymentStatus: PaymentStatus.PAID,
            fee,
            primaryConcern: data.primaryConcern,
            healthNotes: data.healthNotes,
            meetingLink: meetingDetails.meetingLink,
            location: meetingDetails.location,
          },
          include: {
            dietitian: true,
            customer: {
              select: { id: true, name: true, email: true },
            },
          },
        });

        await recordWalletChange(tx, {
          userId: data.customerId,
          type: "CONSULTATION_DEBIT",
          referenceId: consultation.id,
          amount: fee,
        });

        await tx.consultationMessage.create({
          data: {
            consultationId: consultation.id,
            senderId: data.customerId,
            content: `Hello ${dietitian.fullName}, I have booked a ${data.consultationType.toLowerCase()} consultation for ${data.timeSlot}. Primary goal/concern: ${data.primaryConcern}`,
          },
        });

        return {
          consultation,
          dietitianName: dietitian.fullName,
          requiresRazorpay: false,
          paymentMethod: "WALLET" as const,
          fee,
        };
      }

      // Paid consultation via Razorpay: NEVER create CONFIRMED + PAID before verification!
      const consultation = await tx.consultation.create({
        data: {
          customerId: data.customerId,
          dietitianId: data.dietitianId,
          scheduledDate: data.scheduledDate,
          timeSlot: data.timeSlot,
          consultationType: data.consultationType,
          status: ConsultationStatus.PENDING,
          paymentStatus: PaymentStatus.PENDING,
          fee,
          primaryConcern: data.primaryConcern,
          healthNotes: data.healthNotes,
          meetingLink: null,
          location: null,
        },
        include: {
          dietitian: true,
          customer: {
            select: { id: true, name: true, email: true },
          },
        },
      });

      return {
        consultation,
        dietitianName: dietitian.fullName,
        requiresRazorpay: true,
        paymentMethod: "RAZORPAY" as const,
        fee,
      };
    });
  });

  if (!txOutcome.requiresRazorpay) {
    return {
      consultation: txOutcome.consultation,
      paymentMethod: txOutcome.paymentMethod,
      razorpay: null,
    };
  }

  // Create real Razorpay order outside the DB transaction so network latency never holds locks.
  // If order creation fails, release the PENDING slot immediately.
  try {
    const keyId = process.env.RAZORPAY_KEY_ID || "";
    const keySecret = process.env.RAZORPAY_KEY_SECRET || "";
    const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
    const amountPaise = Math.round(txOutcome.fee * 100);
    const rzpOrder = await razorpay.orders.create({
      amount: amountPaise,
      currency: "INR",
      receipt: `consult_${txOutcome.consultation.id.slice(0, 24)}`,
      notes: {
        purpose: "CONSULTATION",
        consultationId: txOutcome.consultation.id,
        userId: data.customerId,
      },
    });

    await prisma.consultation.update({
      where: { id: txOutcome.consultation.id },
      data: { razorpayOrderId: rzpOrder.id },
    });

    return {
      consultation: txOutcome.consultation,
      paymentMethod: "RAZORPAY" as const,
      razorpay: {
        orderId: rzpOrder.id,
        amount: rzpOrder.amount,
        currency: rzpOrder.currency || "INR",
        keyId: process.env.RAZORPAY_KEY_ID || rzpOrder.keyId || "",
      },
    };
  } catch (err: any) {
    await prisma.consultation
      .updateMany({
        where: {
          id: txOutcome.consultation.id,
          status: ConsultationStatus.PENDING,
          paymentStatus: PaymentStatus.PENDING,
        },
        data: {
          status: ConsultationStatus.CANCELLED,
          paymentStatus: PaymentStatus.FAILED,
          cancelledAt: new Date(),
          cancelledReason: "Failed to initialize Razorpay payment order",
        },
      })
      .catch(() => {});
    throw new Error(err?.message || "Failed to initialize payment gateway for consultation.");
  }
}

export async function verifyConsultationPayment(params: {
  consultationId: string;
  customerId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}) {
  const {
    consultationId,
    customerId,
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
  } = params;

  if (!consultationId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    throw new Error("Missing required Razorpay verification parameters.");
  }

  const consultation = await withDbRetry(() =>
    prisma.consultation.findUnique({
      where: { id: consultationId },
      include: {
        dietitian: true,
        customer: {
          select: { id: true, name: true, email: true },
        },
      },
    })
  );

  if (!consultation) {
    throw new Error("Consultation not found.");
  }

  if (consultation.customerId !== customerId) {
    throw new Error("Forbidden: You do not own this consultation.");
  }

  if (consultation.razorpayOrderId !== razorpayOrderId) {
    throw new Error("Forbidden: Payment order does not match this consultation.");
  }

  // Idempotent return if already confirmed & paid
  if (
    consultation.status === ConsultationStatus.CONFIRMED &&
    consultation.paymentStatus === PaymentStatus.PAID
  ) {
    return { consultation, alreadyVerified: true };
  }

  if (consultation.status !== ConsultationStatus.PENDING) {
    throw new Error(`Consultation is ${consultation.status} and cannot be verified.`);
  }

  // 1. Cryptographic HMAC-SHA256 signature verification
  const isValidSignature = verifyRazorpaySignature(
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature
  );

  if (!isValidSignature) {
    await prisma.consultation.updateMany({
      where: {
        id: consultationId,
        customerId,
        status: ConsultationStatus.PENDING,
        paymentStatus: { not: PaymentStatus.PAID },
      },
      data: {
        status: ConsultationStatus.CANCELLED,
        paymentStatus: PaymentStatus.FAILED,
        cancelledAt: new Date(),
        cancelledReason: "Invalid payment signature verification",
      },
    });
    throw new Error("Invalid payment signature verification.");
  }

  // 2. Fetch authoritative Razorpay order to confirm notes.consultationId and amount === fee * 100
  const { configured, keyId, keySecret } = isLiveRazorpayConfigured();
  if (!configured) {
    throw new Error("Payment verification gateway is not configured on this server.");
  }

  const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
  const rzpRes = await fetch(
    `https://api.razorpay.com/v1/orders/${encodeURIComponent(razorpayOrderId)}`,
    {
      headers: { Authorization: `Basic ${authHeader}` },
      signal: AbortSignal.timeout(10000),
    }
  );

  if (!rzpRes.ok) {
    throw new Error("Unable to fetch Razorpay order details for verification.");
  }

  const rzpOrder = await rzpRes.json();

  if (rzpOrder?.notes?.consultationId !== consultation.id) {
    throw new Error("Forbidden: Razorpay order does not belong to this consultation.");
  }

  if (rzpOrder?.notes?.userId && rzpOrder.notes.userId !== customerId) {
    throw new Error("Forbidden: Razorpay order belongs to another user.");
  }

  if (rzpOrder?.notes?.purpose && rzpOrder.notes.purpose !== "CONSULTATION") {
    throw new Error("Invalid Razorpay order purpose for consultation.");
  }

  const expectedAmountPaise = Math.round(consultation.fee * 100);
  if (Number(rzpOrder?.amount) !== expectedAmountPaise) {
    throw new Error("Payment amount mismatch for this consultation.");
  }

  if (rzpOrder?.currency && rzpOrder.currency !== "INR") {
    throw new Error("Unsupported payment currency for consultation.");
  }

  if (
    rzpOrder?.status !== "paid" &&
    Number(rzpOrder?.amount_paid || 0) < expectedAmountPaise
  ) {
    throw new Error("Payment has not been captured by Razorpay yet.");
  }

  // 3. Atomic transition PENDING -> CONFIRMED + PAID
  const meetingDetails = buildMeetingDetails(consultation.consultationType);

  const txResult = await withDbRetry(() =>
    prisma.$transaction(async (tx) => {
      const claim = await tx.consultation.updateMany({
        where: {
          id: consultationId,
          customerId,
          status: ConsultationStatus.PENDING,
          paymentStatus: PaymentStatus.PENDING,
        },
        data: {
          razorpayOrderId,
          razorpayPaymentId,
          status: ConsultationStatus.CONFIRMED,
          paymentStatus: PaymentStatus.PAID,
          meetingLink: consultation.meetingLink || meetingDetails.meetingLink,
          location: consultation.location || meetingDetails.location,
        },
      });

      if (claim.count === 0) {
        const fresh = await tx.consultation.findUnique({
          where: { id: consultationId },
          include: {
            dietitian: true,
            customer: {
              select: { id: true, name: true, email: true },
            },
          },
        });
        return { consultation: fresh, alreadyVerified: true, claimed: false };
      }

      const existingMsg = await tx.consultationMessage.findFirst({
        where: { consultationId },
        select: { id: true },
      });

      if (!existingMsg) {
        await tx.consultationMessage.create({
          data: {
            consultationId,
            senderId: customerId,
            content: `Hello ${consultation.dietitian.fullName}, I have booked a ${consultation.consultationType.toLowerCase()} consultation for ${consultation.timeSlot}. Primary goal/concern: ${consultation.primaryConcern}`,
          },
        });
      }

      const updated = await tx.consultation.findUnique({
        where: { id: consultationId },
        include: {
          dietitian: true,
          customer: {
            select: { id: true, name: true, email: true },
          },
        },
      });

      return { consultation: updated, alreadyVerified: false, claimed: true };
    })
  );

  if (
    !txResult.claimed &&
    !(
      txResult.consultation?.status === ConsultationStatus.CONFIRMED &&
      txResult.consultation?.paymentStatus === PaymentStatus.PAID
    )
  ) {
    throw new Error("Consultation state changed before payment could be confirmed.");
  }

  return {
    consultation: txResult.consultation,
    alreadyVerified: txResult.alreadyVerified,
  };
}

export async function markConsultationPaymentFailedOrCancelled(params: {
  consultationId: string;
  customerId: string;
  outcome: "FAILED" | "CANCELLED";
  reason?: string;
}) {
  const { consultationId, customerId, outcome, reason } = params;

  const consultation = await withDbRetry(() =>
    prisma.consultation.findUnique({
      where: { id: consultationId },
      include: {
        dietitian: true,
        customer: {
          select: { id: true, name: true, email: true },
        },
      },
    })
  );

  if (!consultation) {
    throw new Error("Consultation not found.");
  }

  if (consultation.customerId !== customerId) {
    throw new Error("Forbidden: You do not own this consultation.");
  }

  // Never downgrade an already PAID / CONFIRMED / COMPLETED consultation
  if (
    consultation.paymentStatus === PaymentStatus.PAID ||
    consultation.status === ConsultationStatus.CONFIRMED ||
    consultation.status === ConsultationStatus.COMPLETED
  ) {
    return { consultation, updated: false };
  }

  const defaultReason =
    outcome === "FAILED"
      ? "Payment failed during checkout"
      : "Payment cancelled by customer";

  await withDbRetry(() =>
    prisma.consultation.updateMany({
      where: {
        id: consultationId,
        customerId,
        status: ConsultationStatus.PENDING,
        paymentStatus: { not: PaymentStatus.PAID },
      },
      data: {
        status: ConsultationStatus.CANCELLED,
        paymentStatus: PaymentStatus.FAILED,
        cancelledAt: new Date(),
        cancelledReason: reason || defaultReason,
      },
    })
  );

  const updated = await withDbRetry(() =>
    prisma.consultation.findUnique({
      where: { id: consultationId },
      include: {
        dietitian: true,
        customer: {
          select: { id: true, name: true, email: true },
        },
      },
    })
  );

  return { consultation: updated, updated: true };
}

export async function getCustomerConsultations(customerId: string) {
  return await withDbRetry(() =>
    prisma.consultation.findMany({
      where: { customerId },
      include: {
        dietitian: true,
        dietPlan: {
          include: {
            meals: true,
          },
        },
        messages: {
          take: 1,
          orderBy: { createdAt: "desc" },
        },
      },
      orderBy: { scheduledDate: "desc" },
    })
  );
}

export async function getDietitianConsultations(dietitianUserId: string) {
  const profile = await withDbRetry(() =>
    prisma.dietitianProfile.findUnique({
      where: { userId: dietitianUserId },
    })
  );

  if (!profile) return [];

  return await withDbRetry(() =>
    prisma.consultation.findMany({
      where: { dietitianId: profile.id },
      include: {
        customer: {
          select: {
            id: true,
            name: true,
            email: true,
            avatar: true,
            phone: true,
            primaryNutritionGoal: true,
            weightKg: true,
            heightCm: true,
          },
        },
        dietPlan: {
          include: {
            meals: true,
          },
        },
        messages: {
          take: 1,
          orderBy: { createdAt: "desc" },
        },
      },
      orderBy: { scheduledDate: "desc" },
    })
  );
}

export async function getConsultationById(consultationId: string, userId: string, role?: string) {
  const consultation = await withDbRetry(() =>
    prisma.consultation.findUnique({
      where: { id: consultationId },
      include: {
        dietitian: {
          include: {
            user: { select: { id: true, email: true, name: true } },
          },
        },
        customer: {
          select: {
            id: true,
            name: true,
            email: true,
            avatar: true,
            phone: true,
            primaryNutritionGoal: true,
            weightKg: true,
            heightCm: true,
          },
        },
        dietPlan: {
          include: {
            meals: {
              orderBy: { displayOrder: "asc" },
            },
          },
        },
      },
    })
  );

  if (!consultation) return null;

  // Authorization check
  const isCustomer = consultation.customerId === userId;
  const isDietitian = consultation.dietitian.userId === userId;
  const isAdmin = role === "ADMIN" || role === "SUPER_ADMIN";

  if (!isCustomer && !isDietitian && !isAdmin) {
    throw new Error("Unauthorized: You do not have access to this consultation record.");
  }

  return consultation;
}

const ALLOWED_CONSULTATION_TRANSITIONS: Record<ConsultationStatus, ConsultationStatus[]> = {
  [ConsultationStatus.PENDING]: [
    ConsultationStatus.CONFIRMED,
    ConsultationStatus.COMPLETED,
    ConsultationStatus.CANCELLED,
    ConsultationStatus.REJECTED,
  ],
  [ConsultationStatus.CONFIRMED]: [
    ConsultationStatus.COMPLETED,
    ConsultationStatus.CANCELLED,
    ConsultationStatus.REJECTED,
  ],
  [ConsultationStatus.COMPLETED]: [],
  [ConsultationStatus.CANCELLED]: [],
  [ConsultationStatus.REJECTED]: [],
};

export async function updateConsultationStatus(
  consultationId: string,
  userId: string,
  role: string,
  status: ConsultationStatus,
  reason?: string
) {
  const consultation = await getConsultationById(consultationId, userId, role);
  if (!consultation) throw new Error("Consultation not found.");

  const isAdmin = role === "ADMIN" || role === "SUPER_ADMIN";
  const isAssignedDietitian = consultation.dietitian.userId === userId;

  if (!isAdmin && !isAssignedDietitian) {
    // Customer (or non-assigned dietitian acting as customer) can only cancel
    if (status !== ConsultationStatus.CANCELLED) {
      throw new Error("Forbidden: Customers can only cancel consultations.");
    }
  } else {
    if (status === ConsultationStatus.PENDING) {
      throw new Error("Forbidden: Cannot revert consultation to PENDING.");
    }
  }

  if (consultation.status === status) {
    return consultation;
  }

  const allowedNext = ALLOWED_CONSULTATION_TRANSITIONS[consultation.status] || [];
  if (!allowedNext.includes(status)) {
    throw new Error(
      `Invalid status transition from ${consultation.status} to ${status}.`
    );
  }

  if (
    (status === ConsultationStatus.CONFIRMED || status === ConsultationStatus.COMPLETED) &&
    consultation.fee > 0 &&
    consultation.paymentStatus !== PaymentStatus.PAID
  ) {
    throw new Error(
      "Forbidden: Paid consultation cannot be confirmed or completed before payment is verified."
    );
  }

  const updateData: Prisma.ConsultationUpdateInput = { status };
  if (status === ConsultationStatus.CANCELLED || status === ConsultationStatus.REJECTED) {
    updateData.cancelledAt = new Date();
    updateData.cancelledReason =
      reason || (status === ConsultationStatus.REJECTED ? "Rejected by dietitian" : "Cancelled by user");
    if (consultation.paymentStatus === PaymentStatus.PENDING) {
      updateData.paymentStatus = PaymentStatus.FAILED;
    }
  } else if (status === ConsultationStatus.COMPLETED) {
    updateData.completedAt = new Date();
  }

  return await withDbRetry(() =>
    prisma.consultation.update({
      where: { id: consultationId },
      data: updateData,
    })
  );
}

// ----------------------------------------------------
// Private Messaging
// ----------------------------------------------------

export async function getConsultationMessages(consultationId: string, userId: string, role?: string) {
  // Enforce server authorization
  await getConsultationById(consultationId, userId, role);

  return await withDbRetry(() =>
    prisma.consultationMessage.findMany({
      where: { consultationId },
      include: {
        sender: {
          select: { id: true, name: true, role: true, avatar: true },
        },
      },
      orderBy: { createdAt: "asc" },
    })
  );
}

export async function sendConsultationMessage(data: {
  consultationId: string;
  senderId: string;
  senderRole?: string;
  content: string;
  imageUrl?: string;
}) {
  // Enforce authorization
  await getConsultationById(data.consultationId, data.senderId, data.senderRole);

  return await withDbRetry(() =>
    prisma.consultationMessage.create({
      data: {
        consultationId: data.consultationId,
        senderId: data.senderId,
        content: data.content,
        imageUrl: data.imageUrl,
        isRead: false,
      },
      include: {
        sender: {
          select: { id: true, name: true, role: true, avatar: true },
        },
      },
    })
  );
}

// ----------------------------------------------------
// Diet Plan Management
// ----------------------------------------------------

export async function saveDietPlan(data: {
  dietitianUserId: string;
  userRole?: string;
  consultationId?: string;
  customerId: string;
  title: string;
  dailyCalorieTarget: number;
  proteinTargetGrams: number;
  carbsTargetGrams: number;
  fatsTargetGrams: number;
  notes?: string;
  foodsToLimit?: string;
  weeklyReviewNotes?: string;
  meals: Array<{
    mealType: MealType;
    foodName: string;
    foodItemId?: string;
    productId?: string;
    servingSize: string;
    quantity: number;
    unit: string;
    calories: number;
    protein: number;
    carbohydrates: number;
    fat: number;
    dietitianTip?: string;
  }>;
}) {
  const isAdmin = data.userRole === "ADMIN" || data.userRole === "SUPER_ADMIN";

  const profile = await withDbRetry(() =>
    prisma.dietitianProfile.findUnique({
      where: { userId: data.dietitianUserId },
    })
  );

  let targetDietitianId = profile?.id;

  if (!isAdmin) {
    if (!profile) {
      throw new Error("Forbidden: Dietitian profile required to author diet plans.");
    }
    if (!profile.isVerified || profile.verificationStatus !== DietitianVerificationStatus.APPROVED) {
      throw new Error(
        "Forbidden: Your dietitian profile must be verified and approved before authoring diet plans."
      );
    }

    const consultationWhere: Prisma.ConsultationWhereInput = data.consultationId
      ? {
          id: data.consultationId,
          dietitianId: profile.id,
          customerId: data.customerId,
          status: { notIn: [ConsultationStatus.CANCELLED, ConsultationStatus.REJECTED] },
        }
      : {
          dietitianId: profile.id,
          customerId: data.customerId,
          status: { notIn: [ConsultationStatus.CANCELLED, ConsultationStatus.REJECTED] },
        };

    const validConsultation = await withDbRetry(() =>
      prisma.consultation.findFirst({
        where: consultationWhere,
        select: { id: true },
      })
    );

    if (!validConsultation) {
      throw new Error(
        "Forbidden: You can only author diet plans for customers with an active or completed consultation with you."
      );
    }
  } else if (!targetDietitianId && data.consultationId) {
    const consultation = await withDbRetry(() =>
      prisma.consultation.findUnique({
        where: { id: data.consultationId },
        select: { dietitianId: true },
      })
    );
    targetDietitianId = consultation?.dietitianId;
  }

  if (!targetDietitianId) {
    throw new Error("Dietitian profile required to author diet plans.");
  }

  return await withDbRetry(async () => {
    return await prisma.$transaction(async (tx) => {
      // Archive any previous active plan for this customer if creating new
      await tx.dietPlan.updateMany({
        where: { customerId: data.customerId, status: DietPlanStatus.ACTIVE },
        data: { status: DietPlanStatus.COMPLETED },
      });

      const plan = await tx.dietPlan.create({
        data: {
          consultationId: data.consultationId,
          customerId: data.customerId,
          dietitianId: targetDietitianId!,
          title: data.title,
          status: DietPlanStatus.ACTIVE,
          dailyCalorieTarget: data.dailyCalorieTarget,
          proteinTargetGrams: data.proteinTargetGrams,
          carbsTargetGrams: data.carbsTargetGrams,
          fatsTargetGrams: data.fatsTargetGrams,
          notes: data.notes,
          foodsToLimit: data.foodsToLimit,
          weeklyReviewNotes: data.weeklyReviewNotes,
          meals: {
            create: data.meals.map((m, idx) => ({
              mealType: m.mealType,
              foodName: m.foodName,
              foodItemId: m.foodItemId,
              productId: m.productId,
              servingSize: m.servingSize,
              quantity: m.quantity,
              unit: m.unit,
              calories: m.calories,
              protein: m.protein,
              carbohydrates: m.carbohydrates,
              fat: m.fat,
              dietitianTip: m.dietitianTip,
              displayOrder: idx,
            })),
          },
        },
        include: {
          meals: true,
          dietitian: true,
        },
      });

      return plan;
    });
  });
}

export async function getActiveDietPlanForCustomer(customerId: string) {
  return await withDbRetry(() =>
    prisma.dietPlan.findFirst({
      where: { customerId, status: DietPlanStatus.ACTIVE },
      include: {
        dietitian: true,
        meals: {
          orderBy: { displayOrder: "asc" },
        },
      },
      orderBy: { createdAt: "desc" },
    })
  );
}

export async function getAllDietPlansForCustomer(customerId: string) {
  return await withDbRetry(() =>
    prisma.dietPlan.findMany({
      where: { customerId },
      include: {
        dietitian: true,
        meals: {
          orderBy: { displayOrder: "asc" },
        },
      },
      orderBy: { createdAt: "desc" },
    })
  );
}

// ----------------------------------------------------
// Nutrition Tracker Integration
// ----------------------------------------------------

export async function logDietPlanMealToTracker(mealId: string, customerId: string) {
  const meal = await withDbRetry(() =>
    prisma.dietPlanMeal.findUnique({
      where: { id: mealId },
      include: {
        dietPlan: true,
      },
    })
  );

  if (!meal) throw new Error("Diet plan meal not found.");
  if (meal.dietPlan.customerId !== customerId) {
    throw new Error("Unauthorized to log meal from this diet plan.");
  }

  const now = new Date();
  const dateKey = now.toISOString().split("T")[0];

  return await withDbRetry(() =>
    prisma.foodLog.create({
      data: {
        userId: customerId,
        foodItemId: meal.foodItemId,
        productId: meal.productId,
        foodNameSnapshot: meal.foodName,
        mealType: meal.mealType,
        quantity: meal.quantity,
        unit: meal.unit,
        servingUnitSnapshot: meal.servingSize,
        calories: meal.calories,
        protein: meal.protein,
        carbohydrates: meal.carbohydrates,
        fat: meal.fat,
        loggedAt: now,
        dateKey,
      },
    })
  );
}

// ----------------------------------------------------
// Admin Operations
// ----------------------------------------------------

export async function adminGetAllDietitians() {
  return await withDbRetry(() =>
    prisma.dietitianProfile.findMany({
      include: {
        user: {
          select: { email: true, createdAt: true },
        },
        _count: {
          select: {
            consultations: true,
            dietPlans: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    })
  );
}

export async function adminVerifyDietitian(id: string, status: DietitianVerificationStatus) {
  const isVerified = status === DietitianVerificationStatus.APPROVED;
  return await withDbRetry(() =>
    prisma.dietitianProfile.update({
      where: { id },
      data: {
        verificationStatus: status,
        isVerified,
        verifiedAt: isVerified ? new Date() : null,
      },
    })
  );
}
