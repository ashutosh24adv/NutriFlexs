import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Zap } from 'lucide-react-native';
import { ProgressBar } from '../ui/ProgressBar';
import type { FuelPointsAccount, NextRewardProgress } from '../../services/rewardsService';

interface FuelPointsHeroCardProps {
  account: FuelPointsAccount;
  nextReward: NextRewardProgress | null;
}

export const FuelPointsHeroCard: React.FC<FuelPointsHeroCardProps> = React.memo(
  ({ account, nextReward }) => {
    return (
      <View style={styles.card}>
        <View style={styles.topRow}>
          <View style={styles.badge}>
            <Zap size={13} color="#EAF4E3" />
            <Text style={styles.badgeText}>FUELPOINTS</Text>
          </View>
          <Text style={styles.totalsText}>
            +{account.lifetimeEarned.toLocaleString('en-IN')} earned •{' '}
            {account.lifetimeRedeemed.toLocaleString('en-IN')} redeemed
          </Text>
        </View>

        <View style={styles.balanceRow}>
          <Text style={styles.balanceValue}>
            {account.availableBalance.toLocaleString('en-IN')}
          </Text>
          <Text style={styles.balanceUnit}>FP</Text>
        </View>

        {nextReward ? (
          <View style={styles.progressSection}>
            <View style={styles.progressHeader}>
              <Text style={styles.progressTitle}>
                Next: {nextReward.name}
              </Text>
              <Text style={styles.progressMeta}>
                {nextReward.pointsNeeded > 0
                  ? `${nextReward.pointsNeeded.toLocaleString('en-IN')} FP to go`
                  : 'Ready to redeem'}
              </Text>
            </View>
            <ProgressBar
              progress={Math.max(4, nextReward.progressPercent)}
              height={6}
              color="#4E9F2F"
              trackColor="rgba(255, 255, 255, 0.2)"
            />
          </View>
        ) : null}
      </View>
    );
  }
);

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#24630F',
    borderRadius: 20,
    paddingVertical: 18,
    paddingHorizontal: 18,
    marginBottom: 20,
    shadowColor: '#24630F',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 12,
    elevation: 4,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    gap: 5,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#EAF4E3',
    letterSpacing: 0.7,
  },
  totalsText: {
    fontSize: 11.5,
    fontWeight: '500',
    color: 'rgba(234, 244, 227, 0.85)',
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    marginTop: 12,
    marginBottom: 14,
  },
  balanceValue: {
    fontSize: 38,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.8,
  },
  balanceUnit: {
    fontSize: 16,
    fontWeight: '700',
    color: '#EAF4E3',
  },
  progressSection: {
    gap: 6,
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressTitle: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  progressMeta: {
    fontSize: 12,
    fontWeight: '700',
    color: '#EAF4E3',
  },
});
