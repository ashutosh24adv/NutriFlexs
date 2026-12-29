import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Coins } from 'lucide-react-native';
import { useThemeColors } from '../../theme/colors';

export interface FuelPointsBadgeProps {
  balance: number | null;
  loading?: boolean;
  onPress?: () => void;
}

/**
 * Compact header pill displaying real FuelPoints balance with gold icon (#D4A43B).
 * Tapping opens the NutriBooth Rewards screen.
 */
export const FuelPointsBadge: React.FC<FuelPointsBadgeProps> = React.memo(
  ({ balance, loading = false, onPress }) => {
    const router = useRouter();
    const themeColors = useThemeColors();

    const handlePress = () => {
      if (onPress) {
        onPress();
        return;
      }
      router.push('/rewards');
    };

    const label =
      loading && balance === null
        ? '— FP'
        : `${(balance ?? 0).toLocaleString('en-IN')} FP`;

    return (
      <TouchableOpacity
        accessibilityRole="button"
        activeOpacity={0.8}
        onPress={handlePress}
        accessibilityLabel={`FuelPoints balance ${label}. Open Rewards.`}
        style={[
          styles.pill,
          {
            backgroundColor: themeColors.rewardsGoldBg,
            borderColor: themeColors.rewardsGold,
          },
        ]}
      >
        <View style={styles.iconWrap}>
          <Coins size={14} color={themeColors.rewardsGold} strokeWidth={2.3} />
        </View>
        <Text style={[styles.text, { color: themeColors.text.primary }]}>{label}</Text>
      </TouchableOpacity>
    );
  }
);

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    minHeight: 34,
  },
  iconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    fontSize: 12.5,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
});
