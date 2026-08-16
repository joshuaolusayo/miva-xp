import { Global, Inject, Logger, Module, OnApplicationShutdown, Provider } from '@nestjs/common';
import { Redis } from 'ioredis';

/** Injected Redis client (null when REDIS_URL is unset — local dev / unit tests). */
export const REDIS_CLIENT = 'REDIS_CLIENT';

export function isRedisEnabled(): boolean {
  return Boolean(process.env.REDIS_URL);
}

export function createRedisClient(): Redis | null {
  if (!isRedisEnabled()) return null;
  // `enableOfflineQueue: false` + `maxRetriesPerRequest: 1` make commands fail
  // fast while Redis is down instead of buffering them, so
  // RedisFaultTolerantThrottlerGuard can fall through to allowing requests.
  const client = new Redis(process.env.REDIS_URL as string, {
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    lazyConnect: false,
  });
  client.on('error', (err) => {
    // A dead Redis must never take the API down with it — the throttler falls
    // through to allowing requests rather than 500ing (ioredis rejects, the
    // guards' try/catch degrades gracefully). Log loudly instead.
    new Logger('Redis').error(`[redis] connection error: ${err instanceof Error ? err.message : err}`);
  });
  return client;
}

const redisClientProvider: Provider = {
  provide: REDIS_CLIENT,
  useFactory: createRedisClient,
};

/**
 * Global Redis module. Provides a single `REDIS_CLIENT` (null when REDIS_URL
 * is unset) used by the throttler storage and — in production — the Socket.IO
 * Redis adapter. Deliberately does NOT force a Redis dependency on local dev:
 * every consumer must treat a null client as "degraded, in-memory mode".
 */
@Global()
@Module({
  providers: [redisClientProvider],
  exports: [REDIS_CLIENT],
})
export class RedisModule implements OnApplicationShutdown {
  constructor(@Inject(REDIS_CLIENT) private readonly client: Redis | null) {}

  onApplicationShutdown(): void {
    if (this.client) this.client.disconnect();
  }
}
