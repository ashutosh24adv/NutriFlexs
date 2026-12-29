import { z } from "zod";

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Full name must be at least 2 characters").max(100),
  email: z.string().trim().email("Invalid email address").toLowerCase(),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  phone: z.string().trim().max(20).optional().nullable(),
  portal: z.string().trim().toLowerCase().optional().nullable(),
  inviteCode: z.string().trim().optional().nullable(),
  accessCode: z.string().trim().optional().nullable(),
  outletId: z.string().trim().optional().nullable(),
  referralCode: z.string().trim().optional().nullable(),
});

export type RegisterInput = z.infer<typeof registerSchema>;

export const createStaffAccessCodeSchema = z.object({
  role: z.enum(["KITCHEN", "TRAINER", "ADMIN", "DIETITIAN"], {
    errorMap: () => ({ message: "Role must be KITCHEN, TRAINER, DIETITIAN, or ADMIN" }),
  }),
  outletId: z.string().trim().optional().nullable(),
  expiresAt: z.string().datetime().optional().nullable(),
  maxUses: z.number().int().min(1, "Maximum uses must be at least 1").default(1),
  description: z.string().trim().max(200).optional().nullable(),
  customCode: z
    .string()
    .trim()
    .min(6, "Custom code must be at least 6 characters")
    .max(50)
    .optional()
    .nullable(),
});

export type CreateStaffAccessCodeInput = z.infer<typeof createStaffAccessCodeSchema>;

export const revokeStaffAccessCodeSchema = z.object({
  id: z.string().min(1, "Access code ID is required"),
  isActive: z.boolean().default(false),
});

export type RevokeStaffAccessCodeInput = z.infer<typeof revokeStaffAccessCodeSchema>;

export const kitchenLoginSchema = z.object({
  email: z.string().trim().min(1, "Email address or username is required").max(100),
  password: z.string().min(1, "Password is required").max(128),
  rememberMe: z.boolean().optional().default(false),
  portal: z.string().optional().default("kitchen"),
});

export type KitchenLoginInput = z.infer<typeof kitchenLoginSchema>;

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address").toLowerCase(),
});

export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(1, "Reset token is required"),
  newPassword: z.string().min(8, "Password must be at least 8 characters").max(128),
  confirmPassword: z.string().min(8, "Confirm password must be at least 8 characters").max(128),
}).refine((data) => data.newPassword === data.confirmPassword, {
  message: "Passwords do not match",
  path: ["confirmPassword"],
});

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
