import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { database } from '@/db';
import { ensureSeeded } from '@/db/seed';
import { getDbEpoch, subscribeDbEpoch } from '@/db/resetEpoch';
import { recomputeAll } from '@/accounts/BalanceService';
import { runPairMatching, PAIR_WINDOW_MS } from '@/transfers/TransferService';
import { categorizationEngine } from '@/categorization/CategorizationEngine';
import { Redirect, Stack } from 'expo-router';
import { ThemeProvider } from '@/theme/theme';
import { DatabaseProvider } from '@/db/provider';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKoshTheme } from '@/theme/theme';
import { SheetHostProvider } from '@/components/sheet/SheetHost';
import { isOnboardingDone, onOnboardingDone } from '@/onboarding/onboardingState';
import notifee from 'react-native-notify-kit';
import { handleNotificationEvent } from '@/notifications/notificationEvents';
import { SessionGate } from '@/auth/SessionGate';
import { captureService } from '@/capture/CaptureService';
import { reconcileImports } from '@/capture/reconcile';
import { catchUpSms } from '@/capture/smsInbox';
import { scheduleBillReminders } from '@/reminders/billReminders';
import { cleanupOldApks } from '@/update/updateDownload';

const BATCH_THROTTLE_MS = 15 * 60 * 1000;

export default function RootLayout() {
  const [done, setDone] = useState<boolean | null>(null);
  const dbEpoch = useSyncExternalStore(subscribeDbEpoch, getDbEpoch); // remount observers after a backup import
  // Startup jobs need the system categories; on first launch they don't exist until seeding finishes.
  const [dbReady, setDbReady] = useState(false);
  useEffect(() => { ensureSeeded().then(() => setDbReady(true), () => {}); }, []); // failure is shown by DatabaseProvider

  // First-run gate (spec §4.1). Declarative <Redirect> avoids navigating before the root layout mounts.
  useEffect(() => {
    isOnboardingDone().then(setDone).catch(e => { console.error('onboarding flag read failed', e); setDone(false); });
    return onOnboardingDone(() => setDone(true));
  }, []);

  // Self-heal balances once per launch (after onboarding so the DB has accounts); non-blocking.
  useEffect(() => {
    if (done && dbReady) captureService.fixDirections().catch(e => console.error('direction repair failed', e)).then(() => reconcileImports(database)).catch(e => console.error('import repair failed', e)).then(() => recomputeAll(database)).catch(e => console.error('balance recompute failed', e));
  }, [done, dbReady]);

  useEffect(() => notifee.onForegroundEvent(e => { handleNotificationEvent(e); }), []);
  useEffect(cleanupOldApks, []); // filesystem only, no network

  // On every return to the app: pick up bank SMS that arrived while Android kept Kosh from running, then refresh bill reminders.
  useEffect(() => {
    if (!done || !dbReady) return;
    const run = () => { catchUpSms().catch(e => console.error('SMS catch-up failed', e)).then(() => scheduleBillReminders()); };
    if (AppState.currentState === 'active') run();
    const sub = AppState.addEventListener('change', s => { if (s === 'active') run(); });
    return () => sub.remove();
  }, [done, dbReady]);

  // Foreground pair matching: on mount, on becoming active, and every 5 min while active (no background task in Phase 1).
  useEffect(() => {
    if (!dbReady) return;
    const run = () => runPairMatching(database).catch(e => console.error('pair matching failed', e));
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => { run(); if (!timer) timer = setInterval(run, PAIR_WINDOW_MS); };
    const stop = () => { if (timer) clearInterval(timer); timer = null; };
    if (AppState.currentState === 'active') start();
    const sub = AppState.addEventListener('change', s => (s === 'active' ? start() : stop()));
    return () => { stop(); sub.remove(); };
  }, [dbReady]);

  // Foreground LLM categorization: on becoming active, throttled; the engine never overlaps itself and no-ops without a model.
  useEffect(() => {
    if (!dbReady) return;
    let last = 0;
    const run = () => {
      if (Date.now() - last < BATCH_THROTTLE_MS) return;
      last = Date.now();
      // Throttle only counts runs that actually happened (a fresh model download shouldn't wait 15 min).
      categorizationEngine.runBatch().then(n => { if (n === null) last = 0; }).catch(e => console.error('categorization batch failed', e));
    };
    if (AppState.currentState === 'active') run();
    const sub = AppState.addEventListener('change', s => { if (s === 'active') run(); });
    return () => sub.remove();
  }, [dbReady]);

  if (done === null) return null; // don't flash tabs before the flag is known

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider>
        <DatabaseProvider>
          <SessionGate>
            <SheetHostProvider>
              <BelowStatusBar>
                <Stack key={dbEpoch} screenOptions={{ headerShown: false }}>
                  <Stack.Screen name="(tabs)" />
                  <Stack.Screen name="onboarding" />
                </Stack>
              </BelowStatusBar>
            </SheetHostProvider>
            {!done && <Redirect href="/onboarding" />}
          </SessionGate>
        </DatabaseProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

// Edge-to-edge: every screen starts below the status bar (sheets render full-screen in SheetHost and pad their own insets).
function BelowStatusBar({ children }: { children: React.ReactNode }) {
  const c = useKoshTheme();
  const { top } = useSafeAreaInsets();
  return <View style={{ flex: 1, paddingTop: top, backgroundColor: c.background }}>{children}</View>;
}
