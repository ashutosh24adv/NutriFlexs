import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NutriBoothLogo } from '../NutriBoothLogo';
import { FuelPointsBadge } from './FuelPointsBadge';
import { ProfileAvatar } from './ProfileAvatar';
import { useThemeColors } from '../../theme/colors';

export interface AppHeaderProps {
  fuelPoints: number | null;
  fuelPointsLoading?: boolean;
  userName?: string | null;
  onPressFuelPoints?: () => void;
  onPressProfile?: () => void;
}

/**
 * Unified NutriBooth Application Header:
 * Upper-left: FuelPoints balance badge
 * Center: Official NutriBooth logo
 * Upper-right: Profile avatar
 */
export const AppHeader: React.FC<AppHeaderProps> = React.memo(
  ({
    fuelPoints,
    fuelPointsLoading = false,
    userName,
    onPressFuelPoints,
    onPressProfile,
  }) => {
    const insets = useSafeAreaInsets();
    const themeColors = useThemeColors();

    return (
      <View
        style={[
          styles.container,
          {
            paddingTop: 10,
            backgroundColor: themeColors.surface,
            borderBottomColor: themeColors.border,
          },
        ]}
      >
        <View style={styles.row}>
          <View style={styles.sideLeft}>
            <FuelPointsBadge
              balance={fuelPoints}
              loading={fuelPointsLoading}
              onPress={onPressFuelPoints}
            />
          </View>

          <View style={styles.center}>
            <NutriBoothLogo width={128} />
          </View>

          <View style={styles.sideRight}>
            <ProfileAvatar name={userName} onPress={onPressProfile} />
          </View>
        </View>
      </View>
    );
  }
);

const styles = StyleSheet.create({
  container: {
    borderBottomWidth: 1,
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 40,
  },
  sideLeft: {
    flex: 1,
    alignItems: 'flex-start',
  },
  center: {
    flex: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sideRight: {
    flex: 1,
    alignItems: 'flex-end',
  },
});
