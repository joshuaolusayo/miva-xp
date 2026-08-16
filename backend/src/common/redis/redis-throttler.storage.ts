import { ThrottlerStorage } from '@nestjs/throttler';
import { ThrottlerStorageRecord } from '@nestjs/throttler/dist/throttler-storage-record.interface';

/**
 * The minimum Redis surface the throttler needs. Kept narrow so the spec can
 * fake it without pulling in an ioredis mock — ioredis' real API is a superset
 * of this.
 */
export interface RedisLike {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: 'PX', ttlMs: number): Promise<unknown>;
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<number>;
  ttl(key: string): Promise<number>;
}

/**
 * Redis-backed throttler storage (spec sections 52/59) — swaps the default
 * in-memory `ThrottlerStorageService` for one shared across backend instances
 * so the rate limit holds even under multi-instance deployment. The key passed
 * in is already a sha256 of route+handler+tracker, so collisions with any
 * other Redis key space are practically impossible.
 *
 * Semantics mirror @nestjs/throttler's in-memory storage exactly (see
 * ThrottlerStorageService.increment): a hits counter that decays after `ttl`,
 * and a separate block marker that expires after `blockDuration` once the
 * limit is breached. When REDIS_URL is unset the module never constructs this
 * and the in-memory default is used instead, so local dev and the unit-test
 * suite keep working without a Redis server.
 */
export class RedisThrottlerStorage implements ThrottlerStorage {
  constructor(private readonly redis: RedisLike) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const base = `throttler:${throttlerName}:${key}`;
    const hitsKey = `${base}:hits`;
    const expiresKey = `${base}:expires`;
    const blockedKey = `${base}:blocked`;

    const blockedTtl = await this.redis.ttl(blockedKey);
    if (blockedTtl > 0) {
      const totalHits = Number((await this.redis.get(hitsKey)) ?? '0') || 0;
      const expiresAt = Number((await this.redis.get(expiresKey)) ?? '0') || 0;
      return {
        totalHits,
        timeToExpire: Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000)),
        isBlocked: true,
        timeToBlockExpire: blockedTtl,
      };
    }

    let expiresAt = Number((await this.redis.get(expiresKey)) ?? '0') || 0;
    let timeToExpire = Math.ceil((expiresAt - Date.now()) / 1000);
    if (timeToExpire <= 0) {
      // Fresh (or expired) window — start a new counting period.
      expiresAt = Date.now() + ttl;
      await this.redis.set(expiresKey, String(expiresAt), 'PX', ttl);
      timeToExpire = Math.ceil(ttl / 1000);
    }

    const totalHits = await this.redis.incr(hitsKey);
    if (totalHits === 1) {
      await this.redis.expire(hitsKey, Math.ceil(ttl / 1000));
    }

    const isBlocked = totalHits > limit;
    let timeToBlockExpire = 0;
    if (isBlocked) {
      await this.redis.set(blockedKey, '1', 'PX', blockDuration);
      timeToBlockExpire = Math.ceil(blockDuration / 1000);
    }

    return { totalHits, timeToExpire, isBlocked, timeToBlockExpire };
  }
}
