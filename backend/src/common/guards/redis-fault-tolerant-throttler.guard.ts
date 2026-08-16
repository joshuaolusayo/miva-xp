import { Injectable, Logger } from '@nestjs/common';
import { ThrottlerException, ThrottlerGuard } from '@nestjs/throttler';
import { ThrottlerRequest } from '@nestjs/throttler/dist/throttler.guard.interface';

/**
 * ThrottlerGuard variant that treats a Redis outage as "degraded, allow" rather
 * than failing the request. The stock guard has no try/catch around the storage
 * `increment` call, so once REDIS_URL is set a dead Redis would either hang
 * (commands buffered in ioredis' offline queue) or surface as a 500 — both
 * violate the "dead Redis must never take the API down" contract. Here any
 * storage failure logs loudly and lets the request through; when Redis is back
 * the shared counter resumes enforcing the limit (spec sections 52/59).
 */
@Injectable()
export class RedisFaultTolerantThrottlerGuard extends ThrottlerGuard {
  private readonly logger = new Logger('Throttler');

  override async handleRequest(requestProps: ThrottlerRequest): Promise<boolean> {
    try {
      return await super.handleRequest(requestProps);
    } catch (err) {
      if (err instanceof ThrottlerException) {
        // The limit was actually breached — never degrade those away.
        throw err;
      }
      this.logger.warn(
        `[throttler] storage unavailable — request allowed (degraded): ${err instanceof Error ? err.message : err}`,
      );
      return true;
    }
  }
}
