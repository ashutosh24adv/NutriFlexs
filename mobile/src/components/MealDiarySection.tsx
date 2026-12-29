import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  Modal,
  Alert,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, useThemeColors } from '../theme/colors';
import { typography } from '../theme/typography';
import { spacing } from '../theme/spacing';
import { radii } from '../theme/radii';
import { getLocalDateString } from '../utils/date';
import { getFoodIconStyle } from '../services/meal-v2/foodIcons';

export type DiarySlot =
  | 'Breakfast'
  | 'Morning Snack'
  | 'Lunch'
  | 'Evening Snack'
  | 'Dinner'
  | 'Snacks';

export type TimelineSlot = 'Breakfast' | 'Lunch' | 'Snacks' | 'Dinner';

export interface MealMacro {
  protein: number;
  carbs: number;
  fat: number;
}

export interface MealPortionMeta {
  quantity?: number;
  unit?: string;
  utensilType?: string;
  utensilSize?: string;
  fillFraction?: number;
  volumeMl?: number | null;
  grams?: number | null;
  conversionSource?: string;
  isEstimated?: boolean;
  label?: string;
  tadkaLevel?: string | null;
  gheeApplied?: boolean;
  [key: string]: any;
}

export interface MealHistoryItem {
  id: string;
  clientLogId?: string | null;
  serverId?: string | null;
  syncStatus?: 'pending' | 'syncing' | 'synced' | 'failed';
  category: DiarySlot | 'Post-Workout' | string;
  categoryLabel?: string;
  time?: string;
  title: string;
  subtitle?: string;
  servingDesc?: string;
  portion?: string;
  calories: number;
  macros: MealMacro;
  autoLoggedFromOrder?: boolean;
  // Smart Meal Logger V2 optional metadata
  dateStr?: string;
  loggedAt?: string;
  foodName?: string;
  foodItemId?: string | null;
  quantity?: number;
  unit?: string;
  gramsCalculated?: number | null;
  noteText?: string | null;
  photoUri?: string | null;
  mealGroupId?: string | null;
  logSource?: string | null;
  portionMeta?: MealPortionMeta | null;
  variantHint?: string | null;
  isEstimated?: boolean;
  isVerified?: boolean;
}

export interface MealDateGroup {
  date: string;
  totalCalories: number;
  meals: MealHistoryItem[];
}

export interface MealDiarySectionProps {
  meals?: MealHistoryItem[];
  groups?: MealDateGroup[];
  onPressMeal?: (meal: MealHistoryItem) => void;
  onAddMeal?: (slot: DiarySlot | string) => void;
  onLogMeal?: (slot?: DiarySlot | string) => void;
  onDeleteMeal?: (mealId: string, meal?: MealHistoryItem) => void;
  calorieTargets?: Partial<Record<DiarySlot, number>>;
  dailyCalorieBudget?: number;
  // Smart Meal Logger V2 editorial timeline props
  selectedDateStr?: string;
  onDateChange?: (dateStr: string) => void;
  recentDates?: string[];
  onRecordMeal?: (
    slot?: TimelineSlot,
    mode?: 'note' | 'search' | 'quick-add',
    initialNote?: string
  ) => void;
  onEditMeals?: (meals: MealHistoryItem[]) => void;
  onRepeatMeals?: (meals: MealHistoryItem[], targetSlot: TimelineSlot) => void;
  onScanMeal?: (slot: TimelineSlot) => void;
  onOpenKitchen?: () => void;
  isLoadingDate?: boolean;
}

interface TimelineSlotDef {
  key: TimelineSlot;
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  emoji: string;
  timeHint: string;
  emptyPrompt: string;
}

const TIMELINE_SLOTS: TimelineSlotDef[] = [
  {
    key: 'Breakfast',
    title: 'Breakfast',
    icon: 'sunny-outline',
    emoji: '🌅',
    timeHint: '8:30 AM',
    emptyPrompt: 'What did you have?',
  },
  {
    key: 'Lunch',
    title: 'Lunch',
    icon: 'restaurant-outline',
    emoji: '🍲',
    timeHint: '1:15 PM',
    emptyPrompt: 'What did you have?',
  },
  {
    key: 'Snacks',
    title: 'Snacks',
    icon: 'cafe-outline',
    emoji: '🥜',
    timeHint: '4:00 PM',
    emptyPrompt: 'What did you have?',
  },
  {
    key: 'Dinner',
    title: 'Dinner',
    icon: 'moon-outline',
    emoji: '🌙',
    timeHint: '8:00 PM',
    emptyPrompt: 'What did you have?',
  },
];

function isMorningTime(timeStr?: string): boolean {
  if (!timeStr) return false;
  const lower = timeStr.toLowerCase();
  if (lower.includes('am')) return true;
  const match = timeStr.match(/^(\d{1,2}):/);
  if (match) {
    const hour = parseInt(match[1], 10);
    return hour >= 5 && hour < 12;
  }
  return false;
}

export const getSlotForMeal = (category?: string, time?: string): DiarySlot => {
  const cat = (category || '').toLowerCase().trim();
  if (cat.includes('breakfast')) return 'Breakfast';
  if (cat.includes('morning') || cat.includes('am snack')) return 'Morning Snack';
  if (cat.includes('lunch')) return 'Lunch';
  if (cat.includes('dinner') || cat.includes('supper')) return 'Dinner';
  if (cat.includes('evening') || cat.includes('pm snack') || cat.includes('night snack')) {
    return 'Evening Snack';
  }
  if (cat.includes('workout') || cat.includes('shake')) {
    return isMorningTime(time) ? 'Morning Snack' : 'Evening Snack';
  }
  if (cat.includes('snack')) {
    return isMorningTime(time) ? 'Morning Snack' : 'Evening Snack';
  }
  return 'Lunch';
};

function getTimelineSlot(category?: string, time?: string): TimelineSlot {
  const slot = getSlotForMeal(category, time);
  if (slot === 'Breakfast' || slot === 'Lunch' || slot === 'Dinner') return slot;
  return 'Snacks';
}

function parseLocalDateStr(dateStr: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (match) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }
  const fallback = new Date(dateStr);
  return Number.isNaN(fallback.getTime()) ? new Date() : fallback;
}

function shiftDateStr(dateStr: string, deltaDays: number): string {
  const d = parseLocalDateStr(dateStr);
  d.setDate(d.getDate() + deltaDays);
  return getLocalDateString(d);
}

function getDateHeading(dateStr: string, todayStr: string): { heading: string; subdate: string } {
  const d = parseLocalDateStr(dateStr);
  const subdate = d.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  if (dateStr === todayStr) {
    return { heading: 'Today', subdate };
  }
  const yesterdayStr = shiftDateStr(todayStr, -1);
  if (dateStr === yesterdayStr) {
    return { heading: 'Yesterday', subdate };
  }
  const heading = d.toLocaleDateString('en-IN', { weekday: 'long' });
  return { heading, subdate };
}

function getLastNDays(todayStr: string, count: number): { dateStr: string; dayNum: number; weekdayShort: string; monthShort: string }[] {
  const items: { dateStr: string; dayNum: number; weekdayShort: string; monthShort: string }[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const ds = shiftDateStr(todayStr, -i);
    const d = parseLocalDateStr(ds);
    items.push({
      dateStr: ds,
      dayNum: d.getDate(),
      weekdayShort: d.toLocaleDateString('en-IN', { weekday: 'short' }),
      monthShort: d.toLocaleDateString('en-IN', { month: 'short' }),
    });
  }
  return items;
}

function cleanItemDisplayName(meal: MealHistoryItem): string {
  if (meal.foodName && meal.foodName.trim().length > 0) {
    return meal.foodName.trim();
  }
  // Strip trailing "(2× piece)" style suffixes if present in title
  const stripped = (meal.title || '').replace(/\s*\([^)]*[×x][^)]*\)\s*$/i, '').trim();
  return stripped || meal.title || 'Logged food';
}

function formatItemServing(meal: MealHistoryItem): string {
  const name = cleanItemDisplayName(meal);
  if (meal.portionMeta?.label) {
    return `${meal.portionMeta.label} ${name.toLowerCase()}`;
  }
  if (meal.servingDesc && meal.servingDesc.trim()) {
    return `${meal.servingDesc.trim()} ${name.toLowerCase()}`;
  }
  if (meal.portion && meal.portion.trim()) {
    return `${meal.portion.trim()} ${name.toLowerCase()}`;
  }
  if (meal.quantity != null && meal.unit) {
    const q = Number(meal.quantity);
    const qLabel = Number.isInteger(q) ? String(q) : String(Math.round(q * 100) / 100);
    return `${qLabel} ${meal.unit} ${name.toLowerCase()}`;
  }
  if (meal.gramsCalculated != null && meal.gramsCalculated > 0) {
    return `${Math.round(meal.gramsCalculated)}g ${name.toLowerCase()}`;
  }
  return name;
}

function buildGroupHeadline(meals: MealHistoryItem[]): string {
  const names = meals.map(cleanItemDisplayName).filter(Boolean);
  if (names.length === 0) return 'Logged meal';
  if (names.length === 1) return names[0];
  if (names.length <= 4) {
    return names
      .map((n, i) => (i === 0 ? n : n.charAt(0).toLowerCase() + n.slice(1)))
      .join(', ');
  }
  const head = names
    .slice(0, 3)
    .map((n, i) => (i === 0 ? n : n.charAt(0).toLowerCase() + n.slice(1)))
    .join(', ');
  return `${head} +${names.length - 3} more`;
}

function buildGroupBreakdown(meals: MealHistoryItem[]): string | null {
  if (meals.length === 1) {
    const m = meals[0];
    if (m.portionMeta?.label) {
      const grams = m.gramsCalculated ?? m.portionMeta.grams;
      return grams ? `${m.portionMeta.label} · ${Math.round(grams)} g` : m.portionMeta.label;
    }
    if (m.servingDesc || m.portion) return m.servingDesc || m.portion || null;
    if (m.quantity != null && m.unit) {
      const q = Number(m.quantity);
      const qLabel = Number.isInteger(q) ? String(q) : String(Math.round(q * 100) / 100);
      const grams = m.gramsCalculated ? ` · ${Math.round(m.gramsCalculated)} g` : '';
      return `${qLabel} ${m.unit}${grams}`;
    }
    if (m.subtitle && m.subtitle.trim()) return m.subtitle.trim();
    return null;
  }
  return meals.map(formatItemServing).join(' · ');
}

interface MealGroupEntry {
  key: string;
  meals: MealHistoryItem[];
  primary: MealHistoryItem;
  totalCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
  hasEstimated: boolean;
  hasKioskOrder: boolean;
  syncStatus?: 'pending' | 'syncing' | 'synced' | 'failed';
  photoUri: string | null;
  noteText: string | null;
  timeStr?: string;
}

function groupMealsByGroupId(slotMeals: MealHistoryItem[]): MealGroupEntry[] {
  const orderedKeys: string[] = [];
  const buckets = new Map<string, MealHistoryItem[]>();

  for (let i = 0; i < slotMeals.length; i++) {
    const meal = slotMeals[i];
    const key = meal.mealGroupId
      ? `grp:${meal.mealGroupId}`
      : `single:${meal.id || meal.clientLogId || i}`;
    const existing = buckets.get(key);
    if (existing) {
      existing.push(meal);
    } else {
      orderedKeys.push(key);
      buckets.set(key, [meal]);
    }
  }

  return orderedKeys.map((key) => {
    const list = buckets.get(key) || [];
    const primary = list[0];
    const totalCalories = Math.round(list.reduce((s, m) => s + (m.calories || 0), 0));
    const totalProtein = Math.round(list.reduce((s, m) => s + (m.macros?.protein || 0), 0) * 10) / 10;
    const totalCarbs = Math.round(list.reduce((s, m) => s + (m.macros?.carbs || 0), 0) * 10) / 10;
    const totalFat = Math.round(list.reduce((s, m) => s + (m.macros?.fat || 0), 0) * 10) / 10;
    const hasEstimated = list.some(
      (m) => Boolean(m.isEstimated) || Boolean(m.portionMeta?.isEstimated)
    );
    const hasKioskOrder = list.some((m) => Boolean(m.autoLoggedFromOrder));
    const syncStatus: MealGroupEntry['syncStatus'] = list.some((m) => m.syncStatus === 'failed')
      ? 'failed'
      : list.some((m) => m.syncStatus === 'syncing')
      ? 'syncing'
      : list.some((m) => m.syncStatus === 'pending')
      ? 'pending'
      : undefined;
    const photoUri = list.find((m) => Boolean(m.photoUri))?.photoUri || null;
    const rawNote = list.find((m) => typeof m.noteText === 'string' && m.noteText.trim().length > 0)?.noteText?.trim() || null;
    const headline = buildGroupHeadline(list);
    const noteText =
      rawNote &&
      rawNote.length <= 140 &&
      rawNote.toLowerCase() !== headline.toLowerCase()
        ? rawNote
        : null;

    return {
      key,
      meals: list,
      primary,
      totalCalories,
      totalProtein,
      totalCarbs,
      totalFat,
      hasEstimated,
      hasKioskOrder,
      syncStatus,
      photoUri,
      noteText,
      timeStr: primary?.time,
    };
  });
}

function formatMacroNum(val: number): string {
  return Number.isInteger(val) ? String(val) : String(Math.round(val * 10) / 10);
}

/**
 * MealDiarySection — Editorial journal-style Food Diary timeline
 * matching NutriBooth's warm calm aesthetic (ref: 03 — Food Diary).
 */
export const MealDiarySection: React.FC<MealDiarySectionProps> = ({
  meals,
  groups,
  onPressMeal,
  onAddMeal,
  onLogMeal,
  onDeleteMeal,
  calorieTargets,
  dailyCalorieBudget,
  selectedDateStr,
  onDateChange,
  recentDates,
  onRecordMeal,
  onEditMeals,
  onRepeatMeals,
  onScanMeal,
  onOpenKitchen,
  isLoadingDate,
}) => {
  const theme = useThemeColors();
  const [calendarVisible, setCalendarVisible] = useState(false);

  const todayStr = getLocalDateString();
  const activeDateStr = selectedDateStr || todayStr;
  const isToday = activeDateStr === todayStr;
  const { heading: dateHeading, subdate: dateSublabel } = useMemo(
    () => getDateHeading(activeDateStr, todayStr),
    [activeDateStr, todayStr]
  );

  const recentSet = useMemo(() => new Set(recentDates || []), [recentDates]);
  const last14Days = useMemo(() => getLastNDays(todayStr, 14), [todayStr]);

  const allMeals: MealHistoryItem[] = useMemo(
    () => meals ?? (groups && groups.length > 0 ? groups.flatMap((g) => g.meals) : []),
    [meals, groups]
  );

  const totalDayCalories = useMemo(
    () => Math.round(allMeals.reduce((sum, m) => sum + (m.calories || 0), 0)),
    [allMeals]
  );

  const handleRecordSlot = (
    slot?: TimelineSlot,
    mode: 'note' | 'search' | 'quick-add' = 'note',
    initialNote?: string
  ) => {
    if (onRecordMeal) {
      onRecordMeal(slot, mode, initialNote);
    } else if (onAddMeal && slot) {
      onAddMeal(slot);
    } else if (onLogMeal) {
      onLogMeal(slot);
    }
  };

  const handleScanSlot = (slot: TimelineSlot) => {
    if (onScanMeal) {
      onScanMeal(slot);
    } else {
      handleRecordSlot(slot, 'note');
    }
  };

  const handleEditGroup = (entry: MealGroupEntry) => {
    if (onEditMeals) {
      onEditMeals(entry.meals);
    } else if (onPressMeal) {
      onPressMeal(entry.primary);
    }
  };

  const handleDeleteGroup = (entry: MealGroupEntry) => {
    if (!onDeleteMeal) return;
    const headline = buildGroupHeadline(entry.meals);
    const body =
      entry.meals.length > 1
        ? `Remove all ${entry.meals.length} items from "${headline}" (${entry.totalCalories} kcal)?`
        : `Remove "${headline}" (${entry.totalCalories} kcal) from your diary?`;
    Alert.alert('Delete meal entry?', body, [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          for (const m of entry.meals) {
            onDeleteMeal(m.id, m);
          }
        },
      },
    ]);
  };

  const getNodeStyle = (slotKey: TimelineSlot, hasMeals: boolean) => {
    if (slotKey === 'Breakfast') {
      return {
        backgroundColor: hasMeals ? '#D4A12A' : theme.rewardsGoldBg,
        borderColor: hasMeals ? '#D4A12A' : '#D4A12A',
      };
    }
    if (slotKey === 'Lunch') {
      return {
        backgroundColor: hasMeals ? theme.primary : theme.brandGreenLight,
        borderColor: theme.primary,
      };
    }
    if (slotKey === 'Snacks') {
      return {
        backgroundColor: hasMeals ? theme.primary : theme.surface,
        borderColor: hasMeals ? theme.primary : theme.borderDark,
      };
    }
    // Dinner
    return {
      backgroundColor: hasMeals ? theme.primaryDeep : theme.surface,
      borderColor: hasMeals ? theme.primaryDeep : '#8DA396',
    };
  };

  const getSlotTarget = (slotKey: TimelineSlot): number => {
    if (calorieTargets && calorieTargets[slotKey] != null) {
      return calorieTargets[slotKey]!;
    }
    if (dailyCalorieBudget && dailyCalorieBudget > 0) {
      if (slotKey === 'Breakfast') return Math.round(dailyCalorieBudget * 0.25);
      if (slotKey === 'Lunch') return Math.round(dailyCalorieBudget * 0.3);
      if (slotKey === 'Snacks') return Math.round(dailyCalorieBudget * 0.2);
      return Math.round(dailyCalorieBudget * 0.25);
    }
    return 0;
  };

  const canGoNext = activeDateStr < todayStr;
  const canNavigateDate = Boolean(onDateChange);

  return (
    <View style={[styles.container, { backgroundColor: 'transparent' }]}>
      {/* Editorial Journal Header */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Text style={[styles.dateHeading, { color: theme.primary }]}>{dateHeading}</Text>
          <View style={styles.dateSubRow}>
            <Text style={[styles.dateSublabel, { color: theme.text.secondary }]}>{dateSublabel}</Text>
            {totalDayCalories > 0 && (
              <Text style={[styles.dayCaloriePill, { color: theme.text.secondary }]}>
                {` · ${totalDayCalories} kcal`}
              </Text>
            )}
            {isLoadingDate && (
              <ActivityIndicator
                size="small"
                color={theme.primary}
                style={{ marginLeft: 8 }}
              />
            )}
          </View>
        </View>

        <View style={styles.headerControls}>
          {canNavigateDate && (
            <View style={[styles.dayStepper, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Previous day"
                activeOpacity={0.7}
                onPress={() => onDateChange?.(shiftDateStr(activeDateStr, -1))}
                style={styles.stepperBtn}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 2 }}
              >
                <Ionicons name="chevron-back" size={18} color={theme.primary} />
              </TouchableOpacity>
              <View style={[styles.stepperDivider, { backgroundColor: theme.border }]} />
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Next day"
                disabled={!canGoNext}
                activeOpacity={0.7}
                onPress={() => {
                  if (canGoNext) onDateChange?.(shiftDateStr(activeDateStr, 1));
                }}
                style={[styles.stepperBtn, !canGoNext && styles.stepperBtnDisabled]}
                hitSlop={{ top: 6, bottom: 6, left: 2, right: 6 }}
              >
                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={canGoNext ? theme.primary : theme.borderDark}
                />
              </TouchableOpacity>
            </View>
          )}

          {canNavigateDate && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Open diary calendar"
              activeOpacity={0.75}
              onPress={() => setCalendarVisible(true)}
              style={[
                styles.calendarBtn,
                { backgroundColor: theme.brandGreenSoft, borderColor: theme.border },
              ]}
            >
              <Ionicons name="calendar-outline" size={20} color={theme.primary} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Optional My Kitchen quick link */}
      {onOpenKitchen && (
        <View style={styles.kitchenRow}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Open My Kitchen utensil sizes"
            activeOpacity={0.7}
            onPress={onOpenKitchen}
            style={[
              styles.kitchenChip,
              { backgroundColor: theme.brandGreenSoft, borderColor: theme.border },
            ]}
          >
            <Ionicons name="restaurant-outline" size={13} color={theme.primary} style={{ marginRight: 5 }} />
            <Text style={[styles.kitchenChipText, { color: theme.primary }]}>
              My Kitchen · Utensil sizes
            </Text>
            <Ionicons name="chevron-forward" size={13} color={theme.text.secondary} style={{ marginLeft: 3 }} />
          </TouchableOpacity>
        </View>
      )}

      {/* Editorial Vertical Timeline */}
      <View style={styles.timeline}>
        {TIMELINE_SLOTS.map((slot, slotIndex) => {
          const isFirst = slotIndex === 0;
          const isLast = slotIndex === TIMELINE_SLOTS.length - 1;
          const slotMeals = allMeals.filter(
            (m) => getTimelineSlot(m.category, m.time) === slot.key
          );
          const grouped = groupMealsByGroupId(slotMeals);
          const hasMeals = grouped.length > 0;
          const nodeStyle = getNodeStyle(slot.key, hasMeals);
          const targetCal = getSlotTarget(slot.key);

          return (
            <View key={slot.key} style={styles.timelineRow}>
              {/* Vertical Rail & Colored Node */}
              <View style={styles.railCol}>
                <View
                  style={[
                    styles.railLineTop,
                    { backgroundColor: isFirst ? 'transparent' : theme.border },
                  ]}
                />
                <View
                  style={[
                    styles.railNode,
                    nodeStyle,
                  ]}
                />
                <View
                  style={[
                    styles.railLineBottom,
                    { backgroundColor: isLast ? 'transparent' : theme.border },
                  ]}
                />
              </View>

              {/* Slot Card Content */}
              <View style={[styles.slotCol, !isLast && styles.slotColSpacing]}>
                {hasMeals ? (
                  <View style={styles.groupsStack}>
                    {grouped.map((entry, gIdx) => {
                      const headline = buildGroupHeadline(entry.meals);
                      const breakdown = buildGroupBreakdown(entry.meals);
                      const iconStyle = getFoodIconStyle(
                        entry.primary.foodName || entry.primary.title,
                        slot.key
                      );
                      const slotTimeText = entry.timeStr
                        ? `${slot.title} · ${entry.timeStr}`
                        : slot.title;

                      return (
                        <View
                          key={entry.key}
                          style={[
                            styles.loggedCard,
                            {
                              backgroundColor: theme.surface,
                              borderColor: theme.border,
                            },
                            gIdx > 0 && styles.groupedCardGap,
                          ]}
                        >
                          {/* Main tappable header/summary area */}
                          <TouchableOpacity
                            accessibilityRole="button"
                            accessibilityLabel={`${slot.title}: ${headline}, ${entry.totalCalories} calories`}
                            activeOpacity={0.78}
                            onPress={() => handleEditGroup(entry)}
                            style={styles.loggedCardBody}
                          >
                            <View style={styles.cardTopRow}>
                              <View
                                style={[
                                  styles.foodIconCircle,
                                  {
                                    backgroundColor: iconStyle.bg,
                                    borderColor: iconStyle.border,
                                  },
                                ]}
                              >
                                <Text style={styles.foodIconEmoji}>{iconStyle.emoji}</Text>
                              </View>

                              <View style={styles.cardTitleBlock}>
                                <View style={styles.slotMetaRow}>
                                  <Text
                                    style={[styles.slotMetaText, { color: theme.text.secondary }]}
                                    numberOfLines={1}
                                  >
                                    {slotTimeText}
                                  </Text>
                                  {entry.hasEstimated && (
                                    <View
                                      style={[
                                        styles.estBadge,
                                        { backgroundColor: theme.rewardsGoldBg, borderColor: '#EBD9A8' },
                                      ]}
                                    >
                                      <Text style={[styles.estBadgeText, { color: theme.rewardsGold }]}>
                                        Est.
                                      </Text>
                                    </View>
                                  )}
                                  {entry.hasKioskOrder && (
                                    <View
                                      style={[
                                        styles.kioskBadge,
                                        { backgroundColor: theme.brandGreenLight, borderColor: theme.border },
                                      ]}
                                    >
                                      <Text style={[styles.kioskBadgeText, { color: theme.primary }]}>
                                        Kiosk
                                      </Text>
                                    </View>
                                  )}
                                </View>

                                <Text
                                  style={[styles.cardHeadline, { color: theme.text.primary }]}
                                  numberOfLines={2}
                                >
                                  {headline}
                                </Text>
                              </View>
                            </View>

                            {breakdown && (
                              <Text
                                style={[styles.breakdownText, { color: theme.text.secondary }]}
                                numberOfLines={2}
                              >
                                {breakdown}
                              </Text>
                            )}

                            {entry.noteText && (
                              <View
                                style={[
                                  styles.noteQuoteBubble,
                                  { backgroundColor: theme.rewardsGoldBg },
                                ]}
                              >
                                <Text
                                  style={[styles.noteQuoteText, { color: theme.rewardsGold }]}
                                  numberOfLines={2}
                                >
                                  {`“${entry.noteText}”`}
                                </Text>
                              </View>
                            )}

                            {entry.photoUri && (
                              <Image
                                source={{ uri: entry.photoUri }}
                                style={[styles.photoThumb, { borderColor: theme.border }]}
                                resizeMode="cover"
                                accessibilityLabel={`Photo for ${headline}`}
                              />
                            )}

                            {/* Actual DB Nutrition Line */}
                            <View style={styles.nutritionRow}>
                              <Text style={[styles.nutritionText, { color: theme.text.primary }]}>
                                <Text style={styles.nutritionKcal}>{`${entry.totalCalories} kcal`}</Text>
                                <Text style={{ color: theme.text.secondary }}>
                                  {` · ${formatMacroNum(entry.totalProtein)}g P · ${formatMacroNum(entry.totalCarbs)}g C · ${formatMacroNum(entry.totalFat)}g F`}
                                </Text>
                              </Text>

                              {entry.syncStatus && entry.syncStatus !== 'synced' && (
                                <View
                                  style={[
                                    styles.syncPill,
                                    {
                                      backgroundColor:
                                        entry.syncStatus === 'failed'
                                          ? theme.status.warningBg
                                          : theme.brandGreenSoft,
                                      borderColor:
                                        entry.syncStatus === 'failed'
                                          ? '#F4CE8A'
                                          : theme.border,
                                    },
                                  ]}
                                >
                                  <Ionicons
                                    name={
                                      entry.syncStatus === 'syncing'
                                        ? 'sync-outline'
                                        : entry.syncStatus === 'failed'
                                        ? 'refresh-outline'
                                        : 'cloud-offline-outline'
                                    }
                                    size={10}
                                    color={
                                      entry.syncStatus === 'failed'
                                        ? theme.status.warning
                                        : theme.text.secondary
                                    }
                                    style={{ marginRight: 3 }}
                                  />
                                  <Text
                                    style={[
                                      styles.syncPillText,
                                      {
                                        color:
                                          entry.syncStatus === 'failed'
                                            ? theme.status.warning
                                            : theme.text.secondary,
                                      },
                                    ]}
                                  >
                                    {entry.syncStatus === 'syncing'
                                      ? 'Syncing'
                                      : entry.syncStatus === 'failed'
                                      ? 'Retry'
                                      : 'Pending'}
                                  </Text>
                                </View>
                              )}
                            </View>
                          </TouchableOpacity>

                          {/* Subtle Inline Actions Row */}
                          <View
                            style={[
                              styles.actionsRow,
                              { borderTopColor: theme.border },
                            ]}
                          >
                            <TouchableOpacity
                              accessibilityRole="button"
                              accessibilityLabel={`Edit ${headline}`}
                              activeOpacity={0.7}
                              onPress={() => handleEditGroup(entry)}
                              style={styles.inlineActionBtn}
                            >
                              <Ionicons name="pencil-outline" size={14} color={theme.primary} />
                              <Text style={[styles.inlineActionText, { color: theme.primary }]}>
                                Edit
                              </Text>
                            </TouchableOpacity>

                            {onRepeatMeals && (
                              <TouchableOpacity
                                accessibilityRole="button"
                                accessibilityLabel={`Repeat ${headline} for today`}
                                activeOpacity={0.7}
                                onPress={() => onRepeatMeals(entry.meals, slot.key)}
                                style={styles.inlineActionBtn}
                              >
                                <Ionicons name="repeat-outline" size={14} color={theme.text.secondary} />
                                <Text style={[styles.inlineActionText, { color: theme.text.secondary }]}>
                                  Repeat
                                </Text>
                              </TouchableOpacity>
                            )}

                            {onDeleteMeal && (
                              <TouchableOpacity
                                accessibilityRole="button"
                                accessibilityLabel={`Delete ${headline}`}
                                activeOpacity={0.7}
                                onPress={() => handleDeleteGroup(entry)}
                                style={styles.inlineActionBtn}
                              >
                                <Ionicons name="trash-outline" size={14} color={theme.text.secondary} />
                                <Text style={[styles.inlineActionText, { color: theme.text.secondary }]}>
                                  Delete
                                </Text>
                              </TouchableOpacity>
                            )}
                          </View>
                        </View>
                      );
                    })}

                    {/* Subtle add another item link for filled slot */}
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`Add another item to ${slot.title}`}
                      activeOpacity={0.7}
                      onPress={() => handleRecordSlot(slot.key, 'note')}
                      style={styles.addMoreSlotLink}
                    >
                      <Ionicons name="add" size={14} color={theme.primary} />
                      <Text style={[styles.addMoreSlotText, { color: theme.primary }]}>
                        {`Add to ${slot.title.toLowerCase()}`}
                      </Text>
                      {targetCal > 0 && (
                        <Text style={[styles.addMoreTargetText, { color: theme.text.secondary }]}>
                          {` · ${slotMeals.reduce((s, m) => s + (m.calories || 0), 0)}/${targetCal} kcal`}
                        </Text>
                      )}
                    </TouchableOpacity>
                  </View>
                ) : (
                  /* Signature Empty Dashed Warm Card */
                  <View
                    style={[
                      styles.emptyDashedCard,
                      {
                        borderColor: theme.borderDark,
                        backgroundColor: theme.surface,
                      },
                    ]}
                  >
                    <View style={styles.emptyCardHeader}>
                      <View
                        style={[
                          styles.slotIconCircle,
                          {
                            backgroundColor:
                              slot.key === 'Breakfast' ? theme.rewardsGoldBg : theme.brandGreenSoft,
                            borderColor: theme.border,
                          },
                        ]}
                      >
                        <Text style={styles.slotEmoji}>{slot.emoji}</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.emptySlotTitle, { color: theme.text.primary }]}>
                          {slot.title}
                          <Text style={[styles.emptyTimeHint, { color: theme.text.secondary }]}>
                            {` · ${slot.timeHint}`}
                          </Text>
                        </Text>
                        <Text style={[styles.emptyPromptText, { color: theme.text.secondary }]}>
                          {slot.emptyPrompt}
                        </Text>
                      </View>
                    </View>

                    {/* Inline Pill Bar: Mic | Type, speak or scan | Scan */}
                    <View
                      style={[
                        styles.emptyInputPill,
                        {
                          backgroundColor: theme.surface,
                          borderColor: theme.border,
                        },
                      ]}
                    >
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={`Speak ${slot.title}`}
                        activeOpacity={0.7}
                        onPress={() => handleRecordSlot(slot.key, 'note')}
                        style={styles.pillIconBtn}
                      >
                        <Ionicons name="mic-outline" size={18} color={theme.primary} />
                      </TouchableOpacity>

                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={`Record ${slot.title}: type, speak or scan`}
                        activeOpacity={0.7}
                        onPress={() => handleRecordSlot(slot.key, 'note')}
                        style={styles.pillTextTrigger}
                      >
                        <Text style={[styles.pillPlaceholder, { color: theme.text.secondary }]}>
                          Type, speak or scan
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={`Scan ${slot.title} with camera`}
                        activeOpacity={0.7}
                        onPress={() => handleScanSlot(slot.key)}
                        style={styles.pillIconBtn}
                      >
                        <Ionicons name="scan-outline" size={18} color={theme.primary} />
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
              </View>
            </View>
          );
        })}
      </View>

      {/* Bottom Primary Forest Green CTA: + Record a meal */}
      {(onRecordMeal || onAddMeal || onLogMeal) && (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Record a meal"
          activeOpacity={0.85}
          onPress={() => handleRecordSlot(undefined, 'note')}
          style={[styles.recordCtaBtn, { backgroundColor: theme.primary }]}
        >
          <Ionicons name="add-circle-outline" size={20} color="#FFFFFF" style={{ marginRight: 8 }} />
          <Text style={styles.recordCtaText}>Record a meal</Text>
        </TouchableOpacity>
      )}

      {/* Calendar Picker Modal (Last 14 Days) */}
      <Modal
        visible={calendarVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setCalendarVisible(false)}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => setCalendarVisible(false)}
          style={[styles.modalBackdrop, { backgroundColor: theme.overlay }]}
        >
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => {}}
            style={[
              styles.calendarModalCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View style={styles.calendarModalHeader}>
              <View>
                <Text style={[styles.calendarModalTitle, { color: theme.text.primary }]}>
                  Jump to a day
                </Text>
                <Text style={[styles.calendarModalSub, { color: theme.text.secondary }]}>
                  Dots show days with logged meals
                </Text>
              </View>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Close calendar"
                onPress={() => setCalendarVisible(false)}
                style={[styles.modalCloseBtn, { backgroundColor: theme.brandGreenSoft }]}
              >
                <Ionicons name="close" size={18} color={theme.primary} />
              </TouchableOpacity>
            </View>

            <View style={styles.daysGrid}>
              {last14Days.map((item) => {
                const selected = item.dateStr === activeDateStr;
                const hasLogs = recentSet.has(item.dateStr);
                const isDayToday = item.dateStr === todayStr;

                return (
                  <TouchableOpacity
                    key={item.dateStr}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.weekdayShort} ${item.dayNum} ${item.monthShort}${hasLogs ? ', has logged meals' : ''}`}
                    accessibilityState={{ selected }}
                    activeOpacity={0.75}
                    onPress={() => {
                      onDateChange?.(item.dateStr);
                      setCalendarVisible(false);
                    }}
                    style={[
                      styles.dayCell,
                      {
                        backgroundColor: selected
                          ? theme.primary
                          : isDayToday
                          ? theme.brandGreenLight
                          : theme.canvas,
                        borderColor: selected
                          ? theme.primary
                          : isDayToday
                          ? theme.primary
                          : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.dayCellWeekday,
                        { color: selected ? '#E8F3DE' : theme.text.secondary },
                      ]}
                    >
                      {item.weekdayShort}
                    </Text>
                    <Text
                      style={[
                        styles.dayCellNum,
                        { color: selected ? '#FFFFFF' : theme.text.primary },
                      ]}
                    >
                      {item.dayNum}
                    </Text>
                    <Text
                      style={[
                        styles.dayCellMonth,
                        { color: selected ? '#E8F3DE' : theme.text.secondary },
                      ]}
                    >
                      {item.monthShort}
                    </Text>
                    <View
                      style={[
                        styles.dayDot,
                        {
                          backgroundColor: hasLogs
                            ? selected
                              ? '#F5C865'
                              : theme.rewardsGold
                            : 'transparent',
                        },
                      ]}
                    />
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Jump to today"
              activeOpacity={0.8}
              onPress={() => {
                onDateChange?.(todayStr);
                setCalendarVisible(false);
              }}
              style={[
                styles.jumpTodayBtn,
                {
                  backgroundColor: isToday ? theme.brandGreenSoft : theme.primary,
                  borderColor: theme.border,
                },
              ]}
            >
              <Ionicons
                name="today-outline"
                size={16}
                color={isToday ? theme.primary : '#FFFFFF'}
                style={{ marginRight: 6 }}
              />
              <Text
                style={[
                  styles.jumpTodayText,
                  { color: isToday ? theme.primary : '#FFFFFF' },
                ]}
              >
                {isToday ? 'Viewing Today' : 'Jump to Today'}
              </Text>
            </TouchableOpacity>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.xl,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  headerLeft: {
    flex: 1,
    marginRight: spacing.sm,
  },
  dateHeading: {
    fontSize: 28,
    fontWeight: typography.weights.extraBold,
    letterSpacing: -0.6,
    lineHeight: 32,
  },
  dateSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  dateSublabel: {
    fontSize: typography.sizes.sm,
    fontWeight: typography.weights.medium,
  },
  dayCaloriePill: {
    fontSize: typography.sizes.sm,
    fontWeight: typography.weights.semiBold,
  },
  headerControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dayStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
    height: 44,
  },
  stepperBtn: {
    width: 38,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnDisabled: {
    opacity: 0.45,
  },
  stepperDivider: {
    width: 1,
    height: 20,
  },
  calendarBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kitchenRow: {
    flexDirection: 'row',
    marginBottom: spacing.md,
  },
  kitchenChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radii.pill,
    borderWidth: 1,
    minHeight: 34,
  },
  kitchenChipText: {
    fontSize: typography.sizes.xs,
    fontWeight: typography.weights.semiBold,
  },
  timeline: {
    marginTop: 2,
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  railCol: {
    width: 24,
    alignItems: 'center',
    marginRight: 10,
  },
  railLineTop: {
    width: 1.5,
    height: 24,
  },
  railNode: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
  },
  railLineBottom: {
    width: 1.5,
    flex: 1,
    minHeight: 16,
  },
  slotCol: {
    flex: 1,
  },
  slotColSpacing: {
    paddingBottom: spacing.md + 2,
  },
  groupsStack: {
    gap: 8,
  },
  groupedCardGap: {
    marginTop: 2,
  },
  loggedCard: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: colors.primaryDeep,
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.04,
        shadowRadius: 4,
      },
      android: {
        elevation: 1,
      },
    }),
  },
  loggedCardBody: {
    paddingHorizontal: 14,
    paddingTop: 13,
    paddingBottom: 11,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  foodIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  foodIconEmoji: {
    fontSize: 19,
  },
  cardTitleBlock: {
    flex: 1,
  },
  slotMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 2,
  },
  slotMetaText: {
    fontSize: 12,
    fontWeight: typography.weights.semiBold,
  },
  estBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radii.pill,
    borderWidth: 0.5,
  },
  estBadgeText: {
    fontSize: 10,
    fontWeight: typography.weights.bold,
  },
  kioskBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radii.pill,
    borderWidth: 0.5,
  },
  kioskBadgeText: {
    fontSize: 10,
    fontWeight: typography.weights.bold,
  },
  cardHeadline: {
    fontSize: 16,
    fontWeight: typography.weights.bold,
    letterSpacing: -0.2,
    lineHeight: 21,
  },
  breakdownText: {
    fontSize: 12.5,
    fontWeight: typography.weights.regular,
    lineHeight: 17,
    marginTop: 6,
  },
  noteQuoteBubble: {
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  noteQuoteText: {
    fontSize: 12,
    fontStyle: 'italic',
    lineHeight: 17,
  },
  photoThumb: {
    width: '100%',
    height: 118,
    borderRadius: 12,
    marginTop: 10,
    borderWidth: 1,
  },
  nutritionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 9,
    gap: 8,
  },
  nutritionText: {
    fontSize: 12.5,
    fontWeight: typography.weights.medium,
    flexShrink: 1,
  },
  nutritionKcal: {
    fontWeight: typography.weights.bold,
  },
  syncPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.pill,
    borderWidth: 0.5,
  },
  syncPillText: {
    fontSize: 10,
    fontWeight: typography.weights.semiBold,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
    gap: 4,
  },
  inlineActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    minHeight: 40,
    borderRadius: 8,
  },
  inlineActionText: {
    fontSize: 12.5,
    fontWeight: typography.weights.semiBold,
  },
  addMoreSlotLink: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 6,
    minHeight: 36,
  },
  addMoreSlotText: {
    fontSize: 12.5,
    fontWeight: typography.weights.semiBold,
    marginLeft: 3,
  },
  addMoreTargetText: {
    fontSize: 12,
    fontWeight: typography.weights.medium,
  },
  emptyDashedCard: {
    borderRadius: 16,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    paddingHorizontal: 13,
    paddingTop: 12,
    paddingBottom: 12,
  },
  emptyCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  slotIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotEmoji: {
    fontSize: 17,
  },
  emptySlotTitle: {
    fontSize: 14,
    fontWeight: typography.weights.bold,
  },
  emptyTimeHint: {
    fontSize: 12.5,
    fontWeight: typography.weights.medium,
  },
  emptyPromptText: {
    fontSize: 13.5,
    fontStyle: 'italic',
    marginTop: 1,
  },
  emptyInputPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    minHeight: 44,
    paddingHorizontal: 4,
  },
  pillIconBtn: {
    width: 40,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillTextTrigger: {
    flex: 1,
    height: 44,
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  pillPlaceholder: {
    fontSize: 13.5,
    fontWeight: typography.weights.medium,
  },
  recordCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.sm,
    minHeight: 50,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.xl,
  },
  recordCtaText: {
    color: '#FFFFFF',
    fontSize: 15.5,
    fontWeight: typography.weights.bold,
    letterSpacing: -0.2,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  calendarModalCard: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 20,
    borderWidth: 1,
    padding: spacing.lg,
  },
  calendarModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.md,
  },
  calendarModalTitle: {
    fontSize: typography.sizes.lg,
    fontWeight: typography.weights.bold,
  },
  calendarModalSub: {
    fontSize: typography.sizes.xs,
    marginTop: 2,
  },
  modalCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  daysGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  dayCell: {
    width: '13%',
    minWidth: 42,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCellWeekday: {
    fontSize: 9.5,
    fontWeight: typography.weights.medium,
  },
  dayCellNum: {
    fontSize: 15,
    fontWeight: typography.weights.bold,
    marginVertical: 1,
  },
  dayCellMonth: {
    fontSize: 9,
    fontWeight: typography.weights.medium,
  },
  dayDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginTop: 3,
  },
  jumpTodayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  jumpTodayText: {
    fontSize: 14,
    fontWeight: typography.weights.bold,
  },
});
