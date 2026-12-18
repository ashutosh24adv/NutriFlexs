import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Switch,
  StyleSheet,
  Platform,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  MapPin,
  Clock,
  Sparkles,
  ShieldCheck,
  CheckCircle,
  Tag,
  ChevronRight,
  Wallet,
} from 'lucide-react-native';
import Svg, { Polygon } from 'react-native-svg';
import RazorpayCheckout from 'react-native-razorpay';
import { useCartStore, type CartItem } from '../src/store/cartStore';
import { useAuthStore } from '../src/store/useAuthStore';
import { diaryActions } from '../src/store/diaryStore';
import { getAuthToken } from '../src/services/apiClient';
import { sendLocalOrderNotification } from '../src/services/notifications';
import {
  validateCoupon,
  checkoutWithWallet,
} from '../src/services/walletService';
import {
  API_BASE_URL,
  getCandidateApiUrls,
  showDiagnosticAlert,
} from '../src/config/api';
import { getLocalDateString } from '../src/utils/date';
import { KioskPickerModal } from '../src/components/KioskPickerModal';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(val?: string | null): val is string {
  return typeof val === 'string' && UUID_REGEX.test(val.trim());
}

function inferMealType(): 'BREAKFAST' | 'LUNCH' | 'SNACKS' | 'DINNER' {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 11) return 'BREAKFAST';
  if (hour >= 11 && hour < 16) return 'LUNCH';
  if (hour >= 16 && hour < 19) return 'SNACKS';
  return 'DINNER';
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

async function autoLogOrderedItems(
  items: CartItem[],
  token: string | null
): Promise<boolean> {
  if (!token || items.length === 0) return false;
  const cleanToken = token.startsWith('Bearer ') ? token.slice(7).trim() : token.trim();
  if (!cleanToken) return false;

  const urls = getCandidateApiUrls('/api/mobile/nutrition/food-log');
  const dateKey = getLocalDateString();
  const mealType = inferMealType();
  const categoryMap: Record<'BREAKFAST' | 'LUNCH' | 'SNACKS' | 'DINNER', 'Breakfast' | 'Lunch' | 'Snacks' | 'Dinner'> = {
    BREAKFAST: 'Breakfast',
    LUNCH: 'Lunch',
    SNACKS: 'Snacks',
    DINNER: 'Dinner',
  };
  let anySynced = false;

  for (const item of items) {
    const payload = {
      foodName: item.name,
      ...(isUuid(item.id) ? { productId: item.id } : {}),
      quantity: item.quantity,
      unit: 'serving',
      mealType,
      calories: Math.round((item.calories || 0) * item.quantity),
      protein: Math.round((item.proteinGrams || 0) * item.quantity * 10) / 10,
      carbohydrates: Math.round((item.carbsGrams || 0) * item.quantity * 10) / 10,
      fat: Math.round((item.fatsGrams || 0) * item.quantity * 10) / 10,
      dateKey,
    };

    for (const url of urls) {
      if (!url) continue;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: `Bearer ${cleanToken}`,
          },
          signal: controller.signal,
          body: JSON.stringify(payload),
        });
        clearTimeout(timer);
        if (res.ok) {
          anySynced = true;
          const resData = await res.json().catch(() => null);
          const log = resData?.log;
          diaryActions.addMeal({
            title: log?.title || log?.foodName || item.name,
            category: categoryMap[mealType],
            calories: Math.round(log?.calories ?? payload.calories),
            macros: {
              protein: Math.round((log?.protein ?? payload.protein) * 10) / 10,
              carbs: Math.round((log?.carbs ?? payload.carbohydrates) * 10) / 10,
              fat: Math.round((log?.fat ?? payload.fat) * 10) / 10,
            },
            autoLoggedFromOrder: true,
            dateStr: dateKey,
          });
          break;
        }
        if (res.status >= 400 && res.status < 500) {
          break;
        }
      } catch {
        // Try next candidate URL
      }
    }
  }

  return anySynced;
}

export default function CartScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, isAuthenticated, passBalance, updateProfile } = useAuthStore();
  const isAuthed = Boolean(isAuthenticated && user && !user.isGuest);
  const walletBalance = isAuthed ? (passBalance || 0) : 0;

  const {
    itemsList,
    totalCount,
    itemTotal,
    totalProtein,
    totalCalories,
    autoLogToDiary,
    couponCode,
    couponDiscount,
    useWallet,
    outletId,
    kioskName,
    kioskLocation,
    increment,
    decrement,
    clearCart,
    setAutoLogToDiary,
    setCoupon,
    removeCoupon,
    setUseWallet,
    setSelectedOutlet,
    setLastSyncedOrderId,
    placeOrder,
  } = useCartStore();

  const activeKioskName = kioskName || kioskLocation || 'Express Kiosk';
  const appliedCoupon = couponCode ? couponCode : null;

  // Kiosk picker modal state
  const [kioskModalVisible, setKioskModalVisible] = useState(false);

  // Coupon Input UI State (applied coupon & discount live in cartStore)
  const [couponInput, setCouponInput] = useState('');
  const [isValidatingCoupon, setIsValidatingCoupon] = useState(false);
  const [couponMessage, setCouponMessage] = useState<{ text: string; isError?: boolean } | null>(null);

  // Payment State
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [processingStatus, setProcessingStatus] = useState<string>('');
  const [pendingOrderData, setPendingOrderData] = useState<{
    orderId: string;
    razorpayOrderId: string;
    amount: number;
  } | null>(null);

  // Detect whether native Razorpay module is linked or running in standard Expo Go
  const isNativeRazorpayAvailable =
    typeof RazorpayCheckout !== 'undefined' &&
    typeof (RazorpayCheckout as any)?.open === 'function';

  // Bill Calculations aligned strictly with backend: subtotal - discount
  const subtotal = roundMoney(itemTotal);
  const discount = Math.min(subtotal, Math.max(0, roundMoney(couponDiscount)));
  const netAmount = Math.max(0, roundMoney(subtotal - discount));
  const totalBill = netAmount;

  // Wallet deduction: can cover up to 100% of netAmount
  const walletUsed =
    useWallet && walletBalance > 0
      ? roundMoney(Math.min(walletBalance, netAmount))
      : 0;
  const finalPayable = Math.max(0, roundMoney(netAmount - walletUsed));

  /**
   * Applies coupon via POST /api/mobile/coupons/validate
   */
  const handleApplyCoupon = async () => {
    const codeToTest = couponInput.trim().toUpperCase();
    if (!codeToTest) {
      setCouponMessage({ text: 'Please enter a coupon code', isError: true });
      return;
    }

    setIsValidatingCoupon(true);
    setCouponMessage(null);

    try {
      const res = await validateCoupon(codeToTest, itemTotal);
      if (res.valid) {
        setCoupon(res.code, res.discount);
        setCouponMessage({
          text: res.message || `Coupon ${res.code} applied! Saved ₹${res.discount}`,
          isError: false,
        });
        setCouponInput('');
      } else {
        setCouponMessage({
          text: res.error || res.message || 'Invalid coupon code. Try WELCOME10 or FIT50',
          isError: true,
        });
      }
    } catch (err: any) {
      setCouponMessage({
        text: err?.message || 'Could not validate coupon. Try WELCOME10 or FIT50',
        isError: true,
      });
    } finally {
      setIsValidatingCoupon(false);
    }
  };

  const handleRemoveCoupon = () => {
    removeCoupon();
    setCouponInput('');
    setCouponMessage(null);
  };

  /**
   * Completes post-payment verification and diary logging
   */
  const handlePaymentVerificationSuccess = async (
    paymentResult: {
      razorpay_payment_id?: string;
      razorpay_order_id?: string;
      razorpay_signature?: string;
      [key: string]: any;
    },
    orderId: string,
    orderedItemsSnapshot: CartItem[]
  ) => {
    setProcessingStatus('Verifying payment with bank...');
    const token = await getAuthToken();

    const rzpOrderId =
      paymentResult.razorpay_order_id ||
      (paymentResult as any).razorpayOrderId ||
      pendingOrderData?.razorpayOrderId ||
      '';
    const rzpPaymentId =
      paymentResult.razorpay_payment_id ||
      (paymentResult as any).razorpayPaymentId ||
      '';
    const rzpSignature =
      paymentResult.razorpay_signature ||
      (paymentResult as any).razorpaySignature ||
      '';

    if (!rzpOrderId || !rzpPaymentId || !rzpSignature) {
      setIsProcessingPayment(false);
      setProcessingStatus('');
      Alert.alert(
        'Payment Verification Failed',
        'Incomplete Razorpay verification credentials received. Your order has not been confirmed.'
      );
      return;
    }

    try {
      const verifyUrls = getCandidateApiUrls('/api/mobile/orders/verify');
      let verifyRes: Response | null = null;
      let verifyData: any = {};

      for (const url of verifyUrls) {
        if (!url) continue;
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 10000);
          const res = await fetch(url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            signal: controller.signal,
            body: JSON.stringify({
              orderId,
              razorpayOrderId: rzpOrderId,
              razorpayPaymentId: rzpPaymentId,
              razorpaySignature: rzpSignature,
            }),
          });
          clearTimeout(timer);
          verifyRes = res;
          verifyData = await res.json().catch(() => ({}));
          break;
        } catch {
          // Try next candidate URL
        }
      }

      if (!verifyRes || !verifyRes.ok || !verifyData?.success) {
        setIsProcessingPayment(false);
        setProcessingStatus('');
        Alert.alert(
          'Payment Verification Failed',
          verifyData?.error || 'Could not verify payment with the server.'
        );
        return;
      }

      if (typeof verifyData?.passBalance === 'number') {
        updateProfile({ passBalance: verifyData.passBalance });
      } else if (walletUsed > 0) {
        const remaining = Math.max(0, walletBalance - walletUsed);
        updateProfile({ passBalance: remaining });
      }

      // Auto-log to health diary via Bearer-authenticated mobile food-log API
      let diarySynced = false;
      if (autoLogToDiary) {
        setProcessingStatus('Logging meal to Health Diary...');
        try {
          diarySynced = await autoLogOrderedItems(orderedItemsSnapshot, token);
        } catch (diaryErr) {
          console.warn('Auto-log to health diary warning:', diaryErr);
        }
      }

      if (diarySynced) {
        setLastSyncedOrderId(orderId);
      }
      placeOrder(orderId);
      setIsProcessingPayment(false);
      setProcessingStatus('');

      sendLocalOrderNotification(
        'Order Confirmed! 🥗',
        `Order Confirmed! Preparing your meal at ${activeKioskName}`,
        { orderId, kioskLocation: activeKioskName }
      ).catch((notifErr) => console.warn('[Cart] Order notification warning:', notifErr));

      router.replace(`/orders/${orderId}${diarySynced ? '?synced=1' : ''}`);
    } catch (err: any) {
      console.error('Payment verification error:', err);
      setIsProcessingPayment(false);
      setProcessingStatus('');
      Alert.alert(
        'Verification Error',
        err?.message || 'Network error while verifying payment. Please check your orders page.'
      );
    }
  };

  /**
   * Main checkout entry point:
   * - Requires authenticated non-guest user
   * - Case A (finalPayable === 0): 100% Wallet checkout via POST /api/mobile/orders/wallet-checkout
   * - Case B (finalPayable > 0): Online / Partial payment via Razorpay
   */
  const handleInitiateCheckout = async () => {
    if (itemsList.length === 0) return;

    if (!isAuthed) {
      Alert.alert(
        'Sign In Required',
        'Please sign in or create an account to complete your order.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Sign In',
            style: 'default',
            onPress: () => router.push('/auth/login?redirect=cart'),
          },
        ]
      );
      return;
    }

    const orderedItemsSnapshot = [...itemsList];
    const selectedOutletId = isUuid(outletId) ? outletId : undefined;
    setIsProcessingPayment(true);

    // CASE A: 100% Covered by Wallet (finalPayable === 0)
    if (finalPayable === 0 && (walletUsed > 0 || totalBill === 0)) {
      setProcessingStatus('Processing 100% Wallet Payment...');
      try {
        const walletPayload: any = {
          items: orderedItemsSnapshot.map((item) => ({
            id: item.id,
            productId: item.id,
            name: item.name,
            price: item.price,
            quantity: item.quantity,
            proteinGrams: item.proteinGrams,
            calories: item.calories,
            imageUrl: item.imageUrl,
          })),
          outletId: selectedOutletId,
          kioskLocation: activeKioskName,
          totalAmount: totalBill,
          discount,
          couponCode: appliedCoupon || undefined,
          user: user
            ? { name: user.name, email: user.email, phone: user.phone || '' }
            : undefined,
        };

        const walletResult = await checkoutWithWallet(walletPayload);

        if (walletResult.success) {
          const remaining =
            typeof walletResult.passBalance === 'number'
              ? walletResult.passBalance
              : Math.max(0, walletBalance - walletUsed);
          updateProfile({ passBalance: remaining });

          const orderId =
            walletResult.orderId ||
            walletResult.order?.id ||
            `NF-${Math.floor(1000 + Math.random() * 9000)}`;

          // Auto-log to health diary via Bearer-authenticated mobile food-log API
          let diarySynced = false;
          if (autoLogToDiary) {
            setProcessingStatus('Logging meal to Health Diary...');
            const token = await getAuthToken();
            diarySynced = await autoLogOrderedItems(orderedItemsSnapshot, token).catch(() => false);
          }

          if (diarySynced) {
            setLastSyncedOrderId(orderId);
          }
          placeOrder(orderId);
          setIsProcessingPayment(false);
          setProcessingStatus('');

          sendLocalOrderNotification(
            'Order Confirmed! 🥗',
            `Order Confirmed! Preparing your meal at ${activeKioskName}`,
            { orderId, kioskLocation: activeKioskName }
          ).catch((notifErr) => console.warn('[Cart] Order notification warning:', notifErr));

          router.replace(`/orders/${orderId}${diarySynced ? '?synced=1' : ''}`);
          return;
        } else {
          throw new Error(walletResult.error || 'Wallet payment was not accepted');
        }
      } catch (walletErr: any) {
        setIsProcessingPayment(false);
        setProcessingStatus('');
        Alert.alert(
          'Wallet Checkout Failed',
          walletErr?.message || 'Wallet checkout could not be completed. You can pay with Razorpay or retry.'
        );
        return;
      }
    }

    // CASE B: Pay via Razorpay (check native module BEFORE creating DB order / burning coupon)
    if (!isNativeRazorpayAvailable) {
      setIsProcessingPayment(false);
      setProcessingStatus('');
      Alert.alert(
        'Razorpay Unavailable',
        'Native Razorpay checkout is not available in Expo Go. Please use an Expo Development Build or native device to complete payment.'
      );
      return;
    }

    setProcessingStatus('Creating your order...');

    const candidateUrls = getCandidateApiUrls('/api/mobile/orders');
    const totalAmountInPaise = Math.round(finalPayable * 100);
    const token = await getAuthToken();

    let res: Response | null = null;
    let lastError: any = null;

    for (const targetUrl of candidateUrls) {
      if (!targetUrl) continue;
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 12000);

        const response = await fetch(targetUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          signal: controller.signal,
          body: JSON.stringify({
            items: orderedItemsSnapshot.map((item) => ({
              id: item.id,
              productId: item.id,
              name: item.name,
              price: item.price,
              quantity: item.quantity,
              proteinGrams: item.proteinGrams,
              calories: item.calories,
              imageUrl: item.imageUrl,
            })),
            outletId: selectedOutletId,
            kioskLocation: activeKioskName,
            totalAmount: finalPayable,
            discount,
            couponCode: appliedCoupon || undefined,
            walletAmountUsed: walletUsed,
            user: user
              ? { name: user.name, email: user.email, phone: user.phone || '' }
              : undefined,
          }),
        });

        clearTimeout(timeoutId);
        res = response;
        break;
      } catch (fetchErr: any) {
        lastError = fetchErr;
        console.warn(`[CartCheckout] Failed connecting to ${targetUrl}:`, fetchErr?.message || fetchErr);
      }
    }

    if (!res) {
      setIsProcessingPayment(false);
      setProcessingStatus('');
      showDiagnosticAlert(lastError, API_BASE_URL, () => {
        handleInitiateCheckout();
      });
      return;
    }

    let data: any = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }

    if (!res.ok || !data?.razorpayOrderId) {
      setIsProcessingPayment(false);
      setProcessingStatus('');
      const errorMessage =
        data?.error ||
        data?.message ||
        `HTTP ${res.status}: Failed to create order or generate Razorpay order ID.`;
      Alert.alert('Order Creation Failed', errorMessage);
      return;
    }

    const razorpayOrderId = String(data.razorpayOrderId).trim();
    if (!razorpayOrderId.startsWith('order_')) {
      setIsProcessingPayment(false);
      setProcessingStatus('');
      Alert.alert(
        'Order Creation Failed',
        `Invalid Razorpay order ID (${razorpayOrderId}). Expected identifier to start with 'order_'.`
      );
      return;
    }

    const orderId = data.orderId || data.order?.id || `NF-${Math.floor(1000 + Math.random() * 9000)}`;
    const amountInPaise = Math.round(data.amountInPaise || (data.amount > 1000 ? data.amount : totalAmountInPaise));

    const orderPayload = {
      orderId,
      razorpayOrderId,
      amount: amountInPaise,
    };
    setPendingOrderData(orderPayload);

    const rzpKey = data.keyId || data.key || process.env.EXPO_PUBLIC_RAZORPAY_KEY_ID;
    if (!rzpKey) {
      setIsProcessingPayment(false);
      setProcessingStatus('');
      Alert.alert('Configuration Error', 'Razorpay checkout key is not configured.');
      return;
    }

    // Real Native Razorpay Checkout
    setProcessingStatus('Launching 100% Secure Payment...');
    const options = {
      key: rzpKey,
      order_id: razorpayOrderId,
      amount: amountInPaise,
      currency: 'INR',
      name: 'NutriFlexs',
      description: 'NutriFlexs Fresh Meal Order',
      image: 'https://nutri-flexs.vercel.app/logo.png',
      prefill: {
        email: user?.email || '',
        contact: user?.phone || '',
        name: user?.name || '',
      },
      theme: { color: '#2F7D16' },
      retry: { enabled: true, max_count: 2 },
    };

    try {
      const paymentResult = await RazorpayCheckout.open(options);
      await handlePaymentVerificationSuccess(paymentResult, orderId, orderedItemsSnapshot);
    } catch (error: any) {
      setIsProcessingPayment(false);
      setProcessingStatus('');
      const errorDescription =
        error?.error?.description ||
        error?.description ||
        error?.message ||
        'Payment cancelled';
      const isCancellation =
        errorDescription.toLowerCase().includes('cancel') ||
        errorDescription.toLowerCase().includes('dismiss') ||
        errorDescription.toLowerCase().includes('closed') ||
        error?.code === 0 ||
        error?.code === 2;

      Alert.alert(
        isCancellation ? 'Payment Cancelled' : 'Payment Status',
        isCancellation
          ? 'No amount was deducted. You can retry anytime.'
          : errorDescription
      );
    }
  };

  return (
    <View style={styles.container}>
      {/* Top Header */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top + 8, 16) }]}>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => router.back()}
          style={styles.backButton}
        >
          <ArrowLeft size={20} color="#111111" />
          <Text style={styles.backText}>Menu</Text>
        </TouchableOpacity>

        <Text style={styles.headerTitle}>Cart & Checkout</Text>

        {itemsList.length > 0 ? (
          <TouchableOpacity onPress={clearCart} style={styles.clearBtn}>
            <Text style={styles.clearText}>Clear</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 44 }} />
        )}
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Interactive Pickup Kiosk Banner */}
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => setKioskModalVisible(true)}
          style={styles.kioskBanner}
        >
          <View style={styles.kioskIconContainer}>
            <MapPin size={20} color="#2F7D16" />
          </View>
          <View style={styles.kioskInfo}>
            <View style={styles.kioskTitleRow}>
              <Text style={styles.kioskName} numberOfLines={1}>
                {activeKioskName}
              </Text>
              <View style={styles.readyPill}>
                <Clock size={11} color="#2F7D16" />
                <Text style={styles.readyPillText}>Ready in ~5 mins</Text>
              </View>
            </View>
            <Text style={styles.kioskSubtext}>
              Tap to change pickup kiosk • Express Counter
            </Text>
          </View>
        </TouchableOpacity>

        {/* Sign-in prompt if guest/unauthenticated */}
        {!isAuthed && itemsList.length > 0 && (
          <View style={styles.authPromptCard}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={styles.authPromptTitle}>Sign in to complete order</Text>
              <Text style={styles.authPromptSub}>
                Sign in or create an account to place your express pickup order.
              </Text>
            </View>
            <TouchableOpacity
              style={styles.authPromptBtn}
              onPress={() => router.push('/auth/login?redirect=cart')}
            >
              <Text style={styles.authPromptBtnText}>Sign In</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Empty Cart State */}
        {itemsList.length === 0 ? (
          <View style={styles.emptyCartCard}>
            <Text style={styles.emptyTitle}>Your cart is currently empty</Text>
            <Text style={styles.emptySubtitle}>
              Select your post-workout shake or high-protein meal to fuel up!
            </Text>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => router.push('/(order)')}
              style={styles.browseMenuBtn}
            >
              <Text style={styles.browseMenuBtnText}>Browse Fuel Menu</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {/* Cart Items List */}
            <View style={styles.itemsCard}>
              <Text style={styles.cardHeaderTitle}>Order Items ({totalCount})</Text>

              {itemsList.map((item, index) => (
                <View
                  key={item.id}
                  style={[
                    styles.itemRow,
                    index === itemsList.length - 1 && styles.itemRowLast,
                  ]}
                >
                  {/* Veg / Non-Veg Icon */}
                  <View
                    style={[
                      styles.fssaiIconBox,
                      item.isVeg ? styles.fssaiVegBox : styles.fssaiNonVegBox,
                    ]}
                  >
                    {item.isVeg ? (
                      <View style={styles.fssaiVegDot} />
                    ) : (
                      <Svg width={7} height={7} viewBox="0 0 10 10">
                        <Polygon points="5,1 9,9 1,9" fill="#8B4513" />
                      </Svg>
                    )}
                  </View>

                  {/* Name and Macros */}
                  <View style={styles.itemDetails}>
                    <Text style={styles.itemName} numberOfLines={2}>
                      {item.name}
                    </Text>
                    <Text style={styles.itemMacros}>
                      {item.proteinGrams}g Protein • {item.calories} kcal
                    </Text>
                    <Text style={styles.itemUnitPrice}>₹{item.price}</Text>
                  </View>

                  {/* Stepper - 1 + */}
                  <View style={styles.stepperContainer}>
                    <TouchableOpacity
                      activeOpacity={0.7}
                      onPress={() => decrement(item.id)}
                      style={styles.stepperBtn}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 4 }}
                    >
                      <Text style={styles.stepperSymbol}>−</Text>
                    </TouchableOpacity>
                    <Text style={styles.stepperNumber}>{item.quantity}</Text>
                    <TouchableOpacity
                      activeOpacity={0.7}
                      onPress={() => increment(item.id)}
                      style={styles.stepperBtn}
                      hitSlop={{ top: 6, bottom: 6, left: 4, right: 6 }}
                    >
                      <Text style={styles.stepperSymbol}>+</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}

              {/* Total Meal Fuel Macro Summary Bar */}
              <View style={styles.macroSummaryBar}>
                <Sparkles size={16} color="#2F7D16" />
                <Text style={styles.macroSummaryText}>
                  Total Meal Fuel:{' '}
                  <Text style={styles.macroSummaryHighlight}>
                    {totalProtein}g Protein • {totalCalories} kcal
                  </Text>
                </Text>
              </View>
            </View>

            {/* Auto-Log to Health Diary Toggle */}
            <View style={styles.optionCard}>
              <View style={styles.optionLeft}>
                <View style={styles.optionIconPill}>
                  <CheckCircle size={18} color="#2F7D16" />
                </View>
                <View style={styles.optionTexts}>
                  <Text style={styles.optionTitle}>
                    Auto-log this meal to Health Diary
                  </Text>
                  <Text style={styles.optionSub}>
                    Directly updates today's Calorie Budget & Macro Rings upon order confirmation
                  </Text>
                </View>
              </View>
              <Switch
                value={autoLogToDiary}
                onValueChange={setAutoLogToDiary}
                trackColor={{ false: '#D1D5DB', true: '#2F7D16' }}
                thumbColor={autoLogToDiary ? '#FFFFFF' : '#F9FAFB'}
              />
            </View>

            {/* NutriFlexs Wallet & Coupon Section */}
            <View style={styles.benefitsCard}>
              <View style={styles.benefitsHeader}>
                <Tag size={18} color="#2F7D16" />
                <Text style={styles.benefitsTitle}>Wallet & Offers</Text>
              </View>

              {/* NutriFlexs Wallet Balance Toggle */}
              <View style={styles.walletRow}>
                <View style={styles.walletIconBox}>
                  <Wallet size={18} color="#2F7D16" />
                </View>
                <View style={styles.walletDetails}>
                  <Text style={styles.walletName}>
                    Use Wallet Balance (₹{walletBalance.toLocaleString('en-IN')} available)
                  </Text>
                  <Text style={styles.walletSub}>
                    {walletBalance > 0
                      ? walletUsed >= totalBill
                        ? '100% of order covered by your wallet'
                        : `₹${walletUsed} deducted from wallet`
                      : 'No wallet balance • Top-up in Profile to enable 1-tap checkout'}
                  </Text>
                </View>
                <Switch
                  value={walletBalance > 0 ? useWallet : false}
                  onValueChange={walletBalance > 0 ? setUseWallet : undefined}
                  disabled={walletBalance <= 0}
                  trackColor={{ false: '#D1D5DB', true: '#2F7D16' }}
                  thumbColor={useWallet && walletBalance > 0 ? '#FFFFFF' : '#F9FAFB'}
                />
              </View>

              {/* Divider */}
              <View style={styles.subDivider} />

              {/* Coupon Code Input */}
              <View style={styles.couponSection}>
                <Text style={styles.couponLabel}>Coupon Code</Text>
                {appliedCoupon ? (
                  <View style={styles.appliedCodeRow}>
                    <View style={styles.appliedCodeChip}>
                      <Text style={styles.appliedCodeText}>
                        ✓ {appliedCoupon} (−₹{couponDiscount} applied)
                      </Text>
                    </View>
                    <TouchableOpacity onPress={handleRemoveCoupon}>
                      <Text style={styles.removeCodeText}>Remove</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={styles.codeInputRow}>
                    <TextInput
                      value={couponInput}
                      onChangeText={(text) => {
                        setCouponInput(text);
                        setCouponMessage(null);
                      }}
                      placeholder="e.g. WELCOME10 or FIT50"
                      placeholderTextColor="#9CA3AF"
                      autoCapitalize="characters"
                      style={styles.codeInput}
                    />
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={handleApplyCoupon}
                      disabled={isValidatingCoupon}
                      style={styles.applyBtn}
                    >
                      {isValidatingCoupon ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <Text style={styles.applyBtnText}>Apply</Text>
                      )}
                    </TouchableOpacity>
                  </View>
                )}

                {couponMessage && (
                  <Text
                    style={[
                      styles.codeMsgText,
                      couponMessage.isError
                        ? styles.codeMsgError
                        : styles.codeMsgSuccess,
                    ]}
                  >
                    {couponMessage.text}
                  </Text>
                )}
              </View>
            </View>

            {/* Itemized Bill Details (aligned with backend: subtotal - discount) */}
            <View style={styles.billCard}>
              <Text style={styles.cardHeaderTitle}>Bill Details</Text>

              <View style={styles.billRow}>
                <Text style={styles.billLabel}>Item Total</Text>
                <Text style={styles.billValue}>₹{subtotal}</Text>
              </View>

              {discount > 0 && (
                <View style={styles.billRow}>
                  <Text style={[styles.billLabel, styles.discountText]}>
                    Coupon Discount ({appliedCoupon})
                  </Text>
                  <Text style={[styles.billValue, styles.discountText]}>
                    −₹{discount}
                  </Text>
                </View>
              )}

              {walletUsed > 0 && (
                <View style={styles.billRow}>
                  <Text style={[styles.billLabel, styles.walletUsedText]}>
                    NutriFlexs Wallet Used
                  </Text>
                  <Text style={[styles.billValue, styles.walletUsedText]}>
                    −₹{walletUsed}
                  </Text>
                </View>
              )}

              <View style={styles.billDivider} />

              <View style={styles.toPayRow}>
                <View>
                  <Text style={styles.toPayTitle}>To Pay</Text>
                  <Text style={styles.toPaySub}>Matches exact server charge</Text>
                </View>
                <Text style={styles.toPayAmount}>₹{finalPayable}</Text>
              </View>
            </View>

            {/* 100% Secure Payment Trust Badge */}
            <View style={styles.trustBadge}>
              <ShieldCheck size={16} color="#059669" />
              <Text style={styles.trustBadgeText}>
                100% Secure Payment • Bank Grade Protection
              </Text>
            </View>
          </>
        )}
      </ScrollView>

      {/* Primary Bottom CTA */}
      {itemsList.length > 0 && (
        <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 14) }]}>
          <TouchableOpacity
            activeOpacity={0.88}
            onPress={handleInitiateCheckout}
            disabled={isProcessingPayment}
            style={[styles.payButton, isProcessingPayment && styles.payButtonDisabled]}
          >
            {isProcessingPayment ? (
              <View style={styles.processingRow}>
                <ActivityIndicator size="small" color="#FFFFFF" />
                <Text style={styles.payBtnProcessingText}>
                  {processingStatus || 'Connecting to Secure Checkout...'}
                </Text>
              </View>
            ) : (
              <>
                <View style={styles.payBtnLeft}>
                  <Text style={styles.payBtnAmount}>₹{finalPayable}</Text>
                  <Text style={styles.payBtnItems} numberOfLines={1}>
                    {totalCount} {totalCount === 1 ? 'Item' : 'Items'}
                    {walletUsed > 0
                      ? ` • ₹${walletUsed} from wallet`
                      : ` • ${activeKioskName}`}
                  </Text>
                </View>
                <View style={styles.payBtnRight}>
                  <Text style={styles.payBtnText}>
                    {!isAuthed
                      ? 'Sign in to Checkout'
                      : finalPayable === 0
                      ? 'Pay with NutriFlexs Wallet'
                      : `Pay ₹${finalPayable} via Razorpay`}
                  </Text>
                  <ChevronRight size={18} color="#FFFFFF" />
                </View>
              </>
            )}
          </TouchableOpacity>
        </View>
      )}

      <KioskPickerModal
        visible={kioskModalVisible}
        onClose={() => setKioskModalVisible(false)}
        selectedKiosk={activeKioskName}
        onSelectKiosk={(name) => setSelectedOutlet(outletId, name)}
        onSelectOutlet={({ outletId: nextId, kioskName: nextName }) =>
          setSelectedOutlet(nextId, nextName)
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FCFDFC',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7E2',
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
  },
  backText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111111',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#111111',
  },
  clearBtn: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  clearText: {
    fontSize: 13,
    color: '#DC2626',
    fontWeight: '600',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 110,
  },
  kioskBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    marginBottom: 14,
  },
  kioskIconContainer: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#EAF4E3',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  kioskInfo: {
    flex: 1,
  },
  kioskTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
    gap: 8,
  },
  kioskName: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#111111',
    flex: 1,
  },
  readyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EAF4E3',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  readyPillText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#2F7D16',
  },
  kioskSubtext: {
    fontSize: 11.5,
    color: '#6B7280',
  },
  authPromptCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFBEB',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#FDE68A',
    marginBottom: 14,
  },
  authPromptTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#92400E',
  },
  authPromptSub: {
    fontSize: 11.5,
    color: '#B45309',
    marginTop: 2,
  },
  authPromptBtn: {
    backgroundColor: '#2F7D16',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  authPromptBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  emptyCartCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 32,
    alignItems: 'center',
    marginTop: 24,
    borderWidth: 1,
    borderColor: '#E5E7E2',
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111111',
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 13,
    color: '#6B7280',
    textAlign: 'center',
    marginBottom: 18,
  },
  browseMenuBtn: {
    backgroundColor: '#2F7D16',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  browseMenuBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  itemsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    marginBottom: 14,
  },
  cardHeaderTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#111111',
    marginBottom: 12,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  itemRowLast: {
    borderBottomWidth: 0,
  },
  fssaiIconBox: {
    width: 14,
    height: 14,
    borderWidth: 1.5,
    borderRadius: 3,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  fssaiVegBox: {
    borderColor: '#16A34A',
  },
  fssaiVegDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#16A34A',
  },
  fssaiNonVegBox: {
    borderColor: '#8B4513',
  },
  itemDetails: {
    flex: 1,
    paddingRight: 8,
  },
  itemName: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#111111',
  },
  itemMacros: {
    fontSize: 11,
    color: '#2F7D16',
    fontWeight: '600',
    marginTop: 2,
  },
  itemUnitPrice: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4B5563',
    marginTop: 2,
  },
  stepperContainer: {
    width: 80,
    height: 32,
    backgroundColor: '#2F7D16',
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
  },
  stepperBtn: {
    paddingHorizontal: 4,
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepperSymbol: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  stepperNumber: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  macroSummaryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EAF4E3',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginTop: 12,
    gap: 8,
  },
  macroSummaryText: {
    fontSize: 12,
    color: '#2F7D16',
    fontWeight: '600',
    flex: 1,
  },
  macroSummaryHighlight: {
    fontWeight: '800',
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    marginBottom: 14,
  },
  optionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    paddingRight: 10,
  },
  optionIconPill: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: '#EAF4E3',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  optionTexts: {
    flex: 1,
  },
  optionTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#111111',
  },
  optionSub: {
    fontSize: 11,
    color: '#6B7280',
    marginTop: 2,
  },
  benefitsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    marginBottom: 14,
  },
  benefitsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12,
  },
  benefitsTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#111111',
  },
  walletRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  walletIconBox: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: '#EAF4E3',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  walletDetails: {
    flex: 1,
    paddingRight: 10,
  },
  walletName: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#2F7D16',
  },
  walletSub: {
    fontSize: 11,
    color: '#6B7280',
    marginTop: 2,
  },
  subDivider: {
    height: 1,
    backgroundColor: '#F3F4F6',
    marginVertical: 12,
  },
  couponSection: {},
  couponLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#374151',
    marginBottom: 6,
  },
  codeInputRow: {
    flexDirection: 'row',
    gap: 8,
  },
  codeInput: {
    flex: 1,
    height: 40,
    backgroundColor: '#F9FAFB',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    paddingHorizontal: 12,
    fontSize: 13,
    color: '#111111',
  },
  applyBtn: {
    backgroundColor: '#2F7D16',
    paddingHorizontal: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 70,
  },
  applyBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  appliedCodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  appliedCodeChip: {
    flex: 1,
  },
  appliedCodeText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#065F46',
  },
  removeCodeText: {
    fontSize: 12,
    color: '#DC2626',
    fontWeight: '700',
  },
  codeMsgText: {
    fontSize: 11,
    marginTop: 4,
    fontWeight: '600',
  },
  codeMsgSuccess: {
    color: '#059669',
  },
  codeMsgError: {
    color: '#DC2626',
  },
  billCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    marginBottom: 14,
  },
  billRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  billLabel: {
    fontSize: 12.5,
    color: '#4B5563',
  },
  billValue: {
    fontSize: 13,
    fontWeight: '600',
    color: '#111111',
  },
  discountText: {
    color: '#059669',
    fontWeight: '700',
  },
  walletUsedText: {
    color: '#2F7D16',
    fontWeight: '700',
  },
  billDivider: {
    height: 1,
    backgroundColor: '#E5E7E2',
    marginVertical: 10,
  },
  toPayRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 4,
  },
  toPayTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#111111',
  },
  toPaySub: {
    fontSize: 10.5,
    color: '#6B7280',
    marginTop: 1,
  },
  toPayAmount: {
    fontSize: 18,
    fontWeight: '900',
    color: '#111111',
  },
  trustBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
  },
  trustBadgeText: {
    fontSize: 11,
    color: '#059669',
    fontWeight: '600',
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E5E7E2',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 24 : 14,
  },
  payButton: {
    backgroundColor: '#2F7D16',
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  payButtonDisabled: {
    opacity: 0.85,
  },
  payBtnLeft: {
    justifyContent: 'center',
    flex: 1,
    paddingRight: 10,
  },
  payBtnAmount: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '900',
  },
  payBtnItems: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 11,
    marginTop: 2,
    fontWeight: '500',
  },
  payBtnRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  payBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  payBtnProcessingText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  processingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    flex: 1,
  },
});
