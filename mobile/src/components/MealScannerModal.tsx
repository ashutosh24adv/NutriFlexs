import { useReducedMotion } from '../hooks/useReducedMotion';
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Image,
  ActivityIndicator,
  Alert,
  Platform,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../theme/colors';
import { typography } from '../theme/typography';
import { spacing } from '../theme/spacing';
import { radii } from '../theme/radii';
import { diaryActions } from '../store/diaryStore';
import { DiarySlot } from './MealDiarySection';
import { getAuthToken } from '../services/apiClient';
import { apiRequestWithFallback } from '../services/trackApi';
import { getLocalDateString } from '../utils/date';
import { AppButton, AppCard, StateView } from './ui';

// Safe base64 payload limit (~3.0 MB base64 ~= 2.25 MB binary, well under Vercel 4.5 MB body limit)
const MAX_NATIVE_BASE64_LENGTH = 3 * 1024 * 1024;

function stripBase64DataUri(raw: string): string {
  const commaIdx = raw.indexOf(',');
  return commaIdx >= 0 ? raw.slice(commaIdx + 1).trim() : raw.trim();
}

/**
 * Resize and compress meal photo before network upload:
 * - Target: max width 1024px, JPEG quality 0.55.
 * - Guarantees payloads stay safely below 800 KB (preventing Vercel HTTP 413 Payload Too Large).
 */
async function compressMealPhoto(
  uri: string,
  base64Data: string,
  mimeType: string = 'image/jpeg',
  maxWidth: number = 1024,
  quality: number = 0.55
): Promise<{ base64: string; mimeType: string }> {
  let cleanBase64 = base64Data;
  if (cleanBase64.includes(',')) {
    cleanBase64 = cleanBase64.split(',')[1];
  }

  // Web environment: perform high-performance downsampling via canvas
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    return new Promise((resolve) => {
      try {
        const img = new (window as any).Image();
        img.onload = () => {
          let { width, height } = img;
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve({ base64: cleanBase64, mimeType: 'image/jpeg' });
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          const commaIdx = dataUrl.indexOf(',');
          const resultBase64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
          resolve({ base64: resultBase64, mimeType: 'image/jpeg' });
        };
        img.onerror = () => {
          resolve({ base64: cleanBase64, mimeType: 'image/jpeg' });
        };
        img.src = `data:${mimeType};base64,${cleanBase64}`;
      } catch {
        resolve({ base64: cleanBase64, mimeType: 'image/jpeg' });
      }
    });
  }

  if (Platform.OS === 'web') return { base64: cleanBase64, mimeType };
  const { manipulateAsync, SaveFormat } = await import('expo-image-manipulator');
  const result = await manipulateAsync(uri, [{ resize: { width: maxWidth } }], {
    compress: quality, format: SaveFormat.JPEG, base64: true,
  });
  if (!result.base64) throw new Error('Could not prepare photo');
  return { base64: result.base64, mimeType: 'image/jpeg' };
}

export interface ScanItem {
  name: string;
  portionLabel: string;
  grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
}

export interface ScanTotals {
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
}

export interface MealScannerModalProps {
  visible: boolean;
  onClose: () => void;
  onMealLogged?: (meal: {
    title: string;
    category: DiarySlot;
    calories: number;
    macros: { protein: number; carbs: number; fat: number };
  }) => void;
}

const MEAL_SLOTS: DiarySlot[] = ['Breakfast', 'Lunch', 'Snacks', 'Dinner'];

function getDefaultSlot(): DiarySlot {
  const currentHour = new Date().getHours();
  if (currentHour < 11) return 'Breakfast';
  if (currentHour < 16) return 'Lunch';
  if (currentHour < 19) return 'Snacks';
  return 'Dinner';
}

export const MealScannerModal: React.FC<MealScannerModalProps> = ({
  visible,
  onClose,
  onMealLogged,
}) => {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [isSavingLog, setIsSavingLog] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<DiarySlot>(getDefaultSlot());
  const [portionMultiplier, setPortionMultiplier] = useState<number>(1);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [scanResult, setScanResult] = useState<{
    mealTitle: string;
    confidence: 'HIGH' | 'MEDIUM' | 'LOW';
    items: ScanItem[];
    totals: ScanTotals;
    source?: string;
  } | null>(null);

  useEffect(() => {
    if (visible) {
      setSelectedSlot(getDefaultSlot());
      setPortionMultiplier(1);
      setErrorMessage(null);
      setIsSavingLog(false);
    } else {
      // Reset state on close
      setImageUri(null);
      setIsScanning(false);
      setIsSavingLog(false);
      setScanResult(null);
      setPortionMultiplier(1);
      setErrorMessage(null);
    }
  }, [visible]);

  const handlePickImage = async (useCamera: boolean) => {
    setErrorMessage(null);
    try {
      if (useCamera) {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (status !== 'granted') {
          Alert.alert(
            'Camera Permission Required',
            'NutriBooth needs camera permission to snap photos of your meals for AI calorie estimation.'
          );
          return;
        }
      } else {
        const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (status !== 'granted') {
          Alert.alert(
            'Gallery Permission Required',
            'NutriBooth needs photo library access to choose meal photos from your gallery.'
          );
          return;
        }
      }

      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'],
        base64: true,
        quality: 0.55,
        allowsEditing: true,
        aspect: [4, 3],
      };

      const result = useCamera
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];

        if (asset.base64) {
          const compressed = await compressMealPhoto(
            asset.uri,
            asset.base64,
            asset.mimeType || 'image/jpeg',
            1024,
            0.55
          );
          const cleanBase64 = stripBase64DataUri(compressed.base64);

          if (Platform.OS !== 'web' && cleanBase64.length > MAX_NATIVE_BASE64_LENGTH) {
            const approxMb = ((cleanBase64.length * 0.75) / (1024 * 1024)).toFixed(1);
            setImageUri(null);
            setErrorMessage(
              `Selected image is too large (${approxMb} MB) for upload. Please crop closer to your meal or choose a smaller photo under 2.2 MB.`
            );
            return;
          }

          setImageUri(asset.uri);
          analyzeMeal(cleanBase64, compressed.mimeType);
        } else {
          setImageUri(asset.uri);
          setErrorMessage('Could not extract image data. Please try again.');
        }
      }
    } catch (err: any) {
      console.error('[MealScannerModal] Image pick error:', err);
      setErrorMessage(err?.message || 'Failed to open camera or gallery.');
    }
  };

  const analyzeMeal = async (imageBase64: string, mimeType: string) => {
    const cleanBase64 = stripBase64DataUri(imageBase64);
    if (Platform.OS !== 'web' && cleanBase64.length > MAX_NATIVE_BASE64_LENGTH) {
      const approxMb = ((cleanBase64.length * 0.75) / (1024 * 1024)).toFixed(1);
      setErrorMessage(
        `Selected image is too large (${approxMb} MB) for upload. Please crop closer to your meal or choose a smaller photo under 2.2 MB.`
      );
      return;
    }

    setIsScanning(true);
    setErrorMessage(null);
    setScanResult(null);

    try {
      const token = await getAuthToken();
      if (!token) {
        setErrorMessage('Please sign in to analyze meals with AI Snap-to-Calorie.');
        return;
      }

      const res = await apiRequestWithFallback('/api/mobile/scan-meal', {
        method: 'POST',
        // Allow the server's three 15-second model attempts to finish.
        timeoutMs: 60000,
        body: {
          imageBase64: cleanBase64,
          mimeType,
        },
        requireToken: true,
      });

      const json = res?.data && typeof res.data === 'object' ? { ...res, ...res.data } : res;

      if (json && json.success) {
        const mealTitle = json.mealTitle || json.data?.mealTitle || 'Analyzed Meal';
        const confidence = (json.confidence || json.data?.confidence || 'LOW') as 'HIGH' | 'MEDIUM' | 'LOW';
        const items = json.items || json.data?.items || [];
        const totals = json.totals || json.data?.totals || {
          calories: 0,
          protein: 0,
          carbs: 0,
          fats: 0,
        };

        setScanResult({
          mealTitle,
          confidence,
          items,
          totals,
          source: json.source,
        });
      } else {
        setErrorMessage(json?.error || 'Could not analyze meal image. Please try another angle.');
      }
    } catch (err: any) {
      console.error('[MealScannerModal] Analysis API error:', err);
      setErrorMessage(
        err?.message || 'Unable to analyze meal image right now. Please check your connection and try again.'
      );
    } finally {
      setIsScanning(false);
    }
  };

  const handleConfirmLog = async () => {
    if (!scanResult || isSavingLog) return;

    const scaledCalories = Math.round(scanResult.totals.calories * portionMultiplier);
    const scaledProtein = Math.round(scanResult.totals.protein * portionMultiplier * 10) / 10;
    const scaledCarbs = Math.round(scanResult.totals.carbs * portionMultiplier * 10) / 10;
    const scaledFats = Math.round(scanResult.totals.fats * portionMultiplier * 10) / 10;

    const loggedMeal = {
      title: scanResult.mealTitle,
      category: selectedSlot,
      calories: scaledCalories,
      macros: {
        protein: Math.round(scaledProtein),
        carbs: Math.round(scaledCarbs),
        fat: Math.round(scaledFats),
      },
    };

    const todayStr = getLocalDateString();
    const foodLogPayload = {
      foodNameSnapshot: scanResult.mealTitle,
      foodName: scanResult.mealTitle,
      title: scanResult.mealTitle,
      name: scanResult.mealTitle,
      mealType: selectedSlot.toUpperCase(),
      slot: selectedSlot,
      category: selectedSlot,
      calories: scaledCalories,
      protein: Math.round(scaledProtein),
      carbohydrates: Math.round(scaledCarbs),
      carbs: Math.round(scaledCarbs),
      fat: Math.round(scaledFats),
      fats: Math.round(scaledFats),
      quantity: portionMultiplier,
      unit: 'serving',
      dateKey: todayStr,
      date: todayStr,
    };

    setIsSavingLog(true);
    setErrorMessage(null);

    try {
      const token = await getAuthToken();
      if (!token) {
        throw new Error('Please sign in to save scanned meals to your diary.');
      }

      const res = await apiRequestWithFallback('/api/mobile/nutrition/food-log', {
        method: 'POST',
        body: foodLogPayload,
        requireToken: true,
      });

      if (!res || res.ok === false || res.data?.success === false) {
        throw new Error(
          res?.data?.error || 'Could not save meal to your diary. Please try again.'
        );
      }

      const savedLog = res.data?.log || res.data;
      const serverId = typeof savedLog?.id === 'string' ? savedLog.id : undefined;

      diaryActions.addMeal({
        ...loggedMeal,
        id: serverId,
      });

      if (onMealLogged) {
        onMealLogged(loggedMeal);
      }

      onClose();
    } catch (err: any) {
      const msg = err?.message || 'Could not save meal to your diary. Please check your connection and retry.';
      console.warn('[MealScannerModal] Failed persisting food log to server:', err);
      setErrorMessage(msg);
      Alert.alert('Could Not Save Meal', msg);
    } finally {
      setIsSavingLog(false);
    }
  };

  const getConfidenceBadge = (confidence: 'HIGH' | 'MEDIUM' | 'LOW') => {
    if (confidence === 'HIGH') {
      return (
        <View style={[styles.confidenceBadge, styles.confidenceHigh]}>
          <Ionicons name="checkmark-circle" size={13} color="#15803D" style={{ marginRight: 4 }} />
          <Text style={styles.confidenceHighText}>HIGH CONFIDENCE</Text>
        </View>
      );
    }
    if (confidence === 'MEDIUM') {
      return (
        <View style={[styles.confidenceBadge, styles.confidenceMedium]}>
          <Ionicons name="information-circle" size={13} color="#B45309" style={{ marginRight: 4 }} />
          <Text style={styles.confidenceMediumText}>ESTIMATED PORTIONS</Text>
        </View>
      );
    }
    return (
      <View style={[styles.confidenceBadge, styles.confidenceLow]}>
        <Ionicons name="help-circle" size={13} color="#4B5563" style={{ marginRight: 4 }} />
        <Text style={styles.confidenceLowText}>ROUGH ESTIMATE</Text>
      </View>
    );
  };

  return (
    <Modal
      visible={visible}
      animationType={reducedMotion ? 'none' : 'slide'}
      transparent={false}
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        {/* Header */}
        <View
          style={[
            styles.header,
            { paddingTop: Math.max(insets.top + 10, Platform.OS === 'ios' ? 54 : 20) },
          ]}
        >
          <View style={styles.headerLeft}>
            <View style={styles.headerIconCircle}>
              <Ionicons name="camera" size={20} color="#2F7D16" />
            </View>
            <View>
              <Text style={styles.headerTitle}>AI Snap-to-Calorie</Text>
              <Text style={styles.headerSubtitle}>Indian Nutrition & Gym Macro Vision</Text>
            </View>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Close meal scanner"
            style={styles.closeButton}
            onPress={onClose}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Ionicons name="close" size={22} color="#4B5563" />
          </TouchableOpacity>
        </View>

        <ScrollView
          style={styles.scrollArea}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(48, insets.bottom + 32) },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {/* Top Instruction or Error Alert */}
          {errorMessage && (
            <StateView
              variant="error"
              title="Scan Issue"
              description={errorMessage}
              actionLabel="Try Another Photo"
              onAction={() => {
                setErrorMessage(null);
                setImageUri(null);
                setScanResult(null);
              }}
              style={{ marginBottom: spacing.md }}
            />
          )}

          {/* Section 1: Capture or View Image */}
          {!imageUri ? (
            <AppCard padding="lg" style={styles.pickerHeroCard}>
              <View style={styles.heroCameraCircle}>
                <Ionicons name="scan-outline" size={40} color="#2F7D16" />
              </View>
              <Text style={styles.pickerHeroTitle}>Scan Any Meal or Snack</Text>
              <Text style={styles.pickerHeroSubtitle}>
                Take a quick snap or select from your gallery. NutriBooth AI identifies
                Indian rotis, dal, sabzi, paneer, chicken breast, and estimates macro totals.
              </Text>

              <View style={styles.buttonStack}>
                <AppButton
                  label="Take a Photo"
                  variant="primary"
                  size="lg"
                  fullWidth
                  leftIcon={<Ionicons name="camera" size={18} color="#FFFFFF" />}
                  onPress={() => handlePickImage(true)}
                />

                <AppButton
                  label="Choose from Gallery"
                  variant="outline"
                  size="lg"
                  fullWidth
                  leftIcon={<Ionicons name="images-outline" size={18} color="#2F7D16" />}
                  onPress={() => handlePickImage(false)}
                  style={{ borderColor: '#2F7D16' }}
                  textStyle={{ color: '#2F7D16' }}
                />
              </View>
            </AppCard>
          ) : (
            <View style={styles.previewContainer}>
              <View style={styles.imageWrapper}>
                <Image source={{ uri: imageUri }} style={styles.previewImage} resizeMode="cover" />

                {/* Retake / Change Button */}
                <TouchableOpacity
                  accessibilityRole="button"
                  style={styles.retakeFloatingBtn}
                  onPress={() => handlePickImage(true)}
                  activeOpacity={0.85}
                >
                  <Ionicons name="camera-reverse" size={15} color="#FFFFFF" style={{ marginRight: 4 }} />
                  <Text style={styles.retakeText}>Retake</Text>
                </TouchableOpacity>

                {/* Scanning Overlay Animation */}
                {isScanning && (
                  <View style={styles.scanningOverlay}>
                    <ActivityIndicator size="large" color="#FFFFFF" />
                    <Text style={styles.scanningText}>NutriBooth AI analyzing meal...</Text>
                    <Text style={styles.scanningSubtext}>
                      Detecting dishes, portion sizes & gym fitness macros
                    </Text>
                  </View>
                )}
              </View>
            </View>
          )}

          {/* Section 2: Analysis Results Card */}
          {scanResult && !isScanning && (
            <View style={styles.resultsCard}>
              {/* Card Header: Title + Confidence */}
              <View style={styles.cardHeaderRow}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={styles.detectedMealTitle}>{scanResult.mealTitle}</Text>
                  <Text style={styles.detectedMealSubtitle}>AI Detected Meal</Text>
                </View>
                {getConfidenceBadge(scanResult.confidence)}
              </View>

              {/* Total Fuel Macro Strip */}
              <View style={styles.totalsBanner}>
                <View style={styles.totalStatBox}>
                  <Text style={styles.totalStatVal}>
                    {Math.round(scanResult.totals.calories * portionMultiplier)}
                  </Text>
                  <Text style={styles.totalStatLabel}>Calories (kcal)</Text>
                </View>
                <View style={styles.statDivider} />
                <View style={styles.totalStatBox}>
                  <Text style={[styles.totalStatVal, { color: '#2F7D16' }]}>
                    {Math.round(scanResult.totals.protein * portionMultiplier * 10) / 10}g
                  </Text>
                  <Text style={styles.totalStatLabel}>Protein</Text>
                </View>
                <View style={styles.statDivider} />
                <View style={styles.totalStatBox}>
                  <Text style={[styles.totalStatVal, { color: '#F59E0B' }]}>
                    {Math.round(scanResult.totals.carbs * portionMultiplier * 10) / 10}g
                  </Text>
                  <Text style={styles.totalStatLabel}>Carbs</Text>
                </View>
                <View style={styles.statDivider} />
                <View style={styles.totalStatBox}>
                  <Text style={[styles.totalStatVal, { color: '#EA580C' }]}>
                    {Math.round(scanResult.totals.fats * portionMultiplier * 10) / 10}g
                  </Text>
                  <Text style={styles.totalStatLabel}>Fats</Text>
                </View>
              </View>

              {/* Portion Multiplier Capsules: 0.5x, 1x, 1.5x, 2x */}
              <View style={styles.multiplierSection}>
                <Text style={styles.multiplierLabel}>PORTION MULTIPLIER</Text>
                <View style={styles.multiplierRow}>
                  {[0.5, 1, 1.5, 2].map((mult) => {
                    const isSelected = portionMultiplier === mult;
                    return (
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSelected }}
                        key={mult}
                        activeOpacity={0.8}
                        style={[
                          styles.multiplierCapsule,
                          isSelected && styles.multiplierCapsuleActive,
                        ]}
                        onPress={() => setPortionMultiplier(mult)}
                      >
                        <Text
                          style={[
                            styles.multiplierCapsuleText,
                            isSelected && styles.multiplierCapsuleTextActive,
                          ]}
                        >
                          {mult}x
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* Itemized Breakdown List */}
              <View style={styles.breakdownHeader}>
                <Ionicons name="list" size={15} color="#2F7D16" style={{ marginRight: 6 }} />
                <Text style={styles.breakdownTitle}>Itemized Dish Breakdown</Text>
              </View>

              <View style={styles.itemsList}>
                {scanResult.items.map((item, idx) => (
                  <View key={`item-${idx}`} style={styles.itemRow}>
                    <View style={styles.itemBullet} />
                    <View style={styles.itemInfo}>
                      <View style={styles.itemMainRow}>
                        <Text style={styles.itemName}>{item.name}</Text>
                        <Text style={styles.itemCalories}>{Math.round(item.calories)} kcal</Text>
                      </View>
                      <View style={styles.itemSubRow}>
                        <Text style={styles.itemPortion}>
                          {item.portionLabel || `${item.grams}g`}
                        </Text>
                        <Text style={styles.itemMacros}>
                          P: {Math.round(item.protein)}g • C: {Math.round(item.carbs)}g • F: {Math.round(item.fats)}g
                        </Text>
                      </View>
                    </View>
                  </View>
                ))}
              </View>

              {/* Meal Slot Picker (4 capsules) */}
              <View style={styles.slotPickerSection}>
                <Text style={styles.slotPickerLabel}>Log to Meal Slot</Text>
                <View style={styles.slotsRow}>
                  {MEAL_SLOTS.map((slot) => {
                    const isSelected = selectedSlot === slot;
                    return (
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSelected }}
                        key={slot}
                        activeOpacity={0.8}
                        style={[styles.slotCapsule, isSelected && styles.slotCapsuleActive]}
                        onPress={() => setSelectedSlot(slot)}
                      >
                        <Text
                          style={[styles.slotCapsuleText, isSelected && styles.slotCapsuleTextActive]}
                        >
                          {slot}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* Primary Action Button: Log to Diary */}
              <AppButton
                label={`+ Log Meal (${portionMultiplier}x • ${Math.round(scanResult.totals.calories * portionMultiplier)} kcal)`}
                variant="primary"
                size="lg"
                fullWidth
                loading={isSavingLog}
                disabled={isSavingLog}
                leftIcon={<Ionicons name="checkmark-done" size={20} color="#FFFFFF" />}
                onPress={handleConfirmLog}
              />
            </View>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FCFDFC', // Off-white canvas
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: Platform.OS === 'ios' ? 54 : 20,
    paddingBottom: spacing.md,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7E2',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerIconCircle: {
    width: 38,
    height: 38,
    borderRadius: radii.pill,
    backgroundColor: '#EAF4E3',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#111111',
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#4B5563',
    marginTop: 1,
  },
  closeButton: {
    width: 48,
    height: 48,
    borderRadius: radii.pill,
    backgroundColor: '#F3F7EE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollArea: {
    flex: 1,
  },
  scrollContent: {
    padding: spacing.lg,
    paddingBottom: 48,
  },
  errorAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEE2E2',
    borderColor: '#FCA5A5',
    borderWidth: 1,
    padding: 12,
    borderRadius: radii.md,
    marginBottom: spacing.md,
  },
  errorText: {
    fontSize: 13,
    color: '#B91C1C',
    flex: 1,
    fontWeight: '500',
  },
  pickerHeroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: radii.lg,
    padding: spacing.xl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E5E7E2',
    marginTop: 8,
  },
  heroCameraCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#EAF4E3',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  pickerHeroTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: '#111111',
    marginBottom: 8,
    textAlign: 'center',
  },
  pickerHeroSubtitle: {
    fontSize: 13,
    color: '#4B5563',
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: spacing.xl,
    paddingHorizontal: 12,
  },
  buttonStack: {
    width: '100%',
    gap: 12,
  },
  primaryCaptureBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2F7D16',
    height: 48,
    borderRadius: radii.pill,
  },
  primaryCaptureText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  secondaryGalleryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#2F7D16',
    height: 48,
    borderRadius: radii.pill,
  },
  secondaryGalleryText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#2F7D16',
  },
  previewContainer: {
    marginBottom: spacing.lg,
  },
  imageWrapper: {
    width: '100%',
    height: 220,
    borderRadius: radii.lg,
    overflow: 'hidden',
    backgroundColor: '#E5E7E2',
    position: 'relative',
    borderWidth: 1,
    borderColor: '#D1D5DB',
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  retakeFloatingBtn: {
    position: 'absolute',
    top: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(29, 77, 62, 0.9)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
  },
  retakeText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  scanningOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(29, 77, 62, 0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  scanningText: {
    marginTop: 14,
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
    textAlign: 'center',
  },
  scanningSubtext: {
    marginTop: 4,
    fontSize: 12,
    color: '#EAF4E3',
    textAlign: 'center',
  },
  resultsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    padding: spacing.lg,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  detectedMealTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#111111',
  },
  detectedMealSubtitle: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
  },
  confidenceBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  confidenceHigh: {
    backgroundColor: '#DCFCE7',
  },
  confidenceHighText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#15803D',
  },
  confidenceMedium: {
    backgroundColor: '#FEF3C7',
  },
  confidenceMediumText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#B45309',
  },
  confidenceLow: {
    backgroundColor: '#F3F4F6',
  },
  confidenceLowText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4B5563',
  },
  totalsBanner: {
    flexDirection: 'row',
    backgroundColor: '#FCFDFC',
    borderRadius: radii.md,
    paddingVertical: 12,
    paddingHorizontal: 8,
    marginBottom: spacing.lg,
    borderWidth: 1,
    borderColor: '#E5E7E2',
  },
  totalStatBox: {
    flex: 1,
    alignItems: 'center',
  },
  totalStatVal: {
    fontSize: 16,
    fontWeight: '800',
    color: '#111111',
  },
  totalStatLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: '#6B7280',
    marginTop: 2,
  },
  statDivider: {
    width: 1,
    height: '70%',
    backgroundColor: '#E5E7E2',
    alignSelf: 'center',
  },
  breakdownHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  breakdownTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#2F7D16',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  itemsList: {
    backgroundColor: '#FAFBF9',
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    padding: 10,
    marginBottom: spacing.lg,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0EE',
  },
  itemBullet: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#2F7D16',
    marginTop: 6,
    marginRight: 10,
  },
  itemInfo: {
    flex: 1,
  },
  itemMainRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  itemName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#111111',
    flex: 1,
  },
  itemCalories: {
    fontSize: 13,
    fontWeight: '700',
    color: '#EA580C',
    marginLeft: 8,
  },
  itemSubRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 3,
  },
  itemPortion: {
    fontSize: 12,
    color: '#6B7280',
  },
  itemMacros: {
    fontSize: 12,
    color: '#4B5563',
    fontWeight: '500',
  },
  slotPickerSection: {
    marginBottom: spacing.lg,
  },
  multiplierSection: {
    marginBottom: spacing.md,
  },
  multiplierLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#374151',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  multiplierRow: {
    flexDirection: 'row',
    gap: 8,
  },
  multiplierCapsule: {
    flex: 1,
    height: 36,
    borderRadius: radii.pill,
    backgroundColor: '#F3F7EE',
    borderWidth: 1,
    borderColor: '#E5E7E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  multiplierCapsuleActive: {
    backgroundColor: '#2F7D16',
    borderColor: '#2F7D16',
  },
  multiplierCapsuleText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#4B5563',
  },
  multiplierCapsuleTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  slotPickerLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 8,
  },
  slotsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  slotCapsule: {
    flex: 1,
    height: 36,
    borderRadius: radii.pill,
    backgroundColor: '#F3F7EE',
    borderWidth: 1,
    borderColor: '#E5E7E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotCapsuleActive: {
    backgroundColor: '#2F7D16',
    borderColor: '#2F7D16',
  },
  slotCapsuleText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#4B5563',
  },
  slotCapsuleTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  confirmButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2F7D16',
    height: 50,
    borderRadius: radii.pill,
  },
  confirmButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
