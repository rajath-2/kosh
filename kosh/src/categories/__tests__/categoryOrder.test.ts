import { moveId, sortByOrder } from '../categoryOrder';

test('sortByOrder puts ordered ids first; unknown and new ones keep their place after', () => {
  const items = ['a', 'b', 'c', 'd'].map(id => ({ id }));
  expect(sortByOrder(items, ['c', 'gone', 'a']).map(x => x.id)).toEqual(['c', 'a', 'b', 'd']);
  expect(sortByOrder(items, []).map(x => x.id)).toEqual(['a', 'b', 'c', 'd']);
});

test('moveId swaps one step and stops at the ends', () => {
  expect(moveId(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
  expect(moveId(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c']);
  expect(moveId(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c']);
});
