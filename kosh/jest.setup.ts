// The real `@/db` singleton builds a native SQLite adapter at import and crashes under jest,
// so it is stubbed globally. Touching `database` fails loudly; tests pass a db explicitly.
jest.mock('@/db', () => ({
  get database() {
    throw new Error('real @/db is unavailable under jest — pass a db from src/test/db.ts');
  },
}));

// Native module; ingest() fires the fallback notification, which must be inert under jest.
jest.mock('react-native-notify-kit', () => ({
  __esModule: true,
  default: { createChannel: jest.fn(async () => 'fallback'), displayNotification: jest.fn(async () => 'id'), cancelNotification: jest.fn(async () => {}), requestPermission: jest.fn(async () => ({})), createTriggerNotification: jest.fn(async () => 'id'), getTriggerNotificationIds: jest.fn(async () => []), cancelTriggerNotifications: jest.fn(async () => {}), getInitialNotification: jest.fn(async () => null), onBackgroundEvent: jest.fn(), onForegroundEvent: jest.fn(() => () => {}) },
  EventType: { PRESS: 1, ACTION_PRESS: 2 },
  TriggerType: { TIMESTAMP: 0 },
  AndroidImportance: { DEFAULT: 3, HIGH: 4 },
  AndroidVisibility: { PRIVATE: 0 },
}));

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
