import { scryptAsync } from '@noble/hashes/scrypt';
import { xchacha20poly1305 } from '@noble/ciphers/chacha';
import { getRandomBytes } from 'expo-crypto';

// Password-protected backup file. scrypt makes each password guess slow; XChaCha20-Poly1305 encrypts and
// authenticates, so a wrong password or a modified file is detected instead of importing garbage.
const FORMAT = 'kosh-encrypted-backup';
const KDF = { N: 2 ** 15, r: 8, p: 1, dkLen: 32 } as const; // ~32 MB, a second or two on a phone

export class WrongPasswordError extends Error {
  constructor() { super('Wrong password, or the backup file is damaged.'); this.name = 'WrongPasswordError'; }
}

type Envelope = { format: typeof FORMAT; v: 1; kdf: { name: 'scrypt'; N: number; r: number; p: number; salt: string }; cipher: 'xchacha20poly1305'; nonce: string; data: string };

const enc = new TextEncoder(), dec = new TextDecoder();
const toB64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const fromB64 = (s: string) => Uint8Array.from(atob(s), ch => ch.charCodeAt(0));
const key = (password: string, salt: Uint8Array, k: { N: number; r: number; p: number }) =>
  scryptAsync(enc.encode(password.normalize('NFKC')), salt, { ...k, dkLen: 32 });

export function isEncryptedBackup(text: string): boolean {
  try { return JSON.parse(text)?.format === FORMAT; } catch { return false; }
}

export async function encryptBackup(json: string, password: string, random: (n: number) => Uint8Array = getRandomBytes): Promise<string> {
  const salt = random(16), nonce = random(24);
  const data = xchacha20poly1305(await key(password, salt, KDF), nonce).encrypt(enc.encode(json));
  const env: Envelope = { format: FORMAT, v: 1, kdf: { name: 'scrypt', N: KDF.N, r: KDF.r, p: KDF.p, salt: toB64(salt) }, cipher: 'xchacha20poly1305', nonce: toB64(nonce), data: toB64(data) };
  return JSON.stringify(env);
}

/** The plain backup JSON; WrongPasswordError when the password is wrong or the file was altered. */
export async function decryptBackup(text: string, password: string): Promise<string> {
  const env = JSON.parse(text) as Envelope;
  if (env.format !== FORMAT || env.v !== 1 || env.kdf?.name !== 'scrypt' || env.cipher !== 'xchacha20poly1305') throw new Error('Unsupported backup format');
  if (!(env.kdf.N <= 2 ** 18 && env.kdf.r <= 16 && env.kdf.p <= 4)) throw new Error('Unsupported backup format'); // a crafted cost could freeze the app
  try {
    const k = await key(password, fromB64(env.kdf.salt), env.kdf);
    return dec.decode(xchacha20poly1305(k, fromB64(env.nonce)).decrypt(fromB64(env.data)));
  } catch { throw new WrongPasswordError(); }
}

/** Why an export password can't be used yet, or null when it's fine. */
export function passwordProblem(password: string, confirm: string): string | null {
  if (password.length < 8) return 'Use at least 8 characters.';
  if (password !== confirm) return "The passwords don't match.";
  return null;
}
