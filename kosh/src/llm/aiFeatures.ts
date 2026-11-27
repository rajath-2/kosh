import AsyncStorage from '@react-native-async-storage/async-storage';

/** Each on-device AI feature has its own switch (all on by default); turning one off never affects the others. */
export type AiFeature = 'readMessages' | 'categorize' | 'insights';

const KEYS: Record<AiFeature, string> = {
  readMessages: 'aiReadMessages',
  categorize: 'aiCategorize',
  insights: 'modelInsightsEnabled', // pre-existing key: keeps the choice already made
};

export async function isAiFeatureOn(f: AiFeature): Promise<boolean> {
  return (await AsyncStorage.getItem(KEYS[f])) !== 'false';
}

export async function setAiFeatureOn(f: AiFeature, on: boolean): Promise<void> {
  await AsyncStorage.setItem(KEYS[f], String(on));
}
