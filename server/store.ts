import { env } from './env';

/**
 * Tiny key/value abstraction. Locally (and on a single long-running server) it
 * is an in-memory map; on Vercel it can use Upstash Redis REST / Vercel KV so a
 * background job and a later poll can see the same data across instances.
 */
export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  /** Returns true when the value was written. */
  set(key: string, value: string, ttlSeconds: number): Promise<boolean>;
  /** Set only when the key does not exist yet. Returns true when acquired. */
  setNX(key: string, value: string, ttlSeconds: number): Promise<boolean>;
}

class MemoryStore implements KeyValueStore {
  private readonly values = new Map<string, { value: string; expiresAt: number }>();

  private prune(): void {
    const now = Date.now();
    for (const [key, entry] of this.values) {
      if (entry.expiresAt <= now) this.values.delete(key);
    }
  }

  async get(key: string): Promise<string | null> {
    this.prune();
    return this.values.get(key)?.value ?? null;
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<boolean> {
    this.prune();
    this.values.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
    return true;
  }

  async setNX(key: string, value: string, ttlSeconds: number): Promise<boolean> {
    this.prune();
    if (this.values.has(key)) return false;
    this.values.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
    return true;
  }
}

class UpstashStore implements KeyValueStore {
  constructor(
    private readonly url: string,
    private readonly token: string,
  ) {}

  /** Upstash / Vercel KV REST: POST the command as a JSON array of arguments. */
  private async command(...args: Array<string | number>): Promise<unknown> {
    const response = await fetch(this.url, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) throw new Error(`KV request failed (${response.status})`);
    const body = (await response.json()) as { result?: unknown };
    return body.result;
  }

  async get(key: string): Promise<string | null> {
    const result = await this.command('GET', key);
    return typeof result === 'string' ? result : null;
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<boolean> {
    const result = await this.command('SET', key, value, 'EX', ttlSeconds);
    return result === 'OK';
  }

  async setNX(key: string, value: string, ttlSeconds: number): Promise<boolean> {
    const result = await this.command('SET', key, value, 'EX', ttlSeconds, 'NX');
    return result === 'OK';
  }
}

export const storeIsPersistent = Boolean(env.kvUrl && env.kvToken);

export const store: KeyValueStore = storeIsPersistent
  ? new UpstashStore(env.kvUrl, env.kvToken)
  : new MemoryStore();
