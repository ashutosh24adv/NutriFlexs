import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../theme/colors';
import { typography } from '../../theme/typography';
import { spacing } from '../../theme/spacing';
import { radii } from '../../theme/radii';
import {
  INDIAN_FOOD_CATALOG,
  normalizeFoodName,
  type FoodCatalogItem,
} from '../../data/indianFoodCatalog';
import { queryFoods } from '../../services/localFoodDb';
import {
  createCustomFood,
  fetchSavedMeals,
  type SavedMealResponse,
} from '../../services/trackApi';
import {
  HINGLISH_ALIASES,
  getFoodIconStyle,
  type FrequentFoodEntry,
  type MealCombo,
  type RecentFoodEntry,
} from '../../services/meal-v2';

export type ManualPanelTab = 'search' | 'recent' | 'frequent' | 'saved' | 'custom';

export interface CustomFoodDraft {
  name: string;
  caloriesPer100g: number;
  protein: number;
  carbs: number;
  fat: number;
  servingGrams: number;
  servingLabel: string;
}

export interface ManualSearchPanelProps {
  initialTab?: ManualPanelTab;
  initialQuery?: string;
  recentFoods: RecentFoodEntry[];
  frequentFoods: FrequentFoodEntry[];
  savedCombos: MealCombo[];
  onSelectFood: (food: FoodCatalogItem) => void;
  onSelectCombo: (combo: MealCombo) => void;
  onAddCustomFood: (draft: CustomFoodDraft) => void;
  onBack: () => void;
  bottomInset?: number;
}

const TABS: ReadonlyArray<{ key: ManualPanelTab; label: string }> = [
  { key: 'search', label: 'Search' },
  { key: 'recent', label: 'Recent' },
  { key: 'frequent', label: 'Frequent' },
  { key: 'saved', label: 'Saved' },
  { key: 'custom', label: 'Custom' },
];

const RNTextInput = TextInput as any;

const catalogById = new Map<string, FoodCatalogItem>(
  INDIAN_FOOD_CATALOG.map((item) => [item.id, item])
);

function findHinglishMatches(query: string): FoodCatalogItem[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const seen = new Set<string>();
  const out: FoodCatalogItem[] = [];
  for (const entry of HINGLISH_ALIASES) {
    if (entry.aliases.some((a) => a.includes(q) || q.includes(a))) {
      for (const id of [entry.catalogId, entry.homemadeCatalogId, entry.restaurantCatalogId]) {
        if (!id || seen.has(id)) continue;
        const food = catalogById.get(id);
        if (food) {
          seen.add(id);
          out.push(food);
        }
      }
    }
    if (out.length >= 12) break;
  }
  return out;
}

export const ManualSearchPanel: React.FC<ManualSearchPanelProps> = ({
  initialTab = 'search',
  initialQuery = '',
  recentFoods,
  frequentFoods,
  savedCombos,
  onSelectFood,
  onSelectCombo,
  onAddCustomFood,
  onBack,
  bottomInset = 16,
}) => {
  const [activeTab, setActiveTab] = useState<ManualPanelTab>(initialTab);
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [results, setResults] = useState<FoodCatalogItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  // Online saved meals (graceful offline / SCHEMA_PENDING)
  const [onlineSaved, setOnlineSaved] = useState<SavedMealResponse[]>([]);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [loadingSaved, setLoadingSaved] = useState(false);

  // Custom food form
  const [customName, setCustomName] = useState(initialQuery);
  const [customServingGrams, setCustomServingGrams] = useState('100');
  const [customServingLabel, setCustomServingLabel] = useState('1 serving');
  const [customCals, setCustomCals] = useState('');
  const [customProtein, setCustomProtein] = useState('');
  const [customCarbs, setCustomCarbs] = useState('');
  const [customFat, setCustomFat] = useState('');
  const [customError, setCustomError] = useState<string | null>(null);
  const [isSavingCustom, setIsSavingCustom] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const runSearch = useCallback(async (text: string) => {
    setIsSearching(true);
    try {
      const localMatches = await queryFoods(text, { limit: 30 });
      const aliasMatches = findHinglishMatches(text);
      const seen = new Set<string>();
      const merged: FoodCatalogItem[] = [];
      for (const f of [...aliasMatches, ...localMatches]) {
        if (!seen.has(f.id)) {
          seen.add(f.id);
          merged.push(f);
        }
      }
      setResults(merged.slice(0, 35));
    } catch {
      setResults(INDIAN_FOOD_CATALOG.slice(0, 20));
    } finally {
      setIsSearching(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab !== 'search') return;
    const t = setTimeout(() => {
      runSearch(searchQuery);
    }, 80);
    return () => clearTimeout(t);
  }, [activeTab, searchQuery, runSearch]);

  useEffect(() => {
    if (activeTab !== 'saved') return;
    let cancelled = false;
    const loadOnlineSaved = async () => {
      setLoadingSaved(true);
      setSavedNotice(null);
      try {
        const res = await fetchSavedMeals();
        if (cancelled) return;
        const meals = res.data?.meals;
        if (Array.isArray(meals)) {
          setOnlineSaved(meals);
        }
      } catch (err: any) {
        if (cancelled) return;
        const msg = String(err?.message || '');
        if (msg.includes('SCHEMA_PENDING') || err?.status === 503) {
          setSavedNotice('Showing saved meals from this device.');
        } else {
          setSavedNotice('Offline — showing saved meals on this device.');
        }
      } finally {
        if (!cancelled) setLoadingSaved(false);
      }
    };
    loadOnlineSaved();
    return () => {
      cancelled = true;
    };
  }, [activeTab]);

  const mergedSavedCombos: MealCombo[] = useMemo(() => {
    const out: MealCombo[] = [...savedCombos];
    const existingNames = new Set(out.map((c) => c.name.trim().toLowerCase()));
    for (const remote of onlineSaved) {
      if (existingNames.has(remote.name.trim().toLowerCase())) continue;
      out.push({
        id: `srv_${remote.id}`,
        name: remote.name,
        mealSlot: 'LUNCH',
        items: (remote.items || []).map((it, idx) => ({
          catalogId: it.foodItemId || `srv_item_${idx}`,
          foodName: it.foodName,
          quantity: it.quantity || 1,
          unit: 'g',
          fillFraction: 1,
          grams: it.servingWeightGrams || 100,
          calories: it.calories || 0,
          protein: it.protein || 0,
          carbs: it.carbohydrates || 0,
          fat: it.fat || 0,
        })),
        totalCalories: Math.round(remote.totalCalories || 0),
        totalProtein: Math.round((remote.totalProtein || 0) * 10) / 10,
        totalCarbs: Math.round((remote.totalCarbs || 0) * 10) / 10,
        totalFat: Math.round((remote.totalFat || 0) * 10) / 10,
        useCount: 1,
        lastUsedAt: remote.updatedAt || remote.createdAt,
        source: 'user_saved',
      });
    }
    return out;
  }, [savedCombos, onlineSaved]);

  const getDietDot = (diet?: string) => {
    if (diet === 'NON_VEG') return colors.status.error;
    if (diet === 'EGGETARIAN') return '#D97706';
    return colors.primary;
  };

  const handleCustomSubmit = async () => {
    const name = customName.trim();
    if (!name) {
      setCustomError('Please enter a food name.');
      return;
    }
    const cal = Number(customCals.trim());
    if (!customCals.trim() || !Number.isFinite(cal) || cal < 0 || cal > 900) {
      setCustomError('Calories per 100g must be between 0 and 900.');
      return;
    }
    const parseMacro = (raw: string, label: string): number | null => {
      const t = raw.trim();
      if (!t) return 0;
      const n = Number(t);
      if (!Number.isFinite(n) || n < 0 || n > 100) {
        setCustomError(`${label} per 100g must be between 0 and 100g.`);
        return null;
      }
      return Math.round(n * 10) / 10;
    };
    const p = parseMacro(customProtein, 'Protein');
    if (p === null) return;
    const c = parseMacro(customCarbs, 'Carbs');
    if (c === null) return;
    const f = parseMacro(customFat, 'Fat');
    if (f === null) return;

    const grams = Number(customServingGrams.trim()) || 100;
    if (!Number.isFinite(grams) || grams <= 0 || grams > 2000) {
      setCustomError('Serving weight must be between 1 and 2000g.');
      return;
    }

    setCustomError(null);
    setIsSavingCustom(true);

    // Best-effort backend save; instant local add always succeeds
    try {
      await createCustomFood({
        name,
        caloriesPer100g: Math.round(cal),
        protein: p,
        carbohydrates: c,
        fat: f,
        defaultServingSize: Math.round(grams),
        defaultServingUnit: 'g',
        servingWeightGrams: Math.round(grams),
      });
    } catch {
      // Offline or SCHEMA_PENDING — still log locally honestly
    } finally {
      setIsSavingCustom(false);
    }

    onAddCustomFood({
      name,
      caloriesPer100g: Math.round(cal),
      protein: p,
      carbs: c,
      fat: f,
      servingGrams: Math.round(grams),
      servingLabel: customServingLabel.trim() || '1 serving',
    });
  };

  return (
    <View style={styles.root}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={onBack}
          style={styles.backBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="arrow-back" size={22} color={colors.text.primary} />
        </TouchableOpacity>
        <Text style={styles.title}>Add food</Text>
        <View style={{ width: 44 }} />
      </View>

      {/* Tabs */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabsScroll}
        contentContainerStyle={styles.tabsRow}
      >
        {TABS.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              activeOpacity={0.8}
              onPress={() => setActiveTab(tab.key)}
              style={[styles.tabPill, active && styles.tabPillActive]}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{tab.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Body */}
      <View style={styles.body}>
        {activeTab === 'search' && (
          <View style={{ flex: 1 }}>
            <View style={styles.searchBar}>
              <Ionicons name="search" size={18} color={colors.text.secondary} style={{ marginRight: 8 }} />
              <RNTextInput
                accessibilityLabel="Search Indian foods in English or Hinglish"
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search (e.g. Dal, Roti, Chawal, Whey)..."
                placeholderTextColor="#7F9081"
                style={styles.searchInput}
                autoCapitalize="none"
                returnKeyType="search"
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity onPress={() => setSearchQuery('')}>
                  <Ionicons name="close-circle" size={18} color={colors.text.secondary} />
                </TouchableOpacity>
              )}
            </View>

            {isSearching ? (
              <ActivityIndicator color={colors.primary} style={{ marginTop: 24 }} />
            ) : (
              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ paddingBottom: bottomInset + 20 }}
              >
                {results.length === 0 ? (
                  <View style={styles.emptyBox}>
                    <Text style={styles.emptyTitle}>No match in catalog</Text>
                    <Text style={styles.emptySub}>Try a Hinglish name or add it as a custom food.</Text>
                    <TouchableOpacity
                      onPress={() => {
                        setCustomName(searchQuery);
                        setActiveTab('custom');
                      }}
                      style={styles.emptyCtaBtn}
                    >
                      <Text style={styles.emptyCtaText}>Create custom food</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  results.map((food) => {
                    const iconStyle = getFoodIconStyle(food.name, food.category);
                    return (
                      <TouchableOpacity
                        key={food.id}
                        accessibilityRole="button"
                        activeOpacity={0.78}
                        onPress={() => onSelectFood(food)}
                        style={styles.resultRow}
                      >
                        <View
                          style={[
                            styles.foodIcon,
                            { backgroundColor: iconStyle.bg, borderColor: iconStyle.border },
                          ]}
                        >
                          <Text style={{ fontSize: 19 }}>{iconStyle.emoji}</Text>
                        </View>
                        <View style={styles.resultInfo}>
                          <View style={styles.resultTitleRow}>
                            <View style={[styles.dietDot, { backgroundColor: getDietDot(food.dietType) }]} />
                            <Text style={styles.resultName} numberOfLines={1}>
                              {normalizeFoodName(food.name)}
                            </Text>
                          </View>
                          <Text style={styles.resultMeta}>
                            {Math.round(food.caloriesPer100g)} kcal / 100g · P {food.protein}g · C {food.carbohydrates}g · F {food.fat}g
                          </Text>
                        </View>
                        <Ionicons name="add-circle-outline" size={22} color={colors.primary} />
                      </TouchableOpacity>
                    );
                  })
                )}
              </ScrollView>
            )}
          </View>
        )}

        {activeTab === 'recent' && (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: bottomInset + 20 }}
          >
            {recentFoods.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyTitle}>No recent foods yet</Text>
                <Text style={styles.emptySub}>Foods you log will appear here for quick repeat.</Text>
              </View>
            ) : (
              recentFoods.map((r) => {
                const food = catalogById.get(r.catalogId);
                return (
                  <TouchableOpacity
                    key={`${r.catalogId}_${r.loggedAt}`}
                    activeOpacity={0.78}
                    disabled={!food}
                    onPress={() => food && onSelectFood(food)}
                    style={styles.resultRow}
                  >
                    <View style={styles.resultInfo}>
                      <Text style={styles.resultName} numberOfLines={1}>{r.foodName}</Text>
                      <Text style={styles.resultMeta}>
                        {Math.round(r.grams)}g · {Math.round(r.calories)} kcal · P {r.protein}g
                      </Text>
                    </View>
                    <Ionicons name="add-circle-outline" size={22} color={colors.primary} />
                  </TouchableOpacity>
                );
              })
            )}
          </ScrollView>
        )}

        {activeTab === 'frequent' && (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: bottomInset + 20 }}
          >
            {frequentFoods.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyTitle}>No frequent foods yet</Text>
                <Text style={styles.emptySub}>Your most-logged dishes will show up here automatically.</Text>
              </View>
            ) : (
              frequentFoods.map((f) => {
                const food = catalogById.get(f.catalogId);
                return (
                  <TouchableOpacity
                    key={f.catalogId}
                    activeOpacity={0.78}
                    disabled={!food}
                    onPress={() => food && onSelectFood(food)}
                    style={styles.resultRow}
                  >
                    <View style={styles.resultInfo}>
                      <Text style={styles.resultName} numberOfLines={1}>{f.foodName}</Text>
                      <Text style={styles.resultMeta}>
                        Logged {f.count}× · {Math.round(f.lastCalories)} kcal · P {f.lastProtein}g
                      </Text>
                    </View>
                    <Ionicons name="add-circle-outline" size={22} color={colors.primary} />
                  </TouchableOpacity>
                );
              })
            )}
          </ScrollView>
        )}

        {activeTab === 'saved' && (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: bottomInset + 20 }}
          >
            {loadingSaved && <ActivityIndicator color={colors.primary} style={{ marginVertical: 12 }} />}
            {savedNotice && <Text style={styles.savedNotice}>{savedNotice}</Text>}
            {mergedSavedCombos.length === 0 && !loadingSaved ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyTitle}>No saved meals yet</Text>
                <Text style={styles.emptySub}>Tick “Save as usual meal” when confirming a meal.</Text>
              </View>
            ) : (
              mergedSavedCombos.map((combo) => (
                <TouchableOpacity
                  key={combo.id}
                  activeOpacity={0.78}
                  onPress={() => onSelectCombo(combo)}
                  style={styles.resultRow}
                >
                  <View style={styles.resultInfo}>
                    <Text style={styles.resultName} numberOfLines={1}>{combo.name}</Text>
                    <Text style={styles.resultMeta}>
                      {combo.items.length} items · {Math.round(combo.totalCalories)} kcal · P {Math.round(combo.totalProtein)}g
                    </Text>
                  </View>
                  <Text style={styles.useLink}>Use</Text>
                </TouchableOpacity>
              ))
            )}
          </ScrollView>
        )}

        {activeTab === 'custom' && (
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: bottomInset + 24 }}
          >
            <Text style={styles.customHelper}>
              Enter nutrition values per 100g. Values are validated honestly before adding.
            </Text>

            {customError && (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{customError}</Text>
              </View>
            )}

            <Text style={styles.fieldLabel}>Food name *</Text>
            <RNTextInput
              value={customName}
              onChangeText={setCustomName}
              placeholder="e.g. Homemade Besan Chilla"
              placeholderTextColor="#7F9081"
              style={styles.fieldInput}
            />

            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Calories / 100g *</Text>
                <RNTextInput
                  value={customCals}
                  onChangeText={setCustomCals}
                  placeholder="0–900"
                  placeholderTextColor="#7F9081"
                  keyboardType={Platform.OS === 'ios' ? 'decimal-pad' : 'numeric'}
                  style={styles.fieldInput}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Serving (g)</Text>
                <RNTextInput
                  value={customServingGrams}
                  onChangeText={setCustomServingGrams}
                  placeholder="100"
                  placeholderTextColor="#7F9081"
                  keyboardType={Platform.OS === 'ios' ? 'decimal-pad' : 'numeric'}
                  style={styles.fieldInput}
                />
              </View>
            </View>

            <View style={styles.threeCol}>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Protein (g)</Text>
                <RNTextInput
                  value={customProtein}
                  onChangeText={setCustomProtein}
                  placeholder="0–100"
                  placeholderTextColor="#7F9081"
                  keyboardType={Platform.OS === 'ios' ? 'decimal-pad' : 'numeric'}
                  style={styles.fieldInput}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Carbs (g)</Text>
                <RNTextInput
                  value={customCarbs}
                  onChangeText={setCustomCarbs}
                  placeholder="0–100"
                  placeholderTextColor="#7F9081"
                  keyboardType={Platform.OS === 'ios' ? 'decimal-pad' : 'numeric'}
                  style={styles.fieldInput}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Fat (g)</Text>
                <RNTextInput
                  value={customFat}
                  onChangeText={setCustomFat}
                  placeholder="0–100"
                  placeholderTextColor="#7F9081"
                  keyboardType={Platform.OS === 'ios' ? 'decimal-pad' : 'numeric'}
                  style={styles.fieldInput}
                />
              </View>
            </View>

            <Text style={styles.fieldLabel}>Serving label</Text>
            <RNTextInput
              value={customServingLabel}
              onChangeText={setCustomServingLabel}
              placeholder="1 serving"
              placeholderTextColor="#7F9081"
              style={styles.fieldInput}
            />

            <TouchableOpacity
              accessibilityRole="button"
              activeOpacity={0.85}
              disabled={isSavingCustom}
              onPress={handleCustomSubmit}
              style={[styles.customSubmitBtn, isSavingCustom && { opacity: 0.6 }]}
            >
              {isSavingCustom ? (
                <ActivityIndicator color={colors.text.inverse} />
              ) : (
                <Text style={styles.customSubmitText}>Add to meal</Text>
              )}
            </TouchableOpacity>
          </ScrollView>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xs,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.brandGreenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: typography.sizes.lg,
    fontWeight: typography.weights.bold,
    color: colors.primaryDeep,
  },
  tabsScroll: {
    flexGrow: 0,
    marginBottom: spacing.sm,
  },
  tabsRow: {
    paddingHorizontal: spacing.lg,
    gap: 8,
  },
  tabPill: {
    paddingHorizontal: 14,
    height: 36,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  tabText: {
    fontSize: typography.sizes.xs,
    fontWeight: typography.weights.semiBold,
    color: colors.text.secondary,
  },
  tabTextActive: {
    color: colors.text.inverse,
  },
  body: {
    flex: 1,
    paddingHorizontal: spacing.lg,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1.2,
    borderColor: colors.borderDark,
    borderRadius: radii.pill,
    paddingHorizontal: 14,
    height: 46,
    marginBottom: spacing.md,
  },
  searchInput: {
    flex: 1,
    fontSize: typography.sizes.md,
    color: colors.text.primary,
    paddingVertical: 0,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: 10,
    marginBottom: 8,
    gap: 10,
    minHeight: 62,
  },
  foodIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultInfo: {
    flex: 1,
  },
  resultTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dietDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  resultName: {
    fontSize: typography.sizes.sm,
    fontWeight: typography.weights.bold,
    color: colors.text.primary,
    flex: 1,
  },
  resultMeta: {
    fontSize: 12,
    color: colors.text.secondary,
    marginTop: 2,
  },
  useLink: {
    fontSize: typography.sizes.sm,
    fontWeight: typography.weights.bold,
    color: colors.primary,
    paddingHorizontal: 8,
  },
  savedNotice: {
    fontSize: 12,
    color: colors.text.secondary,
    fontStyle: 'italic',
    marginBottom: spacing.sm,
  },
  emptyBox: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderDark,
    borderRadius: radii.lg,
    padding: spacing.xl,
    alignItems: 'center',
    marginTop: spacing.md,
  },
  emptyTitle: {
    fontSize: typography.sizes.md,
    fontWeight: typography.weights.bold,
    color: colors.primaryDeep,
  },
  emptySub: {
    fontSize: typography.sizes.xs,
    color: colors.text.secondary,
    textAlign: 'center',
    marginTop: 4,
  },
  emptyCtaBtn: {
    marginTop: spacing.md,
    backgroundColor: colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: radii.pill,
  },
  emptyCtaText: {
    fontSize: typography.sizes.xs,
    fontWeight: typography.weights.bold,
    color: colors.text.inverse,
  },
  customHelper: {
    fontSize: 12,
    color: colors.text.secondary,
    marginBottom: spacing.md,
    lineHeight: 17,
  },
  errorBox: {
    backgroundColor: colors.status.errorBg,
    borderRadius: radii.md,
    padding: 10,
    marginBottom: spacing.md,
  },
  errorText: {
    fontSize: typography.sizes.xs,
    color: colors.status.error,
    fontWeight: typography.weights.semiBold,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: typography.weights.semiBold,
    color: colors.text.primary,
    marginBottom: 4,
    marginTop: 8,
  },
  fieldInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderDark,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    height: 44,
    fontSize: typography.sizes.sm,
    color: colors.text.primary,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
  threeCol: {
    flexDirection: 'row',
    gap: 8,
  },
  customSubmitBtn: {
    height: 52,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.lg,
  },
  customSubmitText: {
    fontSize: typography.sizes.md,
    fontWeight: typography.weights.bold,
    color: colors.text.inverse,
  },
});
