import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { Gift, Lock, CheckCircle2, Tag, X } from 'lucide-react-native';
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

    const activeCoupons = redemptions.filter(
      (r) => r.status === 'ACTIVE' || r.status === 'ISSUED'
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
        <Text style={styles.sectionSubtitle}>
          Exchange FuelPoints for single-use discount coupons valid at checkout.
        </Text>

        {catalogue.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>No rewards are currently available.</Text>
          </View>
        ) : (
          catalogue.map((item) => {
            const hasEnough = availableBalance >= item.pointsRequired;
            const shortBy = Math.max(0, item.pointsRequired - availableBalance);

            return (
              <View key={item.id} style={styles.rewardCard}>
                <View style={styles.rewardTop}>
                  <View style={styles.giftIconWrap}>
                    <Gift size={18} color="#2F7D16" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rewardName}>{item.name}</Text>
                    <Text style={styles.rewardDesc}>
                      {item.description ||
                        `Save ₹${item.discountAmount} on orders above ₹${item.minimumOrderValue}`}
                    </Text>
                    <Text style={styles.rewardMeta}>
                      Min order ₹{item.minimumOrderValue} • Valid {item.expiryDays} days
                    </Text>
                  </View>
                </View>

                <View style={styles.rewardFooter}>
                  <View style={styles.costBadge}>
                    <Text style={styles.costBadgeText}>
                      {item.pointsRequired.toLocaleString('en-IN')} FP
                    </Text>
                  </View>

                  <TouchableOpacity
                    activeOpacity={0.85}
                    disabled={!hasEnough || !item.enabled}
                    onPress={() => setSelectedReward(item)}
                    style={[
                      styles.redeemBtn,
                      (!hasEnough || !item.enabled) && styles.redeemBtnDisabled,
                    ]}
                  >
                    {!hasEnough ? (
                      <View style={styles.btnInner}>
                        <Lock size={13} color="#4B5563" />
                        <Text style={styles.redeemBtnDisabledText}>
                          Need {shortBy.toLocaleString('en-IN')} more FP
                        </Text>
                      </View>
                    ) : (
                      <Text style={styles.redeemBtnText}>Redeem</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            );
          })
        )}

        {activeCoupons.length > 0 ? (
          <View style={styles.couponsBlock}>
            <Text style={styles.couponsHeading}>Your Active Reward Coupons</Text>
            {activeCoupons.map((redemption) => (
              <View key={redemption.id} style={styles.couponCard}>
                <View style={styles.couponLeft}>
                  <Tag size={15} color="#2F7D16" />
                  <View>
                    <Text style={styles.couponCode}>{redemption.couponCode}</Text>
                    <Text style={styles.couponMeta}>
                      {redemption.reward?.name || `₹${redemption.discountAmount} OFF`} • Min ₹
                      {redemption.reward?.minimumOrderValue ?? 0} • Expires{' '}
                      {new Date(redemption.expiresAt).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                      })}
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
                    {selectedReward.description ||
                      `₹${selectedReward.discountAmount} discount coupon`}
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
                        <Text style={styles.confirmBtnText}>Confirm Redeem</Text>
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
    fontSize: 17,
    fontWeight: '700',
    color: '#111111',
  },
  sectionSubtitle: {
    fontSize: 13,
    color: '#4B5563',
    marginTop: 2,
    marginBottom: 12,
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
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    padding: 15,
    marginBottom: 10,
  },
  rewardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  giftIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#EAF4E3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rewardName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111111',
  },
  rewardDesc: {
    fontSize: 12,
    color: '#4B5563',
    marginTop: 2,
  },
  rewardMeta: {
    fontSize: 11,
    color: '#4B5563',
    marginTop: 4,
  },
  rewardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#E5E7E2',
  },
  costBadge: {
    backgroundColor: '#F3F7EE',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: '#E5E7E2',
  },
  costBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#24630F',
  },
  redeemBtn: {
    backgroundColor: '#2F7D16',
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  redeemBtnDisabled: {
    backgroundColor: '#F3F7EE',
    borderWidth: 1,
    borderColor: '#E5E7E2',
  },
  btnInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  redeemBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  redeemBtnDisabledText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#4B5563',
  },
  couponsBlock: {
    marginTop: 8,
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
    marginTop: 2,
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
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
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
    fontSize: 18,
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
