import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { useThemeColors } from '../../theme/colors';

export interface ModuleCardProps {
  title: string;
  subtitle: string;
  metric?: string;
  icon: React.ReactNode;
  accentBg?: string;
  onPress: () => void;
}

/**
 * Clean, minimal module entry card for Kitchen, Track, and Active on Home.
 */
export const ModuleCard: React.FC<ModuleCardProps> = React.memo(
  ({ title, subtitle, metric, icon, accentBg, onPress }) => {
    const themeColors = useThemeColors();

    return (
      <TouchableOpacity
        accessibilityRole="button"
        activeOpacity={0.82}
        onPress={onPress}
        accessibilityLabel={`${title}: ${subtitle}`}
        style={[
          styles.card,
          {
            backgroundColor: themeColors.surface,
            borderColor: themeColors.border,
          },
        ]}
      >
        <View
          style={[
            styles.iconBox,
            { backgroundColor: accentBg || themeColors.brandGreenLight },
          ]}
        >
          {icon}
        </View>

        <View style={styles.body}>
          <View style={styles.titleRow}>
            <Text style={[styles.title, { color: themeColors.text.primary }]}>
              {title}
            </Text>
            {metric ? (
              <View
                style={[
                  styles.metricPill,
                  { backgroundColor: themeColors.brandGreenSoft },
                ]}
              >
                <Text
                  style={[styles.metricText, { color: themeColors.primary }]}
                  numberOfLines={1}
                >
                  {metric}
                </Text>
              </View>
            ) : null}
          </View>
          <Text
            style={[styles.subtitle, { color: themeColors.text.secondary }]}
            numberOfLines={1}
          >
            {subtitle}
          </Text>
        </View>

        <ChevronRight size={18} color={themeColors.text.secondary} />
      </TouchableOpacity>
    );
  }
);

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    minHeight: 72,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    gap: 3,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: {
    fontSize: 15.5,
    fontWeight: '700',
  },
  metricPill: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  metricText: {
    fontSize: 11,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 12.5,
  },
});
