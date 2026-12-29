import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { useRouter, usePathname } from 'expo-router';
import { colors } from '../../src/theme/colors';
import { typography } from '../../src/theme/typography';
import { spacing } from '../../src/theme/spacing';
import { radii } from '../../src/theme/radii';
import {
  Sparkles,
  Zap,
  Droplets,
  Dumbbell,
  CheckCircle2,
  ChevronRight,
  HelpCircle,
  Plus,
  Send,
  SlidersHorizontal,
  MessageSquare,
} from 'lucide-react-native';
import { AppButton, AppCard, CardSkeleton, StateView } from '../../src/components/ui';
import { useHealthSync } from '../../src/hooks/useHealthSync';
import { useAuthStore } from '../../src/store/useAuthStore';
import { useDiaryStore, diaryActions } from '../../src/store/diaryStore';
import { cartActions } from '../../src/store/cartStore';
import { MealHistoryItem } from '../../src/components/MealDiarySection';
import { getLocalDateString } from '../../src/utils/date';
import { getAuthToken } from '../../src/services/apiClient';
import { apiRequestWithFallback } from '../../src/services/trackApi';

const HURDLES = [
  'Lack of consistency',
  'Lack of time',
  'Difficulty tracking calories',
  'Unhealthy food habits',
  'Unclear nutrition info',
  'Late night cravings',
  'Post-workout fatigue',
];

const FOCUS_AREAS = [
  'Hit daily protein target',
  'Clean hydration baseline',
  'Pre/post-workout fueling',
  'Consistent deficit / surplus',
  'Better sleep & recovery',
  'Quick kiosk meal planning',
];

interface PromptQA {
  question: string;
  answer: string;
}

const COACH_FAQS: PromptQA[] = [
  {
    question: 'How do I hit 120g protein on a pure veg diet?',
    answer:
      'Prioritize high-density vegetarian sources: Low-fat Paneer (20g/100g), Soya chunks (52g/100g), Greek Yogurt (10g/100g), and 1 scoop of NutriBooth Plant/Whey isolate (26g). Combining legumes with grains ensures complete amino acid profiles.',
  },
  {
    question: 'What is the best pre-workout snack 30 mins before?',
    answer:
      'A medium banana with 1 tbsp peanut butter or 2 medjool dates. These provide easily digestible glucose and fructose without causing gastrointestinal distress during heavy compound lifts.',
  },
  {
    question: 'Should I drink cold-pressed juices post-workout?',
    answer:
      'Yes, especially high-nitrate and potassium blends (like Beetroot-Pomegranate or Valencia Orange with Himalayan pink salt). They aid vasodilation, accelerate nutrient delivery to fatigued muscles, and rapidly restore electrolytes.',
  },
];

interface KioskProductItem {
  id: string;
  name: string;
  proteinGrams: number;
  calories: number;
  prepTimeMinutes: number;
  price: number;
  isVeg: boolean;
  imageUrl: string;
  description?: string;
}

interface ChatProductSuggestion {
  id: string;
  name: string;
  protein?: number;
  calories?: number;
  price?: number;
}

interface CoachChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt?: string;
  metadata?: {
    suggestedActions?: string[];
    recommendedProducts?: ChatProductSuggestion[];
  };
}

const STARTER_PROMPTS = [
  'How can I hit my protein target today?',
  'Best post-workout meal at the kiosk?',
  'Review my calories & macro balance',
  'Healthy late-night snack ideas',
];

function renderFormattedCoachText(text: string, isUser: boolean) {
  if (isUser) return <Text style={styles.userBubbleText}>{text}</Text>;
  const parts = text
    .replace(/^[ \t]*[*-]\s+/gm, '\u2022 ')
    .replace(/\b(BUILD_MUSCLE|WEIGHT_LOSS|WEIGHT_GAIN|WEIGHT_MAINTENANCE|LOSE_WEIGHT|GAIN_WEIGHT|MAINTAIN_WEIGHT)\b/g,
      goal => goal.toLowerCase().replace(/_/g, ' '))
    .split(/(\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g);
  return (
    <Text style={styles.assistantBubbleText}>
      {parts.map((part, idx) => {
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
          return (
            <Text key={idx} style={{ fontWeight: '700' }}>
              {part.slice(2, -2)}
            </Text>
          );
        }
        if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
          return <Text key={idx} style={{ fontStyle: 'italic' }}>{part.slice(1, -1)}</Text>;
        }
        return <Text key={idx}>{part}</Text>;
      })}
    </Text>
  );
}

const RNScrollView = ScrollView as any;
const RNView = View as any;

export default function TrackCoachScreen() {
  const router = useRouter();
  const pathname = usePathname();
  const scrollViewRef = useRef<any>(null);
  const composerBottomYRef = useRef<number>(0);
  const [activeFaq, setActiveFaq] = useState<number | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Live AI Coach Chat State
  const [chatMessages, setChatMessages] = useState<CoachChatMessage[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState('');
  const [isLoadingChat, setIsLoadingChat] = useState(false);
  const [chatLoadError, setChatLoadError] = useState<string | null>(null);
  const [isSendingChat, setIsSendingChat] = useState(false);
  const [chatSendError, setChatSendError] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [isAuthedChat, setIsAuthedChat] = useState<boolean>(false);

  // Live Nutrition Summary & Kiosk Products State
  const [summaryTargets, setSummaryTargets] = useState<{
    calories: number;
    proteinGrams: number;
    carbsGrams: number;
    fatGrams: number;
    waterMl: number;
  } | null>(null);
  const [summaryConsumed, setSummaryConsumed] = useState<{
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
  } | null>(null);
  const [kioskProducts, setKioskProducts] = useState<KioskProductItem[]>([]);

  // Progressive Contextual Coaching Check-in State
  const [selectedHurdles, setSelectedHurdles] = useState<string[]>([
    'Lack of consistency',
    'Difficulty tracking calories',
  ]);
  const [selectedFocus, setSelectedFocus] = useState<string[]>([
    'Hit daily protein target',
  ]);
  const [isSavingGoals, setIsSavingGoals] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [goalsLoadError, setGoalsLoadError] = useState<string | null>(null);

  const loadCoachPersonalization = useCallback(async () => {
    try {
      setGoalsLoadError(null);
      const res = await apiRequestWithFallback('/api/mobile/auth/me', {
        method: 'GET',
        requireToken: true,
      });
      if (!res) return;

      const data = res.data && typeof res.data === 'object' ? res.data : res;
      const goals = data.user?.nutritionGoal || data.goals || data.user?.goals;
      if (goals) {
        if (Array.isArray(goals.barriers) && goals.barriers.length > 0) {
          setSelectedHurdles(goals.barriers);
        }
        const focus = goals.accomplishments || goals.focusAreas;
        if (Array.isArray(focus) && focus.length > 0) {
          setSelectedFocus(focus);
        }
      }
    } catch (err: any) {
      setGoalsLoadError(err?.message || 'Could not load saved coaching preferences.');
    }
  }, []);

  const loadCoachChat = useCallback(async () => {
    setIsLoadingChat(true);
    setChatLoadError(null);
    try {
      const token = await getAuthToken();
      setIsAuthedChat(Boolean(token));
      if (!token) {
        setIsLoadingChat(false);
        return;
      }

      const res = await apiRequestWithFallback('/api/ai-coach/chat', {
        method: 'GET',
      });
      if (!res) return;

      const payload = res.data && typeof res.data === 'object' ? res.data : res;
      if (payload.conversationId) {
        setConversationId(String(payload.conversationId));
      }
      if (Array.isArray(payload.messages)) {
        const normalized: CoachChatMessage[] = payload.messages
          .filter((m: any) => m && m.content && (m.role === 'user' || m.role === 'assistant'))
          .map((m: any, idx: number) => ({
            id: String(m.id || `msg_${idx}`),
            role: m.role,
            content: String(m.content),
            createdAt: m.createdAt,
            metadata: m.metadata,
          }));
        setChatMessages(normalized);
      }
      if (typeof payload.isAuthenticated === 'boolean') {
        setIsAuthedChat(payload.isAuthenticated);
      }
    } catch (err: any) {
      setChatLoadError(err?.message || 'Unable to load AI Coach chat history.');
    } finally {
      setIsLoadingChat(false);
    }
  }, []);

  const loadSummaryAndProducts = useCallback(async () => {
    const todayStr = getLocalDateString();
    try {
      const [summaryRes, productsRes] = await Promise.allSettled([
        apiRequestWithFallback(`/api/mobile/nutrition/summary?date=${todayStr}`, {
          method: 'GET',
          requireToken: true,
        }),
        apiRequestWithFallback('/api/products', { method: 'GET' }),
      ]);

      if (summaryRes.status === 'fulfilled' && summaryRes.value) {
        const raw = summaryRes.value.data && typeof summaryRes.value.data === 'object'
          ? summaryRes.value.data
          : summaryRes.value;
        const summary = raw.summary || raw;

        if (summary?.targets) {
          const t = summary.targets;
          const nextTargets = {
            calories: Number(t.calories || t.calorieTarget || t.dailyCalorieGoal || 0),
            proteinGrams: Number(t.proteinGrams || t.proteinTarget || t.proteinGoal || 0),
            carbsGrams: Number(t.carbsGrams || t.carbsTarget || t.carbohydrateGoal || 0),
            fatGrams: Number(t.fatGrams || t.fatsTarget || t.fatGoal || 0),
            waterMl: Number(t.waterMl || t.waterGoalMl || 0),
          };
          setSummaryTargets(nextTargets);
          if (nextTargets.waterMl > 0) {
            diaryActions.setWaterGoalMl(nextTargets.waterMl);
          }
        }

        const rawFoodLogs = summary?.foodLogs || summary?.meals;
        if (Array.isArray(rawFoodLogs)) {
          const mappedMeals: MealHistoryItem[] = rawFoodLogs.map((log: any) => {
            const mealTypeStr = (log.mealType || log.category || 'Lunch').toString();
            const category = mealTypeStr.charAt(0).toUpperCase() + mealTypeStr.slice(1).toLowerCase();
            return {
              id: String(log.id || `m_${Math.random()}`),
              title: log.foodNameSnapshot || log.foodName || log.name || log.title || 'Logged Meal',
              category: (['Breakfast', 'Lunch', 'Snacks', 'Dinner'].includes(category) ? category : 'Lunch') as any,
              calories: Math.round(log.calories || 0),
              macros: {
                protein: Math.round(log.protein || 0),
                carbs: Math.round(log.carbohydrates || log.carbs || 0),
                fat: Math.round(log.fat || log.fats || 0),
              },
              autoLoggedFromOrder: Boolean(log.orderItemId || log.autoLoggedFromOrder || log.isAutoLogged),
            };
          });
          diaryActions.syncDayMeals(todayStr, mappedMeals);
        }

        if (summary?.consumed) {
          setSummaryConsumed({
            calories: Math.round(summary.consumed.calories || 0),
            protein: Math.round(summary.consumed.protein || 0),
            carbs: Math.round(summary.consumed.carbs || 0),
            fat: Math.round(summary.consumed.fat || 0),
          });
        }

        const waterVal =
          summary?.water?.amountMl ??
          summary?.water?.currentMl ??
          summary?.waterLog?.amountMl ??
          summary?.waterMl;
        if (typeof waterVal === 'number' && waterVal >= 0) {
          diaryActions.setWaterMl(waterVal);
        }
      }

      if (productsRes.status === 'fulfilled' && productsRes.value) {
        const rawP = productsRes.value.data && typeof productsRes.value.data === 'object'
          ? productsRes.value.data
          : productsRes.value;
        const list = Array.isArray(rawP?.products) ? rawP.products : Array.isArray(rawP) ? rawP : [];
        const normalized: KioskProductItem[] = list
          .filter((p: any) => p && p.id && p.name && (p.isAvailable ?? true))
          .map((p: any) => ({
            id: String(p.id),
            name: String(p.name),
            proteinGrams: Number(p.protein ?? p.proteinGrams ?? 0),
            calories: Number(p.calories ?? 0),
            prepTimeMinutes: Number(p.preparationTimeMinutes ?? p.prepTimeMinutes ?? 5),
            price: Number(p.price ?? 0),
            isVeg: Boolean(p.isVeg ?? true),
            imageUrl: String(p.imageUrl || ''),
            description: p.description ? String(p.description) : undefined,
          }));
        setKioskProducts(normalized);
      }
    } catch {
      // Non-blocking fallback to store values
    }
  }, []);

  useEffect(() => {
    loadCoachPersonalization();
    loadCoachChat();
    loadSummaryAndProducts();
  }, [loadCoachPersonalization, loadCoachChat, loadSummaryAndProducts]);

  useEffect(() => {
    if (pathname?.includes('coach')) {
      loadSummaryAndProducts();
    }
  }, [pathname, loadSummaryAndProducts]);

  const scrollToChatBottom = useCallback(() => {
    setTimeout(() => {
      if (composerBottomYRef.current > 0) {
        scrollViewRef.current?.scrollTo({
          y: Math.max(0, composerBottomYRef.current - 340),
          animated: true,
        });
      }
    }, 80);
  }, []);

  const handleSendChat = async (overrideMessage?: string, isRetry = false) => {
    const trimmed = (overrideMessage ?? chatInput).trim();
    if (!trimmed || isSendingChat) return;
    if (!isAuthenticated || user?.isGuest) {
      router.push('/auth/login');
      return;
    }

    const optimisticUserMsg: CoachChatMessage = {
      id: `user_${Date.now()}`,
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };

    if (!overrideMessage && !isRetry) {
      setChatInput('');
    }
    setChatSendError(null);
    setLastFailedPrompt(null);

    if (!isRetry) {
      setChatMessages((prev) => [...prev, optimisticUserMsg]);
    }
    setIsSendingChat(true);
    scrollToChatBottom();

    try {
      const bodyPayload: Record<string, any> = {
        message: trimmed.slice(0, 2000),
      };
      if (conversationId && conversationId !== 'guest') {
        bodyPayload.conversationId = conversationId;
      }

      const res = await apiRequestWithFallback('/api/ai-coach/chat', {
        method: 'POST',
        body: bodyPayload,
      });

      const payload = res?.data && typeof res.data === 'object' ? res.data : res;
      if (payload?.conversationId) {
        setConversationId(String(payload.conversationId));
      }

      const reply = payload?.message;
      if (reply && reply.content) {
        const assistantMsg: CoachChatMessage = {
          id: String(reply.id || `assistant_${Date.now()}`),
          role: 'assistant',
          content: String(reply.content),
          createdAt: reply.createdAt,
          metadata: reply.metadata,
        };
        setChatMessages((prev) => [...prev, assistantMsg]);
        scrollToChatBottom();
      } else {
        throw new Error(payload?.error || 'AI Coach did not return a reply.');
      }
    } catch (err: any) {
      setLastFailedPrompt(trimmed);
      setChatSendError(err?.message || 'AI Coach is momentarily unavailable. Please try again.');
    } finally {
      setIsSendingChat(false);
    }
  };

  const handleToggleHurdle = (hurdle: string) => {
    setSelectedHurdles((prev) =>
      prev.includes(hurdle) ? prev.filter((h) => h !== hurdle) : [...prev, hurdle]
    );
    setSavedSuccess(false);
  };

  const handleToggleFocus = (focus: string) => {
    setSelectedFocus((prev) =>
      prev.includes(focus) ? prev.filter((f) => f !== focus) : [...prev, focus]
    );
    setSavedSuccess(false);
  };

  const handleSaveCoachingFocus = async () => {
    setIsSavingGoals(true);
    try {
      const payload = {
        barriers: selectedHurdles,
        accomplishments: selectedFocus,
        focusAreas: selectedFocus,
      };

      const token = await getAuthToken();
      if (token) {
        await apiRequestWithFallback('/api/mobile/nutrition/goals', {
          method: 'PUT',
          body: payload,
          requireToken: true,
        });
        setToastMessage('Coaching hurdles & focus areas personalized successfully!');
      } else {
        setToastMessage('Preferences updated locally (sign in to sync across devices).');
      }
      setSavedSuccess(true);
    } catch (e: any) {
      console.warn('[Coach] Error saving goals:', e);
      setToastMessage(e?.message || 'Failed to save coaching preferences. Please retry.');
    } finally {
      setIsSavingGoals(false);
    }
  };

  const { user, nutritionGoal, isAuthenticated } = useAuthStore();
  const { targets, telemetry } = useHealthSync();
  const {
    todayMeals,
    todayCalories,
    todayProtein,
    todayCarbs,
    waterMl,
    waterGoalMl,
    setWaterMl,
  } = useDiaryStore();

  const authGoal = nutritionGoal || (user as any)?.nutritionGoal || (user as any)?.goals;
  const targetProtein =
    summaryTargets?.proteinGrams ||
    authGoal?.proteinTarget ||
    authGoal?.proteinGoal ||
    (user as any)?.targets?.proteinGrams ||
    targets.proteinGrams ||
    0;
  const targetCalories =
    summaryTargets?.calories ||
    authGoal?.calorieTarget ||
    authGoal?.dailyCalorieGoal ||
    (user as any)?.targets?.calories ||
    targets.calories ||
    0;
  const targetCarbs =
    summaryTargets?.carbsGrams ||
    authGoal?.carbsTarget ||
    authGoal?.carbohydrateGoal ||
    (user as any)?.targets?.carbsGrams ||
    targets.carbsGrams ||
    0;
  const effectiveWaterGoalMl =
    summaryTargets?.waterMl ||
    authGoal?.waterGoalMl ||
    (user as any)?.targets?.waterMl ||
    (waterGoalMl > 0 ? waterGoalMl : 3000);

  const effectiveProtein = todayMeals.length > 0 ? todayProtein : (summaryConsumed?.protein ?? todayProtein);
  const effectiveCalories = todayMeals.length > 0 ? todayCalories : (summaryConsumed?.calories ?? todayCalories);
  const effectiveCarbs = todayMeals.length > 0 ? todayCarbs : (summaryConsumed?.carbs ?? todayCarbs);
  const activeBurned = telemetry.activeBurned || 0;

  // Real remaining macro gap calculations
  const remainingProtein = targetProtein > 0 ? Math.max(0, targetProtein - effectiveProtein) : 0;
  const remainingCalories = targetCalories > 0 ? Math.max(0, targetCalories - effectiveCalories + activeBurned) : 0;
  const remainingCarbs = targetCarbs > 0 ? Math.max(0, targetCarbs - effectiveCarbs) : 0;
  const remainingWaterMl = Math.max(0, effectiveWaterGoalMl - waterMl);

  // Pick real kiosk item from GET /api/products matching user's remaining gap
  const recommendedMeal: KioskProductItem | null = (() => {
    if (kioskProducts.length === 0) return null;
    const byProtein = [...kioskProducts].sort((a, b) => b.proteinGrams - a.proteinGrams);
    if (remainingProtein >= 20) {
      return (
        byProtein.find((p) => remainingCalories <= 0 || p.calories <= Math.max(remainingCalories + 100, 450)) ||
        byProtein[0]
      );
    }
    if (remainingWaterMl > 1000) {
      const lightHydrating = kioskProducts.find((p) => p.calories > 0 && p.calories <= 180);
      if (lightHydrating) return lightHydrating;
    }
    return byProtein[0];
  })();

  const handleAddWater = async (ml: number) => {
    const updated = Math.max(0, Math.min(6000, waterMl + ml));
    setWaterMl(updated);

    try {
      const token = await getAuthToken();
      if (!token) {
        setToastMessage(
          `Logged +${ml}ml locally (${(updated / 1000).toFixed(2)}L). Sign in to sync across devices.`
        );
        return;
      }

      const todayStr = getLocalDateString();
      await apiRequestWithFallback('/api/mobile/nutrition/water', {
        method: 'POST',
        body: {
          date: todayStr,
          totalMl: updated,
          waterMl: updated,
          mode: 'set',
        },
        requireToken: true,
      });
      setToastMessage(
        `Logged +${ml}ml water! Today's total: ${(updated / 1000).toFixed(2)}L / ${(effectiveWaterGoalMl / 1000).toFixed(1)}L`
      );
    } catch {
      setToastMessage('Saved water locally. Pull to refresh when online.');
    }
  };

  const handleOrderRecovery = () => {
    if (!recommendedMeal) {
      router.push('/(order)');
      return;
    }
    cartActions.addItem({
      id: recommendedMeal.id,
      name: recommendedMeal.name,
      price: recommendedMeal.price,
      proteinGrams: recommendedMeal.proteinGrams,
      calories: recommendedMeal.calories,
      prepTimeMinutes: recommendedMeal.prepTimeMinutes,
      isVeg: recommendedMeal.isVeg,
      imageUrl: recommendedMeal.imageUrl,
    });
    setToastMessage(`Added ${recommendedMeal.name} to kiosk cart!`);
    router.push('/cart');
  };

  // Readiness calculation based on hydration & macro balance (guard against 0 targets)
  const hasMacroTargets = targetProtein > 0 || targetCarbs > 0;
  const hydrationRatio = effectiveWaterGoalMl > 0 ? Math.min(1, waterMl / effectiveWaterGoalMl) : 0;
  const proteinRatio = targetProtein > 0 ? Math.min(1, effectiveProtein / targetProtein) : 0;
  const carbRatio = targetCarbs > 0 ? Math.min(1, effectiveCarbs / targetCarbs) : 0;
  const readinessScore = hasMacroTargets
    ? Math.round(hydrationRatio * 35 + proteinRatio * 35 + carbRatio * 30)
    : 0;

  const latestAssistantActions = (() => {
    for (let i = chatMessages.length - 1; i >= 0; i--) {
      const msg = chatMessages[i];
      if (msg.role === 'assistant' && Array.isArray(msg.metadata?.suggestedActions) && msg.metadata!.suggestedActions!.length > 0) {
        return msg.metadata!.suggestedActions!;
      }
    }
    return STARTER_PROMPTS;
  })();

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <RNScrollView
        ref={scrollViewRef}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.titleRow}>
            <View style={styles.coachAvatar}>
              <Sparkles size={20} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>NutriBooth AI Coach</Text>
              <Text style={styles.subtitle}>
                Real-time biometric &amp; workout recovery intelligence
              </Text>
            </View>
          </View>
        </View>

        {/* Toast Banner */}
        {toastMessage && (
          <View style={styles.toastBanner}>
            <Text accessibilityLiveRegion="polite" style={styles.toastText}>{toastMessage}</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Dismiss message" onPress={() => setToastMessage(null)}>
              <Text style={styles.toastDismiss}>✕</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Live AI Coach Interactive Chat Card */}
        <AppCard padding="md" style={styles.chatCard}>
          <View style={styles.chatHeaderRow}>
            <View style={styles.chatHeaderLeft}>
              <View style={styles.contextualIconCircle}>
                <MessageSquare size={15} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.contextualTitle}>Live AI Health Coach</Text>
                <Text style={styles.contextualSub}>
                  {isAuthedChat
                    ? 'Personalized to your live diary, targets & kiosk menu'
                    : 'Sign in to ask about nutrition, workouts and meals'}
                </Text>
              </View>
            </View>
          </View>

          {isLoadingChat ? (
            <CardSkeleton height={110} style={{ marginVertical: 8 }} />
          ) : chatLoadError ? (
            <StateView
              variant="error"
              title="Couldn't load chat history"
              description={chatLoadError}
              actionLabel="Retry"
              onAction={loadCoachChat}
              style={{ marginVertical: 8 }}
            />
          ) : (
            <View style={styles.chatThread}>
              {chatMessages.length === 0 ? (
                <View style={styles.chatEmptyBox}>
                  <Text style={styles.chatEmptyText}>
                    Ask me about hitting your {targetProtein > 0 ? `${targetProtein}g` : 'daily'} protein goal, pre-workout snacks, or nearby kiosk picks.
                  </Text>
                </View>
              ) : (
                chatMessages.map((msg) => {
                  const isUser = msg.role === 'user';
                  return (
                    <View
                      key={msg.id}
                      style={[
                        styles.chatBubbleWrap,
                        isUser ? styles.chatBubbleWrapUser : styles.chatBubbleWrapAssistant,
                      ]}
                    >
                      <View
                        style={[
                          styles.chatBubble,
                          isUser ? styles.userBubble : styles.assistantBubble,
                        ]}
                      >
                        {renderFormattedCoachText(msg.content, isUser)}
                      </View>

                      {!isUser &&
                        Array.isArray(msg.metadata?.recommendedProducts) &&
                        msg.metadata!.recommendedProducts!.length > 0 && (
                          <View style={styles.chatProductChips}>
                            {msg.metadata!.recommendedProducts!.slice(0, 3).map((prod) => (
                              <TouchableOpacity
                                accessibilityRole="button"
                                key={prod.id}
                                activeOpacity={0.8}
                                onPress={() => router.push('/(order)')}
                                style={styles.chatProductChip}
                              >
                                <Dumbbell size={12} color={colors.primary} style={{ marginRight: 5 }} />
                                <Text style={styles.chatProductChipText} numberOfLines={1}>
                                  {prod.name}
                                  {typeof prod.protein === 'number' ? ` • ${prod.protein}g P` : ''}
                                  {typeof prod.price === 'number' ? ` • ₹${prod.price}` : ''}
                                </Text>
                              </TouchableOpacity>
                            ))}
                          </View>
                        )}
                    </View>
                  );
                })
              )}

              {isSendingChat && (
                <View style={[styles.chatBubbleWrap, styles.chatBubbleWrapAssistant]}>
                  <View style={[styles.chatBubble, styles.assistantBubble, styles.typingBubble]}>
                    <ActivityIndicator size="small" color={colors.primary} style={{ marginRight: 8 }} />
                    <Text style={styles.typingText}>Coach is thinking...</Text>
                  </View>
                </View>
              )}
            </View>
          )}

          {chatSendError && (
            <View style={styles.chatErrorBanner}>
              <Text accessibilityLiveRegion="polite" style={styles.chatErrorText}>{chatSendError}</Text>
              {lastFailedPrompt ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityState={{ disabled: isSendingChat }}
                  onPress={() => handleSendChat(lastFailedPrompt, true)}
                  disabled={isSendingChat}
                  style={styles.chatRetryPill}
                >
                  <Text style={styles.chatRetryText}>Retry</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Dismiss error"
                onPress={() => {
                  setChatSendError(null);
                  setLastFailedPrompt(null);
                }}
              >
                <Text style={styles.chatErrorDismiss}>✕</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Quick Prompt / Suggested Action Chips */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.promptChipsScroll}
          >
            {latestAssistantActions.slice(0, 4).map((prompt) => (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ disabled: isSendingChat }}
                key={prompt}
                activeOpacity={0.75}
                disabled={isSendingChat}
                onPress={() => handleSendChat(prompt)}
                style={styles.promptChip}
              >
                <Text style={styles.promptChipText}>{prompt}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {/* Chat Composer */}
          <RNView
            style={styles.composerRow}
            onLayout={(e: any) => {
              composerBottomYRef.current = e.nativeEvent.layout.y + e.nativeEvent.layout.height;
            }}
          >
            <TextInput
              accessibilityLabel="Message coach"
              style={styles.composerInput}
              value={chatInput}
              onChangeText={(val) => setChatInput(val.slice(0, 2000))}
              placeholder="Ask your NutriBooth Coach..."
              placeholderTextColor="#606D7B"
              returnKeyType="send"
              onSubmitEditing={() => handleSendChat()}
            />
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ disabled: !chatInput.trim() || isSendingChat }}
              accessibilityLabel="Send message"
              activeOpacity={0.85}
              disabled={!chatInput.trim() || isSendingChat}
              onPress={() => handleSendChat()}
              style={[
                styles.sendBtn,
                (!chatInput.trim() || isSendingChat) && styles.sendBtnDisabled,
              ]}
            >
              {isSendingChat ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Send size={16} color="#FFFFFF" />
              )}
            </TouchableOpacity>
          </RNView>
        </AppCard>

        {goalsLoadError && (
          <StateView
            variant="error"
            title="Could not sync coaching preferences"
            description={goalsLoadError}
            actionLabel="Retry"
            onAction={loadCoachPersonalization}
            style={{ marginBottom: spacing.md }}
          />
        )}

        {/* Progressive Contextual Coaching Personalization Card */}
        <AppCard padding="md" style={styles.contextualCard}>
          <View style={styles.contextualHeader}>
            <View style={styles.contextualTitleRow}>
              <View style={styles.contextualIconCircle}>
                <SlidersHorizontal size={16} color="#2F7D16" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.contextualTitle}>Personalize your coaching</Text>
                <Text style={styles.contextualSub}>What's your biggest hurdle?</Text>
              </View>
            </View>
          </View>

          {/* Hurdles Multi-Select Chips */}
          <Text style={styles.chipSectionLabel}>Select your current obstacles:</Text>
          <View style={styles.chipsWrap}>
            {HURDLES.map((hurdle) => {
              const isSelected = selectedHurdles.includes(hurdle);
              return (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  key={hurdle}
                  activeOpacity={0.75}
                  onPress={() => handleToggleHurdle(hurdle)}
                  style={[styles.chipPill, isSelected && styles.chipPillActive]}
                >
                  {isSelected && (
                    <CheckCircle2 size={12} color="#FFFFFF" style={{ marginRight: 4 }} />
                  )}
                  <Text style={[styles.chipText, isSelected && styles.chipTextActive]}>
                    {hurdle}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Focus Areas Multi-Select Chips */}
          <Text style={[styles.chipSectionLabel, { marginTop: spacing.md }]}>
            What do you want to focus on?
          </Text>
          <View style={styles.chipsWrap}>
            {FOCUS_AREAS.map((focus) => {
              const isSelected = selectedFocus.includes(focus);
              return (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  key={focus}
                  activeOpacity={0.75}
                  onPress={() => handleToggleFocus(focus)}
                  style={[styles.chipPill, isSelected && styles.chipPillActiveFocus]}
                >
                  {isSelected && (
                    <CheckCircle2 size={12} color="#FFFFFF" style={{ marginRight: 4 }} />
                  )}
                  <Text style={[styles.chipText, isSelected && styles.chipTextActive]}>
                    {focus}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Save Directly to PUT /api/mobile/nutrition/goals */}
          <AppButton
            label={savedSuccess ? 'Preferences Saved to Goals' : 'Save Coaching Personalization'}
            variant="primary"
            size="md"
            fullWidth
            loading={isSavingGoals}
            onPress={handleSaveCoachingFocus}
            leftIcon={
              savedSuccess ? (
                <CheckCircle2 size={15} color="#FFFFFF" />
              ) : (
                <Sparkles size={15} color="#FFFFFF" />
              )
            }
            style={[{ marginTop: spacing.md }, savedSuccess && { backgroundColor: '#059669' }]}
          />
        </AppCard>

        {/* 1. Daily Readiness & Metabolic State Card */}
        <AppCard padding="lg" style={styles.readinessCard}>
          <View style={styles.readinessTop}>
            <View style={styles.readinessScoreGroup}>
              <View style={styles.scoreCircle}>
                <Text style={styles.scoreNumber}>
                  {hasMacroTargets ? `${readinessScore}%` : '--'}
                </Text>
              </View>
              <View>
                <Text style={styles.readinessTitle}>
                  {!hasMacroTargets
                    ? 'Set Targets in Profile'
                    : readinessScore >= 80
                    ? 'Prime Recovery State'
                    : readinessScore >= 50
                    ? 'Steady Progress'
                    : 'Fueling Needed'}
                </Text>
                <Text style={styles.readinessSub}>
                  {activeBurned > 0 ? `${activeBurned} active kcal burned today` : 'Awaiting workout session sync'}
                </Text>
              </View>
            </View>
            <View style={styles.primeBadge}>
              <Text style={styles.primeBadgeText}>
                {!hasMacroTargets ? 'SETUP' : readinessScore >= 80 ? 'OPTIMAL' : 'ACTIVE'}
              </Text>
            </View>
          </View>

          <View style={styles.readinessStatsRow}>
            <View style={styles.readinessStat}>
              <Text style={styles.readinessStatLabel}>Glycogen Fuel</Text>
              <Text style={styles.readinessStatValue}>
                {targetCarbs > 0
                  ? `${Math.round(carbRatio * 100)}% (${effectiveCarbs}g / ${targetCarbs}g)`
                  : `${effectiveCarbs}g (No target)`}
              </Text>
            </View>
            <View style={styles.readinessStat}>
              <Text style={styles.readinessStatLabel}>Hydration Index</Text>
              <Text style={styles.readinessStatValue}>
                {Math.round(hydrationRatio * 100)}% ({(waterMl / 1000).toFixed(1)}L)
              </Text>
            </View>
            <View style={styles.readinessStat}>
              <Text style={styles.readinessStatLabel}>Active Burned</Text>
              <Text style={styles.readinessStatValue}>{activeBurned} kcal</Text>
            </View>
          </View>
        </AppCard>

        {/* Section Heading */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>Actionable Recovery Directives</Text>
          <Text style={styles.sectionSub}>Calculated from your live macro gaps</Text>
        </View>

        {/* Actionable Directive 1: Dynamic Protein Gap */}
        <AppCard padding="md" style={styles.card}>
          <View style={styles.ruleBadgeRow}>
            <View style={styles.highPriorityPill}>
              <Zap size={11} color="#B45309" style={{ marginRight: 4 }} />
              <Text style={styles.highPriorityText}>
                {targetProtein <= 0
                  ? 'PROTEIN TARGET UNSET'
                  : remainingProtein > 0
                  ? 'HIGH PRIORITY • PROTEIN REPAIR'
                  : 'GOAL ACHIEVED • MAINTENANCE'}
              </Text>
            </View>
            <Text style={styles.timestampText}>
              {targetProtein > 0 ? `${effectiveProtein}g / ${targetProtein}g Target` : `${effectiveProtein}g logged`}
            </Text>
          </View>

          <Text style={styles.insightTitle}>
            {targetProtein <= 0
              ? 'Set a daily protein target in Profile'
              : remainingProtein > 0
              ? `Protein Gap: ${remainingProtein}g remaining today`
              : `Protein Goal Met (${effectiveProtein}g logged)`}
          </Text>
          <Text style={styles.insightDesc}>
            {targetProtein <= 0
              ? 'Configure your calorie & macro targets in Profile so NutriBooth Coach can compute your live recovery gap.'
              : remainingProtein > 0
              ? `Based on your ${activeBurned} active kcal burned and current intake of ${effectiveProtein}g protein, you require ${remainingProtein}g more to maximize muscle protein synthesis and prevent DOMS.`
              : `You have successfully hit your daily ${targetProtein}g protein threshold. Maintain cellular hydration for optimal nutrient transport.`}
          </Text>

          {/* Recommended Real Kiosk Menu Item */}
          {recommendedMeal ? (
            <>
              <View style={styles.recommendedMealBox}>
                <Dumbbell size={16} color="#2F7D16" style={{ marginRight: 8 }} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.mealBoxTitle}>{recommendedMeal.name}</Text>
                  <Text style={styles.mealBoxSub}>
                    {recommendedMeal.proteinGrams}g Protein • {recommendedMeal.calories} kcal • {recommendedMeal.prepTimeMinutes}m at Kiosk (₹{recommendedMeal.price})
                  </Text>
                </View>
              </View>

              <AppButton
                label={`Add to Kiosk Cart (₹${recommendedMeal.price}) →`}
                variant="primary"
                size="sm"
                fullWidth
                onPress={handleOrderRecovery}
              />
            </>
          ) : (
            <AppButton
              label="Browse Kiosk Menu →"
              variant="outline"
              size="sm"
              fullWidth
              onPress={() => router.push('/(order)')}
            />
          )}
        </AppCard>

        {/* Actionable Directive 2: Dynamic Water & Hydration Gap */}
        <AppCard padding="md" style={styles.card}>
          <View style={styles.ruleBadgeRow}>
            <View style={styles.hydrationPill}>
              <Droplets size={11} color="#2563EB" style={{ marginRight: 4 }} />
              <Text style={styles.hydrationPillText}>HYDRATION PACER</Text>
            </View>
            <Text style={styles.timestampText}>Goal: {(effectiveWaterGoalMl / 1000).toFixed(1)}L</Text>
          </View>

          <Text style={styles.insightTitle}>
            Water Intake: {(waterMl / 1000).toFixed(2)}L / {(effectiveWaterGoalMl / 1000).toFixed(1)}L
          </Text>
          <Text style={styles.insightDesc}>
            {remainingWaterMl > 0
              ? `You are ${remainingWaterMl}ml away from your daily baseline. Intracellular fluid levels need replenishment${activeBurned > 0 ? ' after burning ' + activeBurned + ' kcal' : ''}.`
              : 'Hydration baseline complete! Excellent fluid replenishment for joint lubrication and nutrient transport.'}
          </Text>

          {/* Quick Water Log Buttons */}
          <View style={styles.waterButtonsRow}>
            <TouchableOpacity
              accessibilityRole="button"
              activeOpacity={0.7}
              onPress={() => handleAddWater(250)}
              style={styles.waterLogBtn}
            >
              <Plus size={14} color="#2F7D16" style={{ marginRight: 4 }} />
              <Text style={styles.waterLogText}>+250ml (1 Glass)</Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              activeOpacity={0.7}
              onPress={() => handleAddWater(500)}
              style={styles.waterLogBtn}
            >
              <Plus size={14} color="#2F7D16" style={{ marginRight: 4 }} />
              <Text style={styles.waterLogText}>+500ml (1 Bottle)</Text>
            </TouchableOpacity>
          </View>
        </AppCard>

        {/* Actionable Directive 3: Dynamic Carb Strategy */}
        <AppCard padding="md" style={styles.card}>
          <View style={styles.ruleBadgeRow}>
            <View style={styles.carbPill}>
              <CheckCircle2 size={11} color="#2F7D16" style={{ marginRight: 4 }} />
              <Text style={styles.carbPillText}>GLYCOGEN PACING</Text>
            </View>
            <Text style={styles.timestampText}>
              {targetCarbs > 0 ? `${effectiveCarbs}g / ${targetCarbs}g Target` : `${effectiveCarbs}g logged`}
            </Text>
          </View>

          <Text style={styles.insightTitle}>
            {targetCarbs <= 0
              ? 'Carb target not configured'
              : remainingCarbs > 0
              ? `Carb Reserve Gap: ${remainingCarbs}g remaining`
              : `Carb Intake Satisfied (${effectiveCarbs}g)`}
          </Text>
          <Text style={styles.insightDesc}>
            {targetCarbs <= 0
              ? 'Set your daily carbohydrate goal in Profile to track glycogen replenishment.'
              : remainingCarbs > 0
              ? `Consuming slow-digesting complex carbohydrates (like quinoa, brown rice, or oats) will refill glycogen stores for sustained energy output.`
              : `Your glycogen saturation is complete. Extra energy will support prolonged metabolic recovery.`}
          </Text>
        </AppCard>

        {/* Coach Knowledge Base / FAQs */}
        <View style={styles.faqSection}>
          <View style={styles.faqHeaderRow}>
            <HelpCircle size={16} color="#2F7D16" style={{ marginRight: 6 }} />
            <Text style={styles.faqTitle}>Ask Coach: Quick Nutrition Answers</Text>
          </View>

          {COACH_FAQS.map((faq, index) => {
            const isExpanded = activeFaq === index;
            return (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ expanded: isExpanded }}
                key={faq.question}
                activeOpacity={0.75}
                onPress={() => setActiveFaq(isExpanded ? null : index)}
                style={styles.faqCard}
              >
                <View style={styles.faqQuestionRow}>
                  <Text style={styles.faqQuestionText}>{faq.question}</Text>
                  <ChevronRight
                    size={16}
                    color="#6B7280"
                    style={{ transform: [{ rotate: isExpanded ? '90deg' : '0deg' }] }}
                  />
                </View>
                {isExpanded && (
                  <View style={styles.faqAnswerContainer}>
                    <Text style={styles.faqAnswerText}>{faq.answer}</Text>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </View>
      </RNScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FCFDFC',
  },
  scrollContent: {
    padding: spacing.lg,
    paddingBottom: 80,
  },
  header: {
    marginBottom: spacing.md,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  coachAvatar: {
    width: 40,
    height: 40,
    borderRadius: radii.round,
    backgroundColor: '#2F7D16',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  title: {
    fontSize: typography.sizes.lg,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
  },
  subtitle: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.regular,
    color: '#6B7280',
    marginTop: 2,
  },
  toastBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#EAF4E3',
    borderWidth: 1,
    borderColor: '#C6DED4',
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radii.md,
    marginBottom: spacing.md,
  },
  toastText: {
    flex: 1,
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.medium,
    color: '#2F7D16',
  },
  toastDismiss: {
    fontSize: typography.sizes.sm,
    color: '#2F7D16',
    fontFamily: typography.fontFamilies.bold,
    marginLeft: 8,
  },
  readinessCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    padding: spacing.lg,
    marginBottom: spacing.lg,
  },
  readinessTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  readinessScoreGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  scoreCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#EAF4E3',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#2F7D16',
  },
  scoreNumber: {
    fontSize: typography.sizes.sm,
    fontFamily: typography.fontFamilies.bold,
    color: '#2F7D16',
  },
  readinessTitle: {
    fontSize: typography.sizes.sm,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
  },
  readinessSub: {
    fontSize: 11,
    fontFamily: typography.fontFamilies.medium,
    color: '#6B7280',
  },
  primeBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  primeBadgeText: {
    fontSize: 10,
    fontFamily: typography.fontFamilies.bold,
    color: '#B45309',
  },
  readinessStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    paddingTop: spacing.sm,
  },
  readinessStat: {
    flex: 1,
  },
  readinessStatLabel: {
    fontSize: 10,
    fontFamily: typography.fontFamilies.medium,
    color: '#606D7B',
  },
  readinessStatValue: {
    fontSize: 11,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
    marginTop: 2,
  },
  sectionHeaderRow: {
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    fontSize: typography.sizes.md,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
  },
  sectionSub: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.regular,
    color: '#6B7280',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  ruleBadgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  highPriorityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  highPriorityText: {
    fontSize: 9,
    fontFamily: typography.fontFamilies.bold,
    color: '#B45309',
  },
  hydrationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  hydrationPillText: {
    fontSize: 9,
    fontFamily: typography.fontFamilies.bold,
    color: '#2563EB',
  },
  carbPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EAF4E3',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  carbPillText: {
    fontSize: 9,
    fontFamily: typography.fontFamilies.bold,
    color: '#2F7D16',
  },
  timestampText: {
    fontSize: 10,
    fontFamily: typography.fontFamilies.medium,
    color: '#606D7B',
  },
  insightTitle: {
    fontSize: typography.sizes.sm,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
    marginVertical: 4,
  },
  insightDesc: {
    fontSize: 12,
    fontFamily: typography.fontFamilies.regular,
    color: '#4B5563',
    lineHeight: 18,
    marginBottom: spacing.sm,
  },
  recommendedMealBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FCFDFC',
    borderRadius: radii.md,
    padding: spacing.sm,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: '#E5E7E2',
  },
  mealBoxTitle: {
    fontSize: 12,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
  },
  mealBoxSub: {
    fontSize: 10,
    fontFamily: typography.fontFamilies.medium,
    color: '#6B7280',
    marginTop: 1,
  },
  actionButton: {
    backgroundColor: '#2F7D16',
    borderRadius: radii.pill,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionButtonText: {
    color: '#FFFFFF',
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.bold,
  },
  waterButtonsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 6,
  },
  waterLogBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EAF4E3',
    borderRadius: radii.pill,
    paddingVertical: 7,
    paddingHorizontal: 12,
  },
  waterLogText: {
    fontSize: 11,
    fontFamily: typography.fontFamilies.bold,
    color: '#2F7D16',
  },
  faqSection: {
    marginTop: spacing.md,
    marginBottom: spacing.xl,
  },
  faqHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  faqTitle: {
    fontSize: typography.sizes.sm,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
  },
  faqCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    padding: spacing.md,
    marginBottom: 8,
  },
  faqQuestionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  faqQuestionText: {
    fontSize: 12,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
    flex: 1,
    paddingRight: 8,
  },
  faqAnswerContainer: {
    marginTop: spacing.sm,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  faqAnswerText: {
    fontSize: 11,
    fontFamily: typography.fontFamilies.regular,
    color: '#4B5563',
    lineHeight: 16,
  },
  contextualCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#C6DED4',
    padding: spacing.md,
    marginBottom: spacing.md,
    shadowColor: '#2F7D16',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  contextualHeader: {
    marginBottom: spacing.sm,
  },
  contextualTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  contextualIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#EAF4E3',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  contextualTitle: {
    fontSize: typography.sizes.sm,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
  },
  contextualSub: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.medium,
    color: '#2F7D16',
    marginTop: 1,
  },
  chipSectionLabel: {
    fontSize: 11,
    fontFamily: typography.fontFamilies.bold,
    color: '#374151',
    marginBottom: 6,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chipPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7E2',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.pill,
  },
  chipPillActive: {
    backgroundColor: '#2F7D16',
    borderColor: '#2F7D16',
  },
  chipPillActiveFocus: {
    backgroundColor: '#0F766E',
    borderColor: '#0F766E',
  },
  chipText: {
    fontSize: 11,
    fontFamily: typography.fontFamilies.medium,
    color: '#4B5563',
  },
  chipTextActive: {
    color: '#FFFFFF',
    fontFamily: typography.fontFamilies.bold,
  },
  saveCoachingBtn: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2F7D16',
    paddingVertical: 10,
    borderRadius: radii.pill,
  },
  saveCoachingBtnSuccess: {
    backgroundColor: '#059669',
  },
  saveCoachingBtnText: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.bold,
    color: '#FFFFFF',
  },
  chatCard: {
    borderColor: '#C6DED4',
    marginBottom: spacing.md,
  },
  chatHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  chatHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  chatThread: {
    gap: 8,
    marginBottom: spacing.sm,
  },
  chatEmptyBox: {
    backgroundColor: colors.brandGreenSoft,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
  },
  chatEmptyText: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.text.secondary,
  },
  chatBubbleWrap: {
    marginBottom: 4,
  },
  chatBubbleWrapUser: {
    alignItems: 'flex-end',
  },
  chatBubbleWrapAssistant: {
    alignItems: 'flex-start',
  },
  chatBubble: {
    maxWidth: '88%',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  userBubble: {
    backgroundColor: colors.primary,
    borderBottomRightRadius: 4,
  },
  assistantBubble: {
    backgroundColor: colors.brandGreenSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderBottomLeftRadius: 4,
  },
  userBubbleText: {
    fontSize: 13,
    lineHeight: 18,
    color: '#FFFFFF',
  },
  assistantBubbleText: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.text.primary,
  },
  typingBubble: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  typingText: {
    fontSize: 12,
    color: colors.text.secondary,
    fontStyle: 'italic',
  },
  chatProductChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
  },
  chatProductChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#C6DED4',
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
    maxWidth: '100%',
  },
  chatProductChipText: {
    fontSize: 11,
    fontWeight: typography.weights.bold,
    color: colors.primaryDeep,
  },
  chatErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.status.errorBg,
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: radii.md,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginBottom: spacing.sm,
  },
  chatErrorText: {
    flex: 1,
    fontSize: 11,
    color: colors.status.error,
  },
  chatRetryPill: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: radii.pill,
    paddingHorizontal: 9,
    paddingVertical: 3,
    marginLeft: 8,
  },
  chatRetryText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.status.error,
  },
  chatErrorDismiss: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.status.error,
    marginLeft: 8,
  },
  promptChipsScroll: {
    gap: 6,
    paddingVertical: 4,
    marginBottom: spacing.sm,
  },
  promptChip: {
    backgroundColor: colors.brandGreenLight,
    borderWidth: 1,
    borderColor: '#C6DED4',
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  promptChipText: {
    fontSize: 11,
    fontWeight: typography.weights.semiBold,
    color: colors.primaryDeep,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  composerInput: {
    flex: 1,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.borderDark,
    borderRadius: radii.pill,
    paddingHorizontal: 14,
    paddingVertical: 9,
    fontSize: 13,
    color: colors.text.primary,
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    opacity: 0.45,
  },
});
