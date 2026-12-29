import { NextResponse } from "next/server";
import { prisma, withDbRetry } from "@/lib/prisma";
import { Prisma, Role } from "@prisma/client";
import { hashPassword } from "@/lib/password";
import { validateAndConsumeStaffCode } from "@/lib/staff-access-codes";
import { registerSchema } from "@/lib/validations/auth.schema";
import { checkDistributedRateLimit, checkRateLimit, getClientIp } from "@/lib/rate-limit";

export async function POST(request: Request) {
  const clientIp = getClientIp(request);

  // 1. Rate limiting: Max 20 registration attempts per IP per 15 minutes
  const rateLimit =
    typeof checkDistributedRateLimit === "function"
      ? await checkDistributedRateLimit({
          key: `register:${clientIp}`,
          maxRequests: 20,
          windowMs: 15 * 60 * 1000,
        })
      : checkRateLimit({
          key: `register:${clientIp}`,
          maxRequests: 20,
          windowMs: 15 * 60 * 1000,
        });

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: "Too many registration attempts. Please try again later.",
      },
      {
        status: 429,
        headers: {
          "Retry-After": Math.ceil(rateLimit.resetMs / 1000).toString(),
        },
      }
    );
  }

  try {
    const rawBody = await request.json();

    // 2. Strict Zod validation
    const parsed = registerSchema.safeParse(rawBody);
    if (!parsed.success) {
      const firstError = parsed.error.issues[0]?.message || "Invalid input data";
      return NextResponse.json({ success: false, error: firstError }, { status: 400 });
    }

    const {
      name,
      email,
      phone,
      password,
      portal,
      inviteCode,
      accessCode,
      outletId,
      referralCode,
    } = parsed.data;

    const normalizedEmail = email.toLowerCase().trim();

    // 3. Prevent duplicate email registration with connection retry
    const existingUser = await withDbRetry(() =>
      prisma.user.findUnique({
        where: { email: normalizedEmail },
      })
    );

    if (existingUser) {
      return NextResponse.json(
        { success: false, error: "An account with this email already exists" },
        { status: 400 }
      );
    }

    // 4. Normalize portal selection
    const normalizedPortal = (portal || "").toLowerCase().trim();
    const providedCode = (accessCode || inviteCode || "").trim();

    // 5. Staff Role Security & Registration Handling
    const hashedPassword = hashPassword(password);

    // KITCHEN STAFF REGISTRATION (Requires valid KITCHEN staff access code)
    if (normalizedPortal === "kitchen") {
      if (!providedCode) {
        return NextResponse.json(
          {
            success: false,
            error: "Kitchen Staff Access Code is required for kitchen registration.",
          },
          { status: 403 }
        );
      }

      // 1. Validate that assigned outletId is provided
      if (!outletId || !outletId.trim()) {
        return NextResponse.json(
          {
            success: false,
            error: "Assigned kitchen outlet is required for kitchen staff registration.",
          },
          { status: 400 }
        );
      }

      // 2. Validate that the selected outlet exists and is active
      const foundOutlet = await prisma.outlet.findFirst({
        where: {
          id: outletId.trim(),
          isActive: true,
        },
      });

      if (!foundOutlet) {
        return NextResponse.json(
          {
            success: false,
            error: "Selected kitchen outlet is invalid or inactive. Please choose an active outlet.",
          },
          { status: 400 }
        );
      }

      // 3. Atomically validate/consume access code and create kitchen staff user
      const newUser = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        const validation = await validateAndConsumeStaffCode({
          code: providedCode,
          requiredRole: Role.KITCHEN,
          requestedOutletId: outletId.trim(),
          tx,
        });

        if (!validation.valid) {
          throw new Error(validation.error || "Invalid or unauthorized kitchen access code.");
        }

        const assignedOutletId = validation.outletId || foundOutlet.id;
        const assignedOutlet =
          assignedOutletId === foundOutlet.id
            ? foundOutlet
            : await tx.outlet.findFirst({
                where: { id: assignedOutletId, isActive: true },
              });

        if (!assignedOutlet) {
          throw new Error("Selected kitchen outlet is invalid or inactive.");
        }

        return await tx.user.create({
          data: {
            name: name.trim(),
            email: normalizedEmail,
            phone: phone ? phone.trim() : null,
            passwordHash: hashedPassword,
            role: Role.KITCHEN,
            selectedOutletId: assignedOutlet.id,
            selectedGymId: assignedOutlet.gymId,
            streakDays: 1,
            proteinGoalGrams: 120,
          },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            selectedOutletId: true,
            selectedGymId: true,
          },
        });
      });

      return NextResponse.json({
        success: true,
        user: newUser,
        portal: "kitchen",
      });
    }

    // TRAINER PARTNER REGISTRATION (Requires valid TRAINER staff access code)
    if (normalizedPortal === "trainer") {
      if (!providedCode) {
        return NextResponse.json(
          {
            success: false,
            error: "Trainer Partner Access Code is required for trainer registration.",
          },
          { status: 403 }
        );
      }

      // Generate unique referral code for trainer
      const rawHandle = (referralCode || name)
        .replace(/[^A-Za-z0-9]/g, "")
        .toUpperCase()
        .slice(0, 10);
      let candidateCode = rawHandle.startsWith("NUTRI")
        ? rawHandle
        : `NUTRI-${rawHandle || "PARTNER"}`;

      let existingTrainer = await prisma.trainer.findUnique({
        where: { referralCode: candidateCode },
      });
      if (existingTrainer) {
        candidateCode = `${candidateCode}-${Math.floor(100 + Math.random() * 900)}`;
      }

      const result = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        const validation = await validateAndConsumeStaffCode({
          code: providedCode,
          requiredRole: Role.TRAINER,
          tx,
        });

        if (!validation.valid) {
          throw new Error(validation.error || "Invalid or unauthorized trainer access code.");
        }

        const newUser = await tx.user.create({
          data: {
            name: name.trim(),
            email: normalizedEmail,
            phone: phone ? phone.trim() : null,
            passwordHash: hashedPassword,
            role: Role.TRAINER,
            streakDays: 1,
            proteinGoalGrams: 120,
          },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        });

        const newTrainer = await tx.trainer.create({
          data: {
            userId: newUser.id,
            referralCode: candidateCode,
            totalReferrals: 0,
            activeSubscribers: 0,
            rewardsEarned: 0,
          },
        });

        return { user: newUser, trainer: newTrainer };
      });

      return NextResponse.json({
        success: true,
        user: result.user,
        portal: "trainer",
        referralCode: result.trainer.referralCode,
      });
    }

    // SUPER ADMIN REGISTRATION
    if (normalizedPortal === "admin") {
      if (!providedCode) {
        return NextResponse.json(
          {
            success: false,
            error:
              "Administrator Invitation Key is required. Super Admin registration requires an authorized administrator invitation.",
          },
          { status: 403 }
        );
      }

      const result = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        const validation = await validateAndConsumeStaffCode({
          code: providedCode,
          requiredRole: Role.ADMIN,
          tx,
        });

        if (!validation.valid) {
          throw new Error(validation.error || "Invalid or unauthorized staff access code.");
        }

        const newUser = await tx.user.create({
          data: {
            name: name.trim(),
            email: normalizedEmail,
            phone: phone ? phone.trim() : null,
            passwordHash: hashedPassword,
            role: Role.ADMIN,
            streakDays: 1,
            proteinGoalGrams: 120,
          },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        });

        return newUser;
      });

      return NextResponse.json({
        success: true,
        user: result,
        portal: "admin",
      });
    }

    // DIETITIAN REGISTRATION (Registers as unverified DIETITIAN pending Admin approval)
    if (normalizedPortal === "dietitian") {
      if (!providedCode) return NextResponse.json({ success: false, error: "Dietitian invitation required" }, { status: 403 });
      const result = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        const invitation = await validateAndConsumeStaffCode({ code: providedCode, requiredRole: Role.DIETITIAN, tx });
        if (!invitation.valid) throw new Error("Invalid dietitian access code");
        const newUser = await tx.user.create({
          data: {
            name: name.trim(),
            email: normalizedEmail,
            phone: phone ? phone.trim() : null,
            passwordHash: hashedPassword,
            role: Role.DIETITIAN,
            streakDays: 1,
            proteinGoalGrams: 120,
          },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        });

        await tx.dietitianProfile.create({
          data: {
            userId: newUser.id,
            fullName: name.trim(),
            bio: "Registered clinical dietitian pending profile review and credential verification.",
            qualifications: "Clinical Nutrition Credentials Submitted",
            experienceYears: 1,
            consultationFee: 499,
            isVerified: false,
            verificationStatus: "PENDING",
            languages: ["English", "Hindi"],
            specializations: ["General Wellness", "Weight Management"],
          },
        });

        return newUser;
      });

      return NextResponse.json({
        success: true,
        user: result,
        portal: "dietitian",
        message: "Dietitian application submitted. Your profile will be reviewed and verified by an administrator before appearing publicly.",
      });
    }

    // CUSTOMER REGISTRATION (Public, strictly CUSTOMER role only)
    const defaultOutlet = await withDbRetry(() => prisma.outlet.findFirst());
    const cleanCustomerRefCode = referralCode ? referralCode.toUpperCase().trim() : null;

    const newUser = await withDbRetry(() =>
      prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        const createdUser = await tx.user.create({
          data: {
            name: name.trim(),
            email: normalizedEmail,
            phone: phone ? phone.trim() : null,
            passwordHash: hashedPassword,
            role: Role.CUSTOMER, // Strict: never allows privileged role in public registration
            selectedGymId: defaultOutlet?.gymId || null,
            selectedOutletId: defaultOutlet?.id || null,
            streakDays: 1,
            proteinGoalGrams: 120,
          },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            selectedOutletId: true,
          },
        });

        // Permanent referral attribution if customer registered with a valid trainer referral code
        if (cleanCustomerRefCode) {
          const trainer = await tx.trainer.findUnique({
            where: { referralCode: cleanCustomerRefCode },
          });
          if (trainer) {
            const existingAttribution = await tx.referral.findFirst({
              where: { customerId: createdUser.id },
            });
            if (!existingAttribution) {
              await tx.referral.create({
                data: {
                  trainerId: trainer.id,
                  customerId: createdUser.id,
                  codeUsed: trainer.referralCode,
                  discountApplied: 0,
                  status: "PENDING",
                },
              });
              await tx.trainer.update({
                where: { id: trainer.id },
                data: { totalReferrals: { increment: 1 } },
              });
            }
          }
        }

        return createdUser;
      })
    );

    return NextResponse.json({
      success: true,
      user: newUser,
      portal: "customer",
    });
  } catch (error: any) {
    // Diagnostic details securely logged on server only
    console.error("[Auth/Register] Server-side registration error:", error);

    // If an error came from access code validation during transaction, return 403
    if (
      error.message &&
      (error.message.includes("access code") ||
        error.message.includes("authorized") ||
        error.message.includes("outlet"))
    ) {
      return NextResponse.json({ success: false, error: error.message }, { status: 403 });
    }

    // Prisma unique constraint violation (P2002) - duplicate email
    if (error?.code === "P2002") {
      return NextResponse.json(
        { success: false, error: "An account with this email already exists" },
        { status: 400 }
      );
    }

    // Database connection failure or transient server error:
    // Never display raw Prisma errors, SQL details, hostnames or internal infrastructure information to customers.
    return NextResponse.json(
      {
        success: false,
        error: "We're temporarily unable to process your request. Please try again shortly.",
      },
      { status: 500 }
    );
  }
}
