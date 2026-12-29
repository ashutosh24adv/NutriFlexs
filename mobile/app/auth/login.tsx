import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ChevronLeft,
  ArrowRight,
  AlertCircle,
  Check,
} from 'lucide-react-native';
import { useAuthStore } from '../../src/store/useAuthStore';
import { setAuthToken } from '../../src/services/apiClient';
import {
  saveSecureToken,
  triggerHaptic,
  mobileApiRequest,
} from './_authHelpers';

export default function LoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const searchParams = useLocalSearchParams<{ redirect?: string }>();
  const redirectParam = searchParams.redirect || 'track';

  const [emailOrPhone, setEmailOrPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [forgotLoading, setForgotLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const handleForgotPassword = async () => {
    if (forgotLoading) return;
    setErrorMessage(null);
    setInfoMessage(null);

    const trimmed = emailOrPhone.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setErrorMessage('Please enter your registered email address above to reset your password.');
      triggerHaptic('warning');
      return;
    }

    setForgotLoading(true);
    triggerHaptic('light');

    try {
      const res = await mobileApiRequest<{ success?: boolean; message?: string }>(
        '/api/auth/forgot-password',
        {
          method: 'POST',
          body: JSON.stringify({ email: trimmed.toLowerCase() }),
        }
      );

      if (!res.ok) {
        setErrorMessage(
          res.error || 'Unable to process password reset request right now. Please try again later.'
        );
        triggerHaptic('warning');
        return;
      }

      const genericMessage =
        'If an account is associated with this email address, password reset instructions have been sent.';
      setInfoMessage(genericMessage);
      triggerHaptic('success');
      Alert.alert('Password Reset', genericMessage);
    } catch {
      setErrorMessage('Could not connect to server. Please check your network.');
      triggerHaptic('warning');
    } finally {
      setForgotLoading(false);
    }
  };

  const handleLogin = async () => {
    setErrorMessage(null);
    setInfoMessage(null);

    if (!emailOrPhone.trim()) {
      setErrorMessage('Please enter your email or phone number');
      return;
    }
    if (!password) {
      setErrorMessage('Please enter your password');
      return;
    }

    setLoading(true);
    triggerHaptic('light');

    const isEmail = emailOrPhone.includes('@');
    const loginPayload = {
      email: isEmail ? emailOrPhone.trim().toLowerCase() : undefined,
      phone: !isEmail ? emailOrPhone.trim() : undefined,
      username: emailOrPhone.trim(),
      password,
    };

    try {
      const res = await mobileApiRequest<{
        token?: string;
        jwt?: string;
        accessToken?: string;
        user?: any;
        nutritionGoal?: any;
      }>('/api/mobile/auth/login', {
        method: 'POST',
        body: JSON.stringify(loginPayload),
      });

      if (!res.ok) {
        setErrorMessage(res.error || 'Invalid credentials. Please verify your details.');
        setLoading(false);
        triggerHaptic('warning');
        return;
      }

      // Extract JWT
      const token = res.data?.token || res.data?.jwt || res.data?.accessToken;
      if (!token) {
        setErrorMessage('Authentication response was missing token.');
        setLoading(false);
        triggerHaptic('warning');
        return;
      }

      // Persist JWT only when rememberMe is checked; otherwise keep strictly in memory
      await saveSecureToken(token, { persist: rememberMe });
      await setAuthToken(token, { persist: rememberMe });

      // Hydrate user profile in store with ALL athlete fields (do not strip them!)
      const rawUser = res.data?.user || {};
      const nutritionGoal = res.data?.nutritionGoal || rawUser.nutritionGoal || rawUser.goals || null;

      const athleteUser = {
        ...rawUser,
        id: rawUser.id || 'usr_athlete_01',
        name: rawUser.name || 'Nutri Member',
        email: rawUser.email || (isEmail ? emailOrPhone.trim().toLowerCase() : `${emailOrPhone.trim()}@nutriflex.fit`),
        phone: rawUser.phone || (!isEmail ? emailOrPhone.trim() : ''),
        membershipTier: rawUser.membershipTier || 'MEMBER',
        homeKiosk: rawUser.homeKiosk || undefined,
        passBalance: rawUser.passBalance ?? 0,
        memberCode: rawUser.memberCode,
        avatarInitials: rawUser.avatarInitials,
        // ALL athlete fields from res.data.user:
        weightKg: rawUser.weightKg,
        heightCm: rawUser.heightCm,
        sex: rawUser.sex,
        dateOfBirth: rawUser.dateOfBirth,
        workoutFrequency: rawUser.workoutFrequency,
        primaryGoal: rawUser.primaryGoal,
        dietPreference: rawUser.dietPreference,
        goals: rawUser.goals || nutritionGoal,
        nutritionGoal: nutritionGoal,
      };

      // Persist session to SecureStore/AsyncStorage when rememberMe=true, or memory-only when false
      await useAuthStore.login({
        token,
        user: athleteUser,
        nutritionGoal,
        rememberMe,
      });

      await triggerHaptic('success');

      // Navigate to unified NutriBooth tabs (supporting redirect=cart, order, or default Home)
      const destination =
        redirectParam === 'order'
          ? '/(tabs)/kitchen'
          : redirectParam === 'cart'
          ? '/cart'
          : '/(tabs)';

      // Dismiss stack so Android Back button never loops back into login/onboarding
      try {
        if (typeof (router as any).dismissAll === 'function') {
          (router as any).dismissAll();
        }
      } catch {}

      router.replace(destination as any);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Login failed. Please check your credentials and network connection.');
      triggerHaptic('warning');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={insets.top}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        style={styles.container}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Navigation Bar */}
        <View style={styles.navBar}>
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.backButton}
            onPress={() => {
              if (typeof (router as any).canGoBack === 'function' && (router as any).canGoBack()) {
                router.back();
              } else {
                router.replace('/welcome');
              }
            }}
            activeOpacity={0.7}
          >
            <ChevronLeft size={22} color="#2F7D16" />
            <Text style={styles.backButtonText}>Back</Text>
          </TouchableOpacity>
        </View>

        {/* Brand Header */}
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <View style={styles.brandDot} />
            <Text style={styles.brandWordmark}>NUTRIBOOTH</Text>
          </View>
          <Text style={styles.title}>Welcome Back</Text>
          <Text style={styles.subtitle}>
            Sign in to access your daily nutrition targets, active macro diary, and gym kiosk pickups.
          </Text>
        </View>

        {/* Error Notification */}
        {errorMessage && (
          <View style={styles.errorBanner}>
            <AlertCircle size={18} color="#EF4444" />
            <Text accessibilityLiveRegion="polite" style={styles.errorText}>{errorMessage}</Text>
          </View>
        )}

        {/* Info / Password Reset Confirmation */}
        {infoMessage && (
          <View style={styles.infoBanner}>
            <Check size={18} color="#1D4D3E" />
            <Text style={styles.infoText}>{infoMessage}</Text>
          </View>
        )}

        {/* Login Credentials Card */}
        <View style={styles.card}>
          {/* Email or Phone */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Email or Phone</Text>
            <View style={styles.inputWrapper}>
              <Mail size={18} color="#606D7B" style={styles.inputIcon} />
              <TextInput
                accessibilityLabel="Email or phone number"
                style={styles.input}
                placeholder="member@example.com or mobile number"
                placeholderTextColor="#606D7B"
                value={emailOrPhone}
                onChangeText={setEmailOrPhone}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
          </View>

          {/* Password with Show/Hide */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Password</Text>
            <View style={styles.inputWrapper}>
              <Lock size={18} color="#606D7B" style={styles.inputIcon} />
              <TextInput
                accessibilityLabel="Password"
                style={[styles.input, { paddingRight: 44 }]}
                placeholder="Enter your password"
                placeholderTextColor="#606D7B"
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                returnKeyType="done"
                onSubmitEditing={() => {
                  if (!loading) void handleLogin();
                }}
                autoCapitalize="none"
              />
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={showPassword ? "Hide password" : "Show password"}
                style={styles.eyeButton}
                onPress={() => setShowPassword(!showPassword)}
                hitSlop={10}
              >
                {showPassword ? (
                  <EyeOff size={18} color="#4B5563" />
                ) : (
                  <Eye size={18} color="#4B5563" />
                )}
              </TouchableOpacity>
            </View>
          </View>

          {/* Remember me row */}
          <View style={styles.rememberRow}>
            <TouchableOpacity
              accessibilityRole="checkbox"
              accessibilityState={{ checked: rememberMe }}
              style={styles.checkboxTouch}
              onPress={() => {
                triggerHaptic('selection');
                setRememberMe(!rememberMe);
              }}
              activeOpacity={0.8}
            >
              <View
                style={[
                  styles.checkbox,
                  rememberMe && styles.checkboxActive,
                ]}
              >
                {rememberMe && <Check size={12} color="#FFFFFF" />}
              </View>
              <Text style={styles.checkboxLabel}>Remember my device</Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ disabled: forgotLoading }}
              onPress={handleForgotPassword}
              disabled={forgotLoading}
            >
              <Text style={styles.forgotText}>
                {forgotLoading ? 'Sending...' : 'Forgot password?'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Footer: Don't have an account? Sign Up */}
        <View style={styles.footerRow}>
          <Text style={styles.footerText}>Don't have an account? </Text>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => {
              triggerHaptic('selection');
              router.push(`/auth/signup?redirect=${redirectParam}`);
            }}
          >
            <Text style={styles.signupLink}>Sign Up</Text>
          </TouchableOpacity>
        </View>
      <View style={{ paddingHorizontal: 0, paddingTop: 8, paddingBottom: Math.max(12, insets.bottom) }}>
        {/* Primary CTA: Sign In */}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityState={{ disabled: loading, busy: loading }}
          accessibilityLabel="Sign in"
          style={[styles.submitButton, loading && styles.submitButtonDisabled]}
          onPress={handleLogin}
          disabled={loading}
          activeOpacity={0.85}
        >
          {loading ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <View style={styles.submitRow}>
              <Text style={styles.submitButtonText}>Sign In to NutriBooth</Text>
              <ArrowRight size={18} color="#FFFFFF" />
            </View>
          )}
        </TouchableOpacity>
      </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FCFDFC',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
  },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingRight: 10,
  },
  backButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#2F7D16',
    marginLeft: 2,
  },
  header: {
    marginBottom: 20,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  brandDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#2F7D16',
    marginRight: 6,
  },
  brandWordmark: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: '#2F7D16',
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    color: '#111111',
    marginBottom: 4,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 18,
    color: '#4B5563',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 16,
    gap: 8,
  },
  errorText: {
    fontSize: 13,
    color: '#DC2626',
    flex: 1,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 16,
    gap: 8,
  },
  infoText: {
    fontSize: 13,
    color: '#1D4D3E',
    flex: 1,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  inputGroup: {
    marginBottom: 14,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 6,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 10,
    backgroundColor: '#F9FAFB',
    paddingHorizontal: 12,
    height: 48,
  },
  inputIcon: {
    marginRight: 8,
  },
  input: {
    flex: 1,
    fontSize: 14,
    color: '#111111',
    height: '100%',
  },
  eyeButton: {
    padding: 6,
  },
  rememberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  checkboxTouch: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxActive: {
    backgroundColor: '#2F7D16',
    borderColor: '#2F7D16',
  },
  checkboxLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: '#4B5563',
  },
  forgotText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#2F7D16',
  },
  submitButton: {
    backgroundColor: '#2F7D16',
    borderRadius: 12,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#2F7D16',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  submitButtonDisabled: {
    opacity: 0.7,
  },
  submitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  submitButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerText: {
    fontSize: 13,
    color: '#4B5563',
  },
  signupLink: {
    fontSize: 13,
    fontWeight: '700',
    color: '#2F7D16',
  },
});

export { performSignOut } from './_authHelpers';
