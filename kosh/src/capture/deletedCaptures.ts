import AsyncStorage from '@react-native-async-storage/async-storage';

// Messages behind transactions the user deleted, so reading the SMS inbox again doesn't bring them back.
// Only the source and a hash are kept, never the text.
const KEY = 'deletedCaptures';
const MAX = 1000;

export async function getDeletedCaptures(): Promise<string[]> {
  try { return JSON.parse((await AsyncStorage.getItem(KEY)) ?? '[]'); } catch { return []; }
}

export async function rememberDeleted(entries: string[]): Promise<void> {
  const sms = entries.filter(e => e.startsWith('sms:'));
  if (sms.length) await AsyncStorage.setItem(KEY, JSON.stringify([...(await getDeletedCaptures()), ...sms].slice(-MAX)));
}
