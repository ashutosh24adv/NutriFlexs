import React from 'react';
import { View, Text, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { AlertCircle, Inbox, RefreshCw } from 'lucide-react-native';
import { colors } from '../../theme/colors';
import { AppButton } from './AppButton';

interface StateViewProps {
  title: string;
  description: string;
  icon?: React.ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  variant?: 'empty' | 'error';
  style?: StyleProp<ViewStyle>;
}

export const StateView: React.FC<StateViewProps> = React.memo(
  ({
    title,
    description,
    icon,
    actionLabel,
    onAction,
    variant = 'empty',
    style,
  }) => {
    const isError = variant === 'error';

    return (
      <View style={[styles.container, style]}>
        <View
          style={[
            styles.iconCircle,
            isError ? styles.iconCircleError : styles.iconCircleEmpty,
          ]}
        >
          {icon ||
            (isError ? (
              <AlertCircle size={26} color={colors.status.error} />
            ) : (
              <Inbox size={26} color={colors.primary} />
            ))}
        </View>
        <Text style={styles.title}>{title}</Text>
        <Text accessibilityLiveRegion={isError ? "assertive" : "polite"} style={styles.desc}>{description}</Text>
        {actionLabel && onAction ? (
          <AppButton
            label={actionLabel}
            onPress={onAction}
            size="sm"
            leftIcon={
              isError ? <RefreshCw size={14} color="#FFFFFF" /> : undefined
            }
            style={{ marginTop: 14 }}
          />
        ) : null}
      </View>
    );
  }
);

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 28,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  iconCircleEmpty: {
    backgroundColor: colors.brandGreenLight,
  },
  iconCircleError: {
    backgroundColor: colors.status.errorBg,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text.primary,
    textAlign: 'center',
  },
  desc: {
    fontSize: 13,
    color: colors.text.secondary,
    textAlign: 'center',
    lineHeight: 19,
    marginTop: 5,
  },
});
