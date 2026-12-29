import React, { useState, useRef } from 'react';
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
import { NutriBoothLogo } from '../NutriBoothLogo';
import {
  DEFAULT_DICTATION_HINT,
  getFoodIconStyle,
  getRegisteredVoiceProvider,
  getVoiceInputAvailability,
  type KitchenProfile,
  type MealCombo,
} from '../../services/meal-v2';
import { GoldUnderlineSvg, LeafAccentSvg } from './UtensilSvg';

export type CaptureMealSlot = 'Breakfast' | 'Lunch' | 'Snacks' | 'Dinner';

const SLOT_OPTIONS: readonly CaptureMealSlot[] = ['Breakfast', 'Lunch', 'Snacks', 'Dinner'];

const EXAMPLE_NOTES: readonly string[] = [
  '2 rotis, 1 katori dal makhani',
  '1 banana, 1 tbsp peanut butter',
  '2 boiled eggs, 1 glass lassi',
  '1 plate poha, thoda curd',
];

export interface MealCaptureStepProps {
  slot: CaptureMealSlot;
  dateLabel: string;
  noteText: string;
  onChangeNote: (text: string) => void;
  onChangeSlot: (slot: CaptureMealSlot) => void;
  onReview: () => void;
  onRequestPhotoScan?: () => void;
  onOpenSearch: () => void;
  onOpenKitchen: () => void;
  onClose: () => void;
  kitchen: KitchenProfile;
  usualCombos: MealCombo[];
  onUseCombo: (combo: MealCombo) => void;
  bottomInset?: number;
}

const RNTextInput = TextInput as any;

export const MealCaptureStep: React.FC<MealCaptureStepProps> = ({
  slot,
  dateLabel,
  noteText,
  onChangeNote,
  onChangeSlot,
  onReview,
  onRequestPhotoScan,
  onOpenSearch,
  onOpenKitchen,
  onClose,
  kitchen,
  usualCombos,
  onUseCombo,
  bottomInset = 16,
}) => {
  const inputRef = useRef<any>(null);
  const [showSlotDropdown, setShowSlotDropdown] = useState(false);
  const [dictationBanner, setDictationBanner] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);

  const handleSpeakPress = async () => {
    if (isListening) {
      const provider = getRegisteredVoiceProvider();
      try {
        await provider?.stop();
      } catch {}
      setIsListening(false);
      return;
    }

    const availability = await getVoiceInputAvailability();
    if (!availability.available) {
      setDictationBanner(availability.fallbackHint || DEFAULT_DICTATION_HINT);
      inputRef.current?.focus?.();
      return;
    }

    const provider = getRegisteredVoiceProvider();
    if (!provider) {
      setDictationBanner(DEFAULT_DICTATION_HINT);
      inputRef.current?.focus?.();
      return;
    }

    setDictationBanner(null);
    setIsListening(true);
    try {
      await provider.start('en-IN', {
        onPartial: (text) => {
          if (text) onChangeNote(text);
        },
        onResult: (text) => {
          if (text) onChangeNote(text);
          setIsListening(false);
        },
        onError: () => {
          setIsListening(false);
          setDictationBanner(DEFAULT_DICTATION_HINT);
        },
        onEnd: () => {
          setIsListening(false);
        },
      });
    } catch {
      setIsListening(false);
      setDictationBanner(DEFAULT_DICTATION_HINT);
    }
  };

  const canReview = noteText.trim().length > 0;

  return (
    <View style={styles.root}>
      {/* Subtle botanical leaf cluster in top-right */}
      <View style={styles.leafTopRight} pointerEvents="none">
        <LeafAccentSvg size={82} opacity={0.62} />
      </View>

      {/* Header: NutriBoothLogo + Close */}
      <View style={styles.header}>
        <NutriBoothLogo width={132} style={{ alignSelf: 'flex-start' }} />
        <View style={styles.headerActions}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Open My Kitchen utensil sizes"
            onPress={onOpenKitchen}
            style={styles.kitchenTopBtn}
            activeOpacity={0.8}
          >
            <Ionicons name="options-outline" size={16} color={colors.primary} />
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Close meal logger"
            onPress={onClose}
            style={styles.closeBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="close" size={20} color={colors.text.primary} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Combined Meal-Slot & Date Pill */}
        <View style={styles.metaPillRow}>
          <View style={styles.metaPill}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ expanded: showSlotDropdown }}
              accessibilityLabel={`Meal slot ${slot}. Tap to change.`}
              onPress={() => setShowSlotDropdown((v) => !v)}
              style={styles.metaPillSegment}
              activeOpacity={0.75}
            >
              <Ionicons name="restaurant-outline" size={14} color={colors.primary} style={{ marginRight: 6 }} />
              <Text style={styles.metaPillText}>{slot}</Text>
              <Ionicons
                name={showSlotDropdown ? 'chevron-up' : 'chevron-down'}
                size={14}
                color={colors.primary}
                style={{ marginLeft: 4 }}
              />
            </TouchableOpacity>
            <View style={styles.metaPillDivider} />
            <View style={styles.metaPillSegment}>
              <Ionicons name="calendar-outline" size={14} color={colors.primary} style={{ marginRight: 6 }} />
              <Text style={styles.metaPillText}>{dateLabel}</Text>
            </View>
          </View>
        </View>

        {/* Inline Meal Slot Selector */}
        {showSlotDropdown && (
          <View style={styles.slotStrip}>
            {SLOT_OPTIONS.map((opt) => {
              const active = slot === opt;
              return (
                <TouchableOpacity
                  key={opt}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  activeOpacity={0.8}
                  onPress={() => {
                    onChangeSlot(opt);
                    setShowSlotDropdown(false);
                  }}
                  style={[styles.slotOptionPill, active && styles.slotOptionPillActive]}
                >
                  <Text style={[styles.slotOptionText, active && styles.slotOptionTextActive]}>
                    {opt}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* Headline + Gold Hand-drawn Underline */}
        <View style={styles.headlineBlock}>
          <Text style={styles.headline}>What did you eat?</Text>
          <View style={{ marginTop: 2 }}>
            <GoldUnderlineSvg width={72} height={8} />
          </View>
        </View>

        {/* Generous Multiline EN/HI/Hinglish Note Input */}
        <View style={styles.noteCard}>
          <RNTextInput
            ref={inputRef}
            accessibilityLabel="Type what you ate in English, Hindi or Hinglish"
            value={noteText}
            onChangeText={onChangeNote}
            placeholder="2 rotis, 1 katori dal makhani, thoda rice..."
            placeholderTextColor="#7F9081"
            multiline
            textAlignVertical="top"
            style={styles.noteInput}
            returnKeyType="default"
          />
          {noteText.length > 0 && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Clear meal note"
              onPress={() => onChangeNote('')}
              style={styles.clearBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close-circle" size={18} color={colors.text.secondary} />
            </TouchableOpacity>
          )}
          <View style={styles.noteCornerLeaf} pointerEvents="none">
            <LeafAccentSvg size={44} opacity={0.35} />
          </View>
        </View>

        {/* Honest Native Keyboard Dictation Banner (only shown if voice plugin unavailable) */}
        {dictationBanner && (
          <View style={styles.dictationBanner}>
            <Ionicons name="mic-outline" size={16} color={colors.rewardsGold} style={{ marginRight: 8, marginTop: 1 }} />
            <Text accessibilityLiveRegion="polite" style={styles.dictationText}>
              {dictationBanner}
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Dismiss dictation hint"
              onPress={() => setDictationBanner(null)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close" size={15} color={colors.rewardsGold} />
            </TouchableOpacity>
          </View>
        )}

        {/* 3 Sage Pill Action Buttons: Speak / Photo / Search */}
        <View style={styles.actionBar}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={isListening ? 'Stop listening' : 'Speak your meal'}
            activeOpacity={0.8}
            onPress={handleSpeakPress}
            style={[styles.actionBtn, isListening && styles.actionBtnActive]}
          >
            <Ionicons
              name={isListening ? 'mic' : 'mic-outline'}
              size={17}
              color={colors.primaryDeep}
            />
            <Text style={styles.actionBtnText}>{isListening ? 'Listening' : 'Speak'}</Text>
          </TouchableOpacity>

          <View style={styles.actionDivider} />

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Scan a meal photo"
            activeOpacity={0.8}
            onPress={() => onRequestPhotoScan?.()}
            disabled={!onRequestPhotoScan}
            style={[styles.actionBtn, !onRequestPhotoScan && { opacity: 0.45 }]}
          >
            <Ionicons name="camera-outline" size={17} color={colors.primaryDeep} />
            <Text style={styles.actionBtnText}>Photo</Text>
          </TouchableOpacity>

          <View style={styles.actionDivider} />

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Search foods manually"
            activeOpacity={0.8}
            onPress={onOpenSearch}
            style={styles.actionBtn}
          >
            <Ionicons name="search-outline" size={17} color={colors.primaryDeep} />
            <Text style={styles.actionBtnText}>Search</Text>
          </TouchableOpacity>
        </View>

        {/* Helpful Example Chip Strip */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.examplesRow}
        >
          {EXAMPLE_NOTES.map((example) => (
            <TouchableOpacity
              key={example}
              accessibilityRole="button"
              activeOpacity={0.75}
              onPress={() => onChangeNote(example)}
              style={styles.exampleChip}
            >
              <Text style={styles.exampleChipText}>{example}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {/* Your usual meals (from real mealMemory + history ONLY) */}
        <View style={styles.usualSection}>
          <Text style={styles.sectionTitle}>Your usual meals</Text>
          {usualCombos.length === 0 ? (
            <View style={styles.emptyUsualCard}>
              <View style={styles.emptyUsualIcon}>
                <Ionicons name="time-outline" size={18} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.emptyUsualTitle}>No usual meals yet</Text>
                <Text style={styles.emptyUsualSub}>
                  Save a meal from the next screen or log a combo twice to repeat it in one tap.
                </Text>
              </View>
            </View>
          ) : (
            usualCombos.slice(0, 4).map((combo) => {
              const firstName = combo.items[0]?.foodName || combo.name;
              const iconStyle = getFoodIconStyle(firstName);
              return (
                <View key={combo.id} style={styles.comboRow}>
                  <View
                    style={[
                      styles.comboIcon,
                      { backgroundColor: iconStyle.bg, borderColor: iconStyle.border },
                    ]}
                  >
                    <Text style={styles.comboEmoji}>{iconStyle.emoji}</Text>
                  </View>
                  <View style={styles.comboInfo}>
                    <Text style={styles.comboName} numberOfLines={2}>
                      {combo.name}
                    </Text>
                    <Text style={styles.comboMeta}>
                      {Math.round(combo.totalCalories)} kcal · P {Math.round(combo.totalProtein)}g
                      {combo.source === 'history_suggested' ? ` · Logged ${combo.useCount}×` : ''}
                    </Text>
                  </View>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`Use ${combo.name} again`}
                    activeOpacity={0.75}
                    onPress={() => onUseCombo(combo)}
                    style={styles.useAgainBtn}
                  >
                    <Ionicons name="reload-outline" size={15} color={colors.primaryDeep} />
                    <Text style={styles.useAgainText}>Use again</Text>
                  </TouchableOpacity>
                </View>
              );
            })
          )}
        </View>

        {/* Compact My Kitchen calibrated summary chip */}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Edit calibrated katori sizes in My Kitchen"
          activeOpacity={0.8}
          onPress={onOpenKitchen}
          style={styles.kitchenSummaryChip}
        >
          <View style={styles.kitchenSummaryLeft}>
            <Ionicons name="beaker-outline" size={16} color={colors.primary} style={{ marginRight: 8 }} />
            <Text style={styles.kitchenSummaryText}>
              Katori: S {kitchen.smallKatoriMl} · M {kitchen.mediumKatoriMl} · L {kitchen.largeKatoriMl} ml
            </Text>
          </View>
          <Text style={styles.kitchenEditLink}>
            {kitchen.katoriConfirmed ? 'Edit' : 'Calibrate'}
          </Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Sticky Forest Green CTA */}
      <View style={[styles.footer, { paddingBottom: Math.max(14, bottomInset) }]}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Review my meal"
          activeOpacity={0.86}
          disabled={!canReview}
          onPress={onReview}
          style={[styles.ctaBtn, !canReview && styles.ctaBtnDisabled]}
        >
          <Text style={styles.ctaText}>Review my meal</Text>
          <Ionicons name="arrow-forward" size={18} color={colors.text.inverse} style={{ marginLeft: 8 }} />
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
    top: -6,
    right: -6,
    zIndex: 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
    zIndex: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  kitchenTopBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.brandGreenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    flex: 1,
    zIndex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: 24,
  },
  metaPillRow: {
    marginBottom: spacing.md,
  },
  metaPill: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    alignItems: 'center',
    backgroundColor: colors.brandGreenSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  metaPillSegment: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  metaPillText: {
    fontSize: typography.sizes.sm,
    fontWeight: typography.weights.semiBold,
    color: colors.primaryDeep,
  },
  metaPillDivider: {
    width: 1,
    height: 16,
    backgroundColor: colors.borderDark,
    marginHorizontal: 12,
  },
  slotStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: spacing.md,
  },
  slotOptionPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  slotOptionPillActive: {
    backgroundColor: colors.brandGreenLight,
    borderColor: colors.primary,
  },
  slotOptionText: {
    fontSize: typography.sizes.xs,
    fontWeight: typography.weights.semiBold,
    color: colors.text.secondary,
  },
  slotOptionTextActive: {
    color: colors.primaryDeep,
  },
  headlineBlock: {
    marginBottom: spacing.md,
  },
  headline: {
    fontSize: 30,
    fontWeight: typography.weights.bold,
    color: colors.primaryDeep,
    letterSpacing: -0.7,
    lineHeight: 36,
  },
  noteCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    borderWidth: 1.2,
    borderColor: colors.borderDark,
    minHeight: 132,
    paddingHorizontal: spacing.lg,
    paddingTop: 14,
    paddingBottom: 14,
    marginBottom: spacing.sm,
    position: 'relative',
    overflow: 'hidden',
  },
  noteInput: {
    flex: 1,
    minHeight: 102,
    fontSize: Platform.OS === 'ios' ? 20 : 19,
    lineHeight: 28,
    fontWeight: typography.weights.medium,
    color: colors.text.primary,
    paddingRight: 28,
    paddingTop: 0,
    paddingBottom: 0,
  },
  clearBtn: {
    position: 'absolute',
    top: 12,
    right: 12,
  },
  noteCornerLeaf: {
    position: 'absolute',
    right: 2,
    bottom: -4,
  },
  dictationBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.rewardsGoldBg,
    borderWidth: 1,
    borderColor: '#EFE0B9',
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: spacing.sm,
  },
  dictationText: {
    flex: 1,
    fontSize: typography.sizes.xs,
    lineHeight: 17,
    color: colors.rewardsGold,
    fontWeight: typography.weights.medium,
    marginRight: 8,
  },
  actionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.brandGreenSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
    height: 46,
    marginBottom: spacing.md,
    paddingHorizontal: 4,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: '100%',
    borderRadius: radii.pill,
  },
  actionBtnActive: {
    backgroundColor: colors.brandGreenLight,
  },
  actionBtnText: {
    fontSize: typography.sizes.sm,
    fontWeight: typography.weights.semiBold,
    color: colors.primaryDeep,
  },
  actionDivider: {
    width: 1,
    height: 20,
    backgroundColor: colors.borderDark,
  },
  examplesRow: {
    gap: 8,
    paddingBottom: spacing.lg,
  },
  exampleChip: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  exampleChipText: {
    fontSize: 12,
    color: colors.text.secondary,
    fontWeight: typography.weights.medium,
  },
  usualSection: {
    marginBottom: spacing.md,
  },
  sectionTitle: {
    fontSize: typography.sizes.md,
    fontWeight: typography.weights.bold,
    color: colors.primaryDeep,
    marginBottom: spacing.sm,
  },
  emptyUsualCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderDark,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: 12,
  },
  emptyUsualIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.brandGreenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyUsualTitle: {
    fontSize: typography.sizes.sm,
    fontWeight: typography.weights.semiBold,
    color: colors.text.primary,
  },
  emptyUsualSub: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.text.secondary,
    marginTop: 2,
  },
  comboRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: 10,
    marginBottom: 8,
    gap: 12,
  },
  comboIcon: {
    width: 48,
    height: 48,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  comboEmoji: {
    fontSize: 22,
  },
  comboInfo: {
    flex: 1,
  },
  comboName: {
    fontSize: typography.sizes.sm,
    fontWeight: typography.weights.bold,
    color: colors.text.primary,
    lineHeight: 18,
  },
  comboMeta: {
    fontSize: 12,
    color: colors.text.secondary,
    marginTop: 2,
  },
  useAgainBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.md,
    backgroundColor: colors.brandGreenSoft,
    minWidth: 68,
    minHeight: 44,
  },
  useAgainText: {
    fontSize: 11,
    fontWeight: typography.weights.semiBold,
    color: colors.primaryDeep,
    marginTop: 2,
  },
  kitchenSummaryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.brandGreenSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  kitchenSummaryLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  kitchenSummaryText: {
    fontSize: 12,
    fontWeight: typography.weights.medium,
    color: colors.text.secondary,
  },
  kitchenEditLink: {
    fontSize: 12,
    fontWeight: typography.weights.bold,
    color: colors.primary,
    marginLeft: 8,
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
    letterSpacing: -0.1,
  },
});
