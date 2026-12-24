import { useEffect, useSyncExternalStore } from 'react';
import { useRouter } from 'expo-router';
import { Banner } from '@/components/Banner';
import { dismissUpdate } from '@/update/updateCheck';
import { getUpdateState, hideBanner, runScheduledOnce, subscribeUpdate } from '@/update/updateDownload';

/** Home card for an update found by the monthly check (the check only runs when due and enabled). */
export function UpdateBanner() {
  const router = useRouter();
  const { release, banner } = useSyncExternalStore(subscribeUpdate, getUpdateState);
  useEffect(runScheduledOnce, []);
  if (!banner || !release) return null;
  const dismiss = () => { hideBanner(); dismissUpdate(release.version).catch(e => console.error('update dismiss failed', e)); };
  return <Banner icon="system-update" title={`Kosh ${release.version} is available`} body="Tap to update" pressLabel="Open update in Settings"
    onPress={() => router.push('/settings')} onDismiss={dismiss} dismissLabel="Dismiss update" />;
}
