/**
 * NutriBooth Welcome Gateway Screen
 *
 * Light Theme (#FCFDFC canvas, #2F7D16 forest green):
 * - Top Header: Clean NutriBooth brand mark on left; crisp "Log In" & "Sign Up" pills on top-right.
 * - Center Showcase: Header "What would you like to do today?"
 * - Two large visual cards:
 *   1. "Order Food": High-protein gym meal imagery + subtitle "Fresh meals ready in 5 mins" -> opens /(order)
 *   2. "Track Calories": Clean visual macro/calorie progress graphic + subtitle "Snap meals & track daily calories"
 *      -> opens /(track) if logged in, or /auth/signup?redirect=track if logged out.
 * - Clutter-free layout (no dense bullet lists, feature paragraphs, or cluttered badges).
 */

import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore, authActions } from '../src/store/useAuthStore';
import { NutriBoothLogo } from '../src/components/NutriBoothLogo';

export default function WelcomeScreen() {
  const router = useRouter();
  const { isAuthenticated, user } = useAuthStore();
  const isLoggedIn = Boolean(isAuthenticated && user && !user.isGuest);

  const handleOrderMode = async () => {
    try {
      authActions.setLastMode('order');
    } catch {}

    router.replace('/(tabs)/kitchen' as any);
  };

  const handleTrackMode = async () => {
    try {
      authActions.setLastMode('track');
    } catch {}

    if (isLoggedIn) {
      router.replace('/(tabs)' as any);
    } else {
      router.push('/auth/signup?redirect=track' as any);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom', 'left', 'right']}>
      <StatusBar style="dark" backgroundColor="#FCFDFC" />

      {/* Top Header with Official NutriBooth Brand Mark & Crisp Auth Pills */}
      <View style={styles.header}>
        <View style={styles.brandContainer}>
          <NutriBoothLogo width={132} />
        </View>

        {!isLoggedIn ? (
          <View style={styles.authPillsRow}>
            <TouchableOpacity
              accessibilityRole="button"
              style={styles.loginPill}
              onPress={() => router.push('/auth/login')}
              activeOpacity={0.7}
            >
              <Text style={styles.loginPillText}>Log In</Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              style={styles.signupPill}
              onPress={() => router.push('/auth/signup')}
              activeOpacity={0.8}
            >
              <Text style={styles.signupPillText}>Sign Up</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Center Showcase Header */}
        <View style={styles.showcaseSection}>
          <Text style={styles.showcaseTitle}>What would you like to do today?</Text>
          <Text style={styles.showcaseSubtitle}>
            Choose your path to peak athletic nutrition and daily performance.
          </Text>
        </View>

        {/* Two Large Visual Cards */}
        <View style={styles.cardsContainer}>
          {/* Card 1 — Order Food */}
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.visualCard}
            onPress={handleOrderMode}
            activeOpacity={0.92}
          >
            <View style={styles.imageContainer}>
              <Image
                source={{
                  uri: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=900&auto=format&fit=crop&q=80',
                }}
                style={styles.cardImage}
                resizeMode="cover"
              />
              <View style={styles.imageOverlayGradient} />
              <View style={styles.floatingTag}>
                <Ionicons name="restaurant" size={12} color="#FFFFFF" />
                <Text style={styles.floatingTagText}>High Protein</Text>
              </View>
            </View>

            <View style={styles.cardDetailsRow}>
              <View style={styles.cardInfo}>
                <Text style={styles.cardTitle}>Order Food</Text>
                <Text style={styles.cardSubtitle}>Fresh meals ready in 5 mins</Text>
              </View>

              <View style={styles.arrowButton}>
                <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
              </View>
            </View>
          </TouchableOpacity>

          {/* Card 2 — Track Calories */}
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.visualCard}
            onPress={handleTrackMode}
            activeOpacity={0.92}
          >
            <View style={styles.imageContainer}>
              <Image
                source={{
                  uri: 'https://images.unsplash.com/photo-1490645935967-10de6ba17061?w=900&auto=format&fit=crop&q=80',
                }}
                style={styles.cardImage}
                resizeMode="cover"
              />
              <View style={styles.imageOverlayGradient} />

              {/* Clean Visual Macro & Calorie Progress Graphic */}
              <View style={styles.macroGraphicBadge}>
                <Text style={styles.samplePreviewLabel}>Sample Daily Preview</Text>
                <View style={styles.macroTopRow}>
                  <View style={styles.macroCalorieLabelRow}>
                    <Ionicons name="flame" size={13} color="#F59E0B" />
                    <Text style={styles.macroCalorieText}>1,850 / 2,400 kcal</Text>
                  </View>
                  <Text style={styles.macroPercentageText}>77%</Text>
                </View>

                {/* Progress Bar Graphic */}
                <View style={styles.macroProgressBarContainer}>
                  <View style={[styles.macroProgressBarFill, { width: '77%' }]} />
                </View>

                {/* Macro Distribution Pills */}
                <View style={styles.macroPillsRow}>
                  <View style={styles.macroPillEmerald}>
                    <Text style={styles.macroPillLabel}>P</Text>
                    <Text style={styles.macroPillVal}>120g</Text>
                  </View>
                  <View style={styles.macroPillAmber}>
                    <Text style={styles.macroPillLabel}>C</Text>
                    <Text style={styles.macroPillVal}>230g</Text>
                  </View>
                  <View style={styles.macroPillBlue}>
                    <Text style={styles.macroPillLabel}>F</Text>
                    <Text style={styles.macroPillVal}>50g</Text>
                  </View>
                </View>
              </View>
            </View>

            <View style={styles.cardDetailsRow}>
              <View style={styles.cardInfo}>
                <Text style={styles.cardTitle}>Track Calories</Text>
                <Text style={styles.cardSubtitle}>Snap meals & track daily calories</Text>
              </View>

              <View style={styles.arrowButton}>
                <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
              </View>
            </View>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FCFDFC', // Warm Off-White brand canvas
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: '#FCFDFC',
  },
  brandContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandIconCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(29, 77, 62, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandName: {
    fontSize: 18,
    fontWeight: '800',
    color: '#2F7D16', // Forest Green brand text
    letterSpacing: -0.3,
  },
  authPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  loginPill: {
    paddingHorizontal: 12,
    minHeight: 48,
    justifyContent: 'center',
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7E2',
  },
  loginPillText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#2F7D16',
  },
  signupPill: {
    paddingHorizontal: 12,
    minHeight: 48,
    justifyContent: 'center',
    borderRadius: 24,
    backgroundColor: '#2F7D16',
  },
  signupPillText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 36,
  },
  showcaseSection: {
    marginBottom: 22,
  },
  showcaseTitle: {
    fontSize: 27,
    fontWeight: '800',
    color: '#111111',
    letterSpacing: -0.5,
    lineHeight: 33,
    marginBottom: 6,
  },
  showcaseSubtitle: {
    fontSize: 14,
    color: '#4B5563',
    lineHeight: 20,
  },
  cardsContainer: {
    gap: 16,
  },
  visualCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E5E7E2',
    shadowColor: '#24630F',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  imageContainer: {
    height: 184,
    position: 'relative',
    backgroundColor: '#F3F7EE',
  },
  cardImage: {
    width: '100%',
    height: '100%',
  },
  imageOverlayGradient: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.12)',
  },
  floatingTag: {
    position: 'absolute',
    top: 14,
    left: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(47, 125, 22, 0.92)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  floatingTagText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
  macroGraphicBadge: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    right: 12,
    backgroundColor: 'rgba(17, 24, 39, 0.88)',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  samplePreviewLabel: {
    fontSize: 9.5,
    fontWeight: '700',
    color: 'rgba(255, 255, 255, 0.68)',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  macroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  macroCalorieLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  macroCalorieText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  macroPercentageText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#08754F', // Emerald percent indicator
  },
  macroProgressBarContainer: {
    height: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 2,
    overflow: 'hidden',
    marginBottom: 8,
  },
  macroProgressBarFill: {
    height: '100%',
    backgroundColor: '#10B981',
    borderRadius: 2,
  },
  macroPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  macroPillEmerald: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  macroPillAmber: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  macroPillBlue: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  macroPillLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: '#08754F',
  },
  macroPillVal: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  cardDetailsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 18,
  },
  cardInfo: {
    flex: 1,
    marginRight: 12,
  },
  cardTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#111111',
    marginBottom: 4,
    letterSpacing: -0.2,
  },
  cardSubtitle: {
    fontSize: 13.5,
    fontWeight: '500',
    color: '#4B5563',
    lineHeight: 19,
  },
  arrowButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#2F7D16',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
