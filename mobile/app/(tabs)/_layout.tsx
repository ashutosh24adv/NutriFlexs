import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Tabs, usePathname } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppHeader } from '../../src/components/ui/AppHeader';
import { useAuthStore } from '../../src/store/useAuthStore';
import { useThemeColors } from '../../src/theme/colors';
import { fetchRewardsBalance } from '../../src/services/rewardsService';

export default function UnifiedTabsLayout() {
  const insets = useSafeAreaInsets();
  const themeColors = useThemeColors();
  const { user, isAuthenticated } = useAuthStore();
  const [fuelPoints, setFuelPoints] = useState<number | null>(null);
  const [fpLoading, setFpLoading] = useState<boolean>(false);

  const loadFuelPoints = useCallback(async () => {
    if (!isAuthenticated || user?.isGuest) {
      setFuelPoints(null);
      return;
    }
    setFpLoading(true);
    try {
      const account = await fetchRewardsBalance();
      setFuelPoints(account.availableBalance);
    } catch {
      // Preserve last known balance on transient failure
    } finally {
      setFpLoading(false);
    }
  }, [isAuthenticated, user?.isGuest, user?.id]);

  const pathname = usePathname();

  useEffect(() => {
    loadFuelPoints();
  }, [loadFuelPoints, pathname]);

  const bottomPad = Math.max(insets.bottom, 6);

  return (
    <View style={[styles.container, { backgroundColor: themeColors.canvas }]}>
      <StatusBar style="dark" backgroundColor={themeColors.surface} />

      <AppHeader
        fuelPoints={fuelPoints}
        fuelPointsLoading={fpLoading}
        userName={user?.name}
      />

      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: themeColors.primary,
          tabBarInactiveTintColor: themeColors.text.secondary,
          tabBarLabelStyle: {
            fontSize: 11.5,
            fontWeight: '600',
          },
          tabBarItemStyle: {
            minHeight: 48,
          },
          tabBarStyle: {
            backgroundColor: themeColors.surface,
            borderTopColor: themeColors.border,
            borderTopWidth: 1,
            height: 56 + bottomPad,
            paddingTop: 6,
            paddingBottom: bottomPad,
          },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'Home',
            tabBarLabel: 'Home',
            tabBarIcon: ({ focused, color, size }) => (
              <Ionicons
                name={focused ? 'home' : 'home-outline'}
                size={size || 22}
                color={color}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="kitchen"
          options={{
            title: 'Kitchen',
            tabBarLabel: 'Kitchen',
            tabBarIcon: ({ focused, color, size }) => (
              <Ionicons
                name={focused ? 'restaurant' : 'restaurant-outline'}
                size={size || 22}
                color={color}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="track"
          options={{
            title: 'Track',
            tabBarLabel: 'Track',
            tabBarIcon: ({ focused, color, size }) => (
              <Ionicons
                name={focused ? 'nutrition' : 'nutrition-outline'}
                size={size || 22}
                color={color}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="active"
          options={{
            title: 'Active',
            tabBarLabel: 'Active',
            tabBarIcon: ({ focused, color, size }) => (
              <Ionicons
                name={focused ? 'fitness' : 'fitness-outline'}
                size={size || 22}
                color={color}
              />
            ),
          }}
        />
      </Tabs>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
