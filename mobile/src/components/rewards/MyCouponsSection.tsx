import React, { useMemo, useState } from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Check, Copy, ShoppingBag, Tag } from 'lucide-react-native';
import type { RewardRedemptionItem } from '../../services/rewardsService';

interface MyCouponsSectionProps {
  redemptions: RewardRedemptionItem[];
}

type CouponTab = 'ACTIVE' | 'USED' | 'EXPIRED';

function getEffectiveStatus(item: RewardRedemptionItem): CouponTab {
  if (item.status === 'USED') return 'USED';
  if (item.status === 'EXPIRED') return 'EXPIRED';
  if (item.expiresAt && new Date(item.expiresAt).getTime() < Date.now()) {
    return 'EXPIRED';
  }
  return 'ACTIVE';
}

function formatExpiry(dateIso: string): string {
  return new Date(dateIso).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Displays user's redeemed coupons grouped into Active, Used, and Expired tabs
 * with Copy Code and Apply at Checkout actions.
 */
export const MyCouponsSection: React.FC<MyCouponsSectionProps> = React.memo(
  ({ redemptions }) => {
    const router = useRouter();
    const [tab, setTab] = useState<CouponTab>('ACTIVE');
    const [copiedId, setCopiedId] = useState<string | null>(null);

    const grouped = useMemo(() => {
      const active: RewardRedemptionItem[] = [];
      const used: RewardRedemptionItem[] = [];
      const expired: RewardRedemptionItem[] = [];
      for (const item of redemptions) {
        const status = getEffectiveStatus(item);
        if (status === 'ACTIVE') active.push(item);
        else if (status === 'USED') used.push(item);
        else expired.push(item);
      }
      return { ACTIVE: active, USED: used, EXPIRED: expired };
    }, [redemptions]);

    const currentList = grouped[tab];

    const handleCopy = async (item: RewardRedemptionItem) => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const RN = require('react-native') as {
        NativeModules?: { Clipboard?: { setString?: (v: string) => void } };
        Share?: { share: (content: { message: string }) => Promise<unknown> };
      };
      const nativeClipboard = RN.NativeModules?.Clipboard;
      if (nativeClipboard?.setString) {
        nativeClipboard.setString(item.couponCode);
        setCopiedId(item.id);
        setTimeout(() => {
          setCopiedId((prev) => (prev === item.id ? null : prev));
        }, 2000);
        return;
      }
      try {
        await RN.Share?.share({ message: item.couponCode });
      } catch {
        // Ignore user-cancelled share sheet
      }
    };

    const handleApplyCheckout = async (item: RewardRedemptionItem) => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const RN = require('react-native') as {
        NativeModules?: { Clipboard?: { setString?: (v: string) => void } };
      };
      RN.NativeModules?.Clipboard?.setString?.(item.couponCode);
      router.push('/(order)');
    };

    if (redemptions.length === 0) {
      return null;
    }

    const tabs: { key: CouponTab; label: string; count: number }[] = [
      { key: 'ACTIVE', label: 'Active', count: grouped.ACTIVE.length },
      { key: 'USED', label: 'Used', count: grouped.USED.length },
      { key: 'EXPIRED', label: 'Expired', count: grouped.EXPIRED.length },
    ];

    return (
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>My Coupons</Text>

        <View style={styles.tabsRow}>
          {tabs.map((t) => {
            const active = tab === t.key;
            return (
              <TouchableOpacity
                accessibilityRole="button"
                key={t.key}
                activeOpacity={0.85}
                onPress={() => setTab(t.key)}
                style={[styles.tabBtn, active && styles.tabBtnActive]}
              >
                <Text style={[styles.tabText, active && styles.tabTextActive]}>
                  {t.label} ({t.count})
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {currentList.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>
              No {tab.toLowerCase()} coupons yet.
            </Text>
          </View>
        ) : (
          <View style={styles.list}>
            {currentList.map((item) => {
              const isCopied = copiedId === item.id;
              const isActive = tab === 'ACTIVE';

              return (
                <View
                  key={item.id}
                  style={[styles.couponCard, !isActive && styles.couponCardMuted]}
                >
                  <View style={styles.couponTopRow}>
                    <View style={styles.codeWrap}>
                      <Tag size={14} color={isActive ? '#2F7D16' : '#6B7280'} />
                      <Text
                        style={[
                          styles.couponCode,
                          !isActive && styles.couponCodeMuted,
                        ]}
                      >
                        {item.couponCode}
                      </Text>
                    </View>

                    <Text style={styles.discountBadge}>
                      ₹{item.discountAmount} OFF
                    </Text>
                  </View>

                  <Text style={styles.metaText}>
                    Min order ₹{item.reward?.minimumOrderValue ?? 0} •{' '}
                    {tab === 'USED'
                      ? 'Redeemed'
                      : tab === 'EXPIRED'
                      ? `Expired ${formatExpiry(item.expiresAt)}`
                      : `Valid till ${formatExpiry(item.expiresAt)}`}
                  </Text>

                  {isActive ? (
                    <View style={styles.actionsRow}>
                      <TouchableOpacity
                        accessibilityRole="button"
                        activeOpacity={0.8}
                        onPress={() => handleCopy(item)}
                        style={styles.copyBtn}
                      >
                        {isCopied ? (
                          <Check size={13} color="#24630F" />
                        ) : (
                          <Copy size={13} color="#24630F" />
                        )}
                        <Text style={styles.copyBtnText}>
                          {isCopied ? 'Copied' : 'Copy Code'}
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        accessibilityRole="button"
                        activeOpacity={0.85}
                        onPress={() => handleApplyCheckout(item)}
                        style={styles.applyBtn}
                      >
                        <ShoppingBag size={13} color="#FFFFFF" />
                        <Text style={styles.applyBtnText}>Apply at Checkout</Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        )}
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
  tabsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
  },
  tabBtnActive: {
    backgroundColor: '#EAF4E3',
    borderColor: '#2F7D16',
  },
  tabText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#4B5563',
  },
  tabTextActive: {
    color: '#24630F',
    fontWeight: '700',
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
  list: {
    gap: 10,
  },
  couponCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    padding: 14,
  },
  couponCardMuted: {
    opacity: 0.72,
    backgroundColor: '#F9FAF8',
  },
  couponTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  codeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  couponCode: {
    fontSize: 14,
    fontWeight: '800',
    color: '#24630F',
    letterSpacing: 0.5,
  },
  couponCodeMuted: {
    color: '#4B5563',
  },
  discountBadge: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#111111',
  },
  metaText: {
    fontSize: 12,
    color: '#4B5563',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  copyBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: '#EAF4E3',
  },
  copyBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#24630F',
  },
  applyBtn: {
    flex: 1.3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: '#2F7D16',
  },
  applyBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
