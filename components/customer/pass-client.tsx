"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Sparkles,
  CheckCircle2,
  ArrowRight,
  RefreshCw,
  Zap,
  Camera,
  Percent,
  Calendar,
  AlertCircle,
  Check,
  X,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatPrice } from "@/lib/utils";
import { useSession } from "next-auth/react";
import { FormattedSubscriptionPlan } from "@/services/subscription.service";
import { loadRazorpayCheckoutScript } from "@/lib/razorpay-client";

interface PassClientProps {
  initialPlans: FormattedSubscriptionPlan[];
}

export function PassClient({ initialPlans }: PassClientProps) {
  const { data: session, status } = useSession();
  const [plans, setPlans] = useState<FormattedSubscriptionPlan[]>(initialPlans);
  const [activeSubscription, setActiveSubscription] = useState<any | null>(null);
  const [entitlements, setEntitlements] = useState<any | null>(null);
  const [loading, setLoading] = useState(initialPlans.length === 0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [billingPeriod, setBillingPeriod] = useState<"MONTHLY" | "ANNUAL">("MONTHLY");
  const [checkoutLoading, setCheckoutLoading] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);

  const loadSubscriptionsData = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/subscriptions", { cache: "no-store" });
      const data = await res.json();
      if (res.ok && data.success) {
        if (Array.isArray(data.plans)) setPlans(data.plans);
        setActiveSubscription(data.activeSubscription || null);
        setEntitlements(data.entitlements || null);
      } else {
        setLoadError(data.error || "Unable to load pass tiers right now.");
      }
    } catch {
      setLoadError("Network error loading NutriFlexs Pass tiers. Please retry.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRazorpayCheckoutScript();
  }, []);

  useEffect(() => {
    if (status === "loading") return;

    // Only fetch from /api/subscriptions on mount if SSR preload was empty OR user is authenticated (to load personal entitlements)
    if (initialPlans.length === 0) {
      loadSubscriptionsData(true);
    } else if (status === "authenticated") {
      loadSubscriptionsData(false);
    } else {
      setActiveSubscription(null);
      setEntitlements(null);
    }
  }, [status, initialPlans.length, loadSubscriptionsData]);

  const handleSubscribe = async (plan: FormattedSubscriptionPlan) => {
    if (!session?.user) {
      window.location.href = `/login?callbackUrl=/pass`;
      return;
    }

    setCheckoutLoading(plan.id);
    setStatusMessage(null);

    try {
      const sdkLoaded = await loadRazorpayCheckoutScript();
      if (!sdkLoaded || !(window as any).Razorpay) {
        throw new Error("Unable to load Razorpay Checkout. Please check your connection and try again.");
      }

      const res = await fetch("/api/subscriptions/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planId: plan.id,
          billingPeriod,
        }),
      });

      const orderData = await res.json();
      if (!res.ok || !orderData.success) {
        throw new Error(orderData.error || "Failed to initialize pass checkout");
      }

      if (!orderData.keyId || !orderData.razorpayOrderId) {
        throw new Error("Razorpay checkout configuration is missing from server response");
      }

      await new Promise<void>((resolve, reject) => {
        const rzp = new (window as any).Razorpay({
          key: orderData.keyId,
          order_id: orderData.razorpayOrderId,
          amount: Math.round(Number(orderData.amount) * 100),
          currency: orderData.currency || "INR",
          name: "NutriFlexs Pass",
          description: `${plan.name} (${billingPeriod})`,
          prefill: {
            name: session.user?.name || "",
            email: session.user?.email || "",
          },
          theme: { color: "#1D4D3E" },
          handler: async (response: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            try {
              const verifyRes = await fetch("/api/subscriptions/verify", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  razorpayOrderId: response.razorpay_order_id,
                  razorpayPaymentId: response.razorpay_payment_id,
                  razorpaySignature: response.razorpay_signature,
                }),
              });

              const verifyData = await verifyRes.json();
              if (!verifyRes.ok || !verifyData.success) {
                reject(new Error(verifyData.error || "Subscription payment verification failed"));
                return;
              }
              resolve();
            } catch (verifyErr) {
              reject(verifyErr);
            }
          },
          modal: {
            ondismiss: () => reject(new Error("Payment cancelled")),
          },
        });

        rzp.on("payment.failed", (failureResp: any) => {
          reject(
            new Error(
              failureResp?.error?.description || "Subscription payment failed. Please try again."
            )
          );
        });

        rzp.open();
      });

      setStatusMessage({
        type: "success",
        text: `Congratulations! Your ${plan.name} is now active. All entitlements are unlocked!`,
      });

      await loadSubscriptionsData(false);
    } catch (err: any) {
      console.error("Subscription error:", err);
      setStatusMessage({
        type: "error",
        text: err.message || "Failed to complete subscription. Please try again.",
      });
    } finally {
      setCheckoutLoading(null);
    }
  };

  const handleCancelSubscription = async () => {
    setCancelling(true);
    try {
      const res = await fetch("/api/subscriptions/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "User cancelled from pass dashboard" }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setStatusMessage({
          type: "success",
          text: "Auto-renewal has been cancelled. Your pass benefits remain active until your billing period ends.",
        });
        setShowCancelModal(false);
        await loadSubscriptionsData(false);
      } else {
        throw new Error(data.error || "Failed to cancel renewal");
      }
    } catch (err: any) {
      setStatusMessage({
        type: "error",
        text: err.message || "Failed to cancel subscription",
      });
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-8 max-w-6xl mx-auto pb-16 px-4 sm:px-6">
      {/* Header Banner */}
      <div className="text-center max-w-2xl mx-auto pt-2">
        <Badge
          variant="gold"
          className="bg-nutri-green-light text-nutri-green border-nutri-green-soft font-bold text-xs uppercase px-3.5 py-1 mb-3 inline-flex items-center"
        >
          <Sparkles className="w-3.5 h-3.5 mr-1.5 fill-nutri-green shrink-0" />
          NUTRIFLEXS PASS · UNIFIED MEMBERSHIP
        </Badge>
        <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold font-heading text-nutri-charcoal tracking-tight">
          Fuel Smarter. Track Better.
        </h1>
        <p className="text-sm sm:text-base text-nutri-secondary mt-3 leading-relaxed">
          Choose the pass tailored to your lifestyle. Order high-protein meals outside your gym, unlock intelligent
          AI photo meal scanning, or get all benefits with All Access.
        </p>

        {/* Billing Period Toggle (Monthly vs Annual) */}
        <div className="mt-6 inline-flex items-center p-1 rounded-full bg-nutri-sage border border-nutri-border">
          <button
            type="button"
            onClick={() => setBillingPeriod("MONTHLY")}
            className={`px-5 py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
              billingPeriod === "MONTHLY"
                ? "bg-white text-nutri-charcoal shadow-xs"
                : "text-nutri-secondary hover:text-nutri-charcoal"
            }`}
          >
            Monthly Billing
          </button>
          <button
            type="button"
            onClick={() => setBillingPeriod("ANNUAL")}
            className={`px-5 py-2 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
              billingPeriod === "ANNUAL"
                ? "bg-nutri-green text-white shadow-xs"
                : "text-nutri-secondary hover:text-nutri-charcoal"
            }`}
          >
            <span>Annual Billing</span>
            <span className="bg-amber-400 text-amber-950 text-[10px] font-extrabold px-1.5 py-0.2 rounded-full">
              SAVE 25%
            </span>
          </button>
        </div>
      </div>

      {/* Status Feedback Message */}
      {statusMessage && (
        <div
          className={`p-4 rounded-2xl border flex items-center justify-between gap-3 max-w-3xl mx-auto animate-fade-in ${
            statusMessage.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          <div className="flex items-center gap-2.5 text-xs sm:text-sm font-semibold">
            {statusMessage.type === "success" ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
            )}
            <span>{statusMessage.text}</span>
          </div>
          <button onClick={() => setStatusMessage(null)} className="text-current opacity-60 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Active Membership Overview Card (Only visible if user has an active pass) */}
      {activeSubscription && (
        <Card className="p-6 sm:p-8 bg-gradient-to-br from-nutri-charcoal via-[#1e271e] to-[#2F7D16] text-white border-none rounded-3xl shadow-float space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/15 pb-5">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Badge variant="gold" className="bg-amber-400 text-amber-950 border-none font-extrabold text-[10px]">
                  ACTIVE MEMBERSHIP
                </Badge>
                <span className="text-xs text-white/70 font-medium">
                  {activeSubscription.billingPeriod} PLAN
                </span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold font-heading text-white">
                {activeSubscription.plan?.name}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="bg-white/10 backdrop-blur-xs px-4 py-2 rounded-2xl border border-white/15 text-xs">
                <span className="text-white/70 block text-[10px] uppercase tracking-wider">Valid Until</span>
                <span className="font-bold flex items-center gap-1.5 mt-0.5">
                  <Calendar className="w-3.5 h-3.5 text-amber-300" />
                  {new Date(activeSubscription.endDate).toLocaleDateString("en-IN", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                </span>
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowCancelModal(true)}
                className="bg-white/10 hover:bg-white/20 text-white border-white/30 text-xs font-semibold rounded-full"
              >
                Manage Renewal
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
            <div className="bg-white/10 backdrop-blur-xs p-4 rounded-2xl border border-white/15">
              <div className="flex items-center gap-2 text-white/80 text-xs font-semibold mb-1">
                <Percent className="w-4 h-4 text-emerald-300" />
                <span>Food Order Savings</span>
              </div>
              <div className="text-xl font-extrabold text-white">
                {entitlements?.canAccessFoodDiscount ? `${entitlements.foodDiscountPercent}% OFF` : "Standard Pricing"}
              </div>
              <span className="text-[11px] text-white/70 block mt-0.5">
                {entitlements?.canAccessFoodDiscount
                  ? "Applied automatically at kiosk checkout"
                  : "Upgrade to Food or All Access Pass"}
              </span>
            </div>

            <div className="bg-white/10 backdrop-blur-xs p-4 rounded-2xl border border-white/15">
              <div className="flex items-center justify-between text-white/80 text-xs font-semibold mb-1">
                <div className="flex items-center gap-2">
                  <Camera className="w-4 h-4 text-emerald-300" />
                  <span>AI Meal Scans</span>
                </div>
                {entitlements?.canAccessAiScan && (
                  <span className="text-emerald-200 text-[11px] font-bold">
                    {entitlements.aiScansRemaining} remaining
                  </span>
                )}
              </div>
              <div className="text-xl font-extrabold text-white">
                {entitlements?.canAccessAiScan
                  ? `${entitlements.aiScansUsed} / ${entitlements.aiScanAllowance} used`
                  : "Manual Logging Only"}
              </div>
              {entitlements?.canAccessAiScan ? (
                <div className="w-full bg-white/20 h-1.5 rounded-full mt-2 overflow-hidden">
                  <div
                    className="bg-emerald-300 h-full rounded-full transition-all"
                    style={{
                      width: `${Math.min(
                        100,
                        (entitlements.aiScansUsed / (entitlements.aiScanAllowance || 1)) * 100
                      )}%`,
                    }}
                  />
                </div>
              ) : (
                <span className="text-[11px] text-white/70 block mt-0.5">
                  Upgrade to Nutrition or All Access Pass
                </span>
              )}
            </div>

            <div className="bg-white/10 backdrop-blur-xs p-4 rounded-2xl border border-white/15">
              <div className="flex items-center gap-2 text-white/80 text-xs font-semibold mb-1">
                <Zap className="w-4 h-4 text-amber-300" />
                <span>Nutrition Analytics</span>
              </div>
              <div className="text-xl font-extrabold text-white">
                {entitlements?.canAccessAdvancedInsights ? "Unlocked" : "Basic"}
              </div>
              <span className="text-[11px] text-white/70 block mt-0.5">
                {entitlements?.canAccessAdvancedInsights
                  ? "Indian gravy separation & macro trends active"
                  : "Basic calorie & macro logging"}
              </span>
            </div>
          </div>
        </Card>
      )}

      {/* Subscription Plans Section */}
      <div className="space-y-4 pt-2">
        <div className="text-center max-w-xl mx-auto mb-6">
          <h2 className="text-2xl sm:text-3xl font-bold font-heading text-nutri-charcoal">
            Compare Pass Benefits &amp; Pricing
          </h2>
          <p className="text-xs sm:text-sm text-nutri-secondary mt-1">
            Choose the experience that fits your routine. All passes include priority kiosk prep and clear pricing.
          </p>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 sm:gap-8 items-stretch">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="p-6 sm:p-8 rounded-3xl border border-nutri-border bg-white space-y-5 animate-pulse"
              >
                <div className="h-5 w-24 rounded-full bg-[#EAF4E3]" />
                <div className="h-7 w-44 rounded-lg bg-slate-200/80" />
                <div className="h-20 rounded-2xl bg-[#F3F7EE]" />
                <div className="space-y-2.5">
                  <div className="h-3.5 w-full rounded bg-slate-100" />
                  <div className="h-3.5 w-5/6 rounded bg-slate-100" />
                  <div className="h-3.5 w-4/6 rounded bg-slate-100" />
                </div>
                <div className="h-10 w-full rounded-xl bg-slate-200/70 mt-4" />
              </div>
            ))}
          </div>
        ) : loadError && plans.length === 0 ? (
          <div className="py-12 px-6 max-w-md mx-auto text-center bg-white border border-nutri-border rounded-3xl shadow-xs space-y-4">
            <AlertCircle className="w-8 h-8 text-amber-600 mx-auto" />
            <div className="space-y-1">
              <h3 className="text-base font-bold font-heading text-nutri-charcoal">
                Pass Tiers Unavailable
              </h3>
              <p className="text-xs text-nutri-secondary">{loadError}</p>
            </div>
            <Button
              type="button"
              onClick={() => loadSubscriptionsData(true)}
              className="bg-nutri-green text-white hover:bg-nutri-green-dark font-bold text-xs px-6 py-2.5 rounded-full inline-flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Retry
            </Button>
          </div>
        ) : plans.length === 0 ? (
          <div className="py-12 px-6 max-w-md mx-auto text-center bg-white border border-nutri-border rounded-3xl shadow-xs space-y-2">
            <h3 className="text-base font-bold font-heading text-nutri-charcoal">
              No Active Pass Tiers Available
            </h3>
            <p className="text-xs text-nutri-secondary">
              Please check back shortly for updated NutriFlexs membership plans.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 sm:gap-8 items-stretch">
            {plans.map((plan) => {
              const isCurrent = activeSubscription?.planId === plan.id;
              const isAllAccess = plan.planType === "ALL_ACCESS_PASS";
              const isNutrition = plan.planType === "NUTRITION_PASS";

              const activePricing =
                billingPeriod === "ANNUAL" && plan.pricing.annual
                  ? plan.pricing.annual
                  : plan.pricing.monthly;

              return (
                <Card
                  key={plan.id}
                  className={`p-6 sm:p-8 flex flex-col justify-between relative rounded-3xl transition-all ${
                    isAllAccess
                      ? "border-2 border-nutri-green bg-gradient-to-b from-white via-nutri-bg to-[#F3F7EE] shadow-float lg:-translate-y-2"
                      : "border border-nutri-border bg-white shadow-card hover:shadow-float hover:-translate-y-1"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span
                        className={`text-[10px] font-extrabold uppercase px-3 py-1 rounded-full ${
                          isAllAccess
                            ? "bg-nutri-green text-white shadow-xs"
                            : isNutrition
                            ? "bg-amber-100 text-amber-900"
                            : "bg-emerald-100 text-emerald-900"
                        }`}
                      >
                        {plan.badgeText || (isAllAccess ? "ALL ACCESS" : isNutrition ? "NUTRITION" : "ORDER FOOD")}
                      </span>

                      {isAllAccess && (
                        <span className="text-[10px] font-bold text-nutri-green bg-nutri-green-light px-2.5 py-0.5 rounded-full flex items-center gap-1">
                          <Sparkles className="w-3 h-3 fill-nutri-green" /> POPULAR
                        </span>
                      )}
                    </div>

                    <h3 className="text-xl sm:text-2xl font-bold font-heading text-nutri-charcoal">{plan.name}</h3>
                    <p className="text-xs text-nutri-secondary mt-1.5 leading-relaxed min-h-[36px]">
                      {plan.description}
                    </p>

                    <div className="my-6 p-4 rounded-2xl bg-nutri-bg border border-nutri-border">
                      <div className="flex items-baseline gap-1">
                        <span className="text-3xl sm:text-4xl font-extrabold text-nutri-green font-heading">
                          {formatPrice(activePricing.price)}
                        </span>
                        <span className="text-xs text-nutri-muted font-medium">
                          {billingPeriod === "ANNUAL" ? " / year" : " / month"}
                        </span>
                      </div>
                      {billingPeriod === "ANNUAL" && (
                        <p className="text-[11px] text-nutri-green font-semibold mt-1">
                          Equivalent to {formatPrice(activePricing.monthlyEquivalent)} / month
                          {activePricing.savingsPercent ? ` (Save ${activePricing.savingsPercent}%)` : ""}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 mb-5">
                      <div className="p-2.5 rounded-xl bg-white border border-nutri-border text-center">
                        <span className="text-[10px] text-nutri-muted uppercase font-bold block">Food Discount</span>
                        <span className="text-sm font-extrabold text-nutri-charcoal font-heading">
                          {plan.foodDiscountPercent > 0 ? `${plan.foodDiscountPercent}% OFF` : "Standard"}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white border border-nutri-border text-center">
                        <span className="text-[10px] text-nutri-muted uppercase font-bold block">AI Meal Scans</span>
                        <span className="text-sm font-extrabold text-nutri-charcoal font-heading">
                          {plan.aiScanAllowance > 0 ? `${plan.aiScanAllowance}/mo` : "None"}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2.5 pt-2">
                      <span className="text-[11px] font-bold text-nutri-secondary uppercase tracking-wider block">
                        Included Entitlements
                      </span>
                      {plan.benefits.map((benefit, idx) => (
                        <div key={idx} className="flex items-start gap-2.5 text-xs text-nutri-charcoal">
                          <CheckCircle2 className="w-4 h-4 text-nutri-green shrink-0 mt-0.5 stroke-[2.5]" />
                          <span className="leading-snug">{benefit}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="mt-8 pt-4 border-t border-nutri-border">
                    {isCurrent ? (
                      <Button
                        className="w-full bg-nutri-green-light text-nutri-green-deep font-bold text-xs border border-nutri-green/30 rounded-xl py-3"
                        disabled
                      >
                        <Check className="w-4 h-4 mr-1 stroke-[3]" /> CURRENT ACTIVE PLAN
                      </Button>
                    ) : (
                      <Button
                        onClick={() => handleSubscribe(plan)}
                        disabled={checkoutLoading === plan.id}
                        className={`w-full font-bold text-xs py-3 rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                          isAllAccess
                            ? "bg-nutri-green text-white hover:bg-nutri-green-dark shadow-md hover:shadow-lg"
                            : "bg-white text-nutri-charcoal border-2 border-nutri-border hover:border-nutri-green hover:bg-nutri-bg"
                        }`}
                      >
                        {checkoutLoading === plan.id ? (
                          <>
                            <RefreshCw className="w-4 h-4 animate-spin" />
                            <span>Processing...</span>
                          </>
                        ) : activeSubscription ? (
                          <>
                            <span>SWITCH TO {plan.name.toUpperCase()}</span>
                            <ArrowRight className="w-4 h-4" />
                          </>
                        ) : (
                          <>
                            <span>SUBSCRIBE NOW</span>
                            <ArrowRight className="w-4 h-4" />
                          </>
                        )}
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Cancellation Confirmation Modal */}
      {showCancelModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-nutri-border space-y-4">
            <div className="flex items-center justify-between border-b border-nutri-border pb-3">
              <h3 className="text-base font-bold font-heading text-nutri-charcoal">Cancel Auto-Renewal?</h3>
              <button
                onClick={() => setShowCancelModal(false)}
                className="p-1.5 text-nutri-muted hover:text-nutri-charcoal rounded-full"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-nutri-secondary leading-relaxed">
              Are you sure you want to turn off automatic renewal for your{" "}
              <strong>{activeSubscription?.plan?.name}</strong>?
            </p>
            <p className="text-xs text-nutri-muted bg-nutri-bg p-3 rounded-xl border border-nutri-border">
              Your member discounts and AI scanning entitlements will remain active until{" "}
              {new Date(activeSubscription?.endDate).toLocaleDateString()}. After that date, your account will revert
              to standard free tier access.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button size="sm" variant="outline" onClick={() => setShowCancelModal(false)}>
                Keep Pass
              </Button>
              <Button
                size="sm"
                variant="primary"
                onClick={handleCancelSubscription}
                disabled={cancelling}
                className="bg-rose-600 hover:bg-rose-700 text-white"
              >
                {cancelling ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : "Confirm Cancellation"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
