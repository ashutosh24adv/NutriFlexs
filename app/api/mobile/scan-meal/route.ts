import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getMobileAuthUser } from "@/lib/mobile-auth";
import { checkDistributedRateLimit, getClientIp } from "@/lib/rate-limit";
import { validateImageBuffer } from "@/lib/image-security";
import { safeErrorResponse } from "@/lib/api-security";
import {
  assertCanScanMeal,
  recordAiScanUsage,
  EntitlementError,
} from "@/services/subscription-entitlement.service";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

// Request body validation schema (8MB binary ~= 11MB base64)
const scanMealSchema = z.object({
  imageBase64: z
    .string()
    .min(1, "imageBase64 is required")
    .max(12 * 1024 * 1024, "Image payload exceeds 8MB limit"),
  mimeType: z.string().max(64).optional(),
  portionMultiplier: z.coerce.number().finite().positive().max(10).optional().default(1),
});

export interface PortionPreset {
  label: string;
  multiplier: number;
}

export interface PortionMultiplierMetadata {
  currentMultiplier: number;
  defaultMultiplier: number;
  supportedMultipliers: number[];
  presets: PortionPreset[];
}

export interface MealItem {
  name: string;
  portionLabel: string;
  grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  portionMultiplier: number;
  baseGrams: number;
  baseCalories: number;
  baseProtein: number;
  baseCarbs: number;
  baseFats: number;
  availableMultipliers: number[];
}

export interface MealTotals {
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
}

const nutrient = z.number().finite().nonnegative();
const nutrients = z.object({
  calories: nutrient,
  protein: nutrient,
  carbs: nutrient,
  fats: nutrient,
});
const scanResultSchema = z.object({
  mealTitle: z.string().trim().min(1),
  confidence: z.enum(["HIGH", "MEDIUM", "LOW"]),
  items: z.array(nutrients.extend({
    name: z.string().trim().min(1),
    portionLabel: z.string().trim().min(1),
    grams: z.number().finite().positive(),
  })).min(1),
  totals: nutrients,
});

export type RawScanMealResult = z.infer<typeof scanResultSchema>;

const SYSTEM_INSTRUCTION = `You are NutriFlex AI, an elite clinical nutritionist and food-vision AI specializing in Indian home cooking and gym fitness nutrition.
Your mission is to inspect the meal image and return an accurate, itemized macro breakdown.

Expertise Guidelines:
1. Indian Fitness & Home Foods:
   - Rotis / Phulkas: Typically 25-35g cooked flour per roti (~70-100 kcal, 2.5-3g protein, 15-18g carbs, 0.5-1g fat without ghee, +25 kcal if brushed with ghee).
   - Rice bowls: Standard bowl is 150-200g cooked (~170-240 kcal, 3-5g protein, 37-52g carbs, 0.5-2g fat). Distinguish white vs brown rice.
   - Dal / Lentils: Yellow moong, toor, masoor, or chana dal (~100-150g serving, 90-140 kcal, 5-8g protein, 14-22g carbs, 2-4g fat).
   - Paneer: Paneer bhurji, grilled paneer tikka, raw paneer cube portions (~100g = ~260 kcal, 18-20g protein, 4-6g carbs, 18-20g fat).
   - Poultry / Meat: Grilled or tandoori chicken breast (~150g = ~240 kcal, 40-45g protein, 0g carbs, 5-7g fat). Note curries have added oil/sauce.
   - Eggs: Whole boiled egg (~70 kcal, 6g protein, 0.5g carbs, 5g fat); Boiled egg white (~17 kcal, 3.6g protein, 0.2g carbs, 0.1g fat).
   - Fitness Breakfasts & Supplements: Oatmeal / porridge (~150g = ~150-200 kcal), Whey protein isolate / concentrate shake (~1 scoop = 120-140 kcal, 24-27g protein, 2-3g carbs, 1-2g fat), Cold-pressed juices (~200-250ml = ~80-120 kcal, 1-2g protein, 20-28g carbs, 0g fat).
   - Healthy Snacks & Sides: Roasted chana, sprouts salad, cucumber raita, curd / dahi bowl.

2. Structure:
   - If no food can be identified, return an empty items array. Never invent a dish.
   - Identify every distinct dish or ingredient on the plate.
   - For each item, provide:
     * name: descriptive item name
     * portionLabel: e.g. "2 rotis", "1 medium bowl (150g)", "1 scoop (30g)", "4 whites"
     * grams: estimated weight in grams
     * calories, protein, carbs, fats: numbers rounded to 1 decimal place.
   - Sum up all item values into 'totals' (calories, protein, carbs, fats).
   - Confidence must be "HIGH" if clear, "MEDIUM" if partially obscured, or "LOW" if ambiguous.
   - Give a clean, appetizing mealTitle like "Grilled Chicken, Brown Rice & Dal Bowl" or "Paneer Bhurji with Multigrain Rotis".`;

/**
 * Calls Google Gemini REST API with cascade fallback across models:
 * gemini-2.5-flash -> gemini-2.0-flash -> gemini-1.5-flash
 */
async function callGeminiVision(
  imageBase64: string,
  mimeType: string,
  apiKey: string
): Promise<{ result: RawScanMealResult; model: string } | null> {
  const models = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-1.5-flash"];

  const payload = {
    systemInstruction: {
      parts: [{ text: SYSTEM_INSTRUCTION }],
    },
    contents: [
      {
        parts: [
          {
            inlineData: {
              mimeType,
              data: imageBase64,
            },
          },
          {
            text: "Analyze this meal photo. Identify all individual food items, portions, weights in grams, calories, and macronutrients (protein, carbs, fats) according to Indian and fitness nutrition standards. Return the output adhering strictly to the JSON schema.",
          },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: {
        type: "OBJECT",
        properties: {
          mealTitle: { type: "STRING" },
          confidence: {
            type: "STRING",
            enum: ["HIGH", "MEDIUM", "LOW"],
          },
          items: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                name: { type: "STRING" },
                portionLabel: { type: "STRING" },
                grams: { type: "NUMBER" },
                calories: { type: "NUMBER" },
                protein: { type: "NUMBER" },
                carbs: { type: "NUMBER" },
                fats: { type: "NUMBER" },
              },
              required: [
                "name",
                "portionLabel",
                "grams",
                "calories",
                "protein",
                "carbs",
                "fats",
              ],
            },
          },
          totals: {
            type: "OBJECT",
            properties: {
              calories: { type: "NUMBER" },
              protein: { type: "NUMBER" },
              carbs: { type: "NUMBER" },
              fats: { type: "NUMBER" },
            },
            required: ["calories", "protein", "carbs", "fats"],
          },
        },
        required: ["mealTitle", "confidence", "items", "totals"],
      },
    },
  };

  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        console.warn(
          `[scan-meal] Gemini model ${model} returned status ${response.status}: ${response.statusText}`
        );
        continue;
      }

      const data = await response.json();
      const rawText =
        data?.candidates?.[0]?.content?.parts?.[0]?.text || "";

      if (!rawText) {
        continue;
      }

      const cleanJson = rawText
        .replace(/^```json\s*/i, "")
        .replace(/```\s*$/, "")
        .trim();

      const parsed = scanResultSchema.safeParse(JSON.parse(cleanJson));
      if (parsed.success) {
        return { model, result: parsed.data };
      }
    } catch {
      console.warn(`[scan-meal] Could not analyze image with ${model}`);
    }
  }

  return null;
}

const SUPPORTED_MULTIPLIERS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];
const PORTION_PRESETS: PortionPreset[] = [
  { label: "0.5x (Half Portion)", multiplier: 0.5 },
  { label: "1.0x (Standard Serving)", multiplier: 1.0 },
  { label: "1.5x (Large Portion)", multiplier: 1.5 },
  { label: "2.0x (Double Portion)", multiplier: 2.0 },
];

export async function POST(request: NextRequest) {
  try {
    // 1. Authenticate mobile client with Bearer JWT (lib/mobile-auth.ts)
    const user = await getMobileAuthUser(request);
    if (!user) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    // 2. Rate limiting per authenticated user + IP
    const clientIp = getClientIp(request);
    const rateLimit = await checkDistributedRateLimit({
      key: `mobile_scan_meal:${user.id}:${clientIp}`,
      maxRequests: 20,
      windowMs: 15 * 60 * 1000,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: "Scan rate limit exceeded. Please wait before scanning another meal.",
        },
        {
          status: 429,
          headers: {
            "Retry-After": Math.ceil(rateLimit.resetMs / 1000).toString(),
          },
        }
      );
    }

    // 3. Enforce subscription entitlement & scan quota before AI invocation
    const entitlements = await assertCanScanMeal(user.id);

    // 4. Validate request payload with Zod
    let body: any;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON payload" },
        { status: 400 }
      );
    }

    const validation = scanMealSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Validation failed",
          details: validation.error.flatten(),
        },
        { status: 400 }
      );
    }

    const {
      imageBase64,
      portionMultiplier: requestedMultiplier,
    } = validation.data;

    const multiplier = requestedMultiplier > 0 ? requestedMultiplier : 1.0;

    // Strip optional Data URI prefix and decode buffer; derive MIME strictly from magic bytes
    const dataUriMatch = imageBase64.match(
      /^data:image\/[a-zA-Z0-9.+-]+;base64,(.+)$/is
    );
    const cleanBase64 = (dataUriMatch ? dataUriMatch[1] : imageBase64).trim();
    const imageBuffer = Buffer.from(cleanBase64, "base64");

    const imageValidation = validateImageBuffer(imageBuffer);
    if (!imageValidation.valid || !imageValidation.mimeType) {
      const isSizeLimit = imageValidation.error?.includes("exceeds");
      return NextResponse.json(
        {
          success: false,
          code: isSizeLimit ? "PAYLOAD_TOO_LARGE" : "UNSUPPORTED_IMAGE_FORMAT",
          error:
            imageValidation.error ||
            "Unsupported image format. Only valid JPEG, PNG, or WebP images are permitted.",
        },
        { status: isSizeLimit ? 413 : 400 }
      );
    }

    const mimeType = imageValidation.mimeType;
    const normalizedBase64 = imageBuffer.toString("base64");

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    const scan = apiKey
      ? await callGeminiVision(normalizedBase64, mimeType, apiKey)
      : null;
    if (!scan) {
      return NextResponse.json(
        {
          success: false,
          code: "SCAN_UNAVAILABLE",
          error: "We couldn't analyze this photo. Your scan credit was saved. Try again later or log the meal manually.",
        },
        { status: apiKey ? 502 : 503 }
      );
    }

    const { result: rawResult, model: modelUsed } = scan;
    const source = "gemini";
    let scansRemaining = entitlements.aiScansRemaining;
    if (entitlements.subscriptionId) {
      const usageResult = await recordAiScanUsage(
        user.id,
        entitlements.subscriptionId,
        { mealTitle: rawResult.mealTitle, source }
      );
      scansRemaining = usageResult.scansRemaining;
    }

    // 5. Build portion multiplier metadata and scale items
    const baseItems = rawResult.items;
    const baseTotals = rawResult.totals;

    const scaledItems: MealItem[] = baseItems.map((item) => ({
      name: item.name,
      portionLabel: item.portionLabel,
      grams: Math.round(item.grams * multiplier),
      calories: Math.round(item.calories * multiplier),
      protein: Math.round(item.protein * multiplier * 10) / 10,
      carbs: Math.round(item.carbs * multiplier * 10) / 10,
      fats: Math.round(item.fats * multiplier * 10) / 10,
      portionMultiplier: multiplier,
      baseGrams: item.grams,
      baseCalories: item.calories,
      baseProtein: item.protein,
      baseCarbs: item.carbs,
      baseFats: item.fats,
      availableMultipliers: [0.5, 1.0, 1.5, 2.0],
    }));

    const scaledTotals: MealTotals = {
      calories: Math.round(baseTotals.calories * multiplier),
      protein: Math.round(baseTotals.protein * multiplier * 10) / 10,
      carbs: Math.round(baseTotals.carbs * multiplier * 10) / 10,
      fats: Math.round(baseTotals.fats * multiplier * 10) / 10,
    };

    const portionMultiplierMetadata: PortionMultiplierMetadata = {
      currentMultiplier: multiplier,
      defaultMultiplier: 1.0,
      supportedMultipliers: SUPPORTED_MULTIPLIERS,
      presets: PORTION_PRESETS,
    };

    // 6. Return response with breakdown and portion multiplier metadata
    return NextResponse.json({
      success: true,
      mealTitle: rawResult.mealTitle,
      confidence: rawResult.confidence,
      items: scaledItems,
      totals: scaledTotals,
      baseTotals,
      portionMultiplier: multiplier,
      portionMultiplierMetadata,
      source,
      modelUsed,
      userId: user.id,
      scansRemaining,
      data: {
        mealTitle: rawResult.mealTitle,
        confidence: rawResult.confidence,
        items: scaledItems,
        totals: scaledTotals,
        baseTotals,
        portionMultiplier: multiplier,
        portionMultiplierMetadata,
      },
    });
  } catch (err: unknown) {
    if (err instanceof EntitlementError) {
      return NextResponse.json(
        {
          success: false,
          error: err.message,
          code: err.code,
          requiresUpgrade: true,
        },
        { status: err.statusCode }
      );
    }
    return safeErrorResponse(err, "Failed to analyze meal image", 500);
  }
}
