import { useEffect } from 'react';
import { Tabs, useRouter } from 'expo-router';
import notifee from 'react-native-notify-kit';
import { NO_FILTER } from '@/components/HistoryFilterSheet';
import { onOpenRequest, requestOpen, takeOpenRequest } from '@/notifications/openRequest';
import { TabBar } from '@/navigation/TabBar';

export default function TabsLayout() {
  const router = useRouter();
  // Tapping a categorize notification opens that transaction in History.
  useEffect(() => {
    const go = () => {
      const txn = takeOpenRequest();
      if (txn) router.navigate({ pathname: '/history', params: { ...NO_FILTER, txn } });
    };
    go();
    notifee.getInitialNotification().then(n => {
      const id = n?.notification.data?.transactionId;
      if (typeof id === 'string') requestOpen(id);
    }).catch(e => console.error('initial notification read failed', e));
    return onOpenRequest(go);
  }, [router]);
  return (
    <Tabs tabBar={props => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="history" options={{ title: 'History' }} />
      <Tabs.Screen name="transfers" options={{ title: 'Transfer' }} />
      <Tabs.Screen name="trends" options={{ title: 'Trends' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
}
