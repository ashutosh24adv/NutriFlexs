import React, { memo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FoodCatalogItem } from '../../data/indianFoodCatalog';
import { colors } from '../../theme/colors';
import {
  computeFoodNutrition,
  getCategoryIconName,
  getDietDotColor,
  getPreparationLabel,
} from './types';

interface FoodResultRowProps {
  food: FoodCatalogItem;
  searchQuery?: string;
  isSelected?: boolean;
  onPress: (food: FoodCatalogItem) => void;
  onQuickAdd: (food: FoodCatalogItem) => void;
}

function renderHighlightedName(name: string, query?: string) {
  const q = (query || '').trim();
  if (!q) return name;

  const terms = q
    .split(/\s+/)
    .filter((t) => t.length >= 2)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (terms.length === 0) return name;

  const regex = new RegExp(`(${terms.join('|')})`, 'gi');
  const parts = name.split(regex);
  if (parts.length <= 1) return name;

  return parts.map((part, idx) => {
    const isMatch = terms.some((t) => new RegExp(`^${t}$`, 'i').test(part));
    return isMatch ? (
      <Text key={idx} style={styles.highlightText}>
        {part}
      </Text>
    ) : (
      <Text key={idx}>{part}</Text>
    );
  });
}

export const FoodResultRow: React.FC<FoodResultRowProps> = memo(
  ({ food, searchQuery, isSelected = false, onPress, onQuickAdd }) => {
    const defaultPortion =
      food.portionUnits && food.portionUnits.length > 0 ? food.portionUnits[0] : null;
    const servingText = defaultPortion
      ? defaultPortion.name
      : `${food.defaultServingSize || 100}${food.defaultServingUnit || 'g'}`;

    const servingNutrition = computeFoodNutrition({
      food,
      portion: defaultPortion,
      quantity: 1,
      tadkaLevel: 'NONE',
      gheeLevel: 'NONE',
    });

    const dietColor = getDietDotColor(food.dietType);
    const iconName = getCategoryIconName(food.category) as any;
    const prepLabel = getPreparationLabel(food.name);
    const subtitleLine = prepLabel ? `${servingText} · ${prepLabel}` : servingText;

    return (
      <TouchableOpacity
        activeOpacity={0.65}
        onPress={() => onPress(food)}
        style={[styles.row, isSelected && styles.rowSelected]}
      >
        {/* LEFT: Small square rounded food thumbnail / category placeholder */}
        <View style={styles.thumbTile}>
          <Ionicons name={iconName} size={20} color={colors.primary} />
          <View style={styles.dietBadge}>
            <View style={[styles.dietDot, { backgroundColor: dietColor }]} />
          </View>
        </View>

        {/* CENTER: Bold Food Name + Serving · Raw/Cooked */}
        <View style={styles.infoCol}>
          <Text style={styles.foodName} numberOfLines={2}>
            {renderHighlightedName(food.name, searchQuery)}
          </Text>
          <Text style={styles.subtitleText} numberOfLines={1}>
            {subtitleLine}
          </Text>
        </View>

        {/* RIGHT: Calories (kcal) + Circular Light-Green Plus Button */}
        <View style={styles.rightCol}>
          <Text style={styles.calText}>
            {servingNutrition.calories}{' '}
            <Text style={styles.calUnit}>kcal</Text>
          </Text>

          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => onQuickAdd(food)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={[styles.addBtn, isSelected && styles.addBtnSelected]}
            accessibilityLabel={
              isSelected ? `Remove ${food.name}` : `Add ${food.name}`
            }
          >
            <Ionicons
              name={isSelected ? 'checkmark' : 'add'}
              size={18}
              color={isSelected ? '#FFFFFF' : colors.primary}
            />
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
  }
);

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: '#EEF0EB',
  },
  rowSelected: {
    backgroundColor: '#F4FAF0',
  },
  thumbTile: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#F3F7EE',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    position: 'relative',
  },
  dietBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 13,
    height: 13,
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dietDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  infoCol: {
    flex: 1,
    paddingRight: 10,
  },
  foodName: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text.primary,
    lineHeight: 20,
  },
  highlightText: {
    color: colors.primaryDeep,
    fontWeight: '700',
    backgroundColor: colors.brandGreenLight,
  },
  subtitleText: {
    fontSize: 13,
    color: colors.text.secondary,
    marginTop: 3,
  },
  rightCol: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  calText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text.primary,
    marginRight: 12,
  },
  calUnit: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.text.muted,
  },
  addBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.brandGreenLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtnSelected: {
    backgroundColor: colors.primary,
  },
});
