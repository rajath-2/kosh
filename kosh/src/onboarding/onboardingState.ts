import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'onboardingDone';
const listeners = new Set<() => void>();
export const isOnboardingDone = async (): Promise<boolean> => (await AsyncStorage.getItem(KEY)) === '1';
export const markOnboardingDone = async (): Promise<void> => {
  await AsyncStorage.setItem(KEY, '1');
  listeners.forEach(l => l());
};
export const onOnboardingDone = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
