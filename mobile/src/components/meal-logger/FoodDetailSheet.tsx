import React from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FoodCatalogItem, PortionUnit } from '../../data/indianFoodCatalog';
import { colors } from '../../theme/colors';
import { radii } from '../../theme/radii';
import { spacing } from '../../theme/spacing';
import {
  CalculatedNutrition,
  GheeLevel,
  MealSlot,
  TadkaLevel,
  getDietDotColor,
  getPreparationLabel,
  isBreadOrRotiFood,
  isDalOrSabziFood,
} from './types';

const RNTextInput = TextInput as any;

interface FoodDetailSheetProps {
  food: FoodCatalogItem;
  selectedMealSlot: MealSlot;
  selectedPortion: PortionUnit | null;
  onSelectPortion: (portion: PortionUnit) => void;
  quantity: string;
  onChangeQuantity: (qty: string) => void;
  tadkaLevel: TadkaLevel;
  onChangeTadkaLevel: (level: TadkaLevel) => void;
  gheeLevel: GheeLevel;
  onChangeGheeLevel: (level: GheeLevel) => void;
  calculatedNutrition: CalculatedNutrition;
  isLogging: boolean;
  isFavorite?: boolean;
  onToggleFavorite?: (foodId: string) => void;
  onBack: () => void;
  onAddToTray: () => void;
  onLogNow: () => void;
}

export const FoodDetailSheet: React.FC<FoodDetailSheetProps> = ({
  food,
  selectedMealSlot,
  selectedPortion,
  onSelectPortion,
  quantity,
  onChangeQuantity,
  tadkaLevel,
  onChangeTadkaLevel,
  gheeLevel,
  onChangeGheeLevel,
  calculatedNutrition,
  isLogging,
  isFavorite = false,
  onToggleFavorite,
  onBack,
  onAddToTray,
  onLogNow,
}) => {
  const showTadka = isDalOrSabziFood(food);
  const showGhee = isBreadOrRotiFood(food);
  const dietColor = getDietDotColor(food.dietType);
  const prepLabel = getPreparationLabel(food.name);

  const stepQuantity = (delta: number) => {
    const cur = parseFloat(quantity) || 1;
    const next = Math.max(0.5, Math.round((cur + delta) * 10) / 10);
    onChangeQuantity(next.toFixed(1).replace(/\.0$/, ''));
  };

  return (
    <View style={styles.container}>
      {/* Compact Detail Nav */}
      <View style={styles.navBar}>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={onBack}
          style={styles.backBtn}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Ionicons name="arrow-back" size={19} color={colors.text.primary} />
          <Text style={styles.backBtnText}>Foods</Text>
        </TouchableOpacity>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View
            style={[
              styles.verifiedBadge,
              !food.isVerified && { backgroundColor: '#F3F4F6' },
            ]}
          >
            <Ionicons
              name={food.isVerified ? 'shield-checkmark' : 'information-circle-outline'}
              size={13}
              color={food.isVerified ? colors.primary : colors.text.secondary}
            />
            <Text
              style={[
                styles.verifiedBadgeText,
                !food.isVerified && { color: colors.text.secondary },
              ]}
            >
              {food.isVerified ? 'Verified' : 'Estimated'}
            </Text>
          </View>

          {onToggleFavorite && (
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => onToggleFavorite(food.id)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel={isFavorite ? 'Remove favorite' : 'Save favorite'}
            >
              <Ionicons
                name={isFavorite ? 'heart' : 'heart-outline'}
                size={21}
                color={isFavorite ? '#DC2626' : colors.text.secondary}
              />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {/* Hero Food Card */}
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={styles.dietTag}>
                <View style={[styles.dietDot, { backgroundColor: dietColor }]} />
                <Text style={styles.dietTagText}>
                  {food.dietType.replace(/_/g, ' ')}
                </Text>
              </View>
              {prepLabel && (
                <View style={styles.dietTag}>
                  <Text style={styles.dietTagText}>{prepLabel}</Text>
                </View>
              )}
            </View>
            <View style={styles.netWeightPill}>
              <Text style={styles.netWeightText}>{calculatedNutrition.grams} g</Text>
            </View>
          </View>

          <Text style={styles.heroTitle}>{food.name}</Text>
          <Text style={styles.heroSubtitle}>
            {food.hindiName
              ? food.hindiName
              : food.category.replace(/_/g, ' ')}
          </Text>

          {/* Calories + 4-Macro Strip */}
          <View style={styles.nutritionStrip}>
            <View style={styles.calSummaryBox}>
              <Text style={styles.calBig}>{calculatedNutrition.calories}</Text>
              <Text style={styles.calLabel}>kcal</Text>
            </View>

            <View style={styles.macroGrid}>
              <View style={styles.macroCell}>
                <Text style={[styles.macroVal, { color: colors.primary }]}>
                  {calculatedNutrition.protein}g
                </Text>
                <Text style={styles.macroLbl}>Protein</Text>
              </View>
              <View style={styles.macroCell}>
                <Text style={[styles.macroVal, { color: '#B45309' }]}>
                  {calculatedNutrition.carbs}g
                </Text>
                <Text style={styles.macroLbl}>Carbs</Text>
              </View>
              <View style={styles.macroCell}>
                <Text style={[styles.macroVal, { color: '#EA580C' }]}>
                  {calculatedNutrition.fat}g
                </Text>
                <Text style={styles.macroLbl}>Fat</Text>
              </View>
              <View style={styles.macroCell}>
                <Text style={[styles.macroVal, { color: '#0284C7' }]}>
                  {calculatedNutrition.fiber}g
                </Text>
                <Text style={styles.macroLbl}>Fiber</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Serving Unit Selector */}
        <Text style={styles.sectionLabel}>SERVING SIZE</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.portionUnitsRow}
        >
          {food.portionUnits && food.portionUnits.length > 0 ? (
            food.portionUnits.map((portion) => {
              const isPicked = selectedPortion?.unit === portion.unit;
              return (
                <TouchableOpacity
                  key={portion.unit}
                  activeOpacity={0.75}
                  onPress={() => onSelectPortion(portion)}
                  style={[styles.measurePill, isPicked && styles.measurePillActive]}
                >
                  <Text
                    style={[
                      styles.measurePillText,
                      isPicked && styles.measurePillTextActive,
                    ]}
                  >
                    {portion.name}
                  </Text>
                </TouchableOpacity>
              );
            })
          ) : (
            <View style={[styles.measurePill, styles.measurePillActive]}>
              <Text style={[styles.measurePillText, styles.measurePillTextActive]}>
                Standard ({food.defaultServingSize || 100}g)
              </Text>
            </View>
          )}
        </ScrollView>

        {/* Quantity Stepper */}
        <Text style={[styles.sectionLabel, { marginTop: spacing.md }]}>QUANTITY</Text>
        <View style={styles.stepperCard}>
          <View style={styles.stepperRow}>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => stepQuantity(-0.5)}
              style={styles.stepperBtn}
            >
              <Ionicons name="remove" size={20} color={colors.primary} />
            </TouchableOpacity>

            <View style={styles.stepperCenter}>
              <RNTextInput
                keyboardType="decimal-pad"
                value={quantity}
                onChangeText={onChangeQuantity}
                style={styles.stepperInput}
                selectTextOnFocus
              />
              <Text style={styles.stepperUnit}>
                × {selectedPortion ? selectedPortion.name : 'serving'}
              </Text>
            </View>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => stepQuantity(0.5)}
              style={styles.stepperBtn}
            >
              <Ionicons name="add" size={20} color={colors.primary} />
            </TouchableOpacity>
          </View>

          <View style={styles.multiplierRow}>
            {['0.5', '1', '1.5', '2'].map((q) => {
              const active = quantity === q;
              return (
                <TouchableOpacity
                  key={q}
                  activeOpacity={0.7}
                  onPress={() => onChangeQuantity(q)}
                  style={[styles.multiplierChip, active && styles.multiplierChipActive]}
                >
                  <Text
                    style={[
                      styles.multiplierText,
                      active && styles.multiplierTextActive,
                    ]}
                  >
                    {q}×
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Indian Tadka Tuning */}
        {showTadka && (
          <View style={styles.tuningCard}>
            <Text style={styles.sectionLabel}>COOKING OIL / TADKA</Text>
            <View style={styles.tuningRow}>
              {(
                [
                  { key: 'NONE', label: 'No Tadka', extra: '+0 kcal' },
                  { key: 'HOMESTYLE', label: 'Homestyle', extra: '+22 kcal' },
                  { key: 'DHABA', label: 'Dhaba Rich', extra: '+120 kcal' },
                ] as const
              ).map((opt) => {
                const active = tadkaLevel === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    activeOpacity={0.75}
                    onPress={() => onChangeTadkaLevel(opt.key)}
                    style={[styles.tuningPill, active && styles.tuningPillActive]}
                  >
                    <Text
                      style={[
                        styles.tuningLabel,
                        active && styles.tuningLabelActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                    <Text
                      style={[
                        styles.tuningExtra,
                        active && styles.tuningExtraActive,
                      ]}
                    >
                      {opt.extra}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {/* Ghee Topping Tuning */}
        {showGhee && (
          <View style={styles.tuningCard}>
            <Text style={styles.sectionLabel}>GHEE TOPPING</Text>
            <View style={styles.tuningRow}>
              {(
                [
                  { key: 'NONE', label: 'Dry', extra: '+0 kcal' },
                  { key: 'LIGHT', label: 'Light Ghee', extra: '+22 kcal' },
                  { key: 'DESI', label: 'Desi Ghee', extra: '+45 kcal' },
                ] as const
              ).map((opt) => {
                const active = gheeLevel === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    activeOpacity={0.75}
                    onPress={() => onChangeGheeLevel(opt.key)}
                    style={[styles.tuningPill, active && styles.tuningPillActive]}
                  >
                    <Text
                      style={[
                        styles.tuningLabel,
                        active && styles.tuningLabelActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                    <Text
                      style={[
                        styles.tuningExtra,
                        active && styles.tuningExtraActive,
                      ]}
                    >
                      {opt.extra}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}
      </ScrollView>

      {/* Bottom Sticky Action Bar */}
      <View style={styles.bottomBar}>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={onAddToTray}
          disabled={isLogging}
          style={styles.secondaryBtn}
        >
          <Ionicons name="add-circle-outline" size={18} color={colors.primary} />
          <Text style={styles.secondaryBtnText}>Add More</Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.85}
          onPress={onLogNow}
          disabled={isLogging}
          style={styles.primaryBtn}
        >
          {isLogging ? (
            <ActivityIndicator color="#FFFFFF" size="small" />
          ) : (
            <Text style={styles.primaryBtnText} numberOfLines={1}>
              Add to Diary • {calculatedNutrition.calories} kcal
            </Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    marginBottom: 4,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    paddingRight: 10,
  },
  backBtnText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text.primary,
    marginLeft: 6,
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.brandGreenLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  verifiedBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.primary,
    marginLeft: 4,
  },
  scrollContent: {
    paddingBottom: 24,
  },
  heroCard: {
    backgroundColor: colors.brandGreenSoft,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    marginBottom: 16,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  dietTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
  },
  dietDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    marginRight: 5,
  },
  dietTagText: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.text.secondary,
    textTransform: 'uppercase',
  },
  netWeightPill: {
    backgroundColor: colors.surface,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
  },
  netWeightText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.text.secondary,
  },
  heroTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: colors.text.primary,
    lineHeight: 25,
  },
  heroSubtitle: {
    fontSize: 13,
    color: colors.text.secondary,
    marginTop: 2,
    marginBottom: 14,
  },
  nutritionStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
  },
  calSummaryBox: {
    paddingRight: 14,
    marginRight: 14,
    borderRightWidth: 1,
    borderRightColor: colors.border,
    alignItems: 'center',
  },
  calBig: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.primaryDeep,
  },
  calLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.text.muted,
    marginTop: -2,
  },
  macroGrid: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  macroCell: {
    alignItems: 'center',
  },
  macroVal: {
    fontSize: 14,
    fontWeight: '700',
  },
  macroLbl: {
    fontSize: 11,
    color: colors.text.muted,
    marginTop: 2,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: colors.text.secondary,
    marginBottom: 8,
  },
  portionUnitsRow: {
    paddingBottom: 4,
  },
  measurePill: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginRight: 8,
  },
  measurePillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  measurePillText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text.secondary,
  },
  measurePillTextActive: {
    color: '#FFFFFF',
  },
  stepperCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    marginBottom: 16,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stepperBtn: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    backgroundColor: colors.brandGreenLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperCenter: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  stepperInput: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.text.primary,
    textAlign: 'center',
    minWidth: 64,
    paddingVertical: 2,
  },
  stepperUnit: {
    fontSize: 12,
    color: colors.text.secondary,
    marginTop: 2,
  },
  multiplierRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  multiplierChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 7,
    marginHorizontal: 4,
    borderRadius: radii.sm,
    backgroundColor: colors.brandGreenSoft,
  },
  multiplierChipActive: {
    backgroundColor: colors.primary,
  },
  multiplierText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text.secondary,
  },
  multiplierTextActive: {
    color: '#FFFFFF',
  },
  tuningCard: {
    marginBottom: 16,
  },
  tuningRow: {
    flexDirection: 'row',
    gap: 8,
  },
  tuningPill: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  tuningPillActive: {
    backgroundColor: colors.brandGreenLight,
    borderColor: colors.primary,
  },
  tuningLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text.primary,
  },
  tuningLabelActive: {
    color: colors.primaryDeep,
  },
  tuningExtra: {
    fontSize: 11,
    color: colors.text.muted,
    marginTop: 2,
  },
  tuningExtraActive: {
    color: colors.primary,
    fontWeight: '600',
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 10,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    height: 48,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.brandGreenLight,
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primaryDeep,
    marginLeft: 5,
  },
  primaryBtn: {
    flex: 1,
    height: 48,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
