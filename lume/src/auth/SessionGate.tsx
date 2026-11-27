import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { useLumeTheme } from '@/theme/theme';
import { spacing, typography } from '@/theme/tokens';
import { clearBackgrounded, deviceLockAvailable, gateDecision, isAppLockEnabled, markBackgrounded, requestUnlock, shouldRequireUnlock, type Probe } from './AppLock';
import { LumeButton } from '@/components/LumeButton';

// Wraps the app. Starts locked so no content flashes before the cold-start check resolves.
export function SessionGate({ children }: { children: ReactNode }) {
  const c = useLumeTheme();
  const [locked, setLocked] = useState(true);
  const prompting = useRef(false);
  const backgroundedAt = useRef<number | null>(null); // in-memory so resume locks synchronously
  const enabled = useRef(true); // cached; refreshed on every settle/background

  const unlock = useCallback(async () => {
    if (prompting.current) return;
    prompting.current = true;
    try {
      if (await requestUnlock()) {
        setLocked(false);
        backgroundedAt.current = null;
        clearBackgrounded().catch(e => console.error('clearBackgrounded failed', e));
      }
    } catch (e) { console.error('unlock failed', e); } // stays locked; retry button remains
    finally { prompting.current = false; }
  }, []);

  // Confirm asynchronously; errors fail closed (see gateDecision).
  const settle = useCallback(async () => {
    const en: Probe = await isAppLockEnabled().catch(e => { console.error('app lock read failed', e); return 'error' as const; });
    enabled.current = en !== false;
    const dev: Probe = en === false ? true : await deviceLockAvailable().catch(e => { console.error('device lock check failed', e); return 'error' as const; });
    if (gateDecision(en, dev) === 'unlock') { setLocked(false); return; }
    setLocked(true);
    unlock();
  }, [unlock]);

  useEffect(() => {
    clearBackgrounded().catch(e => console.error('clearBackgrounded failed', e)); // stale value from a previous run
    settle();
    const sub = AppState.addEventListener('change', s => {
      if (s === 'background') {
        backgroundedAt.current = Date.now();
        markBackgrounded().catch(e => console.error('markBackgrounded failed', e));
        isAppLockEnabled().then(v => { enabled.current = v; }).catch(() => { /* keep cached */ });
      } else if (s === 'active' && !prompting.current) {
        if (shouldRequireUnlock({ appLockEnabled: enabled.current, lastBackgroundAt: backgroundedAt.current, now: Date.now() })) {
          setLocked(true); // synchronous: cover before content paints
          settle();
        }
      }
    });
    return () => sub.remove();
  }, [settle]);

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }} importantForAccessibility={locked ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={locked}>
        {children}
      </View>
      {locked && (
        <View style={[StyleSheet.absoluteFill, styles.cover, { backgroundColor: c.background }]} accessibilityViewIsModal>
          <Text style={[typography.headlineMdMobile, { color: c.onBackground }]}>Kosh is locked</Text>
          <LumeButton label="Unlock" onPress={unlock} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { alignItems: 'center', justifyContent: 'center', gap: spacing.stackGapSm, zIndex: 1000, elevation: 1000 },
});
