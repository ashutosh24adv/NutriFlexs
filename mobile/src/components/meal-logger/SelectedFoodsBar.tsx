import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../theme/colors';
import { radii } from '../../theme/radii';
import { MealSlot, SelectedFoodDraft } from './types';

interface SelectedFoodsBarProps {
  items: SelectedFoodDraft[];
  selectedMealSlot: MealSlot;
  isLogging: boolean;
  onUpdateQuantity: (draftId: string, delta: number) => void;
  onRemoveItem: (draftId: string) => void;
  onLogAll: () => void;
}

export const SelectedFoodsBar: React.FC<SelectedFoodsBarProps> = ({
  items,
  selectedMealSlot,
  isLogging,
  onUpdateQuantity,
  onRemoveItem,
  onLogAll,
}) => {
  const [expanded, setExpanded] = useState(false);

  if (items.length === 0) return null;

  const totalCalories = items.reduce((sum, item) => sum + item.nutrition.calories, 0);

  return (
    <View style={styles.wrapper}>
      {expanded && (
        <View style={styles.drawer}>
          <View style={styles.drawerHeader}>
            <Text style={styles.drawerTitle}>
              Selected for {selectedMealSlot} ({items.length})
            </Text>
            <TouchableOpacity
              onPress={() => setExpanded(false)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="chevron-down" size={18} color={colors.text.secondary} />
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.drawerList}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {items.map((item) => (
              <View key={item.draftId} style={styles.drawerRow}>
                <View style={styles.drawerInfo}>
                  <Text style={styles.drawerName} numberOfLines={1}>
                    {item.food.name}
                  </Text>
                  <Text style={styles.drawerMeta}>
                    {item.quantity}× {item.portion ? item.portion.name : 'serving'} •{' '}
                    {item.nutrition.calories} kcal
                  </Text>
                </View>

                <View style={styles.drawerActions}>
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={() => onUpdateQuantity(item.draftId, -0.5)}
                    style={styles.miniQtyBtn}
                  >
                    <Ionicons name="remove" size={14} color={colors.primary} />
                  </TouchableOpacity>

                  <Text style={styles.miniQtyVal}>{item.quantity}</Text>

                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={() => onUpdateQuantity(item.draftId, 0.5)}
                    style={styles.miniQtyBtn}
                  >
                    <Ionicons name="add" size={14} color={colors.primary} />
                  </TouchableOpacity>

                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={() => onRemoveItem(item.draftId)}
                    style={styles.removeBtn}
                  >
                    <Ionicons name="trash-outline" size={15} color={colors.status.error} />
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </ScrollView>
        </View>
      )}

      {/* Subtle Review Link + Fixed Green CTA */}
      <View style={styles.ctaStack}>
        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => setExpanded((prev) => !prev)}
          style={styles.reviewRow}
        >
          <Text style={styles.reviewText}>
            {expanded ? 'Hide selected items' : `Review & edit (${items.length})`}
          </Text>
          <Ionicons
            name={expanded ? 'chevron-down' : 'chevron-up'}
            size={14}
            color={colors.primaryDeep}
          />
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.85}
          onPress={onLogAll}
          disabled={isLogging}
          style={styles.primaryCtaBtn}
        >
          {isLogging ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <View style={styles.ctaContentRow}>
              <Ionicons name="basket-outline" size={19} color="#FFFFFF" />
              <Text style={styles.ctaText} numberOfLines={1}>
                Add to Diary ({items.length}) · {totalCalories} kcal
              </Text>
              <Ionicons name="arrow-forward" size={19} color="#FFFFFF" />
            </View>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
    paddingTop: 6,
    paddingHorizontal: 16,
  },
  drawer: {
    backgroundColor: colors.brandGreenSoft,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 8,
    maxHeight: 200,
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  drawerTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryDeep,
  },
  drawerList: {
    maxHeight: 160,
  },
  drawerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  drawerInfo: {
    flex: 1,
    paddingRight: 8,
  },
  drawerName: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text.primary,
  },
  drawerMeta: {
    fontSize: 11,
    color: colors.text.secondary,
    marginTop: 1,
  },
  drawerActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  miniQtyBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniQtyVal: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.text.primary,
    minWidth: 24,
    textAlign: 'center',
  },
  removeBtn: {
    marginLeft: 8,
    padding: 4,
  },
  ctaStack: {
    gap: 6,
  },
  reviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 2,
  },
  reviewText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primaryDeep,
  },
  primaryCtaBtn: {
    backgroundColor: colors.primary,
    borderRadius: 16,
    height: 52,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaContentRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  ctaText: {
    flex: 1,
    textAlign: 'center',
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
    marginHorizontal: 8,
  },
});
