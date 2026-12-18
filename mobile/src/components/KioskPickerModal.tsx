import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Modal,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import { typography } from '../theme/typography';
import { spacing } from '../theme/spacing';
import { radii } from '../theme/radii';
import { getCandidateApiUrls } from '../config/api';
import { cartActions, useCartStore } from '../store/cartStore';
import { CardSkeleton, StateView } from './ui';

export interface KioskLocation {
  id: string;
  outletId: string | null;
  gymId?: string;
  name: string;
  gymName?: string;
  address?: string;
  city?: string;
  distance: string;
  status: string;
  prepTime: string;
  isPopular?: boolean;
  isAvailable?: boolean;
}

export const PARTNER_KIOSKS: KioskLocation[] = [
  {
    id: 'hsr',
    outletId: null,
    name: 'Cult.fit HSR Layout',
    distance: '50m',
    status: 'OPEN',
    prepTime: '~5 MIN PREP',
    isPopular: true,
    isAvailable: true,
  },
  {
    id: 'indiranagar',
    outletId: null,
    name: 'Cult.fit Indiranagar',
    distance: '1.2km',
    status: 'OPEN',
    prepTime: '~5 MIN PREP',
    isAvailable: true,
  },
  {
    id: 'koramangala',
    outletId: null,
    name: "Gold's Gym Koramangala",
    distance: '2.4km',
    status: 'OPEN',
    prepTime: '~5 MIN PREP',
    isAvailable: true,
  },
  {
    id: 'bandra',
    outletId: null,
    name: 'Nitrro Wellness Bandra',
    distance: '4.1km',
    status: 'OPEN',
    prepTime: '~5 MIN PREP',
    isAvailable: true,
  },
];

interface KioskPickerModalProps {
  visible: boolean;
  onClose: () => void;
  selectedKiosk: string;
  onSelectKiosk: (kioskName: string) => void;
  onSelectOutlet?: (outlet: { outletId: string | null; kioskName: string }) => void;
}

function mapGymsToKiosks(gyms: any[]): KioskLocation[] {
  const list: KioskLocation[] = [];
  for (const gym of gyms) {
    const outlets = Array.isArray(gym?.outlets) && gym.outlets.length > 0
      ? gym.outlets
      : gym?.nearestOutlet
      ? [gym.nearestOutlet]
      : [];

    for (const outlet of outlets) {
      if (!outlet?.id) continue;
      if (outlet.isActive === false) continue;

      const displayName = outlet.name || gym.name || 'Express Kiosk';
      list.push({
        id: outlet.id,
        outletId: outlet.id,
        gymId: gym.id,
        name: displayName,
        gymName: gym.name,
        address: outlet.address || gym.address,
        city: gym.city,
        distance:
          outlet.formattedDistance ||
          gym.formattedDistance ||
          gym.area ||
          gym.city ||
          'At Gym',
        status: outlet.isAvailable === false ? 'BUSY' : 'OPEN',
        prepTime: '~5 MIN PREP',
        isPopular: list.length === 0,
        isAvailable: outlet.isAvailable !== false,
      });
    }
  }
  return list;
}

export const KioskPickerModal: React.FC<KioskPickerModalProps> = ({
  visible,
  onClose,
  selectedKiosk,
  onSelectKiosk,
  onSelectOutlet,
}) => {
  const { outletId: storeOutletId } = useCartStore();
  const [kiosks, setKiosks] = useState<KioskLocation[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchGyms = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    const urls = getCandidateApiUrls('/api/gyms');

    for (const url of urls) {
      if (!url) continue;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 6000);
        const res = await fetch(url, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });
        clearTimeout(timer);

        if (res.ok) {
          const data = await res.json();
          const gyms = Array.isArray(data?.gyms) ? data.gyms : [];
          const mapped = mapGymsToKiosks(gyms);
          if (mapped.length > 0) {
            setKiosks(mapped);
            setLoadError(null);
            setIsLoading(false);
            return;
          }
        }
      } catch {
        // Try next candidate URL
      }
    }

    setIsLoading(false);
    setLoadError('Unable to reach NutriFlexs servers. Showing cached partner kiosks.');
  }, []);

  useEffect(() => {
    if (visible && kiosks.length === 0) {
      fetchGyms();
    }
  }, [visible, kiosks.length, fetchGyms]);

  const displayedKiosks = kiosks.length > 0 ? kiosks : PARTNER_KIOSKS;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        {/* Backdrop dismiss */}
        <TouchableOpacity
          style={styles.backdrop}
          activeOpacity={1}
          onPress={onClose}
        />

        {/* Bottom Sheet Card */}
        <View style={styles.sheetContainer}>
          {/* Drag Handle */}
          <View style={styles.dragHandle} />

          {/* Header */}
          <View style={styles.headerRow}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={styles.sheetTitle}>Select Express Kiosk</Text>
              <Text style={styles.sheetSubtitle}>
                Choose your nearby gym kiosk for instant pickup
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeButton}
              activeOpacity={0.7}
            >
              <Ionicons name="close" size={20} color={colors.text.secondary} />
            </TouchableOpacity>
          </View>

          {loadError && (
            <View style={styles.offlineBanner}>
              <Text style={styles.offlineBannerText}>{loadError}</Text>
              <TouchableOpacity onPress={fetchGyms} activeOpacity={0.75}>
                <Text style={styles.retryLink}>Retry</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* List of Kiosks */}
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listContent}
          >
            {isLoading && kiosks.length === 0 ? (
              <>
                <CardSkeleton height={76} />
                <CardSkeleton height={76} />
                <CardSkeleton height={76} />
              </>
            ) : displayedKiosks.length === 0 ? (
              <StateView
                variant="empty"
                title="No kiosks available"
                description="No active partner gym kiosks were found right now."
                actionLabel="Refresh"
                onAction={fetchGyms}
              />
            ) : (
              displayedKiosks.map((kiosk) => {
                const isSelected = Boolean(
                  (storeOutletId && kiosk.outletId && storeOutletId === kiosk.outletId) ||
                    (selectedKiosk &&
                      (selectedKiosk === kiosk.name ||
                        selectedKiosk === kiosk.gymName ||
                        kiosk.name.toLowerCase().includes(selectedKiosk.toLowerCase()) ||
                        selectedKiosk.toLowerCase().includes(kiosk.name.toLowerCase())))
                );

                return (
                  <TouchableOpacity
                    key={kiosk.id}
                    activeOpacity={0.8}
                    onPress={() => {
                      cartActions.setSelectedOutlet(kiosk.outletId, kiosk.name);
                      onSelectKiosk(kiosk.name);
                      onSelectOutlet?.({
                        outletId: kiosk.outletId,
                        kioskName: kiosk.name,
                      });
                      onClose();
                    }}
                    style={[
                      styles.kioskCard,
                      isSelected && styles.kioskCardActive,
                    ]}
                  >
                    <View style={styles.kioskLeft}>
                      <View
                        style={[
                          styles.pinCircle,
                          isSelected && styles.pinCircleActive,
                        ]}
                      >
                        <Ionicons
                          name="location"
                          size={18}
                          color={isSelected ? colors.surface : colors.brandGreen}
                        />
                      </View>

                      <View style={styles.kioskInfo}>
                        <View style={styles.nameRow}>
                          <Text
                            style={[
                              styles.kioskName,
                              isSelected && styles.kioskNameActive,
                            ]}
                            numberOfLines={1}
                          >
                            {kiosk.name}
                          </Text>
                          {kiosk.isPopular && (
                            <View style={styles.popularBadge}>
                              <Text style={styles.popularBadgeText}>Nearest</Text>
                            </View>
                          )}
                        </View>

                        {kiosk.gymName && kiosk.gymName !== kiosk.name ? (
                          <Text style={styles.gymSubText} numberOfLines={1}>
                            {kiosk.gymName}
                            {kiosk.city ? ` • ${kiosk.city}` : ''}
                          </Text>
                        ) : null}

                        <View style={styles.metaRow}>
                          <View
                            style={[
                              styles.openDot,
                              kiosk.isAvailable === false && { backgroundColor: colors.status.warning },
                            ]}
                          />
                          <Text style={styles.statusText}>
                            {kiosk.status} • {kiosk.prepTime}
                          </Text>
                          <Text style={styles.dotDivider}>•</Text>
                          <Text style={styles.distanceText} numberOfLines={1}>
                            {kiosk.distance}
                          </Text>
                        </View>
                      </View>
                    </View>

                    {/* Selection Checkmark */}
                    {isSelected ? (
                      <View style={styles.checkIcon}>
                        <Ionicons
                          name="checkmark-circle"
                          size={22}
                          color={colors.brandGreen}
                        />
                      </View>
                    ) : (
                      <Ionicons
                        name="chevron-forward"
                        size={18}
                        color={colors.text.muted}
                      />
                    )}
                  </TouchableOpacity>
                );
              })
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  backdrop: {
    flex: 1,
  },
  sheetContainer: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.xxl,
    borderTopRightRadius: radii.xxl,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.huge,
    maxHeight: '75%',
  },
  dragHandle: {
    width: 36,
    height: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.borderDark,
    alignSelf: 'center',
    marginBottom: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.md,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  sheetTitle: {
    fontSize: typography.sizes.lg,
    fontWeight: typography.weights.bold,
    color: colors.text.primary,
  },
  sheetSubtitle: {
    fontSize: typography.sizes.xs,
    color: colors.text.muted,
    marginTop: 2,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: radii.round,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.status.warningBg,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    marginBottom: spacing.sm,
  },
  offlineBannerText: {
    flex: 1,
    fontSize: 11.5,
    color: colors.status.warning,
    fontWeight: '600',
    marginRight: 8,
  },
  retryLink: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.brandGreen,
  },
  listContent: {
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  kioskCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  kioskCardActive: {
    borderColor: colors.brandGreen,
    backgroundColor: colors.brandGreenSoft,
  },
  kioskLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: spacing.md,
  },
  pinCircle: {
    width: 38,
    height: 38,
    borderRadius: radii.round,
    backgroundColor: colors.brandGreenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinCircleActive: {
    backgroundColor: colors.brandGreen,
  },
  kioskInfo: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  kioskName: {
    fontSize: typography.sizes.sm + 1,
    fontWeight: typography.weights.bold,
    color: colors.text.primary,
    flexShrink: 1,
  },
  kioskNameActive: {
    color: colors.brandGreen,
  },
  gymSubText: {
    fontSize: 11,
    color: colors.text.secondary,
    marginTop: 1,
  },
  popularBadge: {
    backgroundColor: '#EAF4E3',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radii.xs,
  },
  popularBadgeText: {
    fontSize: 9,
    fontWeight: typography.weights.bold,
    color: colors.brandGreen,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
    gap: 4,
  },
  openDot: {
    width: 6,
    height: 6,
    borderRadius: radii.round,
    backgroundColor: colors.status.success,
  },
  statusText: {
    fontSize: typography.sizes.xs - 2,
    fontWeight: typography.weights.semiBold,
    color: colors.brandGreen,
  },
  dotDivider: {
    fontSize: typography.sizes.xs - 2,
    color: colors.text.muted,
  },
  distanceText: {
    fontSize: typography.sizes.xs - 2,
    color: colors.text.secondary,
    fontWeight: typography.weights.medium,
    flexShrink: 1,
  },
  checkIcon: {
    marginLeft: spacing.xs,
  },
});
