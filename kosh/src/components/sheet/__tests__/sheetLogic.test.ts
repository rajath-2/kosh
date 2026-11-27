import { shouldCloseOnRelease, upsertSheet, removeSheet, topSheet, type SheetEntry } from '../sheetLogic';

const e = (id: string, tag = id): SheetEntry => ({ id, onClose: () => {}, render: () => tag });

test('drag release closes past 30% of the sheet height or on a fast downward fling, never when dragged up', () => {
  expect(shouldCloseOnRelease(0, 5000, 600)).toBe(false);
  expect(shouldCloseOnRelease(-20, 3000, 600)).toBe(false);
  expect(shouldCloseOnRelease(181, 0, 600)).toBe(true);
  expect(shouldCloseOnRelease(179, 0, 600)).toBe(false);
  expect(shouldCloseOnRelease(40, 1300, 600)).toBe(true);
});

test('opening the same sheet twice keeps one entry with the latest content (double-tap opener)', () => {
  const s = upsertSheet(upsertSheet([], e('a', 'first')), e('a', 'second'));
  expect(s).toHaveLength(1);
  expect(s[0].render()).toBe('second');
});

test('sheet stack keeps open order; top is the newest; removing an unknown id changes nothing', () => {
  const s = upsertSheet(upsertSheet([], e('a')), e('b'));
  expect(s.map(x => x.id)).toEqual(['a', 'b']);
  expect(topSheet(s)!.id).toBe('b');
  expect(topSheet([])).toBeUndefined();
  expect(removeSheet(s, 'zzz').map(x => x.id)).toEqual(['a', 'b']);
  expect(removeSheet(s, 'b').map(x => x.id)).toEqual(['a']);
});
