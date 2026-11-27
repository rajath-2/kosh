import { decryptBackup, encryptBackup, isEncryptedBackup, WrongPasswordError } from '../backupCrypto';

const plain = JSON.stringify({ version: 1, data: { transactions: [{ merchant_raw: 'Chai Point', amount: 25000 }] } });
const rnd = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 37 + 11) & 255); // deterministic for tests

test('round trip restores the exact backup, and the file reveals nothing of it', async () => {
  const file = await encryptBackup(plain, 'correct horse', rnd);
  expect(isEncryptedBackup(file)).toBe(true);
  expect(file).not.toMatch(/Chai Point|25000|transactions/);
  expect(await decryptBackup(file, 'correct horse')).toBe(plain);
});

test('wrong password is rejected with a clear error', async () => {
  const file = await encryptBackup(plain, 'correct horse', rnd);
  await expect(decryptBackup(file, 'wrong horse')).rejects.toBeInstanceOf(WrongPasswordError);
});

test('a tampered file is refused rather than imported', async () => {
  const env = JSON.parse(await encryptBackup(plain, 'pw-123456', rnd));
  const data = env.data as string;
  env.data = (data[5] === 'A' ? 'B' : 'A') + data.slice(1); // flip ciphertext bytes
  env.data = data.slice(0, 10) + (data[10] === 'A' ? 'B' : 'A') + data.slice(11);
  await expect(decryptBackup(JSON.stringify(env), 'pw-123456')).rejects.toBeInstanceOf(WrongPasswordError);
});

test('old unencrypted backups are recognised as such', () => {
  expect(isEncryptedBackup(plain)).toBe(false);
  expect(isEncryptedBackup('not json')).toBe(false);
});

test('export password rules: at least 8 characters, typed the same twice', () => {
  const { passwordProblem } = require('../backupCrypto');
  expect(passwordProblem('short', 'short')).toMatch(/8 characters/);
  expect(passwordProblem('long enough', 'long enougj')).toMatch(/match/);
  expect(passwordProblem('long enough', 'long enough')).toBeNull();
});
