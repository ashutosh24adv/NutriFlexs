import React, { useState } from 'react';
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
import { colors } from '../../theme/colors';
import { typography } from '../../theme/typography';
import { spacing } from '../../theme/spacing';
import { radii } from '../../theme/radii';
import {
  getFoodIconStyle,
  getUtensilVolumeMl,
  type DisambiguationOption,
  type KitchenProfile,
  type ParsedMealItem,
  type ParsedMealNote,
  type UtensilType,
} from '../../services/meal-v2';
import { LeafAccentSvg, UtensilSvg } from './UtensilSvg';

export interface MealConfirmStepProps {
  parsedNote: ParsedMealNote;
  mealSlotLabel: string;
  dateTimeSubtitle: string;
  kitchen: KitchenProfile;
  isEditMode?: boolean;
  isEnhancing?: boolean;
  enhanceMessage?: string | null;
  isSaving?: boolean;
  saveAsCombo: boolean;
  comboName: string;
  onToggleSaveAsCombo: (val: boolean) => void;
  onChangeComboName: (val: string) => void;
  onBack: () => void;
  onEnhanceWithAi?: () => void;
  onEditPortion: (item: ParsedMealItem) => void;
  onRemoveItem: (itemId: string) => void;
  onSelectKatoriSize: (itemId: string, unit: UtensilType) => void;
  onResolveDisambiguation: (itemId: string, option: DisambiguationOption) => void;
  onReplaceWithSearch: (item: ParsedMealItem) => void;
  onAddAnotherItem: () => void;
  onQuickUtensilPress?: (unit: UtensilType) => void;
  onSubmit: () => void;
  bottomInset?: number;
}

const VARIANT_LABELS: Record<string, string> = {
  homemade: 'Homemade',
  restaurant: 'Restaurant',
  packaged: 'Packaged',
};

const QUICK_UTENSILS: ReadonlyArray<{ unit: UtensilType; label: string }> = [
  { unit: 'bowl', label: 'Bowl' },
  { unit: 'piece', label: 'Piece' },
  { unit: 'tbsp', label: 'Spoon' },
  { unit: 'g', label: 'Gram' },
];

const RNTextInput = TextInput as any;

export const MealConfirmStep: React.FC<MealConfirmStepProps> = ({
  parsedNote,
  mealSlotLabel,
  dateTimeSubtitle,
  kitchen,
  isEditMode = false,
  isEnhancing = false,
  enhanceMessage,
  isSaving = false,
  saveAsCombo,
  comboName,
  onToggleSaveAsCombo,
  onChangeComboName,
  onBack,
  onEnhanceWithAi,
  onEditPortion,
  onRemoveItem,
  onSelectKatoriSize,
  onResolveDisambiguation,
  onReplaceWithSearch,
  onAddAnotherItem,
  onQuickUtensilPress,
  onSubmit,
  bottomInset = 16,
}) => {
  const [showOtherHint, setShowOtherHint] = useState<string | null>(null);

  const items = parsedNote.items;
  const verifiedItems = items.filter((i) => i.status === 'verified' && i.portion && i.portion.grams > 0);
  const unresolvedItems = items.filter((i) => i.status !== 'verified');
  const firstNeedsSizeItem = items.find((i) => i.status === 'needs_size');
  const firstDisambigItem = items.find(
    (i) => i.status === 'needs_disambiguation' && i.disambiguationOptions.length > 0
  );

  const hasVerified = verifiedItems.length > 0;
  const canSubmit = hasVerified && unresolvedItems.length === 0 && !isSaving;

  // Actual totals computed strictly from verified catalog/DB portions
  const totals = verifiedItems.reduce(
    (acc, it) => ({
      calories: acc.calories + (it.portion?.calories || 0),
      protein: acc.protein + (it.portion?.protein || 0),
      carbs: acc.carbs + (it.portion?.carbs || 0),
      fat: acc.fat + (it.portion?.fat || 0),
      fiber: acc.fiber + (it.portion?.fiber || 0),
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }
  );

  const renderStatus = (item: ParsedMealItem) => {
    if (item.status === 'verified') {
      return (
        <View style={styles.statusRow}>
          <Ionicons name="checkmark-circle" size={16} color={colors.primary} style={{ marginRight: 4 }} />
          <Text style={styles.statusVerified}>Verified</Text>
        </View>
      );
    }
    if (item.status === 'needs_size') {
      return (
        <View style={styles.statusRow}>
          <View style={[styles.amberDot]} />
          <Text style={styles.statusAmber}>Size needed</Text>
          <Ionicons name="chevron-forward" size={14} color={colors.text.secondary} style={{ marginLeft: 2 }} />
        </View>
      );
    }
    if (item.status === 'needs_amount') {
      return (
        <View style={styles.statusRow}>
          <View style={[styles.amberDot]} />
          <Text style={styles.statusAmber}>Amount needed</Text>
          <Ionicons name="chevron-forward" size={14} color={colors.text.secondary} style={{ marginLeft: 2 }} />
        </View>
      );
    }
    if (item.status === 'needs_disambiguation') {
      return (
        <View style={styles.statusRow}>
          <View style={[styles.amberDot]} />
          <Text style={styles.statusAmber}>Choose dish</Text>
          <Ionicons name="chevron-forward" size={14} color={colors.text.secondary} style={{ marginLeft: 2 }} />
        </View>
      );
    }
    return (
      <View style={styles.statusRow}>
        <Ionicons name="alert-circle-outline" size={14} color={colors.status.warning} style={{ marginRight: 4 }} />
        <Text style={styles.statusNotFound}>Not in DB</Text>
        <Ionicons name="chevron-forward" size={14} color={colors.text.secondary} style={{ marginLeft: 2 }} />
      </View>
    );
  };

  return (
    <View style={styles.root}>
      {/* Top-right leaf accent */}
      <View style={styles.leafTopRight} pointerEvents="none">
        <LeafAccentSvg size={76} opacity={0.5} />
      </View>

      {/* Top Navigation */}
      <View style={styles.topBar}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Back to meal note"
          onPress={onBack}
          style={styles.backBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="arrow-back" size={22} color={colors.text.primary} />
        </TouchableOpacity>

        {!isEditMode && onEnhanceWithAi && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Enhance meal note with AI"
            onPress={onEnhanceWithAi}
            disabled={isEnhancing}
            activeOpacity={0.8}
            style={styles.aiEnhanceBtn}
          >
            {isEnhancing ? (
              <ActivityIndicator size="small" color={colors.rewardsGold} style={{ marginRight: 5 }} />
            ) : (
              <Ionicons name="sparkles-outline" size={14} color={colors.rewardsGold} style={{ marginRight: 5 }} />
            )}
            <Text style={styles.aiEnhanceText}>
              {isEnhancing ? 'Enhancing...' : 'Enhance with AI'}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Heading */}
        <Text style={styles.heading}>
          {isEditMode ? `Edit ${mealSlotLabel.toLowerCase()}` : `Your ${mealSlotLabel.toLowerCase()}`}
        </Text>
        <View style={styles.subtitleRow}>
          <Ionicons name="calendar-outline" size={13} color={colors.text.secondary} style={{ marginRight: 5 }} />
          <Text style={styles.subtitleText}>{dateTimeSubtitle}</Text>
        </View>

        {/* Gold-tinted quoted meal note bubble */}
        {!!parsedNote.rawNote.trim() && (
          <View style={styles.noteBubble}>
            <Text style={styles.noteBubbleText}>“{parsedNote.rawNote.trim()}”</Text>
          </View>
        )}

        {/* Enhance feedback (non-blocking) */}
        {!!enhanceMessage && (
          <View style={styles.enhanceNotice}>
            <Text style={styles.enhanceNoticeText}>{enhanceMessage}</Text>
          </View>
        )}

        {/* Editorial item list (clean hairline rows, NOT shopping cards!) */}
        <View style={styles.itemsList}>
          {items.length === 0 ? (
            <View style={styles.emptyItemsBox}>
              <Text style={styles.emptyItemsText}>
                No dishes in this meal yet. Tap “Add another item” to search.
              </Text>
            </View>
          ) : (
            items.map((item, idx) => {
              const iconStyle = getFoodIconStyle(item.foodName, item.catalogItem?.category);
              const variantLabel = VARIANT_LABELS[item.variantHint];
              const portionSub =
                item.portion && item.portion.grams > 0
                  ? `${item.portion.label} · ${
                      item.portion.conversionSource === 'kitchen_calibrated'
                        ? 'Calibrated'
                        : item.portion.isEstimated
                          ? 'Est.'
                          : 'Verified'
                    }`
                  : item.status === 'needs_amount'
                    ? 'Amount needed'
                    : item.status === 'not_found'
                      ? 'Tap to match or add custom'
                      : 'Tap to set serving';

              const handleRowPress = () => {
                if (item.status === 'not_found' || !item.catalogItem) {
                  onReplaceWithSearch(item);
                } else {
                  onEditPortion(item);
                }
              };

              return (
                <View
                  key={item.id}
                  style={[styles.itemRow, idx < items.length - 1 && styles.itemRowBorder]}
                >
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`${item.foodName}, ${portionSub}`}
                    activeOpacity={0.75}
                    onPress={handleRowPress}
                    style={styles.itemMainTap}
                  >
                    <View
                      style={[
                        styles.foodBadge,
                        { backgroundColor: iconStyle.bg, borderColor: iconStyle.border },
                      ]}
                    >
                      <Text style={styles.foodEmoji}>{iconStyle.emoji}</Text>
                    </View>

                    <View style={styles.itemInfo}>
                      <View style={styles.itemTitleRow}>
                        <Text style={styles.itemTitle} numberOfLines={1}>
                          {item.foodName}
                        </Text>
                        {variantLabel && (
                          <View style={styles.variantPill}>
                            <Text style={styles.variantPillText}>{variantLabel}</Text>
                          </View>
                        )}
                      </View>
                      <Text style={styles.itemSub} numberOfLines={1}>
                        {portionSub}
                      </Text>
                    </View>

                    <View style={styles.statusCol}>{renderStatus(item)}</View>
                  </TouchableOpacity>

                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${item.foodName}`}
                    onPress={() => onRemoveItem(item.id)}
                    style={styles.removeBtn}
                    hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                  >
                    <Ionicons name="close-circle-outline" size={18} color={colors.text.secondary} />
                  </TouchableOpacity>
                </View>
              );
            })
          )}
        </View>

        {/* Inline "How large was your katori?" 3-card UtensilSvg selector */}
        {firstNeedsSizeItem && (
          <View style={styles.inlineCard}>
            <Text style={styles.inlineCardTitle}>
              How large was your katori for {firstNeedsSizeItem.foodName}?
            </Text>
            <View style={styles.katoriRow}>
              {(['katori_small', 'katori_med', 'katori_large'] as UtensilType[]).map((kUnit) => {
                const ml = getUtensilVolumeMl(kUnit, kitchen) || 150;
                const label =
                  kUnit === 'katori_small' ? 'Small' : kUnit === 'katori_med' ? 'Medium' : 'Large';
                const selected = firstNeedsSizeItem.unit === kUnit;
                return (
                  <TouchableOpacity
                    key={kUnit}
                    accessibilityRole="button"
                    accessibilityLabel={`${label} katori ${ml} ml`}
                    activeOpacity={0.82}
                    onPress={() => onSelectKatoriSize(firstNeedsSizeItem.id, kUnit)}
                    style={[styles.katoriCard, selected && styles.katoriCardSelected]}
                  >
                    <UtensilSvg
                      unit={kUnit}
                      size={kUnit === 'katori_small' ? 42 : kUnit === 'katori_med' ? 50 : 56}
                      fillFraction={firstNeedsSizeItem.fillFraction || 1}
                    />
                    <Text style={styles.katoriLabel}>{label}</Text>
                    <Text style={styles.katoriMl}>{ml} ml</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {/* Inline gold-tinted disambiguation card */}
        {firstDisambigItem && (
          <View style={styles.disambigCard}>
            <Text style={styles.disambigPrompt}>
              {firstDisambigItem.disambiguationPrompt || `What kind of ${firstDisambigItem.foodName}?`}
            </Text>
            <View style={styles.disambigChipsRow}>
              {firstDisambigItem.disambiguationOptions.map((opt) => (
                <TouchableOpacity
                  key={opt.catalogId}
                  accessibilityRole="button"
                  activeOpacity={0.8}
                  onPress={() => onResolveDisambiguation(firstDisambigItem.id, opt)}
                  style={styles.disambigChip}
                >
                  <Text style={styles.disambigChipText}>{opt.label}</Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity
                accessibilityRole="button"
                activeOpacity={0.8}
                onPress={() => {
                  setShowOtherHint(firstDisambigItem.id);
                  onReplaceWithSearch(firstDisambigItem);
                }}
                style={styles.disambigChip}
              >
                <Text style={styles.disambigChipText}>Other</Text>
              </TouchableOpacity>
            </View>
            {showOtherHint === firstDisambigItem.id && (
              <Text style={styles.otherHint}>Search to choose another dish.</Text>
            )}
          </View>
        )}

        {/* Live Nutrition Summary Strip from ACTUAL DB/catalog values */}
        <View style={styles.summaryStrip}>
          <View style={styles.summaryTopRow}>
            <Text style={styles.summaryTitle}>Nutrition summary</Text>
            <Text style={styles.summaryKcal}>{Math.round(totals.calories)} kcal</Text>
          </View>
          <View style={styles.summaryMacrosRow}>
            <Text style={styles.summaryMacro}>P {Math.round(totals.protein * 10) / 10}g</Text>
            <Text style={styles.summaryDot}>·</Text>
            <Text style={styles.summaryMacro}>C {Math.round(totals.carbs * 10) / 10}g</Text>
            <Text style={styles.summaryDot}>·</Text>
            <Text style={styles.summaryMacro}>F {Math.round(totals.fat * 10) / 10}g</Text>
            <Text style={styles.summaryDot}>·</Text>
            <Text style={styles.summaryMacro}>Fiber {Math.round(totals.fiber * 10) / 10}g</Text>
          </View>
          {unresolvedItems.length > 0 && (
            <Text style={styles.summaryNote}>
              Excludes {unresolvedItems.length} unconfirmed/unmatched{' '}
              {unresolvedItems.length === 1 ? 'item' : 'items'} until resolved or removed.
            </Text>
          )}
        </View>

        {/* Quick utensil chips (reference 02 Build Your Plate) */}
        {onQuickUtensilPress && verifiedItems.length > 0 && (
          <View style={styles.quickUtensilRow}>
            {QUICK_UTENSILS.map((u) => (
              <TouchableOpacity
                key={u.unit}
                accessibilityRole="button"
                accessibilityLabel={`Adjust portion using ${u.label}`}
                activeOpacity={0.78}
                onPress={() => onQuickUtensilPress(u.unit)}
                style={styles.quickUtensilCard}
              >
                <UtensilSvg unit={u.unit} size={28} />
                <Text style={styles.quickUtensilLabel}>{u.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* + Add another item */}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Add another food item"
          activeOpacity={0.8}
          onPress={onAddAnotherItem}
          style={styles.addAnotherBtn}
        >
          <Ionicons name="add-circle-outline" size={18} color={colors.primary} style={{ marginRight: 6 }} />
          <Text style={styles.addAnotherText}>Add another item</Text>
        </TouchableOpacity>

        {/* Save as usual meal toggle (only when creating a new multi-item or regular meal) */}
        {!isEditMode && verifiedItems.length > 0 && (
          <View style={styles.saveComboCard}>
            <TouchableOpacity
              accessibilityRole="checkbox"
              accessibilityState={{ checked: saveAsCombo }}
              activeOpacity={0.75}
              onPress={() => onToggleSaveAsCombo(!saveAsCombo)}
              style={styles.saveComboToggle}
            >
              <Ionicons
                name={saveAsCombo ? 'checkbox' : 'square-outline'}
                size={20}
                color={saveAsCombo ? colors.primary : colors.text.secondary}
                style={{ marginRight: 8 }}
              />
              <Text style={styles.saveComboLabel}>Save as usual meal</Text>
            </TouchableOpacity>
            {saveAsCombo && (
              <RNTextInput
                accessibilityLabel="Name for your usual meal"
                value={comboName}
                onChangeText={onChangeComboName}
                placeholder="e.g. Weekday Dal Roti Lunch"
                placeholderTextColor="#7F9081"
                style={styles.comboNameInput}
              />
            )}
          </View>
        )}

        {/* Gating hint */}
        {unresolvedItems.length > 0 && (
          <View style={styles.gatingRow}>
            <Ionicons name="information-circle-outline" size={15} color={colors.text.secondary} style={{ marginRight: 6 }} />
            <Text style={styles.gatingText}>
              Confirm the missing details first (or remove unresolved items to log the rest).
            </Text>
          </View>
        )}
      </ScrollView>

      {/* Sticky Forest Green CTA */}
      <View style={[styles.footer, { paddingBottom: Math.max(14, bottomInset) }]}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={isEditMode ? 'Save changes' : 'Log this meal'}
          activeOpacity={0.86}
          disabled={!canSubmit}
          onPress={onSubmit}
          style={[styles.ctaBtn, !canSubmit && styles.ctaBtnDisabled]}
        >
          {isSaving ? (
            <ActivityIndicator size="small" color={colors.text.inverse} />
          ) : (
            <>
              <Text style={styles.ctaText}>
                {isEditMode ? 'Save changes' : 'Log this meal'}
              </Text>
              <Ionicons name="arrow-forward" size={18} color={colors.text.inverse} style={{ marginLeft: 8 }} />
            </>
          )}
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
  leafTopRight: {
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
    borderRadius: 22,
    backgroundColor: colors.brandGreenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  aiEnhanceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.rewardsGoldBg,
    borderWidth: 1,
    borderColor: '#EFE0B9',
    borderRadius: radii.pill,
    paddingHorizontal: 12,
    height: 36,
  },
  aiEnhanceText: {
    fontSize: 12,
    fontWeight: typography.weights.semiBold,
    color: colors.rewardsGold,
  },
  scroll: {
    flex: 1,
    zIndex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: 96,
  },
  heading: {
    fontSize: 30,
    fontWeight: typography.weights.bold,
    color: colors.primaryDeep,
    letterSpacing: -0.6,
  },
  subtitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
    marginBottom: spacing.md,
  },
  subtitleText: {
    fontSize: typography.sizes.sm,
    color: colors.text.secondary,
  },
  noteBubble: {
    backgroundColor: colors.rewardsGoldBg,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: 12,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: '#F3E5BF',
  },
  noteBubbleText: {
    fontSize: typography.sizes.md,
    fontStyle: 'italic',
    fontWeight: typography.weights.medium,
    color: colors.primaryDeep,
    textAlign: 'center',
    lineHeight: 22,
  },
  enhanceNotice: {
    backgroundColor: colors.brandGreenSoft,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: spacing.sm,
  },
  enhanceNoticeText: {
    fontSize: 12,
    color: colors.text.secondary,
    fontWeight: typography.weights.medium,
  },
  itemsList: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.md,
  },
  emptyItemsBox: {
    paddingVertical: spacing.xl,
    alignItems: 'center',
  },
  emptyItemsText: {
    fontSize: typography.sizes.sm,
    color: colors.text.secondary,
    textAlign: 'center',
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    minHeight: 68,
  },
  itemRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  itemMainTap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  foodBadge: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  foodEmoji: {
    fontSize: 22,
  },
  itemInfo: {
    flex: 1,
    paddingRight: 8,
  },
  itemTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  itemTitle: {
    fontSize: typography.sizes.md,
    fontWeight: typography.weights.bold,
    color: colors.text.primary,
    flexShrink: 1,
  },
  variantPill: {
    backgroundColor: colors.brandGreenSoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.pill,
  },
  variantPillText: {
    fontSize: 10,
    fontWeight: typography.weights.bold,
    color: colors.primary,
  },
  itemSub: {
    fontSize: typography.sizes.xs,
    color: colors.text.secondary,
    marginTop: 2,
  },
  statusCol: {
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statusVerified: {
    fontSize: 12,
    fontWeight: typography.weights.semiBold,
    color: colors.primary,
  },
  amberDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#D4A63A',
    marginRight: 5,
  },
  statusAmber: {
    fontSize: 12,
    fontWeight: typography.weights.semiBold,
    color: colors.status.warning,
  },
  statusNotFound: {
    fontSize: 12,
    fontWeight: typography.weights.semiBold,
    color: colors.status.warning,
  },
  removeBtn: {
    paddingLeft: 8,
    minHeight: 44,
    justifyContent: 'center',
  },
  inlineCard: {
    backgroundColor: colors.brandGreenSoft,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  inlineCardTitle: {
    fontSize: typography.sizes.sm,
    fontWeight: typography.weights.bold,
    color: colors.primaryDeep,
    marginBottom: spacing.sm,
  },
  katoriRow: {
    flexDirection: 'row',
    gap: 8,
  },
  katoriCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  katoriCardSelected: {
    backgroundColor: colors.brandGreenLight,
    borderColor: colors.primary,
    borderWidth: 1.5,
  },
  katoriLabel: {
    fontSize: 12,
    fontWeight: typography.weights.bold,
    color: colors.text.primary,
    marginTop: 2,
  },
  katoriMl: {
    fontSize: 11,
    color: colors.text.secondary,
  },
  disambigCard: {
    backgroundColor: colors.rewardsGoldBg,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: '#EFE0B9',
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  disambigPrompt: {
    fontSize: typography.sizes.md,
    fontWeight: typography.weights.bold,
    color: colors.primaryDeep,
    marginBottom: spacing.sm,
  },
  disambigChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  disambigChip: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#DFD2AE',
    borderRadius: radii.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 38,
    justifyContent: 'center',
  },
  disambigChipText: {
    fontSize: typography.sizes.sm,
    fontWeight: typography.weights.semiBold,
    color: colors.primaryDeep,
  },
  otherHint: {
    fontSize: 11,
    color: colors.rewardsGold,
    marginTop: 6,
  },
  summaryStrip: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  summaryTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  summaryTitle: {
    fontSize: typography.sizes.sm,
    fontWeight: typography.weights.bold,
    color: colors.primaryDeep,
  },
  summaryKcal: {
    fontSize: typography.sizes.lg,
    fontWeight: typography.weights.bold,
    color: colors.primary,
  },
  summaryMacrosRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  summaryMacro: {
    fontSize: typography.sizes.xs,
    fontWeight: typography.weights.semiBold,
    color: colors.text.secondary,
  },
  summaryDot: {
    color: colors.borderDark,
  },
  summaryNote: {
    fontSize: 11,
    color: colors.status.warning,
    marginTop: 6,
    fontWeight: typography.weights.medium,
  },
  quickUtensilRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: spacing.md,
  },
  quickUtensilCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickUtensilLabel: {
    fontSize: 11,
    fontWeight: typography.weights.semiBold,
    color: colors.text.secondary,
    marginTop: 2,
  },
  addAnotherBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.brandGreenSoft,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    borderRadius: radii.pill,
    height: 46,
    marginBottom: spacing.md,
  },
  addAnotherText: {
    fontSize: typography.sizes.sm,
    fontWeight: typography.weights.bold,
    color: colors.primary,
  },
  saveComboCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: 12,
    marginBottom: spacing.sm,
  },
  saveComboToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 32,
  },
  saveComboLabel: {
    fontSize: typography.sizes.sm,
    fontWeight: typography.weights.semiBold,
    color: colors.text.primary,
  },
  comboNameInput: {
    marginTop: 8,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.borderDark,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    height: 40,
    fontSize: typography.sizes.sm,
    color: colors.text.primary,
  },
  gatingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  gatingText: {
    flex: 1,
    fontSize: 12,
    color: colors.text.secondary,
    fontStyle: 'italic',
  },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    backgroundColor: colors.canvas,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  ctaBtn: {
    height: 54,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaBtnDisabled: {
    opacity: 0.45,
  },
  ctaText: {
    fontSize: typography.sizes.md,
    fontWeight: typography.weights.bold,
    color: colors.text.inverse,
  },
});
