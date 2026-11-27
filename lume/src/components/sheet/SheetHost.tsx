import { createContext, Fragment, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { BlurTargetView } from 'expo-blur';
import { removeSheet, topSheet, upsertSheet, type SheetEntry } from './sheetLogic';

type Ctx = { target: RefObject<View | null>; set: (fn: (s: SheetEntry[]) => SheetEntry[]) => void };
const SheetCtx = createContext<Ctx | null>(null);

/**
 * Sheets render here, inside the app's own window (not RN Modal, which is a separate window), so their BlurView can
 * blur the live screen inside the BlurTargetView. Lives inside the theme/db/session providers so sheet content keeps them.
 */
export function SheetHostProvider({ children }: { children: ReactNode }) {
  const target = useRef<View | null>(null);
  const [stack, set] = useState<SheetEntry[]>([]);
  // Stable value: sheets re-register on every render of their owner; a new value here would re-render them in a loop.
  const value = useMemo(() => ({ target, set }), []);

  useEffect(() => {
    if (stack.length === 0) return; // no listener when nothing is open: back goes to the router
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { topSheet(stack)?.onClose(); return true; });
    return () => sub.remove();
  }, [stack]);

  return (
    <SheetCtx.Provider value={value}>
      {/* While a sheet is open, TalkBack must stay in it (RN Modal used to give this via its own window). */}
      <BlurTargetView ref={target} style={styles.fill} importantForAccessibility={stack.length ? 'no-hide-descendants' : 'auto'}>{children}</BlurTargetView>
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        {stack.map(e => <Fragment key={e.id}>{e.render()}</Fragment>)}
      </View>
    </SheetCtx.Provider>
  );
}

function useHost(): Ctx {
  const ctx = useContext(SheetCtx);
  if (!ctx) throw new Error('SheetHostProvider is missing above this component');
  return ctx;
}

export const useBlurTarget = (): RefObject<View | null> => useHost().target;

/** Shows `entry` in the host while non-null; removed when null or when the caller unmounts. */
export function useSheetRegistration(id: string, entry: Omit<SheetEntry, 'id'> | null): void {
  const { set } = useHost();
  useEffect(() => {
    if (entry) set(s => upsertSheet(s, { id, ...entry }));
    else set(s => removeSheet(s, id));
  });
  useEffect(() => () => set(s => removeSheet(s, id)), [id, set]);
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
