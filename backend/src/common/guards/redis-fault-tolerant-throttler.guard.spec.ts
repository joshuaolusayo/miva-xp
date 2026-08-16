import { Reflector } from '@nestjs/core';
import { ThrottlerException, ThrottlerModuleOptions } from '@nestjs/throttler';
import { RedisFaultTolerantThrottlerGuard } from './redis-fault-tolerant-throttler.guard';

const makeGuard = (storageService: { increment: jest.Mock }) => {
  const guard = new RedisFaultTolerantThrottlerGuard(
    { throttlers: [{ limit: 3, ttl: 60000 }] } as ThrottlerModuleOptions,
    storageService as never,
    new Reflector(),
  );
  return guard.onModuleInit().then(() => guard);
};

const requestProps = () => {
  const req = { headers: {}, ip: '127.0.0.1' };
  const res = { header: jest.fn() };
  const context = {
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
  };
  return {
    context,
    limit: 3,
    ttl: 60000,
    throttler: { limit: 3, ttl: 60000 },
    blockDuration: 60000,
    getTracker: async () => '127.0.0.1',
    generateKey: () => 'key',
  };
};

describe('RedisFaultTolerantThrottlerGuard', () => {
  it('delegates to the stock guard when storage is healthy', async () => {
    const storageService = {
      increment: jest.fn().mockResolvedValue({ totalHits: 1, timeToExpire: 60, isBlocked: false, timeToBlockExpire: 0 }),
    };
    const guard = await makeGuard(storageService);
    await expect(guard.handleRequest(requestProps() as never)).resolves.toBe(true);
    expect(storageService.increment).toHaveBeenCalledTimes(1);
  });

  it('lets the request through (degraded mode) when storage errors', async () => {
    const storageService = {
      increment: jest.fn().mockRejectedValue(new Error('Stream isn\'t writeable and enableOfflineQueue options is false')),
    };
    const guard = await makeGuard(storageService);
    await expect(guard.handleRequest(requestProps() as never)).resolves.toBe(true);
  });

  it('lets the request through when storage hangs then rejects (Redis down)', async () => {
    const storageService = {
      increment: jest.fn().mockRejectedValue(new Error('Redis is already being disposed')),
    };
    const guard = await makeGuard(storageService);
    await expect(guard.handleRequest(requestProps() as never)).resolves.toBe(true);
  });

  it('re-throws ThrottlerException when the limit is genuinely breached', async () => {
    const storageService = {
      increment: jest.fn().mockResolvedValue({ totalHits: 301, timeToExpire: 60, isBlocked: true, timeToBlockExpire: 60 }),
    };
    const guard = await makeGuard(storageService);
    await expect(guard.handleRequest(requestProps() as never)).rejects.toBeInstanceOf(ThrottlerException);
  });
});
