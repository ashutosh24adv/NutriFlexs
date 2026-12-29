import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../theme/colors';
import { typography } from '../../theme/typography';
import { spacing } from '../../theme/spacing';
import { radii } from '../../theme/radii';
import {
  UTENSIL_LABELS,
  VALID_FILL_FRACTIONS,
  convertPortion,
  formatQuantityNumber,
  getFoodDensityGPerMl,
  getUtensilVolumeMl,
  type ConversionSource,
  type FillFraction,
  type KitchenProfile,
  type ParsedMealItem,
  type UtensilType,
} from '../../services/meal-v2';
import { GoldUnderlineSvg, LeafAccentSvg, UtensilSvg } from './UtensilSvg';

export interface SmartPortionSheetProps {
  item: ParsedMealItem;
  kitchen: KitchenProfile;
  onConfirm: (update: {
    quantity: number;
    unit: UtensilType;
    fillFraction: FillFraction;
    confirmSize: boolean;
  }) => void;
  onBack: () => void;
  onOpenKitchen?: () => void;
  bottomInset?: number;
}

const ALL_UNITS: readonly UtensilType[] = [
  'katori_small',
  'katori_med',
  'katori_large',
  'bowl',
  'plate',
  'half_plate',
  'piece',
  'glass',
  'cup',
  'tsp',
  'tbsp',
  'ladle',
  'scoop',
  'g',
  'ml',
];

const FILL_LABELS: Record<FillFraction, string> = {
  0.25: '¼',
  0.5: '½',
  0.75: '¾',
  1: 'Full',
};

const SOURCE_LABELS: Record<ConversionSource, { text: string; bg: string; fg: string }> = {
  kitchen_calibrated: {
    text: 'My Kitchen',
    bg: colors.brandGreenLight,
    fg: colors.primary,
  },
  catalog_unit: {
    text: 'Catalog',
    bg: colors.brandGreenSoft,
    fg: colors.primaryDeep,
  },
  food_density: {
    text: 'Food density',
    bg: colors.rewardsGoldBg,
    fg: colors.rewardsGold,
  },
  direct_weight: {
    text: 'Direct weight',
    bg: colors.brandGreenLight,
    fg: colors.primary,
  },
  missing_reference: {
    text: 'Estimate',
    bg: colors.status.warningBg,
    fg: colors.status.warning,
  },
};

const KATORI_GROUP: readonly UtensilType[] = ['katori_small', 'katori_med', 'katori_large'];
const RNTextInput = TextInput as any;

export const SmartPortionSheet: React.FC<SmartPortionSheetProps> = ({
  item,
  kitchen,
  onConfirm,
  onBack,
  onOpenKitchen,
  bottomInset = 16,
}) => {
  const initialUnit: UtensilType = item.unit || 'katori_med';
  const initialQty =
    typeof item.quantity === 'number' && Number.isFinite(item.quantity) && item.quantity > 0
      ? item.quantity
      : initialUnit === 'g'
        ? item.catalogItem?.defaultServingSize || 100
        : initialUnit === 'ml'
          ? 200
          : 1;

  const [unit, setUnit] = useState<UtensilType>(initialUnit);
  const [quantity, setQuantity] = useState<number>(initialQty);
  const [fillFraction, setFillFraction] = useState<FillFraction>(item.fillFraction || 1);
  const [gramsInput, setGramsInput] = useState<string>('');
  const [editingGrams, setEditingGrams] = useState<boolean>(false);

  useEffect(() => {
    const nextUnit = item.unit || 'katori_med';
    const nextQty =
      typeof item.quantity === 'number' && Number.isFinite(item.quantity) && item.quantity > 0
        ? item.quantity
        : nextUnit === 'g'
          ? item.catalogItem?.defaultServingSize || 100
          : nextUnit === 'ml'
            ? 200
            : 1;
    setUnit(nextUnit);
    setQuantity(nextQty);
    setFillFraction(item.fillFraction || 1);
    setEditingGrams(false);
  }, [item.id, item.catalogItem?.id]);

  const isKatoriMode = KATORI_GROUP.includes(unit);
  const showSizeCards = isKatoriMode || unit === 'bowl';

  const result = useMemo(() => {
    if (!item.catalogItem) return null;
    return convertPortion(item.catalogItem, quantity, unit, fillFraction, kitchen);
  }, [item.catalogItem, quantity, unit, fillFraction, kitchen]);

  const densityInfo = useMemo(() => {
    if (!item.catalogItem) return null;
    return getFoodDensityGPerMl(item.catalogItem);
  }, [item.catalogItem]);

  useEffect(() => {
    if (!editingGrams && result) {
      setGramsInput(String(Math.round(result.grams)));
    }
  }, [result?.grams, editingGrams]);

  const stepAmount = unit === 'g' || unit === 'ml' ? 10 : unit === 'tsp' || unit === 'tbsp' ? 0.5 : 0.5;

  const handleStep = (direction: -1 | 1) => {
    setEditingGrams(false);
    setQuantity((prev) => {
      const next = Math.round((prev + direction * stepAmount) * 100) / 100;
      const min = unit === 'g' || unit === 'ml' ? 5 : 0.25;
      return Math.max(min, Math.min(unit === 'g' || unit === 'ml' ? 2000 : 20, next));
    });
  };

  const handleUnitSelect = (nextUnit: UtensilType) => {
    setEditingGrams(false);
    setUnit(nextUnit);
    if (nextUnit === 'g' && unit !== 'g') {
      setQuantity(result && result.grams > 0 ? Math.round(result.grams) : 100);
      setFillFraction(1);
    } else if (nextUnit === 'ml' && unit !== 'ml') {
      const ml = result?.volumeMl && result.volumeMl > 0 ? Math.round(result.volumeMl) : 150;
      setQuantity(ml);
      setFillFraction(1);
    } else if ((unit === 'g' || unit === 'ml') && nextUnit !== 'g' && nextUnit !== 'ml') {
      setQuantity(1);
    }
  };

  const handleGramsChange = (raw: string) => {
    const clean = raw.replace(/[^0-9.]/g, '');
    setGramsInput(clean);
    const parsed = Number(clean);
    if (Number.isFinite(parsed) && parsed > 0 && parsed <= 5000) {
      setUnit('g');
      setQuantity(parsed);
      setFillFraction(1);
    }
  };

  const formulaText = useMemo(() => {
    if (!result || !densityInfo) return null;
    if (unit === 'g') return `Direct weight: ${Math.round(result.grams)} g`;
    if (result.volumeMl && result.volumeMl > 0) {
      return `${Math.round(result.volumeMl)} ml × ${densityInfo.densityGPerMl.toFixed(2)} g/ml ≈ ${Math.round(result.grams)} g`;
    }
    return `Serving weight ≈ ${Math.round(result.grams)} g`;
  }, [result, densityInfo, unit]);

  const sourceBadge = result ? SOURCE_LABELS[result.conversionSource] : SOURCE_LABELS.missing_reference;
  const unitMeta = UTENSIL_LABELS[unit] || { singular: unit, plural: unit, short: unit };
  const qtyLabel = formatQuantityNumber(quantity);
  const displayUnitWord = quantity === 1 ? unitMeta.singular : unitMeta.plural;

  return (
    <View style={styles.root}>
      {/* Subtle botanical corner leaf */}
      <View style={styles.leafCorner} pointerEvents="none">
        <LeafAccentSvg size={74} opacity={0.5} />
      </View>

      {/* Top Back Bar */}
      <View style={styles.topBar}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Back to meal confirmation"
          onPress={onBack}
          style={styles.backBtn}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Ionicons name="arrow-back" size={22} color={colors.text.primary} />
        </TouchableOpacity>
        {onOpenKitchen && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Customize utensil sizes in My Kitchen"
            onPress={onOpenKitchen}
            style={styles.kitchenChip}
          >
            <Ionicons name="options-outline" size={14} color={colors.primary} style={{ marginRight: 4 }} />
            <Text style={styles.kitchenChipText}>My Kitchen</Text>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Title Block */}
        <Text style={styles.dishTitle} numberOfLines={2}>
          {item.foodName}
        </Text>
        <Text style={styles.dishSubtitle}>Choose your serving</Text>
        <View style={{ marginTop: 4, marginBottom: spacing.md }}>
          <GoldUnderlineSvg width={54} height={7} />
        </View>

        {/* Live Macro Readout */}
        {result && (
          <View style={styles.macroCard}>
            <View style={styles.macroKcalCol}>
              <Text style={styles.macroKcalValue}>{Math.round(result.calories)}</Text>
              <Text style={styles.macroKcalLabel}>kcal</Text>
            </View>
            <View style={styles.macroDivider} />
            <View style={styles.macroStat}>
              <Text style={styles.macroVal}>{result.protein}g</Text>
              <Text style={styles.macroLbl}>Protein</Text>
            </View>
            <View style={styles.macroStat}>
              <Text style={styles.macroVal}>{result.carbs}g</Text>
              <Text style={styles.macroLbl}>Carbs</Text>
            </View>
            <View style={styles.macroStat}>
              <Text style={styles.macroVal}>{result.fat}g</Text>
              <Text style={styles.macroLbl}>Fat</Text>
            </View>
            <View style={styles.macroStat}>
              <Text style={styles.macroVal}>{result.fiber}g</Text>
              <Text style={styles.macroLbl}>Fiber</Text>
            </View>
          </View>
        )}

        {/* Visual Katori Size 3-Card Selector */}
        {showSizeCards && (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>Your bowl size</Text>
            <View style={styles.sizeCardsRow}>
              {KATORI_GROUP.map((kUnit) => {
                const selected = unit === kUnit;
                const ml = getUtensilVolumeMl(kUnit, kitchen) || 150;
                const sizeTitle =
                  kUnit === 'katori_small' ? 'Small' : kUnit === 'katori_med' ? 'Medium' : 'Large';
                const iconSize = kUnit === 'katori_small' ? 50 : kUnit === 'katori_med' ? 62 : 70;
                return (
                  <TouchableOpacity
                    key={kUnit}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`${sizeTitle} katori ${ml} ml`}
                    activeOpacity={0.85}
                    onPress={() => handleUnitSelect(kUnit)}
                    style={[styles.sizeCard, selected && styles.sizeCardSelected]}
                  >
                    {selected && (
                      <View style={styles.selectedCheckBadge}>
                        <Ionicons name="checkmark" size={11} color={colors.text.inverse} />
                      </View>
                    )}
                    <View style={styles.sizeSvgBox}>
                      <UtensilSvg unit={kUnit} size={iconSize} fillFraction={fillFraction} />
                    </View>
                    <Text style={[styles.sizeCardTitle, selected && styles.sizeCardTitleSelected]}>
                      {sizeTitle}
                    </Text>
                    <Text style={styles.sizeCardMl}>{ml} ml</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {/* Horizontal 15-Unit Selector */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Serving unit</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.unitRow}
          >
            {ALL_UNITS.map((u) => {
              const active = unit === u;
              return (
                <TouchableOpacity
                  key={u}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  activeOpacity={0.8}
                  onPress={() => handleUnitSelect(u)}
                  style={[styles.unitChip, active && styles.unitChipActive]}
                >
                  <UtensilSvg unit={u} size={22} fillFraction={active ? fillFraction : 1} />
                  <Text style={[styles.unitChipText, active && styles.unitChipTextActive]}>
                    {UTENSIL_LABELS[u].short}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* How full? Segmented Pills */}
        {unit !== 'g' && unit !== 'ml' && (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>How full?</Text>
            <View style={styles.fillTrack}>
              {VALID_FILL_FRACTIONS.map((frac) => {
                const active = fillFraction === frac;
                return (
                  <TouchableOpacity
                    key={String(frac)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    activeOpacity={0.8}
                    onPress={() => {
                      setEditingGrams(false);
                      setFillFraction(frac);
                    }}
                    style={[styles.fillPill, active && styles.fillPillActive]}
                  >
                    <Text style={[styles.fillPillText, active && styles.fillPillTextActive]}>
                      {FILL_LABELS[frac]}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {/* Stepper Control */}
        <View style={styles.stepperRow}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Decrease quantity"
            activeOpacity={0.75}
            onPress={() => handleStep(-1)}
            style={styles.stepperBtn}
          >
            <Ionicons name="remove" size={22} color={colors.primaryDeep} />
          </TouchableOpacity>

          <View style={styles.stepperCenter}>
            <Text style={styles.stepperValue} numberOfLines={1}>
              {qtyLabel} {displayUnitWord}
            </Text>
            {result && (
              <Text style={styles.stepperSub}>
                {result.isEstimated ? 'Estimated serving' : 'Verified weight'} • {Math.round(result.grams)} g
              </Text>
            )}
          </View>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Increase quantity"
            activeOpacity={0.75}
            onPress={() => handleStep(1)}
            style={styles.stepperBtn}
          >
            <Ionicons name="add" size={22} color={colors.primaryDeep} />
          </TouchableOpacity>
        </View>

        {/* Editable Grams & Honest Conversion Formula */}
        <View style={styles.gramsBox}>
          <View style={styles.gramsTopRow}>
            <View style={styles.gramsLabelGroup}>
              <Text style={styles.gramsLabel}>Exact grams</Text>
              <View style={[styles.sourceBadge, { backgroundColor: sourceBadge.bg }]}>
                <Text style={[styles.sourceBadgeText, { color: sourceBadge.fg }]}>
                  {sourceBadge.text}
                </Text>
              </View>
            </View>
            <View style={styles.gramsInputWrap}>
              <RNTextInput
                accessibilityLabel="Editable portion weight in grams"
                value={gramsInput}
                onFocus={() => setEditingGrams(true)}
                onBlur={() => setEditingGrams(false)}
                onChangeText={handleGramsChange}
                keyboardType={Platform.OS === 'ios' ? 'decimal-pad' : 'numeric'}
                style={styles.gramsInput}
                selectTextOnFocus
              />
              <Text style={styles.gramsUnit}>g</Text>
            </View>
          </View>
          {formulaText && (
            <View style={styles.formulaChip}>
              <Ionicons name="calculator-outline" size={13} color={colors.text.secondary} style={{ marginRight: 5 }} />
              <Text style={styles.formulaText}>{formulaText}</Text>
            </View>
          )}
        </View>
      </ScrollView>

      {/* Sticky Confirm CTA */}
      <View style={[styles.footer, { paddingBottom: Math.max(14, bottomInset) }]}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Confirm portion"
          activeOpacity={0.85}
          disabled={!item.catalogItem || !result || result.grams <= 0}
          onPress={() =>
            onConfirm({
              quantity,
              unit,
              fillFraction,
              confirmSize: true,
            })
          }
          style={[
            styles.confirmBtn,
            (!item.catalogItem || !result || result.grams <= 0) && styles.confirmBtnDisabled,
          ]}
        >
          <Text style={styles.confirmBtnText}>Confirm portion</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.canvas,
    position: 'relative',
  },
  leafCorner: {
    position: 'absolute',
    top: -4,
    right: -4,
    zIndex: 0,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xs,
    zIndex: 1,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: radii.round,
    backgroundColor: colors.brandGreenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kitchenChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    height: 36,
    borderRadius: radii.pill,
  },
  kitchenChipText: {
    fontSize: typography.sizes.xs,
    fontWeight: typography.weights.semiBold,
    color: colors.primary,
  },
  scroll: {
    flex: 1,
    zIndex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: 24,
  },
  dishTitle: {
    fontSize: typography.sizes.title,
    fontWeight: typography.weights.bold,
    color: colors.primaryDeep,
    letterSpacing: -0.5,
    marginTop: 4,
  },
  dishSubtitle: {
    fontSize: typography.sizes.md,
    color: colors.text.secondary,
    marginTop: 2,
  },
  macroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: spacing.lg,
  },
  macroKcalCol: {
    minWidth: 60,
    alignItems: 'center',
  },
  macroKcalValue: {
    fontSize: typography.sizes.xxl,
    fontWeight: typography.weights.bold,
    color: colors.primaryDeep,
    lineHeight: 28,
  },
  macroKcalLabel: {
    fontSize: 11,
    fontWeight: typography.weights.medium,
    color: colors.text.secondary,
  },
  macroDivider: {
    width: 1,
    height: 32,
    backgroundColor: colors.border,
    marginHorizontal: 10,
  },
  macroStat: {
    flex: 1,
    alignItems: 'center',
  },
  macroVal: {
    fontSize: typography.sizes.sm,
    fontWeight: typography.weights.bold,
    color: colors.text.primary,
  },
  macroLbl: {
    fontSize: 11,
    color: colors.text.secondary,
    marginTop: 1,
  },
  section: {
    marginBottom: spacing.lg,
  },
  sectionLabel: {
    fontSize: typography.sizes.md,
    fontWeight: typography.weights.bold,
    color: colors.primaryDeep,
    marginBottom: spacing.sm,
  },
  sizeCardsRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'stretch',
  },
  sizeCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1.2,
    borderColor: colors.border,
    borderRadius: radii.xl,
    paddingVertical: 12,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'space-between',
    position: 'relative',
  },
  sizeCardSelected: {
    backgroundColor: colors.brandGreenLight,
    borderColor: colors.primary,
    borderWidth: 1.8,
  },
  selectedCheckBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sizeSvgBox: {
    height: 70,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sizeCardTitle: {
    fontSize: typography.sizes.sm,
    fontWeight: typography.weights.bold,
    color: colors.text.primary,
    marginTop: 4,
  },
  sizeCardTitleSelected: {
    color: colors.primaryDeep,
  },
  sizeCardMl: {
    fontSize: 12,
    color: colors.text.secondary,
    marginTop: 1,
  },
  unitRow: {
    gap: 8,
    paddingRight: spacing.lg,
  },
  unitChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 40,
  },
  unitChipActive: {
    backgroundColor: colors.brandGreenLight,
    borderColor: colors.primary,
    borderWidth: 1.4,
  },
  unitChipText: {
    fontSize: typography.sizes.xs,
    fontWeight: typography.weights.semiBold,
    color: colors.text.secondary,
  },
  unitChipTextActive: {
    color: colors.primaryDeep,
  },
  fillTrack: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 4,
    gap: 4,
  },
  fillPill: {
    flex: 1,
    height: 40,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fillPillActive: {
    backgroundColor: colors.brandGreenLight,
  },
  fillPillText: {
    fontSize: typography.sizes.md,
    fontWeight: typography.weights.semiBold,
    color: colors.text.secondary,
  },
  fillPillTextActive: {
    color: colors.primaryDeep,
    fontWeight: typography.weights.bold,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
    paddingVertical: 4,
  },
  stepperBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.brandGreenLight,
    borderWidth: 1,
    borderColor: '#CFE0BE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperCenter: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  stepperValue: {
    fontSize: typography.sizes.xl,
    fontWeight: typography.weights.bold,
    color: colors.primaryDeep,
  },
  stepperSub: {
    fontSize: 12,
    color: colors.text.secondary,
    marginTop: 2,
  },
  gramsBox: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.md,
  },
  gramsTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  gramsLabelGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  gramsLabel: {
    fontSize: typography.sizes.sm,
    fontWeight: typography.weights.semiBold,
    color: colors.text.primary,
  },
  sourceBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  sourceBadgeText: {
    fontSize: 11,
    fontWeight: typography.weights.bold,
  },
  gramsInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.borderDark,
    borderRadius: radii.md,
    paddingHorizontal: 10,
    height: 40,
    minWidth: 88,
  },
  gramsInput: {
    flex: 1,
    fontSize: typography.sizes.md,
    fontWeight: typography.weights.bold,
    color: colors.primaryDeep,
    textAlign: 'right',
    paddingVertical: 0,
  },
  gramsUnit: {
    fontSize: typography.sizes.xs,
    fontWeight: typography.weights.semiBold,
    color: colors.text.secondary,
    marginLeft: 4,
  },
  formulaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.brandGreenSoft,
    borderRadius: radii.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginTop: 10,
  },
  formulaText: {
    fontSize: 12,
    color: colors.text.secondary,
    fontWeight: typography.weights.medium,
  },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    backgroundColor: colors.canvas,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  confirmBtn: {
    height: 52,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnDisabled: {
    opacity: 0.45,
  },
  confirmBtnText: {
    fontSize: typography.sizes.md,
    fontWeight: typography.weights.bold,
    color: colors.text.inverse,
    letterSpacing: -0.1,
  },
});
