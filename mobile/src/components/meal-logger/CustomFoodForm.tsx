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
import { radii } from '../../theme/radii';
import { spacing } from '../../theme/spacing';
import { ALL_MEAL_SLOTS, MealSlot } from './types';

const RNTextInput = TextInput as any;

export interface CustomFoodSubmitPayload {
  name: string;
  serving: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
}

interface CustomFoodFormProps {
  selectedMealSlot: MealSlot;
  onSelectMealSlot: (slot: MealSlot) => void;
  isLogging: boolean;
  onBack: () => void;
  onSubmit: (payload: CustomFoodSubmitPayload) => void;
}

export const CustomFoodForm: React.FC<CustomFoodFormProps> = ({
  selectedMealSlot,
  onSelectMealSlot,
  isLogging,
  onBack,
  onSubmit,
}) => {
  const [name, setName] = useState('');
  const [serving, setServing] = useState('1 serving');
  const [calories, setCalories] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [fiber, setFiber] = useState('');
  const [sugar, setSugar] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const parseNonNeg = (val: string): number | null => {
    const trimmed = val.trim();
    if (!trimmed) return 0;
    const n = Number(trimmed);
    if (!Number.isFinite(n) || n < 0) return null;
    return n;
  };

  const handleSave = () => {
    const cleanName = name.trim();
    if (!cleanName) {
      setErrorMsg('Please enter a food name.');
      return;
    }

    const p = parseNonNeg(protein);
    const c = parseNonNeg(carbs);
    const f = parseNonNeg(fat);
    const fib = parseNonNeg(fiber);
    const sug = parseNonNeg(sugar);
    const calRaw = calories.trim() ? parseNonNeg(calories) : null;

    if (p === null || c === null || f === null || fib === null || sug === null) {
      setErrorMsg('Nutrition values must be valid non-negative numbers.');
      return;
    }
    if (calories.trim() && calRaw === null) {
      setErrorMsg('Calories must be a valid non-negative number.');
      return;
    }

    const computedCal =
      calRaw !== null ? Math.round(calRaw) : Math.round(p * 4 + c * 4 + f * 9);

    setErrorMsg(null);
    onSubmit({
      name: cleanName,
      serving: serving.trim() || '1 serving',
      calories: computedCal,
      protein: Math.round(p * 10) / 10,
      carbs: Math.round(c * 10) / 10,
      fat: Math.round(f * 10) / 10,
      fiber: Math.round(fib * 10) / 10,
      sugar: Math.round(sug * 10) / 10,
    });
  };

  return (
    <View style={styles.container}>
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
        <Text style={styles.navTitle}>Custom Food</Text>
        <View style={{ width: 64 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.sectionLabel}>MEAL</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.slotRow}
        >
          {ALL_MEAL_SLOTS.map((slot) => {
            const active = selectedMealSlot === slot;
            return (
              <TouchableOpacity
                key={slot}
                activeOpacity={0.75}
                onPress={() => onSelectMealSlot(slot)}
                style={[styles.slotChip, active && styles.slotChipActive]}
              >
                <Text style={[styles.slotText, active && styles.slotTextActive]}>
                  {slot}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <Text style={[styles.sectionLabel, { marginTop: spacing.md }]}>
          FOOD DETAILS
        </Text>
        <RNTextInput
          placeholder="Food name (e.g. Homemade Paneer Wrap)"
          placeholderTextColor="#9CA3AF"
          value={name}
          onChangeText={(t: string) => {
            setName(t);
            if (errorMsg) setErrorMsg(null);
          }}
          style={styles.inputBox}
          returnKeyType="next"
        />
        <RNTextInput
          placeholder="Serving size (e.g. 1 bowl, 200g)"
          placeholderTextColor="#9CA3AF"
          value={serving}
          onChangeText={setServing}
          style={styles.inputBox}
          returnKeyType="next"
        />

        <Text style={[styles.sectionLabel, { marginTop: spacing.sm }]}>
          NUTRITION PER SERVING
        </Text>
        <View style={styles.gridRow}>
          <View style={styles.gridCol}>
            <Text style={styles.fieldLabel}>Calories (kcal)</Text>
            <RNTextInput
              placeholder="Auto or enter"
              placeholderTextColor="#9CA3AF"
              keyboardType="numeric"
              value={calories}
              onChangeText={setCalories}
              style={styles.metricInput}
            />
          </View>
          <View style={styles.gridCol}>
            <Text style={[styles.fieldLabel, { color: colors.primaryDeep }]}>
              Protein (g)
            </Text>
            <RNTextInput
              placeholder="0"
              placeholderTextColor="#9CA3AF"
              keyboardType="decimal-pad"
              value={protein}
              onChangeText={setProtein}
              style={styles.metricInput}
            />
          </View>
        </View>

        <View style={styles.gridRow}>
          <View style={styles.gridCol}>
            <Text style={[styles.fieldLabel, { color: '#B45309' }]}>
              Carbs (g)
            </Text>
            <RNTextInput
              placeholder="0"
              placeholderTextColor="#9CA3AF"
              keyboardType="decimal-pad"
              value={carbs}
              onChangeText={setCarbs}
              style={styles.metricInput}
            />
          </View>
          <View style={styles.gridCol}>
            <Text style={[styles.fieldLabel, { color: '#EA580C' }]}>Fat (g)</Text>
            <RNTextInput
              placeholder="0"
              placeholderTextColor="#9CA3AF"
              keyboardType="decimal-pad"
              value={fat}
              onChangeText={setFat}
              style={styles.metricInput}
            />
          </View>
        </View>

        <View style={styles.gridRow}>
          <View style={styles.gridCol}>
            <Text style={[styles.fieldLabel, { color: '#0284C7' }]}>
              Fiber (g, optional)
            </Text>
            <RNTextInput
              placeholder="0"
              placeholderTextColor="#9CA3AF"
              keyboardType="decimal-pad"
              value={fiber}
              onChangeText={setFiber}
              style={styles.metricInput}
            />
          </View>
          <View style={styles.gridCol}>
            <Text style={styles.fieldLabel}>Sugar (g, optional)</Text>
            <RNTextInput
              placeholder="0"
              placeholderTextColor="#9CA3AF"
              keyboardType="decimal-pad"
              value={sugar}
              onChangeText={setSugar}
              style={styles.metricInput}
            />
          </View>
        </View>

        {errorMsg && (
          <View style={styles.errorBox}>
            <Ionicons name="alert-circle" size={16} color={colors.status.error} />
            <Text style={styles.errorText}>{errorMsg}</Text>
          </View>
        )}
      </ScrollView>

      <View style={styles.bottomBar}>
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={handleSave}
          disabled={isLogging}
          style={[
            styles.submitBtn,
            !name.trim() && styles.submitBtnMuted,
          ]}
        >
          {isLogging ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.submitBtnText}>
              Add to {selectedMealSlot}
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
    width: 64,
  },
  backBtnText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text.primary,
    marginLeft: 5,
  },
  navTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text.primary,
  },
  scrollContent: {
    paddingBottom: 24,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: colors.text.secondary,
    marginBottom: 8,
  },
  slotRow: {
    paddingBottom: 4,
  },
  slotChip: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
    paddingHorizontal: 13,
    paddingVertical: 7,
    marginRight: 8,
  },
  slotChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  slotText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text.secondary,
  },
  slotTextActive: {
    color: '#FFFFFF',
  },
  inputBox: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: colors.text.primary,
    marginBottom: 10,
  },
  gridRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  gridCol: {
    flex: 1,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text.secondary,
    marginBottom: 5,
  },
  metricInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.text.primary,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.status.errorBg,
    borderRadius: radii.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 4,
  },
  errorText: {
    fontSize: 12,
    color: colors.status.error,
    marginLeft: 6,
    fontWeight: '500',
  },
  bottomBar: {
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  submitBtn: {
    height: 48,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnMuted: {
    backgroundColor: '#9CA3AF',
  },
  submitBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
