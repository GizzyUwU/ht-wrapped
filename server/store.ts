import { createClient } from 'redis';
import { env } from './env';

/**
 * Tiny key/value abstraction. Locally (and on a single long-running server) it
 * is an in-memory map; on Vercel it uses Redis (the Marketplace Redis
 * integration injects REDIS_URL) so a background job and a later poll can see
 * the same data across function instances.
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

function makeClient() {
  return createClient({
    url: env.redisUrl,
    ...(env.redisToken ? { password: env.redisToken } : {}),
    socket: {
      ...(env.redisTls ? { tls: true } : {}),
      reconnectStrategy: (retries) => Math.min(retries * 100, 2_000),
    },
  });
}

type Client = ReturnType<typeof makeClient>;

class RedisStore implements KeyValueStore {
  private clientPromise: Promise<Client> | null = null;

  private async connect(): Promise<Client> {
    const client = makeClient();
    client.on('error', (error: unknown) => {
      console.warn('[wrapped] redis error:', error instanceof Error ? error.message : error);
    });

    try {
      await client.connect();
    } catch (error) {
      this.clientPromise = null;
      throw error;
    }
    return client;
  }

  /** One shared connection per instance; retried on the next call if connect fails. */
  private client(): Promise<Client> {
    this.clientPromise ??= this.connect();
    return this.clientPromise;
  }

  async get(key: string): Promise<string | null> {
    const value = await (await this.client()).get(key);
    return typeof value === 'string' ? value : null;
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<boolean> {
    const result = await (await this.client()).set(key, value, {
      expiration: { type: 'EX', value: ttlSeconds },
    });
    return result === 'OK';
  }

  async setNX(key: string, value: string, ttlSeconds: number): Promise<boolean> {
    const result = await (await this.client()).set(key, value, {
      expiration: { type: 'EX', value: ttlSeconds },
      condition: 'NX',
    });
    return result === 'OK';
  }
}

export const storeIsPersistent = Boolean(env.redisUrl);

export const store: KeyValueStore = storeIsPersistent ? new RedisStore() : new MemoryStore();
