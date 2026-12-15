import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { Gift, CheckCircle2, Tag, X } from 'lucide-react-native';
import { ProgressBar } from '../ui/ProgressBar';
import type {
  RewardCatalogueItem,
  RewardRedemptionItem,
} from '../../services/rewardsService';

interface RedeemRewardsSectionProps {
  availableBalance: number;
  catalogue: RewardCatalogueItem[];
  redemptions: RewardRedemptionItem[];
  redeeming: boolean;
  onConfirmRedeem: (reward: RewardCatalogueItem) => Promise<void>;
}

export const RedeemRewardsSection: React.FC<RedeemRewardsSectionProps> = React.memo(
  ({ availableBalance, catalogue, redemptions, redeeming, onConfirmRedeem }) => {
    const [selectedReward, setSelectedReward] = useState<RewardCatalogueItem | null>(null);

    // Prioritize redeemable rewards first, then nearest pointsRequired
    const sortedCatalogue = useMemo(() => {
      return [...catalogue].sort((a, b) => {
        const aAffordable = availableBalance >= a.pointsRequired ? 0 : 1;
        const bAffordable = availableBalance >= b.pointsRequired ? 0 : 1;
        if (aAffordable !== bAffordable) return aAffordable - bAffordable;
        return a.pointsRequired - b.pointsRequired;
      });
    }, [catalogue, availableBalance]);

    const activeCoupons = useMemo(
      () =>
        redemptions.filter(
          (r) => r.status === 'ACTIVE' || r.status === 'ISSUED'
        ),
      [redemptions]
    );

    const handleConfirm = async () => {
      if (!selectedReward || redeeming) return;
      const target = selectedReward;
      await onConfirmRedeem(target);
      setSelectedReward(null);
    };

    return (
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Redeem Rewards</Text>

        {sortedCatalogue.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>No rewards available right now.</Text>
          </View>
        ) : (
          sortedCatalogue.map((item) => {
            const hasEnough = availableBalance >= item.pointsRequired;
            const shortBy = Math.max(0, item.pointsRequired - availableBalance);
            const pct = Math.min(
              100,
              Math.round((availableBalance / Math.max(1, item.pointsRequired)) * 100)
            );

            return (
              <View
                key={item.id}
                style={[styles.rewardCard, hasEnough && styles.rewardCardReady]}
              >
                <View style={styles.cardRow}>
                  <View style={styles.iconCircle}>
                    <Gift size={18} color="#2F7D16" />
                  </View>

                  <View style={styles.infoCol}>
                    <View style={styles.titleRow}>
                      <Text style={styles.rewardName}>{item.name}</Text>
                      <Text style={styles.pointsTag}>
                        {item.pointsRequired.toLocaleString('en-IN')} FP
                      </Text>
                    </View>
                    <Text style={styles.rewardMeta} numberOfLines={1}>
                      Save ₹{item.discountAmount} • Min order ₹{item.minimumOrderValue}
                    </Text>

                    {!hasEnough ? (
                      <View style={styles.gapRow}>
                        <View style={{ flex: 1 }}>
                          <ProgressBar
                            progress={Math.max(4, pct)}
                            height={5}
                            color="#4E9F2F"
                            trackColor="#EAF4E3"
                          />
                        </View>
                        <Text style={styles.gapText}>
                          {shortBy.toLocaleString('en-IN')} FP more
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  {hasEnough ? (
                    <TouchableOpacity
                      activeOpacity={0.85}
                      disabled={!item.enabled}
                      onPress={() => setSelectedReward(item)}
                      style={styles.redeemBtn}
                    >
                      <Text style={styles.redeemBtnText}>Redeem</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            );
          })
        )}

        {activeCoupons.length > 0 ? (
          <View style={styles.couponsBlock}>
            <Text style={styles.couponsHeading}>Active Coupons</Text>
            {activeCoupons.map((redemption) => (
              <View key={redemption.id} style={styles.couponCard}>
                <View style={styles.couponLeft}>
                  <Tag size={14} color="#2F7D16" />
                  <View>
                    <Text style={styles.couponCode}>{redemption.couponCode}</Text>
                    <Text style={styles.couponMeta}>
                      ₹{redemption.discountAmount} OFF • Min ₹
                      {redemption.reward?.minimumOrderValue ?? 0}
                    </Text>
                  </View>
                </View>
                <View style={styles.activeTag}>
                  <CheckCircle2 size={12} color="#24630F" />
                  <Text style={styles.activeTagText}>ACTIVE</Text>
                </View>
              </View>
            ))}
          </View>
        ) : null}

        {/* Confirmation Modal */}
        <Modal
          visible={Boolean(selectedReward)}
          transparent
          animationType="fade"
          onRequestClose={() => !redeeming && setSelectedReward(null)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Confirm Redemption</Text>
                <TouchableOpacity
                  onPress={() => !redeeming && setSelectedReward(null)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <X size={20} color="#4B5563" />
                </TouchableOpacity>
              </View>

              {selectedReward ? (
                <>
                  <Text style={styles.modalRewardName}>{selectedReward.name}</Text>
                  <Text style={styles.modalRewardDesc}>
                    ₹{selectedReward.discountAmount} instant discount coupon (Min order ₹
                    {selectedReward.minimumOrderValue})
                  </Text>

                  <View style={styles.summaryBox}>
                    <View style={styles.summaryRow}>
                      <Text style={styles.summaryLabel}>Points Required</Text>
                      <Text style={styles.summaryValue}>
                        {selectedReward.pointsRequired.toLocaleString('en-IN')} FP
                      </Text>
                    </View>
                    <View style={styles.summaryRow}>
                      <Text style={styles.summaryLabel}>Your Balance</Text>
                      <Text style={styles.summaryValue}>
                        {availableBalance.toLocaleString('en-IN')} FP
                      </Text>
                    </View>
                    <View style={[styles.summaryRow, styles.summaryRowTotal]}>
                      <Text style={styles.summaryTotalLabel}>Remaining After</Text>
                      <Text style={styles.summaryTotalValue}>
                        {Math.max(
                          0,
                          availableBalance - selectedReward.pointsRequired
                        ).toLocaleString('en-IN')}{' '}
                        FP
                      </Text>
                    </View>
                  </View>

                  <View style={styles.modalActions}>
                    <TouchableOpacity
                      style={styles.cancelBtn}
                      disabled={redeeming}
                      onPress={() => setSelectedReward(null)}
                    >
                      <Text style={styles.cancelBtnText}>Cancel</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.confirmBtn}
                      disabled={redeeming}
                      onPress={handleConfirm}
                    >
                      {redeeming ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <Text style={styles.confirmBtnText}>Redeem Now</Text>
                      )}
                    </TouchableOpacity>
                  </View>
                </>
              ) : null}
            </View>
          </View>
        </Modal>
      </View>
    );
  }
);

const styles = StyleSheet.create({
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111111',
    marginBottom: 10,
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    padding: 16,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 13,
    color: '#4B5563',
  },
  rewardCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    padding: 14,
    marginBottom: 10,
  },
  rewardCardReady: {
    borderColor: '#2F7D16',
    backgroundColor: '#FCFDFC',
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#EAF4E3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoCol: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rewardName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111111',
  },
  pointsTag: {
    fontSize: 12,
    fontWeight: '700',
    color: '#24630F',
  },
  rewardMeta: {
    fontSize: 12,
    color: '#4B5563',
    marginTop: 2,
  },
  gapRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  gapText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#4B5563',
  },
  redeemBtn: {
    backgroundColor: '#2F7D16',
    borderRadius: 999,
    paddingHorizontal: 15,
    paddingVertical: 9,
    minHeight: 38,
    justifyContent: 'center',
  },
  redeemBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  couponsBlock: {
    marginTop: 6,
  },
  couponsHeading: {
    fontSize: 13,
    fontWeight: '700',
    color: '#111111',
    marginBottom: 8,
  },
  couponCard: {
    backgroundColor: '#F3F7EE',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    padding: 12,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  couponLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  couponCode: {
    fontSize: 13,
    fontWeight: '800',
    color: '#24630F',
    letterSpacing: 0.4,
  },
  couponMeta: {
    fontSize: 11,
    color: '#4B5563',
    marginTop: 1,
  },
  activeTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EAF4E3',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  activeTagText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#24630F',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(17, 17, 17, 0.45)',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: '#E5E7E2',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111111',
  },
  modalRewardName: {
    fontSize: 19,
    fontWeight: '800',
    color: '#24630F',
  },
  modalRewardDesc: {
    fontSize: 13,
    color: '#4B5563',
    marginTop: 4,
    marginBottom: 14,
  },
  summaryBox: {
    backgroundColor: '#F3F7EE',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    padding: 12,
    marginBottom: 16,
    gap: 8,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryRowTotal: {
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#E5E7E2',
  },
  summaryLabel: {
    fontSize: 13,
    color: '#4B5563',
  },
  summaryValue: {
    fontSize: 13,
    fontWeight: '700',
    color: '#111111',
  },
  summaryTotalLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#111111',
  },
  summaryTotalValue: {
    fontSize: 14,
    fontWeight: '800',
    color: '#2F7D16',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    alignItems: 'center',
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#4B5563',
  },
  confirmBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 999,
    backgroundColor: '#2F7D16',
    alignItems: 'center',
  },
  confirmBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
