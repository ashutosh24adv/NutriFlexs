import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Wallet,
  ShieldCheck,
  Zap,
  CheckCircle,
  Plus,
  RefreshCw,
} from 'lucide-react-native';
import { useAuthStore } from '../src/store/useAuthStore';
import { executeRazorpayWalletRecharge } from '../src/services/walletService';

const QUICK_AMOUNTS = [200, 500, 1000, 2000];

export default function WalletScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, isAuthenticated, passBalance } = useAuthStore();
  const isAuthed = Boolean(isAuthenticated && user && !user.isGuest);

  const [selectedAmount, setSelectedAmount] = useState<number>(500);
  const [customAmountText, setCustomAmountText] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string>('');

  const currentBalance = isAuthed ? (passBalance || 0) : 0;
  const effectiveTopUpAmount = customAmountText.trim()
    ? parseInt(customAmountText.replace(/[^0-9]/g, ''), 10) || 0
    : selectedAmount;

  const handleSelectQuickAmount = (amt: number) => {
    setSelectedAmount(amt);
    setCustomAmountText('');
  };

  const handleCustomAmountChange = (text: string) => {
    const cleaned = text.replace(/[^0-9]/g, '');
    setCustomAmountText(cleaned);
    const parsed = parseInt(cleaned, 10);
    if (!isNaN(parsed) && parsed > 0) {
      setSelectedAmount(parsed);
    }
  };

  /**
   * Initiates Real Razorpay top-up flow via shared walletService.executeRazorpayWalletRecharge
   */
  const handleInitiateTopUp = async () => {
    if (!isAuthed) {
      Alert.alert('Sign In Required', 'Please sign in to top-up your NutriBooth Wallet.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign In', onPress: () => router.push('/auth/login') },
      ]);
      return;
    }

    if (!effectiveTopUpAmount || effectiveTopUpAmount < 100 || effectiveTopUpAmount > 10000) {
      Alert.alert('Invalid Amount', 'Please enter a top-up amount between ₹100 and ₹10,000.');
      return;
    }

    setIsProcessing(true);
    setStatusMessage('Creating recharge order...');

    try {
      const { newBalance } = await executeRazorpayWalletRecharge(
        effectiveTopUpAmount,
        user,
        setStatusMessage
      );

      Alert.alert(
        'Top-Up Successful',
        `₹${effectiveTopUpAmount.toLocaleString('en-IN')} has been added to your NutriBooth Wallet.\nNew Balance: ₹${newBalance.toLocaleString('en-IN')}`,
        [{ text: 'Great!', style: 'default' }]
      );
    } catch (err: any) {
      const errorMsg = err?.message || 'Could not initiate top-up. Please try again.';
      const isCancelled =
        Boolean(err?.isCancellation) ||
        errorMsg.toLowerCase().includes('cancel') ||
        errorMsg.toLowerCase().includes('dismiss') ||
        errorMsg.toLowerCase().includes('closed');

      Alert.alert(
        isCancelled ? 'Payment Cancelled' : 'Top-Up Failed',
        isCancelled
          ? 'Payment Cancelled — No amount was deducted.'
          : errorMsg
      );
    } finally {
      setIsProcessing(false);
      setStatusMessage('');
    }
  };

  return (
    <View style={styles.container}>
      {/* Top Header */}
      <View style={styles.header}>
        <TouchableOpacity
          accessibilityRole="button"
          activeOpacity={0.7}
          onPress={() => router.back()}
          style={styles.backButton}
        >
          <ArrowLeft size={20} color="#111111" />
          <Text style={styles.backText}>Back</Text>
        </TouchableOpacity>

        <Text style={styles.headerTitle}>NutriBooth Wallet</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom + 24, 40) },
        ]}
      >
        {/* Wallet Balance Hero Card */}
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.walletIconCircle}>
              <Wallet size={24} color="#FFFFFF" />
            </View>
            <View style={styles.walletBadge}>
              <Text style={styles.walletBadgeText}>
                {isAuthed ? 'ACTIVE' : 'SIGN IN'}
              </Text>
            </View>
          </View>

          <Text style={styles.balanceLabel}>Available Balance</Text>
          <Text style={styles.balanceAmount}>
            ₹{currentBalance.toLocaleString('en-IN')}
          </Text>
          <Text style={styles.heroSubtext}>
            Use up to 100% of your balance for instant 1-tap checkout at partner gym kiosks.
          </Text>
        </View>

        {/* Top-Up Section */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Add Money to Wallet</Text>
          <Text style={styles.sectionSubtitle}>
            Select or enter an amount to top-up instantly
          </Text>

          {/* Quick Amount Pills */}
          <View style={styles.quickAmountsRow}>
            {QUICK_AMOUNTS.map((amt) => {
              const isSelected = selectedAmount === amt && !customAmountText;
              return (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  key={amt}
                  activeOpacity={0.8}
                  onPress={() => handleSelectQuickAmount(amt)}
                  style={[
                    styles.quickPill,
                    isSelected && styles.quickPillActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.quickPillText,
                      isSelected && styles.quickPillTextActive,
                    ]}
                  >
                    +₹{amt}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Custom Amount Input */}
          <View style={styles.customInputContainer}>
            <Text style={styles.rupeePrefix}>₹</Text>
            <TextInput
              accessibilityLabel="Top-up amount in rupees"
              value={customAmountText}
              onChangeText={handleCustomAmountChange}
              placeholder="Or enter custom amount"
              placeholderTextColor="#606D7B"
              keyboardType="number-pad"
              style={styles.customInput}
            />
          </View>

          {/* Top-Up CTA */}
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ disabled: isProcessing }}
            activeOpacity={0.88}
            onPress={handleInitiateTopUp}
            disabled={isProcessing}
            style={[
              styles.topUpButton,
              isProcessing && styles.topUpButtonDisabled,
            ]}
          >
            {isProcessing ? (
              <View style={styles.processingRow}>
                <ActivityIndicator size="small" color="#FFFFFF" />
                <Text style={styles.processingText}>
                  {statusMessage || 'Processing...'}
                </Text>
              </View>
            ) : (
              <View style={styles.ctaRow}>
                <Plus size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
                <Text style={styles.topUpButtonText}>
                  Top-Up ₹{effectiveTopUpAmount.toLocaleString('en-IN')}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        {/* Benefits Card */}
        <View style={styles.benefitsCard}>
          <Text style={styles.benefitsHeaderTitle}>Wallet Benefits</Text>

          <View style={styles.benefitRow}>
            <View style={styles.benefitIconBox}>
              <Zap size={18} color="#2F7D16" />
            </View>
            <View style={styles.benefitTextBox}>
              <Text style={styles.benefitTitle}>1-Tap Kiosk Checkout</Text>
              <Text style={styles.benefitDesc}>
                Skip payment steps at the kiosk counter. Orders are placed in 1 tap.
              </Text>
            </View>
          </View>

          <View style={styles.benefitDivider} />

          <View style={styles.benefitRow}>
            <View style={styles.benefitIconBox}>
              <CheckCircle size={18} color="#2F7D16" />
            </View>
            <View style={styles.benefitTextBox}>
              <Text style={styles.benefitTitle}>100% Balance Usable</Text>
              <Text style={styles.benefitDesc}>
                Pay the full meal amount directly from your wallet balance.
              </Text>
            </View>
          </View>

          <View style={styles.benefitDivider} />

          <View style={styles.benefitRow}>
            <View style={styles.benefitIconBox}>
              <ShieldCheck size={18} color="#059669" />
            </View>
            <View style={styles.benefitTextBox}>
              <Text style={styles.benefitTitle}>100% Secure Payment</Text>
              <Text style={styles.benefitDesc}>
                Protected with bank-grade encryption and verified checkout.
              </Text>
            </View>
          </View>

          <View style={styles.benefitDivider} />

          <View style={styles.benefitRow}>
            <View style={styles.benefitIconBox}>
              <RefreshCw size={18} color="#2F7D16" />
            </View>
            <View style={styles.benefitTextBox}>
              <Text style={styles.benefitTitle}>Instant Refunds</Text>
              <Text style={styles.benefitDesc}>
                Cancellations and adjustments are credited immediately.
              </Text>
            </View>
          </View>
        </View>

        {/* Security Footer */}
        <View style={styles.trustBadge}>
          <ShieldCheck size={16} color="#059669" />
          <Text style={styles.trustBadgeText}>
            100% Secure Payment • Bank Grade Protection
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FCFDFC',
  },
  header: {
    paddingTop: 12,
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
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  backText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#111111',
    marginLeft: 4,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#2F7D16',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  heroCard: {
    backgroundColor: '#2F7D16',
    borderRadius: 20,
    padding: 22,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  walletIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  walletBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  walletBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  balanceLabel: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 13,
    fontWeight: '500',
    marginBottom: 4,
  },
  balanceAmount: {
    color: '#FFFFFF',
    fontSize: 36,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginBottom: 8,
  },
  heroSubtext: {
    color: 'rgba(255, 255, 255, 0.75)',
    fontSize: 12,
    lineHeight: 17,
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E5E7E2',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111111',
    marginBottom: 4,
  },
  sectionSubtitle: {
    fontSize: 13,
    color: '#6B7280',
    marginBottom: 16,
  },
  quickAmountsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  quickPill: {
    flex: 1,
    marginHorizontal: 3,
    paddingVertical: 10,
    backgroundColor: '#F3F4F6',
    borderRadius: 10,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  quickPillActive: {
    backgroundColor: '#EAF4E3',
    borderColor: '#2F7D16',
  },
  quickPillText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
  },
  quickPillTextActive: {
    color: '#2F7D16',
    fontWeight: '700',
  },
  customInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 48,
    marginBottom: 16,
  },
  rupeePrefix: {
    fontSize: 17,
    fontWeight: '700',
    color: '#374151',
    marginRight: 6,
  },
  customInput: {
    flex: 1,
    fontSize: 15,
    color: '#111111',
    height: '100%',
  },
  topUpButton: {
    backgroundColor: '#2F7D16',
    borderRadius: 12,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topUpButtonDisabled: {
    opacity: 0.65,
  },
  ctaRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  topUpButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  processingRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  processingText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 8,
  },
  benefitsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E5E7E2',
  },
  benefitsHeaderTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111111',
    marginBottom: 16,
  },
  benefitRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 4,
  },
  benefitIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EAF4E3',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  benefitTextBox: {
    flex: 1,
  },
  benefitTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#111111',
    marginBottom: 2,
  },
  benefitDesc: {
    fontSize: 12,
    color: '#6B7280',
    lineHeight: 16,
  },
  benefitDivider: {
    height: 1,
    backgroundColor: '#F3F4F6',
    marginVertical: 12,
  },
  trustBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
  },
  trustBadgeText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#059669',
    marginLeft: 6,
  },
});
