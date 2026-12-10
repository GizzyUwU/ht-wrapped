import { hackatime } from './hackatime';

interface Avatar {
  bytes: Uint8Array;
  contentType: string;
  expiresAt: number;
}

const cache = new Map<string, Avatar>();
const CACHE_TTL_MS = 60 * 60 * 1000;
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_ENTRIES = 500;

async function tokenKey(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Buffer.from(digest).toString('hex').slice(0, 32);
}

/** Keep the avatar proxy from being pointed at internal hosts. */
function isSafeRemoteUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;

    const host = url.hostname.toLowerCase();
    return !(
      host === 'localhost' ||
      host.endsWith('.local') ||
      host === '0.0.0.0' ||
      host === '[::1]' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.startsWith('169.254.')
    );
  } catch {
    return false;
  }
}

async function loadImage(url: string): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  if (url.startsWith('data:')) {
    const match = /^data:(image\/[a-z0-9.+-]+);base64,([a-z0-9+/=\s]+)$/i.exec(url);
    if (!match) return null;

    const bytes = new Uint8Array(Buffer.from(match[2]!, 'base64'));
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_BYTES) return null;
    return { bytes, contentType: match[1]! };
  }

  if (!isSafeRemoteUrl(url)) return null;

  const response = await fetch(url, {
    headers: { accept: 'image/*' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) return null;

  // Redirects are followed (GitHub avatars 302 to their CDN), but the final
  // location must not land on an internal host.
  if (response.url && !isSafeRemoteUrl(response.url)) return null;

  const contentType = response.headers.get('content-type')?.split(';')[0]?.trim() ?? '';
  if (!contentType.startsWith('image/')) return null;

  const declared = Number(response.headers.get('content-length') ?? 0);
  if (declared > MAX_BYTES) return null;

  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_BYTES) return null;

  return { bytes, contentType };
}

/**
 * Resolves the Hackatime profile photo (which is the Slack avatar when set,
 * then GitHub, then a generated identicon) and falls back to GitHub.
 */
export async function getAvatar(token: string): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  const key = await tokenKey(token);
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached;
  if (cached) cache.delete(key);

  const remember = (image: { bytes: Uint8Array; contentType: string }) => {
    cache.set(key, { ...image, expiresAt: Date.now() + CACHE_TTL_MS });
    if (cache.size > MAX_ENTRIES) {
      const oldest = cache.keys().next().value;
      if (oldest) cache.delete(oldest);
    }
    return image;
  };

  // Hackatime's profile photo is already the Slack avatar when one is set.
  // Only fall back to `me` (and GitHub) when it is missing or unfetchable.
  const apiKey = await hackatime.apiKey(token).catch(() => token);
  const profile = await hackatime.profile(apiKey).catch(() => null);
  const photo = profile?.data.photo?.trim();

  if (photo) {
    try {
      const image = await loadImage(photo);
      if (image) return remember(image);
    } catch {
      // Fall through to GitHub.
    }
  }

  const me = await hackatime.me(token).catch(() => null);
  if (me?.github_username) {
    try {
      const image = await loadImage(`https://github.com/${encodeURIComponent(me.github_username)}.png?size=240`);
      if (image) return remember(image);
    } catch {
      // Nothing else to try.
    }
  }

  return null;
}
