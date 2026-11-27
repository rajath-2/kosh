import { ScrollView, Text } from 'react-native';
import { useLumeTheme } from '@/theme/theme';
import { typography } from '@/theme/tokens';
import { styles } from '@/components/settings/common';
import { AccountsSection } from '@/components/settings/AccountsSection';
import { ContactsSection } from '@/components/settings/ContactsSection';
import { CategoriesSection } from '@/components/settings/CategoriesSection';
import { BudgetsSection } from '@/components/settings/BudgetsSection';
import { AppLockRow } from '@/components/settings/AppLockRow';
import { BackupSection } from '@/components/settings/BackupSection';
import { PermissionsSection } from '@/components/settings/PermissionsSection';
import { ModelRow } from '@/components/settings/ModelRow';
import { AboutSection } from '@/components/settings/AboutSection';

export default function SettingsScreen() {
  const c = useLumeTheme();
  return (
    <ScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.container}>
      <Text style={[typography.headlineMdMobile, { color: c.onBackground }]}>Settings</Text>
      <AccountsSection />
      <ContactsSection />
      <CategoriesSection />
      <BudgetsSection />
      <AppLockRow />
      <BackupSection />
      <PermissionsSection />
      <ModelRow />
      <AboutSection />
    </ScrollView>
  );
}
