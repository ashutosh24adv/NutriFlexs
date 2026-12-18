const RAZORPAY_CHECKOUT_SCRIPT_SRC = "https://checkout.razorpay.com/v1/checkout.js";

let inflightLoadPromise: Promise<boolean> | null = null;

/**
 * Dynamically loads the Razorpay Checkout SDK script in the browser.
 * Deduplicates concurrent calls and resets on failure so retries can succeed.
 */
export function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if ((window as any).Razorpay) return Promise.resolve(true);

  if (inflightLoadPromise) {
    return inflightLoadPromise;
  }

  const existing = document.querySelector<HTMLScriptElement>(
    `script[src="${RAZORPAY_CHECKOUT_SCRIPT_SRC}"]`
  );
  if (existing) {
    inflightLoadPromise = new Promise<boolean>((resolve) => {
      existing.addEventListener(
        "load",
        () => {
          inflightLoadPromise = null;
          resolve(Boolean((window as any).Razorpay));
        },
        { once: true }
      );
      existing.addEventListener(
        "error",
        () => {
          inflightLoadPromise = null;
          existing.remove();
          resolve(false);
        },
        { once: true }
      );
    });
    return inflightLoadPromise;
  }

  inflightLoadPromise = new Promise<boolean>((resolve) => {
    const script = document.createElement("script");
    script.src = RAZORPAY_CHECKOUT_SCRIPT_SRC;
    script.async = true;
    script.onload = () => {
      inflightLoadPromise = null;
      resolve(Boolean((window as any).Razorpay));
    };
    script.onerror = () => {
      inflightLoadPromise = null;
      script.remove();
      resolve(false);
    };
    document.body.appendChild(script);
  });

  return inflightLoadPromise;
}
