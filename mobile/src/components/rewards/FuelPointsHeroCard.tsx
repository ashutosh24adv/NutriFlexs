import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Zap, ArrowUpRight, ArrowDownLeft } from 'lucide-react-native';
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
            <Zap size={14} color="#2F7D16" />
            <Text style={styles.badgeText}>MY FUELPOINTS</Text>
          </View>
          <Text style={styles.unitTag}>1 FP = Loyalty Credit</Text>
        </View>

        <View style={styles.balanceRow}>
          <Text style={styles.balanceValue}>
            {account.availableBalance.toLocaleString('en-IN')}
          </Text>
          <Text style={styles.balanceUnit}>FP</Text>
        </View>
        <Text style={styles.balanceCaption}>Available Points Balance</Text>
        <Text style={styles.explainerText}>
          Earn points from daily check-ins, meal & water goals, and paid kiosk orders. Redeem for instant meal discount coupons.
        </Text>

        <View style={styles.statsRow}>
          <View style={styles.statBox}>
            <View style={styles.statLabelRow}>
              <ArrowUpRight size={14} color="#2F7D16" />
              <Text style={styles.statLabel}>Total Earned</Text>
            </View>
            <Text style={styles.statValue}>
              +{account.lifetimeEarned.toLocaleString('en-IN')} FP
            </Text>
          </View>

          <View style={styles.statDivider} />

          <View style={styles.statBox}>
            <View style={styles.statLabelRow}>
              <ArrowDownLeft size={14} color="#4B5563" />
              <Text style={styles.statLabel}>Total Redeemed</Text>
            </View>
            <Text style={styles.statValue}>
              {account.lifetimeRedeemed.toLocaleString('en-IN')} FP
            </Text>
          </View>
        </View>

        {nextReward ? (
          <View style={styles.progressSection}>
            <View style={styles.progressHeader}>
              <Text style={styles.progressTitle}>Next Reward: {nextReward.name}</Text>
              <Text style={styles.progressMeta}>
                {nextReward.pointsNeeded > 0
                  ? `${nextReward.pointsNeeded.toLocaleString('en-IN')} FP to go`
                  : 'Ready to redeem'}
              </Text>
            </View>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  { width: `${Math.min(100, Math.max(4, nextReward.progressPercent))}%` },
                ]}
              />
            </View>
          </View>
        ) : null}
      </View>
    );
  }
);

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    padding: 18,
    marginBottom: 16,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EAF4E3',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    gap: 5,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#24630F',
    letterSpacing: 0.6,
  },
  unitTag: {
    fontSize: 11,
    fontWeight: '500',
    color: '#4B5563',
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  balanceValue: {
    fontSize: 36,
    fontWeight: '800',
    color: '#111111',
    letterSpacing: -0.5,
  },
  balanceUnit: {
    fontSize: 16,
    fontWeight: '700',
    color: '#2F7D16',
  },
  balanceCaption: {
    fontSize: 13,
    fontWeight: '600',
    color: '#111111',
    marginTop: 2,
  },
  explainerText: {
    fontSize: 12,
    color: '#4B5563',
    lineHeight: 17,
    marginTop: 4,
    marginBottom: 14,
  },
  statsRow: {
    flexDirection: 'row',
    backgroundColor: '#F3F7EE',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  statBox: {
    flex: 1,
  },
  statLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 4,
  },
  statLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#4B5563',
  },
  statValue: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111111',
  },
  statDivider: {
    width: 1,
    backgroundColor: '#E5E7E2',
    marginHorizontal: 12,
  },
  progressSection: {
    marginTop: 14,
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  progressTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#111111',
  },
  progressMeta: {
    fontSize: 12,
    fontWeight: '600',
    color: '#2F7D16',
  },
  progressTrack: {
    height: 7,
    backgroundColor: '#EAF4E3',
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#2F7D16',
    borderRadius: 999,
  },
});
