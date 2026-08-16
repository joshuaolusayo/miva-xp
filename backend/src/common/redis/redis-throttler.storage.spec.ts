import { RedisLike, RedisThrottlerStorage } from './redis-throttler.storage';

/** Minimal in-memory fake matching the RedisLike surface (mirrors real Redis TTL/INCR semantics). */
class FakeRedis implements RedisLike {
  store = new Map<string, { value: string; expiresAt: number | null }>();

  private rawGet(key: string): { value: string; expiresAt: number | null } | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      return undefined;
    }
    return entry;
  }

  async get(key: string): Promise<string | null> {
    return this.rawGet(key)?.value ?? null;
  }

  async set(key: string, value: string, _mode: 'PX', ttlMs: number): Promise<unknown> {
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
    return 'OK';
  }

  async incr(key: string): Promise<number> {
    const entry = this.rawGet(key);
    const next = (entry ? Number(entry.value) || 0 : 0) + 1;
    this.store.set(key, { value: String(next), expiresAt: entry?.expiresAt ?? null });
    return next;
  }

  async expire(key: string, seconds: number): Promise<number> {
    const entry = this.rawGet(key);
    if (!entry) return 0;
    entry.expiresAt = Date.now() + seconds * 1000;
    return 1;
  }

  async ttl(key: string): Promise<number> {
    const entry = this.rawGet(key);
    if (!entry || entry.expiresAt === null) return -1;
    return Math.max(0, Math.ceil((entry.expiresAt - Date.now()) / 1000));
  }
}

describe('RedisThrottlerStorage', () => {
  const TTL = 60_000;
  const LIMIT = 5;
  const BLOCK = 60_000;

  let redis: FakeRedis;
  let storage: RedisThrottlerStorage;

  beforeEach(() => {
    redis = new FakeRedis();
    storage = new RedisThrottlerStorage(redis);
  });

  it('increments hits within a window and never blocks below the limit', async () => {
    for (let i = 1; i <= LIMIT; i += 1) {
      const record = await storage.increment('key-a', TTL, LIMIT, BLOCK, 'default');
      expect(record.totalHits).toBe(i);
      expect(record.isBlocked).toBe(false);
      expect(record.timeToExpire).toBeGreaterThan(0);
    }
  });

  it('blocks once the limit is breached and keeps serving the block until it expires', async () => {
    for (let i = 1; i <= LIMIT + 2; i += 1) {
      const record = await storage.increment('key-b', TTL, LIMIT, BLOCK, 'default');
      // While blocked the hit count freezes at limit+1 (mirrors the in-memory storage).
      expect(record.totalHits).toBe(Math.min(i, LIMIT + 1));
      expect(record.isBlocked).toBe(i > LIMIT);
    }

    // While blocked, hits are not incremented (mirrors the in-memory storage).
    const blocked = await storage.increment('key-b', TTL, LIMIT, BLOCK, 'default');
    expect(blocked.isBlocked).toBe(true);
    expect(blocked.totalHits).toBe(LIMIT + 1);
    expect(blocked.timeToBlockExpire).toBeGreaterThan(0);
  });

  it('uses an independent window per key (per route + tracker)', async () => {
    await storage.increment('route-x', TTL, LIMIT, BLOCK, 'default');
    await storage.increment('route-x', TTL, LIMIT, BLOCK, 'default');
    const fresh = await storage.increment('route-y', TTL, LIMIT, BLOCK, 'default');
    expect(fresh.totalHits).toBe(1);
    expect(fresh.isBlocked).toBe(false);
  });

  it('starts a fresh window once the old window expires', async () => {
    await storage.increment('key-c', TTL, LIMIT, BLOCK, 'default');
    // Expire the window + hits keys outright, simulating the TTL elapsing.
    for (const key of redis.store.keys()) redis.store.delete(key);

    const record = await storage.increment('key-c', TTL, LIMIT, BLOCK, 'default');
    expect(record.totalHits).toBe(1);
    expect(record.isBlocked).toBe(false);
  });
});
