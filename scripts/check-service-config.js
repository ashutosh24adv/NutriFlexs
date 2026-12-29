// Check the environment used by Next.js without logging secret values.
const { loadEnvConfig } = require("@next/env");
loadEnvConfig(process.cwd(), false);

function configured(key) {
  const value = process.env[key]?.trim();
  return value && !/^(?:your_|demo_|rzp_test_your_|changeme)/i.test(value);
}

const required = [
  "RAZORPAY_KEY_ID",
  "RAZORPAY_KEY_SECRET",
  "RAZORPAY_WEBHOOK_SECRET",
  "UPSTASH_REDIS_REST_URL",
  "UPSTASH_REDIS_REST_TOKEN",
  "EMAIL_FROM",
];
const missing = required.filter(key => !configured(key));
if (!configured("RESEND_API_KEY") && !configured("SENDGRID_API_KEY")) {
  missing.push("RESEND_API_KEY or SENDGRID_API_KEY");
}
if (missing.length) {
  console.error("Missing service settings:", missing.join(", "));
  process.exitCode = 1;
} else {
  console.log("Payment, rate limit and email settings present. Connectivity has not been tested.");
}
