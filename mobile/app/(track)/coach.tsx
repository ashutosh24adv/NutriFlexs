import React, { useState, useEffect, useCallback } from 'react';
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
import { useRouter } from 'expo-router';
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
import { useHealthSync } from '../../src/services/useHealthSync';
import { useDiaryStore } from '../../src/store/diaryStore';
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
      'Prioritize high-density vegetarian sources: Low-fat Paneer (20g/100g), Soya chunks (52g/100g), Greek Yogurt (10g/100g), and 1 scoop of NutriFlexs Plant/Whey isolate (26g). Combining legumes with grains ensures complete amino acid profiles.',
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

interface KioskRecommendation {
  id: string;
  name: string;
  proteinGrams: number;
  calories: number;
  prepTimeMinutes: number;
  price: number;
  description: string;
}

const KIOSK_RECOVERY_ITEMS: KioskRecommendation[] = [
  {
    id: '4',
    name: 'Whey Isolate Berry Blast Recovery',
    proteinGrams: 36,
    calories: 280,
    prepTimeMinutes: 5,
    price: 229,
    description: 'Hydrolyzed whey isolate, blueberries, strawberries, almond milk.',
  },
  {
    id: '1',
    name: 'High Protein Peanut Butter Banana Shake',
    proteinGrams: 32,
    calories: 420,
    prepTimeMinutes: 5,
    price: 199,
    description: 'Raw whey isolate, roasted peanut butter, banana, chia seeds.',
  },
  {
    id: '2',
    name: 'Low-Fat Paneer Quinoa Power Bowl',
    proteinGrams: 28,
    calories: 380,
    prepTimeMinutes: 7,
    price: 249,
    description: 'Low-fat malai paneer, quinoa, broccoli, bell peppers, mint dip.',
  },
  {
    id: '3',
    name: 'Cold-Pressed Citrus Electrolyte Booster',
    proteinGrams: 4,
    calories: 120,
    prepTimeMinutes: 3,
    price: 149,
    description: 'Valencia orange, amla, pink salt, fresh tender coconut water.',
  },
];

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
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <Text style={isUser ? styles.userBubbleText : styles.assistantBubbleText}>
      {parts.map((part, idx) => {
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
          return (
            <Text key={idx} style={{ fontWeight: '700' }}>
              {part.slice(2, -2)}
            </Text>
          );
        }
        return <Text key={idx}>{part}</Text>;
      })}
    </Text>
  );
}

export default function TrackCoachScreen() {
  const router = useRouter();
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
  const [isAuthedChat, setIsAuthedChat] = useState<boolean>(false);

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

  useEffect(() => {
    loadCoachPersonalization();
    loadCoachChat();
  }, [loadCoachPersonalization, loadCoachChat]);

  const handleSendChat = async (overrideMessage?: string) => {
    const trimmed = (overrideMessage ?? chatInput).trim();
    if (!trimmed || isSendingChat) return;

    const optimisticUserMsg: CoachChatMessage = {
      id: `user_${Date.now()}`,
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };

    if (!overrideMessage) {
      setChatInput('');
    }
    setChatSendError(null);
    setChatMessages((prev) => [...prev, optimisticUserMsg]);
    setIsSendingChat(true);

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
      } else {
        throw new Error(payload?.error || 'AI Coach did not return a reply.');
      }
    } catch (err: any) {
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

  const { targets, telemetry } = useHealthSync();
  const {
    todayCalories,
    todayProtein,
    todayCarbs,
    waterMl,
    waterGoalMl,
    addWater,
  } = useDiaryStore();

  const targetProtein = targets.proteinGrams || 0;
  const targetCalories = targets.calories || 0;
  const targetCarbs = targets.carbsGrams || 0;
  const activeBurned = telemetry.activeBurned || 0;

  // Real remaining macro gap calculations
  const remainingProtein = Math.max(0, targetProtein - todayProtein);
  const remainingCalories = Math.max(0, targetCalories - todayCalories + activeBurned);
  const remainingCarbs = Math.max(0, targetCarbs - todayCarbs);
  const remainingWaterMl = Math.max(0, waterGoalMl - waterMl);

  // Pick real kiosk item matching user's remaining gap
  const recommendedMeal: KioskRecommendation = (() => {
    if (remainingProtein >= 30) {
      return KIOSK_RECOVERY_ITEMS[0]; // 36g protein Berry Blast
    } else if (remainingProtein >= 20) {
      return remainingCalories >= 400
        ? KIOSK_RECOVERY_ITEMS[1] // 32g protein PB Shake
        : KIOSK_RECOVERY_ITEMS[2]; // 28g protein Power Bowl
    } else if (remainingWaterMl > 1000) {
      return KIOSK_RECOVERY_ITEMS[3]; // Citrus Electrolyte Booster
    }
    return KIOSK_RECOVERY_ITEMS[0];
  })();

  const handleAddWater = (ml: number) => {
    addWater(ml);
    const updated = waterMl + ml;
    setToastMessage(`Logged +${ml}ml water! Today's total: ${(updated / 1000).toFixed(2)}L / ${(waterGoalMl / 1000).toFixed(1)}L`);
  };

  const handleOrderRecovery = () => {
    setToastMessage(`Added ${recommendedMeal.name} to kiosk order!`);
    router.push('/(order)');
  };

  // Readiness calculation based on hydration & macro balance
  const hydrationRatio = Math.min(1, waterMl / Math.max(1, waterGoalMl));
  const proteinRatio = Math.min(1, todayProtein / Math.max(1, targetProtein));
  const carbRatio = Math.min(1, todayCarbs / Math.max(1, targetCarbs));
  const readinessScore = Math.round((hydrationRatio * 35) + (proteinRatio * 35) + (carbRatio * 30));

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
      <ScrollView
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
              <Text style={styles.title}>NutriFlexs AI Coach</Text>
              <Text style={styles.subtitle}>
                Real-time biometric &amp; workout recovery intelligence
              </Text>
            </View>
          </View>
        </View>

        {/* Toast Banner */}
        {toastMessage && (
          <View style={styles.toastBanner}>
            <Text style={styles.toastText}>{toastMessage}</Text>
            <TouchableOpacity onPress={() => setToastMessage(null)}>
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
                    : 'Ask nutrition, workout & kiosk meal questions'}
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
                    Ask me about hitting your {targetProtein > 0 ? `${targetProtein}g` : 'daily'} protein goal, pre-workout snacks, or Cult.fit kiosk picks.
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
              <Text style={styles.chatErrorText}>{chatSendError}</Text>
              <TouchableOpacity onPress={() => setChatSendError(null)}>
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
          <View style={styles.composerRow}>
            <TextInput
              style={styles.composerInput}
              value={chatInput}
              onChangeText={(val) => setChatInput(val.slice(0, 2000))}
              placeholder="Ask your NutriFlexs Coach..."
              placeholderTextColor="#9CA3AF"
              returnKeyType="send"
              onSubmitEditing={() => handleSendChat()}
            />
            <TouchableOpacity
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
          </View>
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
                <Text style={styles.scoreNumber}>{readinessScore > 0 ? `${readinessScore}%` : '50%'}</Text>
              </View>
              <View>
                <Text style={styles.readinessTitle}>
                  {readinessScore >= 80 ? 'Prime Recovery State' : readinessScore >= 50 ? 'Steady Progress' : 'Fueling Needed'}
                </Text>
                <Text style={styles.readinessSub}>
                  {activeBurned > 0 ? `${activeBurned} active kcal burned today` : 'Awaiting workout session sync'}
                </Text>
              </View>
            </View>
            <View style={styles.primeBadge}>
              <Text style={styles.primeBadgeText}>
                {readinessScore >= 80 ? 'OPTIMAL' : 'ACTIVE'}
              </Text>
            </View>
          </View>

          <View style={styles.readinessStatsRow}>
            <View style={styles.readinessStat}>
              <Text style={styles.readinessStatLabel}>Glycogen Fuel</Text>
              <Text style={styles.readinessStatValue}>
                {Math.round(carbRatio * 100)}% ({todayCarbs}g / {targetCarbs}g)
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
                {remainingProtein > 0 ? 'HIGH PRIORITY • PROTEIN REPAIR' : 'GOAL ACHIEVED • MAINTENANCE'}
              </Text>
            </View>
            <Text style={styles.timestampText}>
              {todayProtein}g / {targetProtein}g Target
            </Text>
          </View>

          <Text style={styles.insightTitle}>
            {remainingProtein > 0
              ? `Protein Gap: ${remainingProtein}g remaining today`
              : `Protein Goal Met (${todayProtein}g logged)`}
          </Text>
          <Text style={styles.insightDesc}>
            {remainingProtein > 0
              ? `Based on your ${activeBurned} active kcal burned and current intake of ${todayProtein}g protein, you require ${remainingProtein}g more to maximize muscle protein synthesis and prevent DOMS.`
              : `You have successfully hit your daily ${targetProtein}g protein threshold. Maintain cellular hydration for optimal nutrient transport.`}
          </Text>

          {/* Recommended Real Kiosk Menu Item */}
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
            label={`Order at Cult.fit Kiosk (${recommendedMeal.prepTimeMinutes}m Express Pickup) →`}
            variant="primary"
            size="sm"
            fullWidth
            onPress={handleOrderRecovery}
          />
        </AppCard>

        {/* Actionable Directive 2: Dynamic Water & Hydration Gap */}
        <AppCard padding="md" style={styles.card}>
          <View style={styles.ruleBadgeRow}>
            <View style={styles.hydrationPill}>
              <Droplets size={11} color="#2563EB" style={{ marginRight: 4 }} />
              <Text style={styles.hydrationPillText}>HYDRATION PACER</Text>
            </View>
            <Text style={styles.timestampText}>Goal: {(waterGoalMl / 1000).toFixed(1)}L</Text>
          </View>

          <Text style={styles.insightTitle}>
            Water Intake: {(waterMl / 1000).toFixed(2)}L / {(waterGoalMl / 1000).toFixed(1)}L
          </Text>
          <Text style={styles.insightDesc}>
            {remainingWaterMl > 0
              ? `You are ${remainingWaterMl}ml away from your daily baseline. Intracellular fluid levels need replenishment${activeBurned > 0 ? ' after burning ' + activeBurned + ' kcal' : ''}.`
              : 'Hydration baseline complete! Excellent fluid replenishment for joint lubrication and nutrient transport.'}
          </Text>

          {/* Quick Water Log Buttons */}
          <View style={styles.waterButtonsRow}>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => handleAddWater(250)}
              style={styles.waterLogBtn}
            >
              <Plus size={14} color="#2F7D16" style={{ marginRight: 4 }} />
              <Text style={styles.waterLogText}>+250ml (1 Glass)</Text>
            </TouchableOpacity>

            <TouchableOpacity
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
              {todayCarbs}g / {targetCarbs}g Target
            </Text>
          </View>

          <Text style={styles.insightTitle}>
            {remainingCarbs > 0
              ? `Carb Reserve Gap: ${remainingCarbs}g remaining`
              : `Carb Intake Satisfied (${todayCarbs}g)`}
          </Text>
          <Text style={styles.insightDesc}>
            {remainingCarbs > 0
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
      </ScrollView>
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
    color: '#9CA3AF',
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
    color: '#9CA3AF',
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
