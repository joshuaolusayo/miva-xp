import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { Redis } from 'ioredis';
import { AppModule } from './app.module';
import { validateEnv } from '@/common/config/env-validation';
import { RedisIoAdapter } from '@/common/redis/redis-io.adapter';
import { isRedisEnabled } from '@/common/redis/redis.module';
import { EmptyStringToNullPipe } from '@/common/pipes/empty-string-to-null.pipe';

async function bootstrap() {
  validateEnv();

  const app = await NestFactory.create(AppModule, { cors: false });

  app.use(helmet());
  app.use(cookieParser());
  app.setGlobalPrefix('api/v1');
  // RealtimeGateway (Phase 3) connects directly to the backend's root, not
  // through the /api/v1 prefix above — Socket.IO owns its own path.
  // When REDIS_URL is set, pub/sub adapters fan events out across backend
  // instances (spec sections 59/80-83); otherwise single-instance in-memory.
  if (isRedisEnabled()) {
    const pubClient = new Redis(process.env.REDIS_URL as string, { maxRetriesPerRequest: 20 });
    const subClient = pubClient.duplicate();
    app.useWebSocketAdapter(new RedisIoAdapter(app, pubClient, subClient));
    new Logger('Redis').log(`Socket.IO pub/sub + throttler storage backed by ${process.env.REDIS_URL}`);
  } else {
    app.useWebSocketAdapter(new IoAdapter(app));
  }

  const allowedOrigins = [process.env.MANAGEMENT_PORTAL_URL, process.env.STUDENT_PORTAL_URL].filter(
    (v): v is string => Boolean(v),
  );
  // In dev, also accept any LAN IP so other devices on the network can reach
  // the portals and the device-simulator page without CORS rejections.
  const devOriginPattern = process.env.NODE_ENV !== 'production'
    ? /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/
    : null;
  app.enableCors({
    origin: (origin, cb) => {
      if (!origin || allowedOrigins.includes(origin) || (devOriginPattern && devOriginPattern.test(origin))) {
        cb(null, true);
      } else {
        cb(null, false);
      }
    },
    credentials: true,
  });

  app.useGlobalPipes(
    new EmptyStringToNullPipe(),
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );

  if (process.env.NODE_ENV !== 'production') {
    const config = new DocumentBuilder()
      .setTitle('MIVA CBT Platform API')
      .setDescription('Examination & CBT Centre Management Platform — Phase 1 foundation')
      .setVersion('0.1.0')
      .addBearerAuth()
      .addTag('Authentication')
      .addTag('Users')
      .addTag('Centres')
      .addTag('Examinations')
      .addTag('Audit Logs')
      .addTag('Reports')
      .addTag('Health')
      .build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document);
  }

  const port = process.env.PORT ?? 4001;
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`[bootstrap] MIVA CBT backend listening on :${port} (prefix: /api/v1)`);
}

bootstrap();
