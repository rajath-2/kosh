import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useRouter } from 'expo-router';
import { checkSmsPermissionAsync } from 'expo-sms-listener';
import { useDatabase } from '@/db/provider';
import { Banner } from '@/components/Banner';
import { dismissNudge, isNudgeDue } from '@/backup/BackupNudge';
import { hasNotificationAccess } from '@/capture/NotificationListener';
import { isNotificationCaptureOn, isSmsCaptureOn } from '@/capture/captureSettings';

const WORTH_BACKING_UP = 20; // transactions; a new user isn't nagged on day one

/** True when no source can reach Kosh although the user left at least one switched on (Android revoked access, say). */
async function captureBroken(): Promise<boolean> {
  const [notifOn, smsOn, notifOk, sms] = await Promise.all([isNotificationCaptureOn(), isSmsCaptureOn(), hasNotificationAccess(), checkSmsPermissionAsync()]);
  return (notifOn || smsOn) && !(notifOn && notifOk) && !(smsOn && sms.granted);
}

/** Home cards for things that fail quietly: capture that lost its permissions, and data with no recent backup. */
export function HomeNotices() {
  const db = useDatabase();
  const router = useRouter();
  const [broken, setBroken] = useState(false);
  const [backup, setBackup] = useState(false);
  useEffect(() => {
    const check = () => {
      captureBroken().then(setBroken).catch(e => console.error('capture check failed', e));
      Promise.all([isNudgeDue(), db.get('transactions').query().fetchCount()])
        .then(([due, n]) => setBackup(due && n >= WORTH_BACKING_UP)).catch(e => console.error('backup check failed', e));
    };
    check();
    const sub = AppState.addEventListener('change', s => { if (s === 'active') check(); });
    return () => sub.remove();
  }, [db]);
  const openSettings = () => router.push('/settings');
  return (
    <>
      {broken && <Banner alert icon="sync-problem" title="Kosh can't see new payments" body="Tap to allow SMS or notification access" onPress={openSettings} />}
      {backup && <Banner icon="backup" title="Back up your data" body="No backup in the last 30 days" onPress={openSettings} dismissLabel="Dismiss backup reminder"
        onDismiss={() => { setBackup(false); dismissNudge().catch(e => console.error('dismiss backup reminder failed', e)); }} />}
    </>
  );
}
