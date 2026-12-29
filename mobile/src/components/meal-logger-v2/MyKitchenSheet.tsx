import React, { useState, useEffect } from 'react';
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
  DEFAULT_KITCHEN_PROFILE,
  sanitizeKitchenProfile,
  type KitchenProfile,
  type UtensilType,
} from '../../services/meal-v2';
import { GoldUnderlineSvg, UtensilSvg } from './UtensilSvg';

export interface MyKitchenSheetProps {
  profile: KitchenProfile;
  onSave: (next: KitchenProfile) => void;
  onReset: () => void;
  onBack: () => void;
  bottomInset?: number;
}

interface FieldConfig {
  key: keyof Pick<
    KitchenProfile,
    | 'smallKatoriMl'
    | 'mediumKatoriMl'
    | 'largeKatoriMl'
    | 'bowlMl'
    | 'glassMl'
    | 'cupMl'
    | 'plateG'
    | 'tspMl'
    | 'tbspMl'
    | 'ladleMl'
  >;
  label: string;
  unitLabel: 'ml' | 'g';
  utensil: UtensilType;
  hint: string;
  min: number;
  max: number;
}

const KITCHEN_FIELDS: FieldConfig[] = [
  { key: 'smallKatoriMl', label: 'Small katori', unitLabel: 'ml', utensil: 'katori_small', hint: '50–200 ml', min: 50, max: 200 },
  { key: 'mediumKatoriMl', label: 'Medium katori', unitLabel: 'ml', utensil: 'katori_med', hint: '80–350 ml', min: 80, max: 350 },
  { key: 'largeKatoriMl', label: 'Large katori', unitLabel: 'ml', utensil: 'katori_large', hint: '120–500 ml', min: 120, max: 500 },
  { key: 'bowlMl', label: 'Serving bowl', unitLabel: 'ml', utensil: 'bowl', hint: '100–1000 ml', min: 100, max: 1000 },
  { key: 'glassMl', label: 'Glass', unitLabel: 'ml', utensil: 'glass', hint: '100–750 ml', min: 100, max: 750 },
  { key: 'cupMl', label: 'Tea / coffee cup', unitLabel: 'ml', utensil: 'cup', hint: '80–500 ml', min: 80, max: 500 },
  { key: 'plateG', label: 'Plate (typical)', unitLabel: 'g', utensil: 'plate', hint: '150–800 g', min: 150, max: 800 },
  { key: 'tspMl', label: 'Teaspoon (tsp)', unitLabel: 'ml', utensil: 'tsp', hint: '2–15 ml', min: 2, max: 15 },
  { key: 'tbspMl', label: 'Tablespoon (tbsp)', unitLabel: 'ml', utensil: 'tbsp', hint: '8–30 ml', min: 8, max: 30 },
  { key: 'ladleMl', label: 'Ladle (karchhi)', unitLabel: 'ml', utensil: 'ladle', hint: '25–150 ml', min: 25, max: 150 },
];

const RNTextInput = TextInput as any;

export const MyKitchenSheet: React.FC<MyKitchenSheetProps> = ({
  profile,
  onSave,
  onReset,
  onBack,
  bottomInset = 16,
}) => {
  const [draft, setDraft] = useState<Record<FieldConfig['key'], string>>(() =>
    buildDraftStrings(profile)
  );

  useEffect(() => {
    setDraft(buildDraftStrings(profile));
  }, [profile]);

  const handleSave = () => {
    const partial: Partial<KitchenProfile> = { katoriConfirmed: true };
    for (const f of KITCHEN_FIELDS) {
      const parsed = Number(draft[f.key]);
      if (Number.isFinite(parsed) && parsed > 0) {
        partial[f.key] = parsed;
      } else {
        partial[f.key] = profile[f.key];
      }
    }
    const sanitized = sanitizeKitchenProfile(partial);
    onSave(sanitized);
  };

  const handleResetPress = () => {
    setDraft(buildDraftStrings(DEFAULT_KITCHEN_PROFILE));
    onReset();
  };

  return (
    <View style={styles.root}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Back from My Kitchen"
          onPress={onBack}
          style={styles.backBtn}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Ionicons name="arrow-back" size={22} color={colors.text.primary} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.title}>My Kitchen</Text>
          <GoldUnderlineSvg width={52} height={6} />
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Reset kitchen utensils to default sizes"
          onPress={handleResetPress}
          style={styles.resetBtn}
        >
          <Text style={styles.resetText}>Reset</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: 24 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.subtitle}>
          Save the real size of your home katoris, bowls, and spoons so NutriBooth estimates servings more accurately.
        </Text>

        {/* Honest density explanation banner */}
        <View style={styles.densityNote}>
          <Ionicons
            name="information-circle-outline"
            size={18}
            color={colors.rewardsGold}
            style={{ marginRight: 8, marginTop: 1 }}
          />
          <Text style={styles.densityNoteText}>
            Volume (ml) ≠ weight (g). Converted using food-specific density (e.g. rice ≈ 0.70 g/ml, dal makhani ≈ 1.08 g/ml, ghee ≈ 0.91 g/ml).
          </Text>
        </View>

        {/* Utensil editor rows */}
        <View style={styles.listCard}>
          {KITCHEN_FIELDS.map((field, index) => (
            <View
              key={field.key}
              style={[
                styles.row,
                index < KITCHEN_FIELDS.length - 1 && styles.rowBorder,
              ]}
            >
              <View style={styles.svgWrap}>
                <UtensilSvg unit={field.utensil} size={42} />
              </View>
              <View style={styles.labelCol}>
                <Text style={styles.fieldLabel}>{field.label}</Text>
                <Text style={styles.fieldHint}>{field.hint}</Text>
              </View>
              <View style={styles.inputWrap}>
                <RNTextInput
                  accessibilityLabel={`${field.label} capacity in ${field.unitLabel}`}
                  value={draft[field.key]}
                  onChangeText={(val: string) => {
                    const clean = val.replace(/[^0-9]/g, '');
                    setDraft((prev) => ({ ...prev, [field.key]: clean }));
                  }}
                  keyboardType={Platform.OS === 'ios' ? 'number-pad' : 'numeric'}
                  maxLength={4}
                  style={styles.input}
                  selectTextOnFocus
                />
                <Text style={styles.unitTag}>{field.unitLabel}</Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>

      {/* Sticky Footer CTA */}
      <View style={[styles.footer, { paddingBottom: Math.max(14, bottomInset) }]}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Save kitchen sizes"
          activeOpacity={0.85}
          onPress={handleSave}
          style={styles.saveBtn}
        >
          <Ionicons name="checkmark-circle-outline" size={18} color={colors.text.inverse} style={{ marginRight: 6 }} />
          <Text style={styles.saveBtnText}>Save my kitchen</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

function buildDraftStrings(p: KitchenProfile): Record<FieldConfig['key'], string> {
  return {
    smallKatoriMl: String(p.smallKatoriMl),
    mediumKatoriMl: String(p.mediumKatoriMl),
    largeKatoriMl: String(p.largeKatoriMl),
    bowlMl: String(p.bowlMl),
    glassMl: String(p.glassMl),
    cupMl: String(p.cupMl),
    plateG: String(p.plateG),
    tspMl: String(p.tspMl),
    tbspMl: String(p.tbspMl),
    ladleMl: String(p.ladleMl),
  };
}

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
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: radii.round,
    backgroundColor: colors.brandGreenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: {
    alignItems: 'center',
    gap: 2,
  },
  title: {
    fontSize: typography.sizes.xl,
    fontWeight: typography.weights.bold,
    color: colors.primaryDeep,
    letterSpacing: -0.3,
  },
  resetBtn: {
    minWidth: 56,
    height: 44,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  resetText: {
    fontSize: typography.sizes.sm,
    fontWeight: typography.weights.semiBold,
    color: colors.text.secondary,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
  },
  subtitle: {
    fontSize: typography.sizes.sm,
    lineHeight: 20,
    color: colors.text.secondary,
    marginBottom: spacing.md,
  },
  densityNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.rewardsGoldBg,
    borderWidth: 1,
    borderColor: '#EFE0B9',
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    marginBottom: spacing.md,
  },
  densityNoteText: {
    flex: 1,
    fontSize: typography.sizes.xs,
    lineHeight: 17,
    color: colors.rewardsGold,
    fontWeight: typography.weights.medium,
  },
  listCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    minHeight: 62,
  },
  rowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  svgWrap: {
    width: 48,
    height: 48,
    borderRadius: radii.md,
    backgroundColor: colors.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  labelCol: {
    flex: 1,
  },
  fieldLabel: {
    fontSize: typography.sizes.md,
    fontWeight: typography.weights.semiBold,
    color: colors.text.primary,
  },
  fieldHint: {
    fontSize: 12,
    color: colors.text.secondary,
    marginTop: 1,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.borderDark,
    borderRadius: radii.md,
    paddingHorizontal: 10,
    height: 42,
    minWidth: 92,
  },
  input: {
    flex: 1,
    fontSize: typography.sizes.md,
    fontWeight: typography.weights.bold,
    color: colors.primaryDeep,
    textAlign: 'right',
    paddingVertical: 0,
  },
  unitTag: {
    fontSize: typography.sizes.xs,
    fontWeight: typography.weights.semiBold,
    color: colors.text.secondary,
    marginLeft: 5,
  },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    backgroundColor: colors.canvas,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  saveBtn: {
    height: 52,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    fontSize: typography.sizes.md,
    fontWeight: typography.weights.bold,
    color: colors.text.inverse,
    letterSpacing: -0.1,
  },
});
