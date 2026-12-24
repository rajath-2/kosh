import { useRef, useState } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

/** Floating buttons cover row amounts, so they step aside while scrolling down and return on scrolling up. */
export function useFabsOnScroll() {
  const [shown, setShown] = useState(true);
  const last = useRef(0);
  const onScroll = ({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = Math.min(Math.max(contentOffset.y, 0), Math.max(contentSize.height - layoutMeasurement.height, 0)); // ignore overscroll bounce
    if (Math.abs(y - last.current) < 12 && y > 0) return;
    setShown(y <= last.current);
    last.current = y;
  };
  return { shown, onScroll };
}
