import { normalizeMerchantKey } from '../merchantKey';

test('normalizes whitespace and punctuation', () => {
  expect(normalizeMerchantKey('ZOMATO/NEWDELHI/IN')).toBe('zomato_newdelhi_in');
  expect(normalizeMerchantKey('  Blue Tokai  Coffee ')).toBe('blue_tokai_coffee');
  expect(normalizeMerchantKey('Ramesh-ji@ybl')).toBe('ramesh_ji_ybl');
});

test('empty or non-Latin input yields empty key (map-write guard depends on it)', () => {
  expect(normalizeMerchantKey('')).toBe('');
  expect(normalizeMerchantKey('पेटीएम')).toBe('');
});
