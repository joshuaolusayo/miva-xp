import { IoAdapter } from '@nestjs/platform-socket.io';
import { INestApplication } from '@nestjs/common';
import { createAdapter } from '@socket.io/redis-adapter';
import { ServerOptions } from 'socket.io';
import { Redis } from 'ioredis';

/**
 * Socket.IO adapter backed by Redis pub/sub (spec sections 59/80-83) so
 * real-time events fan out across backend instances. Instantiated in main.ts
 * only when REDIS_URL is set; otherwise the plain IoAdapter is used (single
 * instance, no extra moving parts).
 */
export class RedisIoAdapter extends IoAdapter {
  constructor(
    app: INestApplication,
    private readonly pubClient: Redis,
    private readonly subClient: Redis,
  ) {
    super(app);
  }

  createIOServer(port: number, options?: Partial<ServerOptions>): ReturnType<IoAdapter['createIOServer']> {
    const server = super.createIOServer(port, options);
    server.adapter(createAdapter(this.pubClient, this.subClient));
    return server;
  }
}
