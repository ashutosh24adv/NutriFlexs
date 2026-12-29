import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AlertTriangle,
  Apple,
  Candy,
  CheckCircle2,
  Info,
  Settings2,
  X,
} from 'lucide-react-native';
import { colors } from '../../theme/colors';
import { typography } from '../../theme/typography';
import { spacing } from '../../theme/spacing';
import { radii } from '../../theme/radii';
import { AppButton, AppCard, ProgressBar, Skeleton } from '../ui';
import { getAuthToken } from '../../services/apiClient';
import { apiRequestWithFallback } from '../../services/trackApi';

const GUEST_SUGAR_GOAL_KEY = 'nutriflex_guest_sugar_goal';

export interface SugarData {
  totalSugar?: number | null;
  addedSugar?: number | null;
  naturalSugar?: number | null;
  sugarTarget?: number | null;
  addedSugarTarget?: number | null;
  hasAnySugarData?: boolean;
}

export interface SugarTrackerCardProps {
  sugar?: SugarData | null;
  loading?: boolean;
  onTargetsUpdated?: (targets: { sugarTarget: number; addedSugarTarget: number }) => void;
  style?: StyleProp<ViewStyle>;
}

const DEFAULT_TOTAL_TARGET = 35;
const DEFAULT_ADDED_TARGET = 25;

export const SugarTrackerCard: React.FC<SugarTrackerCardProps> = ({
  sugar,
  loading = false,
  onTargetsUpdated,
  style,
}) => {
  const [sugarTarget, setSugarTarget] = useState<number>(
    sugar?.sugarTarget && sugar.sugarTarget > 0 ? sugar.sugarTarget : DEFAULT_TOTAL_TARGET
  );
  const [addedSugarTarget, setAddedSugarTarget] = useState<number>(
    typeof sugar?.addedSugarTarget === 'number' && sugar.addedSugarTarget >= 0
      ? sugar.addedSugarTarget
      : DEFAULT_ADDED_TARGET
  );

  const [showInfo, setShowInfo] = useState(false);
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [draftTotal, setDraftTotal] = useState(String(sugarTarget));
  const [draftAdded, setDraftAdded] = useState(String(addedSugarTarget));
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; isError?: boolean } | null>(null);

  // Sync incoming prop targets when summary updates
  useEffect(() => {
    if (typeof sugar?.sugarTarget === 'number' && sugar.sugarTarget > 0) {
      setSugarTarget(sugar.sugarTarget);
    }
    if (typeof sugar?.addedSugarTarget === 'number' && sugar.addedSugarTarget >= 0) {
      setAddedSugarTarget(sugar.addedSugarTarget);
    }
  }, [sugar?.sugarTarget, sugar?.addedSugarTarget]);

  const loadSugarGoal = useCallback(async () => {
    try {
      const token = await getAuthToken();
      if (!token) {
        const cached = await AsyncStorage.getItem(GUEST_SUGAR_GOAL_KEY).catch(() => null);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (typeof parsed.sugarTarget === 'number' && parsed.sugarTarget > 0) {
            setSugarTarget(parsed.sugarTarget);
          }
          if (typeof parsed.addedSugarTarget === 'number' && parsed.addedSugarTarget >= 0) {
            setAddedSugarTarget(parsed.addedSugarTarget);
          }
        }
        return;
      }

      const res = await apiRequestWithFallback('/api/nutrition/sugar/goal', {
        method: 'GET',
        requireToken: true,
      });
      const payload = res?.data ?? res;
      const nextTotal =
        payload?.sugarTarget ?? payload?.goals?.sugarTarget ?? payload?.goal?.sugarTarget;
      const nextAdded =
        payload?.addedSugarTarget ??
        payload?.goals?.addedSugarTarget ??
        payload?.goal?.addedSugarTarget;

      if (typeof nextTotal === 'number' && nextTotal > 0) {
        setSugarTarget(nextTotal);
      }
      if (typeof nextAdded === 'number' && nextAdded >= 0) {
        setAddedSugarTarget(nextAdded);
      }
    } catch {
      // Non-blocking: card falls back cleanly to summary/default targets
    }
  }, []);

  useEffect(() => {
    loadSugarGoal();
  }, [loadSugarGoal]);

  const totalSugar = typeof sugar?.totalSugar === 'number' ? sugar.totalSugar : 0;
  const addedSugar = typeof sugar?.addedSugar === 'number' ? sugar.addedSugar : 0;
  const naturalSugar =
    typeof sugar?.naturalSugar === 'number'
      ? sugar.naturalSugar
      : Math.max(0, Math.round((totalSugar - addedSugar) * 10) / 10);
  const hasAnySugarData =
    sugar?.hasAnySugarData ??
    ((typeof sugar?.totalSugar === 'number' && sugar.totalSugar > 0) ||
      (typeof sugar?.addedSugar === 'number' && sugar.addedSugar > 0));

  const totalPct = sugarTarget > 0 ? Math.round((totalSugar / sugarTarget) * 100) : 0;
  const addedPct = addedSugarTarget > 0 ? Math.round((addedSugar / addedSugarTarget) * 100) : 0;
  const isTotalExceeded = hasAnySugarData && sugarTarget > 0 && totalSugar > sugarTarget;
  const isAddedExceeded =
    hasAnySugarData && addedSugarTarget > 0 && addedSugar > addedSugarTarget;

  const openEditModal = () => {
    setDraftTotal(String(sugarTarget));
    setDraftAdded(String(addedSugarTarget));
    setModalError(null);
    setEditModalVisible(true);
  };

  const handleSaveTargets = async () => {
    if (saving) return;
    const parsedTotal = parseFloat(draftTotal);
    const parsedAdded = parseFloat(draftAdded);

    if (!Number.isFinite(parsedTotal) || parsedTotal < 1 || parsedTotal > 500) {
      setModalError('Total sugar limit must be between 1g and 500g.');
      return;
    }
    if (!Number.isFinite(parsedAdded) || parsedAdded < 0 || parsedAdded > 500) {
      setModalError('Added sugar limit must be between 0g and 500g.');
      return;
    }

    const cleanTotal = Math.round(parsedTotal * 10) / 10;
    const cleanAdded = Math.round(parsedAdded * 10) / 10;

    setSaving(true);
    setModalError(null);

    try {
      const token = await getAuthToken();
      if (token) {
        const res = await apiRequestWithFallback('/api/nutrition/sugar/goal', {
          method: 'POST',
          body: {
            sugarTarget: cleanTotal,
            addedSugarTarget: cleanAdded,
          },
          requireToken: true,
        });
        const payload = res?.data ?? res;
        const savedTotal =
          typeof payload?.sugarTarget === 'number' ? payload.sugarTarget : cleanTotal;
        const savedAdded =
          typeof payload?.addedSugarTarget === 'number'
            ? payload.addedSugarTarget
            : cleanAdded;

        setSugarTarget(savedTotal);
        setAddedSugarTarget(savedAdded);
        setEditModalVisible(false);
        setFeedback({ text: 'Sugar targets updated.' });
        onTargetsUpdated?.({ sugarTarget: savedTotal, addedSugarTarget: savedAdded });
      } else {
        await AsyncStorage.setItem(
          GUEST_SUGAR_GOAL_KEY,
          JSON.stringify({ sugarTarget: cleanTotal, addedSugarTarget: cleanAdded })
        ).catch(() => null);
        setSugarTarget(cleanTotal);
        setAddedSugarTarget(cleanAdded);
        setEditModalVisible(false);
        setFeedback({ text: 'Saved locally (sign in to sync targets).' });
        onTargetsUpdated?.({ sugarTarget: cleanTotal, addedSugarTarget: cleanAdded });
      }
    } catch (err: any) {
      setModalError(err?.message || 'Unable to save sugar targets. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <AppCard padding="md" style={style}>
        <View style={styles.headerRow}>
          <Skeleton width={130} height={18} borderRadius={8} />
          <Skeleton width={54} height={24} borderRadius={999} />
        </View>
        <View style={[styles.metricsGrid, { marginTop: 12 }]}>
          <View style={styles.metricBox}>
            <Skeleton width="65%" height={12} borderRadius={6} />
            <Skeleton width="80%" height={20} borderRadius={6} style={{ marginTop: 8 }} />
            <Skeleton width="100%" height={6} borderRadius={999} style={{ marginTop: 10 }} />
          </View>
          <View style={styles.metricBox}>
            <Skeleton width="65%" height={12} borderRadius={6} />
            <Skeleton width="80%" height={20} borderRadius={6} style={{ marginTop: 8 }} />
            <Skeleton width="100%" height={6} borderRadius={999} style={{ marginTop: 10 }} />
          </View>
        </View>
      </AppCard>
    );
  }

  return (
    <AppCard padding="md" style={style}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <View style={styles.iconCircle}>
            <Candy size={15} color="#B45309" />
          </View>
          <View>
            <Text style={styles.cardTitle}>Sugar Tracker</Text>
            <Text style={styles.cardSubtitle}>Total &amp; Added Limits</Text>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ expanded: showInfo }}
            accessibilityLabel="Sugar goal information"
            activeOpacity={0.7}
            onPress={() => setShowInfo((prev) => !prev)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={styles.infoIconBtn}
          >
            <Info size={14} color={colors.text.muted} />
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          accessibilityRole="button"
          activeOpacity={0.75}
          onPress={openEditModal}
          style={styles.editPill}
        >
          <Settings2 size={13} color={colors.primary} style={{ marginRight: 4 }} />
          <Text style={styles.editPillText}>Edit Goal</Text>
        </TouchableOpacity>
      </View>

      {/* WHO / Natural vs Added Sugar Guidance */}
      {showInfo && (
        <View style={styles.infoBox}>
          <Text style={styles.infoText}>
            Naturally occurring sugars in whole fruits &amp; plain dairy come with fiber and
            nutrients. WHO recommends keeping added sugars under{' '}
            <Text style={{ fontWeight: '700' }}>{addedSugarTarget}g/day</Text>.
          </Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close sugar information" onPress={() => setShowInfo(false)}>
            <X size={14} color={colors.text.muted} />
          </TouchableOpacity>
        </View>
      )}

      {/* Side-by-side Total & Added Sugar Metric Tiles */}
      <View style={styles.metricsGrid}>
        {/* Total Sugar */}
        <View style={styles.metricBox}>
          <View style={styles.metricTop}>
            <Text style={styles.metricLabel}>TOTAL SUGAR</Text>
            <View
              style={[
                styles.pctBadge,
                isTotalExceeded ? styles.pctBadgeError : styles.pctBadgeAmber,
              ]}
            >
              <Text
                style={[
                  styles.pctText,
                  isTotalExceeded ? styles.pctTextError : styles.pctTextAmber,
                  !hasAnySugarData && { color: '#475569' },
                ]}
              >
                {hasAnySugarData ? `${totalPct}%` : 'N/A'}
              </Text>
            </View>
          </View>
          <View style={styles.readoutRow}>
            <Text style={styles.readoutValue}>
              {hasAnySugarData ? `${totalSugar}g` : '—'}
            </Text>
            <Text style={styles.readoutTarget}> / {sugarTarget}g</Text>
          </View>
          <ProgressBar
            progress={hasAnySugarData ? totalPct : 0}
            height={6}
            color={isTotalExceeded ? colors.status.error : colors.amber}
            trackColor="#FEF3C7"
          />
        </View>

        {/* Added Sugar */}
        <View style={styles.metricBox}>
          <View style={styles.metricTop}>
            <Text style={styles.metricLabel}>ADDED SUGAR</Text>
            <View
              style={[
                styles.pctBadge,
                isAddedExceeded ? styles.pctBadgeError : styles.pctBadgeCoral,
              ]}
            >
              <Text
                style={[
                  styles.pctText,
                  isAddedExceeded ? styles.pctTextError : styles.pctTextCoral,
                  !hasAnySugarData && { color: '#475569' },
                ]}
              >
                {hasAnySugarData ? `${addedPct}%` : 'N/A'}
              </Text>
            </View>
          </View>
          <View style={styles.readoutRow}>
            <Text style={styles.readoutValue}>
              {hasAnySugarData ? `${addedSugar}g` : '—'}
            </Text>
            <Text style={styles.readoutTarget}> / {addedSugarTarget}g</Text>
          </View>
          <ProgressBar
            progress={hasAnySugarData ? addedPct : 0}
            height={6}
            color={isAddedExceeded ? colors.status.error : colors.coral}
            trackColor="#FFEDD5"
          />
        </View>
      </View>

      {/* Natural Sugar Strip */}
      <View style={styles.naturalRow}>
        <View style={styles.naturalLeft}>
          <Apple size={14} color={colors.primary} style={{ marginRight: 6 }} />
          <Text style={styles.naturalLabel}>Naturally Occurring Sugar</Text>
        </View>
        <Text style={styles.naturalValue}>
          {hasAnySugarData ? `${naturalSugar} g` : 'No sugar logs'}
        </Text>
      </View>

      {/* Added Sugar Exceeded or Unavailable Notice */}
      {isAddedExceeded && (
        <View style={styles.alertBanner}>
          <AlertTriangle size={14} color={colors.status.error} style={{ marginRight: 6 }} />
          <Text style={styles.alertText}>
            Added sugar exceeded ({addedSugar}g / {addedSugarTarget}g daily limit).
          </Text>
        </View>
      )}

      {!hasAnySugarData && (
        <View style={styles.hintBanner}>
          <Info size={13} color="#92400E" style={{ marginRight: 6 }} />
          <Text style={styles.hintText}>
            Sugar totals update automatically when foods with sugar data are logged.
          </Text>
        </View>
      )}

      {feedback && (
        <View
          style={[
            styles.feedbackBanner,
            feedback.isError && styles.feedbackBannerError,
          ]}
        >
          <CheckCircle2
            size={13}
            color={feedback.isError ? colors.status.error : colors.primary}
            style={{ marginRight: 6 }}
          />
          <Text
            accessibilityLiveRegion="polite"
            style={[
              styles.feedbackText,
              feedback.isError && styles.feedbackTextError,
            ]}
          >
            {feedback.text}
          </Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Dismiss message" onPress={() => setFeedback(null)}>
            <X size={13} color={feedback.isError ? colors.status.error : colors.primary} />
          </TouchableOpacity>
        </View>
      )}

      {/* Edit Sugar Goals Modal */}
      <Modal
        visible={editModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setEditModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <AppCard padding="lg" style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Edit Daily Sugar Limits</Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Close sugar goals"
                onPress={() => setEditModalVisible(false)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <X size={18} color={colors.text.secondary} />
              </TouchableOpacity>
            </View>

            <Text style={styles.modalSubtitle}>
              Set daily limits for total sugar and added sugars (WHO recommends ≤25g added sugar).
            </Text>

            {modalError && (
              <View style={styles.modalErrorBox}>
                <AlertTriangle size={14} color={colors.status.error} style={{ marginRight: 6 }} />
                <Text accessibilityLiveRegion="polite" style={styles.modalErrorText}>{modalError}</Text>
              </View>
            )}

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Total Sugar Limit (g / day)</Text>
              <TextInput
                accessibilityLabel="Total sugar in grams"
                style={styles.input}
                value={draftTotal}
                onChangeText={(val) => setDraftTotal(val.slice(0, 5))}
                keyboardType="numeric"
                placeholder="35"
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Added Sugar Limit (g / day)</Text>
              <TextInput
                accessibilityLabel="Added sugar in grams"
                style={styles.input}
                value={draftAdded}
                onChangeText={(val) => setDraftAdded(val.slice(0, 5))}
                keyboardType="numeric"
                placeholder="25"
              />
            </View>

            <View style={styles.modalActions}>
              <AppButton
                label="Cancel"
                variant="outline"
                size="sm"
                onPress={() => setEditModalVisible(false)}
                disabled={saving}
              />
              <AppButton
                label="Save Limits"
                variant="primary"
                size="sm"
                loading={saving}
                onPress={handleSaveTargets}
              />
            </View>
          </AppCard>
        </View>
      </Modal>
    </AppCard>
  );
};

export default SugarTrackerCard;

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconCircle: {
    width: 30,
    height: 30,
    borderRadius: radii.round,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: typography.weights.bold,
    color: colors.text.primary,
    lineHeight: 18,
  },
  cardSubtitle: {
    fontSize: 11,
    fontWeight: typography.weights.medium,
    color: colors.text.muted,
    lineHeight: 14,
  },
  infoIconBtn: {
    padding: 4,
  },
  editPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.brandGreenLight,
    borderWidth: 1,
    borderColor: '#C6DED4',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  editPillText: {
    fontSize: 11,
    fontWeight: typography.weights.bold,
    color: colors.primary,
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: colors.brandGreenSoft,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 10,
    marginBottom: spacing.sm,
  },
  infoText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 16,
    color: colors.text.secondary,
  },
  metricsGrid: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: spacing.sm,
  },
  metricBox: {
    flex: 1,
    backgroundColor: '#FCFDFC',
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 10,
  },
  metricTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  metricLabel: {
    fontSize: 10,
    fontWeight: typography.weights.bold,
    color: colors.text.muted,
    letterSpacing: 0.4,
  },
  pctBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.pill,
  },
  pctBadgeAmber: {
    backgroundColor: '#FEF3C7',
  },
  pctBadgeCoral: {
    backgroundColor: '#FFEDD5',
  },
  pctBadgeError: {
    backgroundColor: colors.status.errorBg,
  },
  pctText: {
    fontSize: 10,
    fontWeight: typography.weights.bold,
  },
  pctTextAmber: {
    color: '#B45309',
  },
  pctTextCoral: {
    color: '#C2410C',
  },
  pctTextError: {
    color: colors.status.error,
  },
  readoutRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginBottom: 6,
  },
  readoutValue: {
    fontSize: 17,
    fontWeight: typography.weights.bold,
    color: colors.text.primary,
  },
  readoutTarget: {
    fontSize: 11,
    fontWeight: typography.weights.medium,
    color: colors.text.muted,
  },
  naturalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.brandGreenSoft,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  naturalLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  naturalLabel: {
    fontSize: 12,
    fontWeight: typography.weights.semiBold,
    color: colors.text.secondary,
  },
  naturalValue: {
    fontSize: 12,
    fontWeight: typography.weights.bold,
    color: colors.primary,
  },
  alertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.status.errorBg,
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: radii.md,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginTop: 8,
  },
  alertText: {
    flex: 1,
    fontSize: 11,
    fontWeight: typography.weights.semiBold,
    color: colors.status.error,
  },
  hintBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: radii.md,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginTop: 8,
  },
  hintText: {
    flex: 1,
    fontSize: 11,
    color: '#92400E',
  },
  feedbackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.brandGreenLight,
    borderWidth: 1,
    borderColor: '#C6DED4',
    borderRadius: radii.md,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginTop: 8,
  },
  feedbackBannerError: {
    backgroundColor: colors.status.errorBg,
    borderColor: '#FECACA',
  },
  feedbackText: {
    flex: 1,
    fontSize: 11,
    fontWeight: typography.weights.semiBold,
    color: colors.primary,
  },
  feedbackTextError: {
    color: colors.status.error,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: typography.weights.bold,
    color: colors.text.primary,
  },
  modalSubtitle: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.text.secondary,
    marginBottom: spacing.md,
  },
  modalErrorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.status.errorBg,
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: radii.md,
    padding: 8,
    marginBottom: spacing.sm,
  },
  modalErrorText: {
    flex: 1,
    fontSize: 11,
    color: colors.status.error,
    fontWeight: typography.weights.medium,
  },
  inputGroup: {
    marginBottom: spacing.md,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: typography.weights.bold,
    color: colors.text.primary,
    marginBottom: 6,
  },
  input: {
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.borderDark,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: typography.weights.bold,
    color: colors.text.primary,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: spacing.xs,
  },
});
