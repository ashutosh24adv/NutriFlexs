import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Gift, Lock, X } from 'lucide-react-native';
import type { RewardCatalogueItem } from '../../services/rewardsService';

interface RedeemRewardsSectionProps {
  availableBalance: number;
  catalogue: RewardCatalogueItem[];
  redeeming: boolean;
  onConfirmRedeem: (reward: RewardCatalogueItem) => Promise<void>;
}

/**
 * Two-column reward catalogue grid showing discount value, FP cost, minimum
 * order amount, Locked vs Available state, and a confirmation modal.
 */
export const RedeemRewardsSection: React.FC<RedeemRewardsSectionProps> = React.memo(
  ({ availableBalance, catalogue, redeeming, onConfirmRedeem }) => {
    const [selectedReward, setSelectedReward] = useState<RewardCatalogueItem | null>(null);

    const sortedCatalogue = useMemo(() => {
      return [...catalogue].sort((a, b) => a.pointsRequired - b.pointsRequired);
    }, [catalogue]);

    const handleConfirm = async () => {
      if (!selectedReward) return;
      const target = selectedReward;
      await onConfirmRedeem(target);
      setSelectedReward(null);
    };

    return (
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Redeem FuelPoints</Text>

        {sortedCatalogue.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>No rewards available right now.</Text>
          </View>
        ) : (
          <View style={styles.grid}>
            {sortedCatalogue.map((item) => {
              const canRedeem = availableBalance >= item.pointsRequired;
              const gap = Math.max(0, item.pointsRequired - availableBalance);

              return (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !canRedeem }}
                  key={item.id}
                  activeOpacity={canRedeem ? 0.85 : 1}
                  disabled={!canRedeem || redeeming}
                  onPress={() => canRedeem && setSelectedReward(item)}
                  style={[
                    styles.card,
                    canRedeem ? styles.cardAvailable : styles.cardLocked,
                  ]}
                >
                  <View style={styles.cardTopRow}>
                    <View
                      style={[
                        styles.iconCircle,
                        !canRedeem && styles.iconCircleLocked,
                      ]}
                    >
                      {canRedeem ? (
                        <Gift size={16} color="#24630F" />
                      ) : (
                        <Lock size={15} color="#6B7280" />
                      )}
                    </View>
                    <View
                      style={[
                        styles.statePill,
                        canRedeem ? styles.statePillAvailable : styles.statePillLocked,
                      ]}
                    >
                      <Text
                        style={[
                          styles.statePillText,
                          canRedeem
                            ? styles.statePillTextAvailable
                            : styles.statePillTextLocked,
                        ]}
                      >
                        {canRedeem ? 'Available' : 'Locked'}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.discountValue}>₹{item.discountAmount} OFF</Text>
                  <Text style={styles.rewardName} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={styles.minOrder}>
                    Min order ₹{item.minimumOrderValue}
                  </Text>

                  <View style={styles.cardFooter}>
                    <Text
                      style={[
                        styles.pointsCost,
                        !canRedeem && styles.pointsCostLocked,
                      ]}
                    >
                      {item.pointsRequired.toLocaleString('en-IN')} FP
                    </Text>

                    {canRedeem ? (
                      <View style={styles.redeemPill}>
                        <Text style={styles.redeemPillText}>Redeem</Text>
                      </View>
                    ) : (
                      <Text style={styles.gapText}>
                        +{gap.toLocaleString('en-IN')} FP
                      </Text>
                    )}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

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
                  accessibilityRole="button"
                  accessibilityLabel="Close redemption"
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
                      <Text style={styles.summaryLabel}>Exact Cost</Text>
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
                      accessibilityRole="button"
                      accessibilityState={{ disabled: redeeming }}
                      style={styles.cancelBtn}
                      disabled={redeeming}
                      onPress={() => setSelectedReward(null)}
                    >
                      <Text style={styles.cancelBtnText}>Cancel</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityState={{ disabled: redeeming }}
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
    marginBottom: 18,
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
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
  },
  card: {
    width: '48.5%',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    padding: 13,
  },
  cardAvailable: {
    borderColor: '#2F7D16',
    backgroundColor: '#FCFDFC',
  },
  cardLocked: {
    borderColor: '#E5E7E2',
    backgroundColor: '#FFFFFF',
    opacity: 0.85,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  iconCircle: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#EAF4E3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircleLocked: {
    backgroundColor: '#F3F4F6',
  },
  statePill: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  statePillAvailable: {
    backgroundColor: '#EAF4E3',
  },
  statePillLocked: {
    backgroundColor: '#F3F4F6',
  },
  statePillText: {
    fontSize: 10,
    fontWeight: '700',
  },
  statePillTextAvailable: {
    color: '#24630F',
  },
  statePillTextLocked: {
    color: '#4B5563',
  },
  discountValue: {
    fontSize: 18,
    fontWeight: '800',
    color: '#111111',
  },
  rewardName: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#4B5563',
    marginTop: 2,
  },
  minOrder: {
    fontSize: 11,
    color: '#6B7280',
    marginTop: 2,
    marginBottom: 10,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#E5E7E2',
  },
  pointsCost: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#24630F',
  },
  pointsCostLocked: {
    color: '#4B5563',
  },
  redeemPill: {
    backgroundColor: '#2F7D16',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  redeemPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  gapText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#6B7280',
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
