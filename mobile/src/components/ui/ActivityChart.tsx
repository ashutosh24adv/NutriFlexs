import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { BarChart3 } from 'lucide-react-native';
import { useThemeColors } from '../../theme/colors';
import type { DailyHealthAggregate } from '../../services/healthSync';

export interface ActivityChartProps {
  history7Days: DailyHealthAggregate[];
  hasPermissions: boolean;
}

/**
 * 7-day activity bar chart displaying real synchronized Health Connect steps.
 * Never fabricates data when permissions are missing or history is empty.
 */
export const ActivityChart: React.FC<ActivityChartProps> = React.memo(
  ({ history7Days, hasPermissions }) => {
    const themeColors = useThemeColors();
    const maxSteps = Math.max(
      1000,
      ...history7Days.map((d) => Number(d.steps || 0))
    );
    const totalSteps = history7Days.reduce((acc, d) => acc + Number(d.steps || 0), 0);

    return (
      <View
        style={[
          styles.card,
          {
            backgroundColor: themeColors.surface,
            borderColor: themeColors.border,
          },
        ]}
      >
        <View style={styles.headerRow}>
          <View style={styles.titleRow}>
            <BarChart3 size={16} color={themeColors.primary} />
            <Text style={[styles.title, { color: themeColors.text.primary }]}>
              Weekly Activity
            </Text>
          </View>
          {hasPermissions && history7Days.length > 0 ? (
            <Text style={[styles.totalText, { color: themeColors.primary }]}>
              {totalSteps.toLocaleString('en-IN')} steps
            </Text>
          ) : null}
        </View>

        {!hasPermissions || history7Days.length === 0 ? (
          <Text style={[styles.emptyText, { color: themeColors.text.secondary }]}>
            {hasPermissions
              ? 'No 7-day Health Connect step history recorded yet.'
              : 'Grant Health Connect permissions below to view your real 7-day activity chart.'}
          </Text>
        ) : (
          <View style={styles.barsRow}>
            {history7Days.slice(-7).map((day) => {
              const steps = Number(day.steps || 0);
              const pct = Math.max(6, Math.round((steps / maxSteps) * 100));
              const dayLabel = new Date(day.date).toLocaleDateString('en-IN', {
                weekday: 'short',
              });
              return (
                <View key={day.date} style={styles.barCol}>
                  <View
                    style={[
                      styles.barTrack,
                      { backgroundColor: themeColors.brandGreenSoft },
                    ]}
                  >
                    <View
                      style={[
                        styles.barFill,
                        {
                          height: `${pct}%`,
                          backgroundColor: themeColors.primary,
                        },
                      ]}
                    />
                  </View>
                  <Text style={[styles.dayLabel, { color: themeColors.text.secondary }]}>
                    {dayLabel}
                  </Text>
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
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginHorizontal: 16,
    marginTop: 12,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
  },
  totalText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  emptyText: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 92,
    gap: 8,
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
  },
  barTrack: {
    width: '100%',
    maxWidth: 22,
    height: 68,
    borderRadius: 8,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  barFill: {
    width: '100%',
    borderRadius: 8,
  },
  dayLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
});
