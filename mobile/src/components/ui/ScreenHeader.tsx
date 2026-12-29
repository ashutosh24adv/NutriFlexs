import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { ArrowLeft } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { colors } from '../../theme/colors';

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  rightAction?: React.ReactNode;
  icon?: React.ReactNode;
}

export const ScreenHeader: React.FC<ScreenHeaderProps> = React.memo(
  ({ title, subtitle, onBack, rightAction, icon }) => {
    const router = useRouter();

    return (
      <View style={styles.header}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={6}
          activeOpacity={0.75}
          onPress={onBack || (() => router.back())}
          style={styles.backBtn}
        >
          <ArrowLeft size={19} color={colors.text.primary} />
        </TouchableOpacity>

        <View style={styles.center}>
          <View style={styles.titleRow}>
            {icon ? <View style={styles.iconWrap}>{icon}</View> : null}
            <Text accessibilityRole="header" style={styles.title} numberOfLines={1}>
              {title}
            </Text>
          </View>
          {subtitle ? (
            <Text style={styles.subtitle} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>

        <View style={styles.rightSlot}>{rightAction || <View style={{ width: 38 }} />}</View>
      </View>
    );
  }
);

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.brandGreenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconWrap: {
    marginRight: 6,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text.primary,
  },
  subtitle: {
    fontSize: 11,
    color: colors.text.secondary,
    marginTop: 1,
  },
  rightSlot: {
    minWidth: 38,
    alignItems: 'flex-end',
  },
});
