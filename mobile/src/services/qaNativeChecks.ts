// Only called by the local QA variant. No external push requests or user data.
let started = false;
export async function runNativeChecks() {
  if (started || process.env.EXPO_PUBLIC_LOCAL_QA !== '1') return;
  started = true;
  const checks: Record<string, () => Promise<boolean>> = {
    haptics: async () => {
      await require('expo-haptics').selectionAsync();
      return true;
    },
    notifications: async () => {
      const notifications = require('expo-notifications');
      await notifications.setNotificationChannelAsync('local-check', {
        name: 'Local QA', importance: notifications.AndroidImportance.LOW,
      });
      return (await notifications.getNotificationChannelAsync('local-check'))?.id === 'local-check';
    },
    reanimated: async () => {
      const value = require('react-native-reanimated').makeMutable(13);
      return value.value === 13;
    },
    worklets: async () => {
      const { executeOnUIRuntimeSync } = require('react-native-worklets');
      return executeOnUIRuntimeSync(() => {
        'worklet';
        return 12;
      })() === 12;
    },
    image: async () => {
      const { Image } = require('react-native');
      const source = Image.resolveAssetSource(require('../../assets/icon.png'));
      const manipulator = require('expo-image-manipulator');
      const result = await manipulator.manipulateAsync(source.uri, [{ resize: { width: 96 } }],
        { format: manipulator.SaveFormat.JPEG, compress: 0.55, base64: true });
      return result.width === 96 && result.base64?.startsWith('/9j/');
    },
  };
  for (const [name, run] of Object.entries(checks)) {
    try {
      console.info('NB_QA_NATIVE', name, await run() ? 'PASS' : 'FAIL');
    } catch {
      console.warn('NB_QA_NATIVE', name, 'ERROR');
    }
  }
}
