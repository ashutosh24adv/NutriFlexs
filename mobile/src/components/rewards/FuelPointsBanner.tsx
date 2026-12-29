import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Zap, ChevronRight } from 'lucide-react-native';
import { useAuthStore } from '../../store/useAuthStore';
import { fetchRewardsBalance } from '../../services/rewardsService';
import { colors } from '../../theme/colors';

interface FuelPointsBannerProps {
  refreshKey?: number | string;
  style?: StyleProp<ViewStyle>;
}

export const FuelPointsBanner: React.FC<FuelPointsBannerProps> = React.memo(
  ({ refreshKey, style }) => {
    const router = useRouter();
    const { user, isAuthenticated } = useAuthStore();
    const isGuest = !isAuthenticated || !user || Boolean(user.isGuest);

    const [balance, setBalance] = useState<number | null>(null);

    const loadBalance = useCallback(async () => {
      if (isGuest) {
        setBalance(null);
        return;
      }
      try {
        const account = await fetchRewardsBalance();
        setBalance(account.availableBalance);
      } catch {
        // Non-blocking: Home screen remains interactive if balance fails
      }
    }, [isGuest]);

    useEffect(() => {
      loadBalance();
    }, [loadBalance, refreshKey]);

    return (
      <TouchableOpacity
        accessibilityRole="button"
        activeOpacity={0.85}
        onPress={() => router.push('/rewards')}
        style={[styles.card, style]}
      >
        <View style={styles.left}>
          <View style={styles.iconWrap}>
            <Zap size={16} color="#2F7D16" />
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.titleRow}>
              <Text style={styles.title}>FuelPoints</Text>
              {!isGuest && balance !== null ? (
                <View style={styles.balancePill}>
                  <Text style={styles.balanceText}>
                    {balance.toLocaleString('en-IN')} FP
                  </Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.subtitle} numberOfLines={1}>
              {isGuest
                ? 'Earn points on check-ins & orders'
                : 'Check in daily or redeem for meal discounts'}
            </Text>
          </View>
        </View>

        <View style={styles.ctaWrap}>
          <Text style={styles.ctaText}>
            {!isGuest && balance && balance >= 300 ? 'Redeem' : 'Explore'}
          </Text>
          <ChevronRight size={15} color="#24630F" />
        </View>
      </TouchableOpacity>
    );
  }
);

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 11,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 10,
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#EAF4E3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  title: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#111111',
  },
  balancePill: {
    backgroundColor: '#EAF4E3',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: '#2F7D16',
  },
  balanceText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#24630F',
  },
  subtitle: {
    fontSize: 11.5,
    color: '#4B5563',
    marginTop: 2,
  },
  ctaWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  ctaText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#24630F',
  },
});
