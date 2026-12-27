import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { typography } from '../theme/typography';
import { spacing } from '../theme/spacing';
import { radii } from '../theme/radii';

export type DiarySlot =
  | 'Breakfast'
  | 'Morning Snack'
  | 'Lunch'
  | 'Evening Snack'
  | 'Dinner'
  | 'Snacks';

export interface MealMacro {
  protein: number;
  carbs: number;
  fat: number;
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
}

interface SlotDefinition {
  key: DiarySlot;
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  timeHint: string;
  defaultTargetCal: number;
  emptyMotivation: string;
}

const MEAL_SLOTS: SlotDefinition[] = [
  {
    key: 'Breakfast',
    title: 'Breakfast',
    icon: 'sunny-outline',
    timeHint: '7:00 – 10:30 AM',
    defaultTargetCal: 625,
    emptyMotivation: 'All you need is some breakfast ☀️',
  },
  {
    key: 'Morning Snack',
    title: 'Morning Snack',
    icon: 'nutrition-outline',
    timeHint: '10:30 AM – 12:00 PM',
    defaultTargetCal: 250,
    emptyMotivation: 'Get energized with a morning snack 🥜',
  },
  {
    key: 'Lunch',
    title: 'Lunch',
    icon: 'restaurant-outline',
    timeHint: '12:30 – 3:30 PM',
    defaultTargetCal: 750,
    emptyMotivation: 'Power your afternoon with a balanced lunch 🥗',
  },
  {
    key: 'Evening Snack',
    title: 'Evening Snack',
    icon: 'cafe-outline',
    timeHint: '4:30 – 6:30 PM',
    defaultTargetCal: 250,
    emptyMotivation: 'Fuel your evening with a light snack 🍵',
  },
  {
    key: 'Dinner',
    title: 'Dinner',
    icon: 'moon-outline',
    timeHint: '7:30 – 10:30 PM',
    defaultTargetCal: 625,
    emptyMotivation: 'An early dinner can help you sleep better 🌙',
  },
];

const DEFAULT_SLOT_TARGETS: Record<DiarySlot, number> = {
  Breakfast: 625,
  'Morning Snack': 250,
  Lunch: 750,
  'Evening Snack': 250,
  Dinner: 625,
  Snacks: 250,
};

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

const getTargetCalories = (
  slotKey: DiarySlot,
  calorieTargets?: Partial<Record<DiarySlot, number>>,
  dailyBudget?: number
): number => {
  if (calorieTargets && calorieTargets[slotKey] != null) {
    return calorieTargets[slotKey]!;
  }
  if (dailyBudget && dailyBudget > 0) {
    switch (slotKey) {
      case 'Breakfast':
        return Math.round(dailyBudget * 0.25);
      case 'Morning Snack':
        return Math.round(dailyBudget * 0.1);
      case 'Lunch':
        return Math.round(dailyBudget * 0.3);
      case 'Evening Snack':
        return Math.round(dailyBudget * 0.1);
      case 'Dinner':
        return Math.round(dailyBudget * 0.25);
      default:
        return Math.round(dailyBudget * 0.1);
    }
  }
  return DEFAULT_SLOT_TARGETS[slotKey] ?? 500;
};

/**
 * MealDiarySection - HealthifyMe-inspired Meal Diary with clean empty states,
 * single clean circular '+' add buttons, and structured food receipt cards.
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
}) => {
  const allMeals: MealHistoryItem[] =
    meals ?? (groups && groups.length > 0 ? groups.flatMap((g) => g.meals) : []);

  const handleAddPress = (slot: DiarySlot) => {
    if (onAddMeal) {
      onAddMeal(slot);
    } else if (onLogMeal) {
      onLogMeal(slot);
    }
  };

  return (
    <View style={styles.container}>
      {/* Section Header */}
      <View style={styles.sectionHeaderRow}>
        <View>
          <Text style={styles.mainTitle}>Meal History</Text>
          <Text style={styles.subtitle}>Daily food log & kiosk orders</Text>
        </View>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => handleAddPress('Lunch')}
          style={styles.headerAddBtn}
        >
          <Ionicons name="add" size={15} color="#2F7D16" />
          <Text style={styles.headerAddBtnText}>Log Meal</Text>
        </TouchableOpacity>
      </View>

      {/* Meal Slots: Breakfast, Morning Snack, Lunch, Evening Snack, Dinner */}
      {MEAL_SLOTS.map((slot) => {
        const slotMeals = allMeals.filter(
          (m) => getSlotForMeal(m.category, m.time) === slot.key
        );
        const slotCalories = slotMeals.reduce((sum, m) => sum + (m.calories || 0), 0);
        const targetCal = getTargetCalories(slot.key, calorieTargets, dailyCalorieBudget);
        const hasMeals = slotMeals.length > 0;

        return (
          <View key={slot.key} style={styles.slotContainer}>
            {/* Slot Header */}
            <View style={styles.slotHeaderRow}>
              <View style={styles.slotHeaderLeft}>
                <View style={styles.slotIconCircle}>
                  <Ionicons name={slot.icon} size={15} color="#2F7D16" />
                </View>
                <Text style={styles.slotTitle}>{slot.title}</Text>
                <Text style={styles.slotTimeHint}>{slot.timeHint}</Text>
              </View>

              <View style={styles.slotHeaderRight}>
                <Text style={styles.slotCalorieProgressText}>
                  <Text style={styles.slotCalorieBold}>{slotCalories}</Text> of {targetCal} Cal
                </Text>
                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={() => handleAddPress(slot.key)}
                  style={styles.circularAddBtn}
                >
                  <Ionicons name="add" size={17} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
            </View>

            {/* Slot Content: Clean White Food List or Soft Empty Card */}
            {hasMeals ? (
              <View style={styles.loggedFoodsCard}>
                {slotMeals.map((meal, index) => {
                  const isLast = index === slotMeals.length - 1;
                  const subtitle =
                    meal.subtitle ||
                    meal.servingDesc ||
                    meal.portion ||
                    (meal.time
                      ? `${meal.time}${meal.autoLoggedFromOrder ? ' • Kiosk Order' : ' • 1 serving'}`
                      : meal.autoLoggedFromOrder
                      ? 'Kiosk Order • 1 serving'
                      : '1 standard serving');

                  const protein = meal.macros?.protein ?? 0;
                  const carbs = meal.macros?.carbs ?? 0;
                  const fat = meal.macros?.fat ?? 0;

                  return (
                    <View
                      key={meal.id || `meal-${index}`}
                      style={[styles.foodItemRow, !isLast && styles.foodItemDivider]}
                    >
                      <TouchableOpacity
                        activeOpacity={0.7}
                        style={styles.foodItemMain}
                        onPress={() => onPressMeal?.(meal)}
                      >
                        <Text style={styles.foodTitle} numberOfLines={1}>
                          {meal.title}
                        </Text>
                        <Text style={styles.foodSubtitle} numberOfLines={1}>
                          {subtitle}
                        </Text>
                        <View style={styles.macroSnippetRow}>
                          <Text style={styles.macroSnippetText}>
                            {`P: ${protein}g · C: ${carbs}g · F: ${fat}g`}
                          </Text>
                          {meal.syncStatus && meal.syncStatus !== 'synced' && (
                            <View
                              style={[
                                styles.syncTag,
                                meal.syncStatus === 'failed' && styles.syncTagFailed,
                              ]}
                            >
                              <Ionicons
                                name={
                                  meal.syncStatus === 'syncing'
                                    ? 'sync-outline'
                                    : meal.syncStatus === 'failed'
                                    ? 'refresh-outline'
                                    : 'cloud-offline-outline'
                                }
                                size={10}
                                color={meal.syncStatus === 'failed' ? '#B45309' : '#4B5563'}
                                style={{ marginRight: 3 }}
                              />
                              <Text
                                style={[
                                  styles.syncTagText,
                                  meal.syncStatus === 'failed' && styles.syncTagTextFailed,
                                ]}
                              >
                                {meal.syncStatus === 'syncing'
                                  ? 'Syncing...'
                                  : meal.syncStatus === 'failed'
                                  ? 'Retry pending'
                                  : 'Pending sync'}
                              </Text>
                            </View>
                          )}
                          {meal.autoLoggedFromOrder && (
                            <View style={styles.kioskTag}>
                              <Ionicons
                                name="sparkles"
                                size={10}
                                color="#2F7D16"
                                style={{ marginRight: 2 }}
                              />
                              <Text style={styles.kioskTagText}>Kiosk Order</Text>
                            </View>
                          )}
                        </View>
                      </TouchableOpacity>

                      <View style={styles.foodItemRight}>
                        <Text style={styles.foodCaloriesText}>{meal.calories} kcal</Text>
                        <TouchableOpacity
                          activeOpacity={0.6}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          onPress={() => {
                            if (onDeleteMeal) {
                              onDeleteMeal(meal.id, meal);
                            } else if (onPressMeal) {
                              onPressMeal(meal);
                            }
                          }}
                          style={styles.actionIconBtn}
                        >
                          {onDeleteMeal ? (
                            <Ionicons name="trash-outline" size={15} color="#9CA3AF" />
                          ) : (
                            <Ionicons name="chevron-forward" size={15} color="#C4C9D2" />
                          )}
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : (
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => handleAddPress(slot.key)}
                style={styles.emptySlotCard}
              >
                <Text style={styles.emptySlotMotivation}>{slot.emptyMotivation}</Text>
                <View style={styles.emptySlotAddPill}>
                  <Ionicons name="add" size={13} color="#2F7D16" style={{ marginRight: 2 }} />
                  <Text style={styles.emptySlotAddText}>Add</Text>
                </View>
              </TouchableOpacity>
            )}
          </View>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.lg,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  mainTitle: {
    fontSize: typography.sizes.md,
    fontWeight: typography.weights.bold,
    color: '#111111',
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 12,
    color: '#6B7280',
    fontWeight: typography.weights.medium,
    marginTop: 1,
  },
  headerAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EAF4E3',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: '#C6DED4',
  },
  headerAddBtnText: {
    fontSize: 12,
    fontWeight: typography.weights.bold,
    color: '#2F7D16',
    marginLeft: 3,
  },
  slotContainer: {
    marginBottom: spacing.md + 2,
  },
  slotHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  slotHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  slotIconCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#EAF4E3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotTitle: {
    fontSize: 14,
    fontWeight: typography.weights.bold,
    color: '#111111',
  },
  slotTimeHint: {
    fontSize: 11,
    color: '#9CA3AF',
    fontWeight: typography.weights.medium,
  },
  slotHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  slotCalorieProgressText: {
    fontSize: 12,
    fontWeight: typography.weights.medium,
    color: '#6B7280',
  },
  slotCalorieBold: {
    fontWeight: typography.weights.bold,
    color: '#111111',
  },
  circularAddBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#2F7D16',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#2F7D16',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 1,
  },
  emptySlotCard: {
    backgroundColor: '#F9FAFB',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  emptySlotMotivation: {
    flex: 1,
    fontSize: 13,
    color: '#4B5563',
    fontWeight: typography.weights.medium,
    lineHeight: 18,
    marginRight: 10,
  },
  emptySlotAddPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  emptySlotAddText: {
    fontSize: 12,
    fontWeight: typography.weights.bold,
    color: '#2F7D16',
  },
  loggedFoodsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 3,
    elevation: 1,
  },
  foodItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  foodItemDivider: {
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  foodItemMain: {
    flex: 1,
    marginRight: 10,
  },
  foodTitle: {
    fontSize: 14,
    fontWeight: typography.weights.bold,
    color: '#111111',
    marginBottom: 2,
  },
  foodSubtitle: {
    fontSize: 12,
    color: '#6B7280',
    fontWeight: typography.weights.regular,
    marginBottom: 4,
  },
  macroSnippetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  macroSnippetText: {
    fontSize: 11,
    color: '#4B5563',
    fontWeight: typography.weights.medium,
  },
  kioskTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EAF4E3',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: radii.pill,
    borderWidth: 0.5,
    borderColor: '#C6DED4',
  },
  kioskTagText: {
    fontSize: 10,
    fontWeight: typography.weights.bold,
    color: '#2F7D16',
  },
  syncTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3F7EE',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: radii.pill,
    borderWidth: 0.5,
    borderColor: '#D1D5DB',
  },
  syncTagFailed: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FCD34D',
  },
  syncTagText: {
    fontSize: 10,
    fontWeight: typography.weights.medium,
    color: '#4B5563',
  },
  syncTagTextFailed: {
    color: '#B45309',
  },
  foodItemRight: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 6,
  },
  foodCaloriesText: {
    fontSize: 14,
    fontWeight: typography.weights.bold,
    color: '#111111',
  },
  actionIconBtn: {
    padding: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
