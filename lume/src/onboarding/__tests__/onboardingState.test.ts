jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
import { isOnboardingDone, markOnboardingDone } from '../onboardingState';

test('onboarding flag defaults false and persists once marked', async () => {
  expect(await isOnboardingDone()).toBe(false);
  await markOnboardingDone();
  expect(await isOnboardingDone()).toBe(true);
});
