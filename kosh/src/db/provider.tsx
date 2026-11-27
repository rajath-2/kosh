import React, { createContext, useContext, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { database } from './index';
import { ensureSeeded } from './seed';

const DatabaseContext = createContext(database);
export const useDatabase = () => useContext(DatabaseContext);

export function DatabaseProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    (async () => {
      try {
        await ensureSeeded();
        setReady(true);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
  }, []);
  if (error) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <Text style={{ fontSize: 16, textAlign: 'center' }}>
          Kosh couldn't start its database:{'\n'}{error}
        </Text>
      </View>
    );
  }
  if (!ready) return null; // splash-level gate; onboarding/session gate comes in Task 28
  return <DatabaseContext.Provider value={database}>{children}</DatabaseContext.Provider>;
}
