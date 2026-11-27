import type { ReactNode } from 'react';

export type SheetEntry = { id: string; onClose: () => void; render: () => ReactNode };

/** Drag-to-close: past 30% of the sheet, or a downward fling faster than 1200 px/s. Dragging up never closes. */
export function shouldCloseOnRelease(offsetY: number, velocityY: number, sheetHeight: number): boolean {
  'worklet'; // runs inside the drag gesture on the UI thread
  if (offsetY <= 0) return false;
  return offsetY > sheetHeight * 0.3 || velocityY > 1200;
}

export function upsertSheet(stack: SheetEntry[], e: SheetEntry): SheetEntry[] {
  return stack.some(s => s.id === e.id) ? stack.map(s => (s.id === e.id ? e : s)) : [...stack, e];
}

export const removeSheet = (stack: SheetEntry[], id: string): SheetEntry[] => stack.filter(s => s.id !== id);
export const topSheet = (stack: SheetEntry[]): SheetEntry | undefined => stack[stack.length - 1];
