"use client";

import React, { useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { NutriFlexsLogo } from "@/components/ui/logo";
import { Button } from "@/components/ui/button";
import { PublicHeader } from "@/components/customer/public-header";
import {
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  ShieldAlert,
  CheckCircle2,
  ShieldCheck,
  KeyRound,
  Sparkles,
  Check,
} from "lucide-react";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token")?.trim() || "";

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!token) {
      setErrorMessage("Your password reset link is missing or invalid. Please request a new reset link.");
      return;
    }

    if (newPassword.length < 6) {
      setErrorMessage("Password must be at least 6 characters long.");
      return;
    }

    if (newPassword.length > 128) {
      setErrorMessage("Password must be 128 characters or fewer.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage("Passwords do not match. Please verify both fields.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          newPassword,
          confirmPassword,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setSuccessMessage(
          data.message || "Your password has been successfully reset. You may now sign in with your new password."
        );
        setNewPassword("");
        setConfirmPassword("");
      } else {
        setErrorMessage(data.error || "Unable to reset password. Your link may have expired.");
      }
    } catch {
      setErrorMessage("Network error. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-5xl mx-auto">
      <div className="mb-4">
        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-nutri-secondary hover:text-nutri-green transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
        </Link>
      </div>

      <div className="bg-white rounded-3xl border border-nutri-border shadow-float overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[560px]">
        {/* LEFT COLUMN: Editorial Brand Panel */}
        <div className="lg:col-span-5 bg-gradient-to-br from-nutri-green/10 via-nutri-bg to-nutri-green-soft p-6 sm:p-8 lg:p-10 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-nutri-border-light relative overflow-hidden">
          <div className="absolute -top-16 -left-16 w-48 h-48 rounded-full bg-nutri-green/10 blur-2xl pointer-events-none" />
          <div className="absolute -bottom-16 -right-16 w-48 h-48 rounded-full bg-nutri-green-fresh/10 blur-2xl pointer-events-none" />

          <div className="relative z-10 space-y-4">
            <div className="flex items-center justify-between">
              <NutriFlexsLogo size="md" showTagline={true} />
              <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-nutri-green bg-nutri-green-light px-2.5 py-1 rounded-full border border-nutri-green/20">
                <Sparkles className="w-3 h-3 fill-nutri-green" /> SECURITY
              </span>
            </div>

            <div className="space-y-2 pt-2">
              <h2 className="text-2xl sm:text-3xl font-extrabold font-heading text-nutri-charcoal tracking-tight leading-tight">
                Create a New Password
              </h2>
              <p className="text-xs sm:text-sm text-nutri-muted leading-relaxed">
                Choose a strong password at least 6 characters long to protect your NutriFlexs orders, wallet, and nutrition logs.
              </p>
            </div>
          </div>

          <div className="relative z-10 my-4 lg:my-6 space-y-3">
            <div className="p-3.5 rounded-2xl bg-white/80 backdrop-blur-xs border border-white/80 shadow-2xs flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-nutri-green-light text-nutri-green flex items-center justify-center shrink-0">
                <KeyRound className="w-4 h-4 stroke-[2.5]" />
              </div>
              <div className="min-w-0">
                <h4 className="font-bold text-xs text-nutri-charcoal">One-Time Verification</h4>
                <p className="text-[11px] text-nutri-secondary leading-tight mt-0.5">
                  This token is invalidated immediately after use.
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-white/80 backdrop-blur-xs border border-white/80 shadow-2xs flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-nutri-green-light text-nutri-green flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4 stroke-[2.5]" />
              </div>
              <div className="min-w-0">
                <h4 className="font-bold text-xs text-nutri-charcoal">Instant Sign-In Ready</h4>
                <p className="text-[11px] text-nutri-secondary leading-tight mt-0.5">
                  Sign in right away on web and mobile with your new credentials.
                </p>
              </div>
            </div>
          </div>

          <div className="hidden sm:flex relative z-10 pt-3 border-t border-nutri-border/60 items-center justify-between text-[11px] font-semibold text-nutri-secondary">
            <span className="flex items-center gap-1">
              <Check className="w-3.5 h-3.5 text-nutri-green" /> Min 6 Chars
            </span>
            <span className="flex items-center gap-1">
              <Check className="w-3.5 h-3.5 text-nutri-green" /> Single-Use Token
            </span>
            <span className="flex items-center gap-1">
              <Check className="w-3.5 h-3.5 text-nutri-green" /> Encrypted
            </span>
          </div>
        </div>

        {/* RIGHT COLUMN: Reset Password Form */}
        <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10 flex flex-col justify-center bg-white">
          <div className="max-w-md w-full mx-auto space-y-5">
            <div className="space-y-1.5">
              <h1 className="text-2xl sm:text-3xl font-bold font-heading text-nutri-charcoal tracking-tight">
                Reset Password
              </h1>
              <p className="text-xs sm:text-sm text-nutri-secondary leading-relaxed">
                Enter and confirm your new password below.
              </p>
            </div>

            {!token && !successMessage ? (
              <div className="space-y-4 animate-fade-in">
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-3 text-xs text-amber-900">
                  <ShieldAlert className="w-5 h-5 text-amber-600 mt-0.5 shrink-0" />
                  <div className="space-y-1">
                    <p className="font-bold text-sm text-amber-950">Invalid or Missing Reset Link</p>
                    <p className="leading-relaxed">
                      This password reset link is missing a valid token. Please request a fresh password reset email.
                    </p>
                  </div>
                </div>

                <Link href="/forgot-password" className="block">
                  <Button
                    type="button"
                    size="lg"
                    className="h-12 w-full bg-nutri-green text-white hover:bg-nutri-green-dark font-extrabold text-sm rounded-full cursor-pointer shadow-md shadow-nutri-green/20 flex items-center justify-center gap-2"
                  >
                    REQUEST NEW RESET LINK <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                  </Button>
                </Link>
              </div>
            ) : successMessage ? (
              <div className="space-y-4 animate-fade-in">
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-start gap-3 text-xs text-emerald-900">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 mt-0.5 shrink-0" />
                  <div className="space-y-1">
                    <p className="font-bold text-sm text-emerald-950">Password Updated</p>
                    <p className="leading-relaxed">{successMessage}</p>
                  </div>
                </div>

                <Link href="/login" className="block">
                  <Button
                    type="button"
                    size="lg"
                    className="h-12 w-full bg-nutri-green text-white hover:bg-nutri-green-dark font-extrabold text-sm rounded-full cursor-pointer shadow-md shadow-nutri-green/20 flex items-center justify-center gap-2"
                  >
                    SIGN IN WITH NEW PASSWORD <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                  </Button>
                </Link>
              </div>
            ) : (
              <>
                {errorMessage && (
                  <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-2xl space-y-2 text-xs text-rose-800 animate-fade-in">
                    <div className="flex items-start gap-2.5">
                      <ShieldAlert className="w-4 h-4 text-rose-600 mt-0.5 shrink-0" />
                      <span className="font-semibold leading-snug">{errorMessage}</span>
                    </div>
                    <div>
                      <Link
                        href="/forgot-password"
                        className="font-bold text-rose-900 underline hover:text-rose-700"
                      >
                        Request a new reset link →
                      </Link>
                    </div>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label htmlFor="reset-new-password" className="block text-xs font-bold text-nutri-charcoal mb-1">
                      New Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-nutri-secondary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="reset-new-password"
                        type={showNewPassword ? "text" : "password"}
                        required
                        minLength={6}
                        maxLength={128}
                        autoComplete="new-password"
                        placeholder="At least 6 characters"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="h-11 sm:h-12 w-full text-xs sm:text-sm pl-10 pr-10 bg-nutri-bg/40 rounded-xl border border-nutri-border focus:outline-none focus:border-nutri-green focus:bg-white focus:ring-2 focus:ring-nutri-green/15 text-nutri-charcoal font-medium transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword(!showNewPassword)}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 text-nutri-secondary hover:text-nutri-charcoal transition-colors cursor-pointer"
                        title={showNewPassword ? "Hide password" : "Show password"}
                        aria-label={showNewPassword ? "Hide password" : "Show password"}
                      >
                        {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="reset-confirm-password" className="block text-xs font-bold text-nutri-charcoal mb-1">
                      Confirm New Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-nutri-secondary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="reset-confirm-password"
                        type={showConfirmPassword ? "text" : "password"}
                        required
                        minLength={6}
                        maxLength={128}
                        autoComplete="new-password"
                        placeholder="Re-enter your new password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="h-11 sm:h-12 w-full text-xs sm:text-sm pl-10 pr-10 bg-nutri-bg/40 rounded-xl border border-nutri-border focus:outline-none focus:border-nutri-green focus:bg-white focus:ring-2 focus:ring-nutri-green/15 text-nutri-charcoal font-medium transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 text-nutri-secondary hover:text-nutri-charcoal transition-colors cursor-pointer"
                        title={showConfirmPassword ? "Hide password" : "Show password"}
                        aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                      >
                        {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <Button
                    type="submit"
                    isLoading={loading}
                    size="lg"
                    className="h-12 w-full bg-nutri-green text-white hover:bg-nutri-green-dark font-extrabold text-sm rounded-full cursor-pointer shadow-md shadow-nutri-green/20 transition-all active:scale-[0.99] flex items-center justify-center gap-2 mt-2"
                  >
                    RESET PASSWORD <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                  </Button>
                </form>
              </>
            )}

            <div className="pt-3 border-t border-nutri-border-light text-center">
              <p className="text-xs text-nutri-secondary">
                Back to{" "}
                <Link href="/login" className="font-bold text-nutri-green hover:underline cursor-pointer">
                  Sign in
                </Link>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="min-h-screen flex flex-col bg-nutri-bg selection:bg-nutri-green-light selection:text-nutri-green">
      <PublicHeader />
      <main className="flex-1 flex flex-col justify-center items-center px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        <Suspense
          fallback={
            <div className="text-xs font-bold text-nutri-green p-8 animate-pulse">
              Loading Password Reset...
            </div>
          }
        >
          <ResetPasswordForm />
        </Suspense>
      </main>
    </div>
  );
}
