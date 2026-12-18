"use client";

import React, { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { NutriFlexsLogo } from "@/components/ui/logo";
import { Button } from "@/components/ui/button";
import { PublicHeader } from "@/components/customer/public-header";
import {
  Mail,
  ArrowRight,
  ArrowLeft,
  ShieldAlert,
  CheckCircle2,
  KeyRound,
  ShieldCheck,
  Sparkles,
  Check,
} from "lucide-react";

function ForgotPasswordForm() {
  const searchParams = useSearchParams();
  const initialEmail = searchParams.get("email") || "";

  const [email, setEmail] = useState(initialEmail);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (initialEmail && !email) {
      setEmail(initialEmail);
    }
  }, [initialEmail, email]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const normalizedEmail = email.toLowerCase().trim();
    if (!normalizedEmail || !normalizedEmail.includes("@")) {
      setErrorMessage("Please enter a valid email address.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizedEmail }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setSuccessMessage(
          data.message ||
            "If an account is associated with this email address, password reset instructions have been sent."
        );
      } else {
        setErrorMessage(data.error || "Unable to process password reset request right now. Please try again.");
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
                <Sparkles className="w-3 h-3 fill-nutri-green" /> ACCOUNT RECOVERY
              </span>
            </div>

            <div className="space-y-2 pt-2">
              <h2 className="text-2xl sm:text-3xl font-extrabold font-heading text-nutri-charcoal tracking-tight leading-tight">
                Reset Your NutriFlexs Password
              </h2>
              <p className="text-xs sm:text-sm text-nutri-muted leading-relaxed">
                Enter your registered email address and we&apos;ll send you a secure, single-use link to set a new password.
              </p>
            </div>
          </div>

          <div className="relative z-10 my-4 lg:my-6 space-y-3">
            <div className="p-3.5 rounded-2xl bg-white/80 backdrop-blur-xs border border-white/80 shadow-2xs flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-nutri-green-light text-nutri-green flex items-center justify-center shrink-0">
                <KeyRound className="w-4 h-4 stroke-[2.5]" />
              </div>
              <div className="min-w-0">
                <h4 className="font-bold text-xs text-nutri-charcoal">Single-Use Secure Token</h4>
                <p className="text-[11px] text-nutri-secondary leading-tight mt-0.5">
                  Reset links expire automatically in 60 minutes.
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-white/80 backdrop-blur-xs border border-white/80 shadow-2xs flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-nutri-green-light text-nutri-green flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4 stroke-[2.5]" />
              </div>
              <div className="min-w-0">
                <h4 className="font-bold text-xs text-nutri-charcoal">Your Data Stays Safe</h4>
                <p className="text-[11px] text-nutri-secondary leading-tight mt-0.5">
                  Orders, wallet balance &amp; food diary remain intact.
                </p>
              </div>
            </div>
          </div>

          <div className="hidden sm:flex relative z-10 pt-3 border-t border-nutri-border/60 items-center justify-between text-[11px] font-semibold text-nutri-secondary">
            <span className="flex items-center gap-1">
              <Check className="w-3.5 h-3.5 text-nutri-green" /> 1-Hour Expiry
            </span>
            <span className="flex items-center gap-1">
              <Check className="w-3.5 h-3.5 text-nutri-green" /> Encrypted Link
            </span>
            <span className="flex items-center gap-1">
              <Check className="w-3.5 h-3.5 text-nutri-green" /> Instant Access
            </span>
          </div>
        </div>

        {/* RIGHT COLUMN: Forgot Password Form */}
        <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10 flex flex-col justify-center bg-white">
          <div className="max-w-md w-full mx-auto space-y-5">
            <div className="space-y-1.5">
              <h1 className="text-2xl sm:text-3xl font-bold font-heading text-nutri-charcoal tracking-tight">
                Forgot Password?
              </h1>
              <p className="text-xs sm:text-sm text-nutri-secondary leading-relaxed">
                No worries — enter the email tied to your NutriFlexs account and we&apos;ll send reset instructions.
              </p>
            </div>

            {errorMessage && (
              <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-2xl flex items-start gap-2.5 text-xs text-rose-800 animate-fade-in">
                <ShieldAlert className="w-4 h-4 text-rose-600 mt-0.5 shrink-0" />
                <span className="font-semibold leading-snug">{errorMessage}</span>
              </div>
            )}

            {successMessage ? (
              <div className="space-y-4 animate-fade-in">
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-start gap-3 text-xs text-emerald-900">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 mt-0.5 shrink-0" />
                  <div className="space-y-1">
                    <p className="font-bold text-sm text-emerald-950">Check Your Inbox</p>
                    <p className="leading-relaxed">{successMessage}</p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                  <Link href="/login" className="flex-1">
                    <Button
                      type="button"
                      size="lg"
                      className="h-11 w-full bg-nutri-green text-white hover:bg-nutri-green-dark font-extrabold text-xs sm:text-sm rounded-full cursor-pointer shadow-md shadow-nutri-green/20 flex items-center justify-center gap-2"
                    >
                      RETURN TO SIGN IN <ArrowRight className="w-4 h-4" />
                    </Button>
                  </Link>
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    onClick={() => {
                      setSuccessMessage(null);
                      setErrorMessage(null);
                    }}
                    className="h-11 rounded-full text-xs font-bold border-nutri-border text-nutri-charcoal hover:bg-nutri-bg cursor-pointer"
                  >
                    Try Another Email
                  </Button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label htmlFor="forgot-email" className="block text-xs font-bold text-nutri-charcoal mb-1">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-nutri-secondary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="forgot-email"
                      type="email"
                      required
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="h-11 sm:h-12 w-full text-xs sm:text-sm pl-10 pr-3.5 bg-nutri-bg/40 rounded-xl border border-nutri-border focus:outline-none focus:border-nutri-green focus:bg-white focus:ring-2 focus:ring-nutri-green/15 text-nutri-charcoal font-medium transition-all"
                    />
                  </div>
                </div>

                <Button
                  type="submit"
                  isLoading={loading}
                  size="lg"
                  className="h-12 w-full bg-nutri-green text-white hover:bg-nutri-green-dark font-extrabold text-sm rounded-full cursor-pointer shadow-md shadow-nutri-green/20 transition-all active:scale-[0.99] flex items-center justify-center gap-2 mt-2"
                >
                  SEND RESET LINK <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                </Button>
              </form>
            )}

            <div className="pt-3 border-t border-nutri-border-light text-center">
              <p className="text-xs text-nutri-secondary">
                Remembered your password?{" "}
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

export default function ForgotPasswordPage() {
  return (
    <div className="min-h-screen flex flex-col bg-nutri-bg selection:bg-nutri-green-light selection:text-nutri-green">
      <PublicHeader />
      <main className="flex-1 flex flex-col justify-center items-center px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        <Suspense
          fallback={
            <div className="text-xs font-bold text-nutri-green p-8 animate-pulse">
              Loading Password Recovery...
            </div>
          }
        >
          <ForgotPasswordForm />
        </Suspense>
      </main>
    </div>
  );
}
