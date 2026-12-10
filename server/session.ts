import { env } from './env';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function resolveSecret(): string {
  if (env.sessionSecret) return env.sessionSecret;
  if (env.isProduction) {
    throw new Error('SESSION_SECRET is required in production. Generate one with: openssl rand -hex 32');
  }
  console.warn('[wrapped] SESSION_SECRET is not set - using an ephemeral development secret (sessions reset on restart).');
  return Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('hex');
}

const secret = resolveSecret();

let keyPromise: Promise<CryptoKey> | null = null;

function getKey(): Promise<CryptoKey> {
  keyPromise ??= crypto.subtle
    .digest('SHA-256', encoder.encode(secret))
    .then((hash) => crypto.subtle.importKey('raw', hash, 'AES-GCM', false, ['encrypt', 'decrypt']));
  return keyPromise;
}

/** Encrypt a value into a URL-safe string (AES-256-GCM). */
export async function seal(value: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await getKey(), encoder.encode(value)),
  );
  const combined = new Uint8Array(iv.length + ciphertext.length);
  combined.set(iv);
  combined.set(ciphertext, iv.length);
  return Buffer.from(combined).toString('base64url');
}

/** Decrypt a sealed value. Returns null when the value is missing or tampered with. */
export async function unseal(value: string | undefined | null): Promise<string | null> {
  if (!value) return null;
  try {
    const combined = Buffer.from(value, 'base64url');
    const iv = combined.subarray(0, 12);
    const ciphertext = combined.subarray(12);
    const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await getKey(), ciphertext);
    return decoder.decode(plaintext);
  } catch {
    return null;
  }
}
