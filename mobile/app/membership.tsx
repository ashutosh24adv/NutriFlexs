import React, { useEffect, useRef, useState } from 'react';
import { Alert, ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton } from '../src/components/ui';
import { useThemeColors } from '../src/theme/colors';
import { apiRequest } from '../src/services/apiClient';
import { generateClientUuid, purgeLocalMeals } from '../src/services/offlineMealDb';
import { authActions, useAuthStore } from '../src/store/useAuthStore';
import { cartActions } from '../src/store/cartStore';
import { diaryActions } from '../src/store/diaryStore';

async function request(path: string, body?: object) {
  const res = await apiRequest('/api/' + path, body ? {
    method: 'POST', body, useCandidateFallback: false,
  } : {});
  return res.data;
}

async function pay(order: any, description: string, consultationId?: string) {
  const orderId = order.orderId || order.razorpayOrderId;
  const amount = consultationId ? order.amount : Math.round(order.amount * 100);
  if (!order.keyId || !orderId || !Number.isSafeInteger(amount) || amount <= 0) {
    throw new Error('Payment is unavailable. Check your account before trying again.');
  }
  const razorpay = require('react-native-razorpay').default;
  if (!razorpay?.open) throw new Error('Checkout requires a native app build.');
  let result;
  try {
    result = await razorpay.open({
      key: order.keyId, order_id: orderId, amount, currency: 'INR', name: 'NutriBooth',
      description, theme: { color: '#174A33' },
    });
  } catch (error: any) {
    if (consultationId && Number(error?.code) === 2) {
      await request('consultations/verify', { consultationId, action: 'CANCELLED' });
    }
    throw error;
  }
  await request(consultationId ? 'consultations/verify' : 'subscriptions/verify', {
    consultationId, razorpayOrderId: result.razorpay_order_id,
    razorpayPaymentId: result.razorpay_payment_id, razorpaySignature: result.razorpay_signature,
  });
}

function localDate(offset: number) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

export default function Membership() {
  const router = useRouter();
  const { mode } = useLocalSearchParams<{ mode: string }>();
  const { user, isAuthenticated } = useAuthStore();
  const signedIn = isAuthenticated && user && !user.isGuest;
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const checkouts = useRef<Record<string, string>>({});
  const [error, setError] = useState('');
  const [passes, setPasses] = useState<any>(null);
  const [experts, setExperts] = useState<any[]>([]);
  const [appointments, setAppointments] = useState<any[]>([]);
  const [expert, setExpert] = useState<any>(null);
  const [date, setDate] = useState('');
  const [slots, setSlots] = useState<string[]>([]);
  const [slot, setSlot] = useState('');
  const [concern, setConcern] = useState('');
  const [chat, setChat] = useState('');
  const [messages, setMessages] = useState<any[]>([]);
  const [draft, setDraft] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const panel = { backgroundColor: colors.surface, borderRadius: 20, padding: 18, gap: 12 };
  const title = { fontSize: 20, fontWeight: '700' as const, color: colors.text.primary };
  const body = { fontSize: 16, color: colors.text.primary, lineHeight: 23 };
  const field = { ...body, borderWidth: 1, borderColor: colors.text.secondary, borderRadius: 12, padding: 12 };
  const login = () => router.push('/auth/login');
  async function run(task: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try { await task(); }
    catch (e: any) {
      const message = e?.status && e.status < 500 ? e.message : 'Unable to complete this request. Check your connection and refresh before retrying.';
      setError(message);
      Alert.alert('Request incomplete', message);
    } finally { lock.current = false; setBusy(false); }
  }
  async function refresh() {
    if (mode === 'passes') setPasses(await request('subscriptions'));
    if (mode === 'care') {
      setExperts((await request('dietitians')).dietitians);
      if (signedIn) setAppointments((await request('consultations')).consultations);
    }
  }
  useEffect(() => {
    checkouts.current = {};
    setAppointments([]); setPasses(null); setChat(''); setMessages([]);
    setPassword(''); setConfirmation(''); setConcern(''); setDraft('');
    void run(refresh);
  }, [mode, user?.id]);

  async function erase() {
    if (!user?.id || !signedIn) return;
    await request('mobile/auth/delete', { password, confirmation });
    setPassword('');
    try {
      await purgeLocalMeals(user.id);
    } catch {
      Alert.alert('Account deleted', 'Could not clear local meals. Clear app storage on this device.');
    } finally {
      diaryActions.clearInMemory();
      cartActions.clearCart();
      cartActions.removeTrainerCode();
      cartActions.setPassApplied(false);
      await authActions.signOut();
      (router as any).dismissAll?.();
      router.replace('/welcome');
    }
  }
  async function chooseDate(day: string, profile: any) {
    setDate(day); setSlots([]); setSlot('');
    const data = await request('dietitians/' + encodeURIComponent(profile.id) + '/slots?date=' + day);
    setSlots(data.slots);
  }
  async function book(paymentMethod: 'WALLET' | 'RAZORPAY') {
    const data = await request('consultations', {
      dietitianId: expert.id, scheduledDate: date, timeSlot: slot, primaryConcern: concern.trim(),
      consultationType: 'ONLINE', paymentMethod,
    });
    setExpert(null); setSlot(''); setConcern('');
    if (data.razorpay) await pay(data.razorpay, 'Dietitian consultation', data.consultation.id);
    await refresh();
    await authActions.fetchMe();
  }
  async function openChat(id: string) {
    const data = await request('consultations/' + encodeURIComponent(id) + '/messages');
    setChat(id); setMessages(data.messages); setDraft('');
  }
  const active = passes?.activeSubscription;
  return <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.canvas }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 18, paddingBottom: 24 + insets.bottom, gap: 16 }}>
      <AppButton label="Back to profile" variant="outline" disabled={busy} onPress={() => (router as any).canGoBack?.() ? router.back() : router.replace('/profile')} />
      <Text accessibilityRole="header" style={[title, { fontSize: 28 }]}>{mode === 'care' ? 'Consult a dietitian' : mode === 'passes' ? 'Meal Pass' : 'Delete account'}</Text>
      {busy && <ActivityIndicator color={colors.primary} />}
      {!!error && <Text style={body}>{error}</Text>}
      {!signedIn && <AppButton label="Sign in to continue" onPress={login} />}
      {mode !== 'delete' && <AppButton label="Refresh" variant="outline" disabled={busy} onPress={() => run(refresh)} />}
      {mode === 'delete' && signedIn && <View style={panel}>
        <Text style={body}>Deleting your account permanently removes your profile, health logs, diet plans and chats. You lose access to passes and rewards. Financial records remain linked to a deleted customer for accounting. Settle your wallet and finish paid orders and consultations first.</Text>
        <Text style={body}>Current password</Text>
        <TextInput style={field} accessibilityLabel="Current password" secureTextEntry autoCapitalize="none" value={password} onChangeText={setPassword} />
        <Text style={body}>Type DELETE to confirm</Text>
        <TextInput style={field} accessibilityLabel="Type DELETE to confirm" value={confirmation} onChangeText={setConfirmation} autoCorrect={false} autoCapitalize="characters" />
        <AppButton label="Delete permanently" disabled={busy || !password || confirmation !== 'DELETE'} onPress={() =>
          Alert.alert('Delete your account?', 'This cannot be undone.', [
            { text: 'Keep account', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => run(erase) },
          ])} />
      </View>}
      {mode === 'passes' && passes && <>
        {active && signedIn && <View style={panel}>
          <Text style={title}>{active.plan.name}</Text>
          <Text style={body}>Active until {new Date(active.endDate).toLocaleDateString()}</Text>
          {active.autoRenew ? <AppButton label="Stop auto-renewal" variant="outline" disabled={busy} onPress={() =>
            Alert.alert('Stop renewal?', 'Access continues through the paid period.', [
              { text: 'Keep renewal', style: 'cancel' },
              { text: 'Stop renewal', onPress: () => run(async () => { await request('subscriptions/cancel', {}); await refresh(); }) },
            ])} /> : <Text style={body}>Auto-renewal off</Text>}
        </View>}
        {!passes.plans.length && <Text style={body}>No passes available today.</Text>}
        {passes.plans.map((plan: any) => <View key={plan.id} style={panel}>
          <Text style={title}>{plan.name}</Text><Text style={body}>{plan.description}</Text>
          {plan.benefits.map((item: string, i: number) => <Text key={i} style={body}>{item}</Text>)}
          {active?.planId !== plan.id && Object.values(plan.pricing).filter(Boolean).map((price: any) =>
            <AppButton key={price.period} disabled={busy} label={price.period + '  \u20B9' + price.price} onPress={!signedIn ? login : () => run(async () => {
              const key = plan.id + '/' + price.period;
              const idempotencyKey = checkouts.current[key] ||= generateClientUuid();
              const checkout = await request('subscriptions/checkout', { planId: plan.id, billingPeriod: price.period, idempotencyKey });
              await pay(checkout, plan.name);
              delete checkouts.current[key];
              await refresh(); await authActions.fetchMe();
            })} />)}
        </View>)}
      </>}
      {mode === 'care' && <>
        {signedIn && appointments.map(item => <View key={item.id} style={panel}>
          <Text style={title}>{item.dietitian.fullName}</Text>
          <Text style={body}>{item.scheduledDate.slice(0, 10)} {item.timeSlot} / {item.status}</Text>
          {item.dietPlan && <>
            <Text style={title}>{item.dietPlan.title}</Text>
            {item.dietPlan.meals?.map((meal: any) => <Text key={meal.id} style={body}>
              {meal.mealType} / {meal.foodName} / {meal.servingSize}
            </Text>)}
          </>}
          {item.status === 'CONFIRMED' && <AppButton label="Consultation messages" disabled={busy} onPress={() => run(() => openChat(item.id))} />}
          {chat === item.id && <>
            {messages.map(m => <Text key={m.id} style={body}>{m.senderId === user?.id ? 'You' : item.dietitian.fullName} / {m.content}</Text>)}
            <TextInput accessibilityLabel="Message" multiline style={field} value={draft} onChangeText={setDraft} />
            <AppButton label="Send message" disabled={busy || !draft.trim()} onPress={() => run(async () => {
              await request('consultations/' + encodeURIComponent(chat) + '/messages', { content: draft.trim() });
              setDraft(''); await openChat(chat);
            })} />
          </>}
        </View>)}
        {!busy && !error && !experts.length && <Text style={body}>No verified dietitians available.</Text>}
        {experts.map(profile => <View key={profile.id} style={panel}>
          <Text style={title}>{profile.fullName}</Text>
          <Text style={body}>{profile.qualifications}</Text>
          <Text style={body}>Online consultation / {'\u20B9'}{profile.consultationFee}</Text>
          <AppButton label="Find available times" disabled={busy} onPress={!signedIn ? login : () => run(async () => {
            setExpert(profile); await chooseDate(localDate(0), profile);
          })} />
          {expert?.id === profile.id && signedIn && <>
            <ScrollView horizontal contentContainerStyle={{ gap: 8 }}>
              {Array.from({ length: 14 }, (_, n) => localDate(n)).map(day => <AppButton key={day} disabled={busy} variant={day === date ? 'primary' : 'outline'}
                label={day} onPress={() => run(() => chooseDate(day, profile))} />)}
            </ScrollView>
            {!busy && !slots.length && <Text style={body}>No times on this date. Try another day.</Text>}
            {slots.map(time => <AppButton key={time} variant={slot === time ? 'primary' : 'outline'} disabled={busy} label={time} onPress={() => setSlot(time)} />)}
            {slot !== '' && <>
              <Text style={body}>What would you like help with? Enter at least 5 characters.</Text>
              <TextInput accessibilityLabel="Primary concern" style={field} multiline value={concern} onChangeText={text => setConcern(text.slice(0, 1000))} />
              <AppButton disabled={busy || concern.trim().length < 5} label={profile.consultationFee ? 'Pay with wallet' : 'Book free consultation'} onPress={() =>
                Alert.alert('Confirm booking', date + ' / ' + slot + ' / \u20B9' + profile.consultationFee, [
                  { text: 'Cancel', style: 'cancel' }, { text: 'Book', onPress: () => run(() => book('WALLET')) },
                ])} />
              {profile.consultationFee > 0 && <AppButton disabled={busy || concern.trim().length < 5} label="Continue to Razorpay" variant="outline" onPress={() => run(() => book('RAZORPAY'))} />}
            </>}
          </>}
        </View>)}
      </>}
    </ScrollView>
  </KeyboardAvoidingView>;
}
