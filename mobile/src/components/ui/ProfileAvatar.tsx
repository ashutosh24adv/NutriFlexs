import React from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { User } from 'lucide-react-native';
import { useThemeColors } from '../../theme/colors';

export interface ProfileAvatarProps {
  name?: string | null;
  onPress?: () => void;
}

function getInitials(name?: string | null): string | null {
  if (!name) return null;
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return null;
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Compact header avatar displaying user initials or fallback icon.
 * Tapping opens the unified Profile & Settings screen.
 */
export const ProfileAvatar: React.FC<ProfileAvatarProps> = React.memo(
  ({ name, onPress }) => {
    const router = useRouter();
    const themeColors = useThemeColors();
    const initials = getInitials(name);

    const handlePress = () => {
      if (onPress) {
        onPress();
        return;
      }
      router.push('/profile' as any);
    };

    return (
      <TouchableOpacity
        accessibilityRole="button"
        activeOpacity={0.8}
        onPress={handlePress}
        accessibilityLabel="Open Profile and Settings"
        style={[
          styles.avatar,
          {
            backgroundColor: themeColors.brandGreenLight,
            borderColor: themeColors.border,
          },
        ]}
      >
        {initials ? (
          <Text style={[styles.initials, { color: themeColors.primary }]}>
            {initials}
          </Text>
        ) : (
          <User size={16} color={themeColors.primary} />
        )}
      </TouchableOpacity>
    );
  }
);

const styles = StyleSheet.create({
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
});
