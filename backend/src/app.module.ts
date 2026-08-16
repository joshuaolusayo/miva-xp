import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { Redis } from 'ioredis';
import { REDIS_CLIENT, RedisModule } from '@/common/redis/redis.module';
import { RedisThrottlerStorage } from '@/common/redis/redis-throttler.storage';
import { RedisFaultTolerantThrottlerGuard } from '@/common/guards/redis-fault-tolerant-throttler.guard';
import { GlobalExceptionFilter } from '@/common/filters/global-exception.filter';
import { AuditInterceptor } from '@/common/interceptors/audit.interceptor';
import { MustChangePasswordInterceptor } from '@/common/interceptors/must-change-password.interceptor';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { PrismaModule } from '@/prisma/prisma.module';
import { HealthModule } from '@/health/health.module';
import { AuthModule } from '@/modules/auth/auth.module';
import { UsersModule } from '@/modules/users/users.module';
import { CentresModule } from '@/modules/centres/centres.module';
import { ExamsModule } from '@/modules/exams/exams.module';
import { StudentsModule } from '@/modules/students/students.module';
import { ExamAccessModule } from '@/modules/exam-access/exam-access.module';
import { ExamPeriodsModule } from '@/modules/exam-periods/exam-periods.module';
import { ExamSessionsModule } from '@/modules/exam-sessions/exam-sessions.module';
import { AnswersModule } from '@/modules/answers/answers.module';
import { AuditLogsModule } from '@/modules/audit-logs/audit-logs.module';
import { DevicesModule } from '@/modules/devices/devices.module';
import { RealtimeModule } from '@/modules/realtime/realtime.module';
import { MonitoringModule } from '@/modules/monitoring/monitoring.module';
import { ReportsModule } from '@/modules/reports/reports.module';
import { TestModule } from '@/test/test.module';
import { NotificationsModule } from '@/modules/notifications/notifications.module';

@Module({
  imports: [
    RedisModule,
    // Global rate limit (spec section 52). In-memory by default; when
    // REDIS_URL is set the same limit is shared across backend instances via
    // RedisThrottlerStorage (spec sections 59/80-83).
    ThrottlerModule.forRootAsync({
      imports: [RedisModule],
      inject: [REDIS_CLIENT],
      useFactory: (redis: Redis | null) => {
        const ttl = Number(process.env.THROTTLE_TTL_MS ?? 60000);
        const limit = Number(process.env.THROTTLE_LIMIT ?? 300);
        const throttlers = [{ ttl, limit }];
        return redis
          ? { throttlers, storage: new RedisThrottlerStorage(redis) }
          : { throttlers };
      },
    }),
    // Powers DevicesService's `device.summary-changed` / `device.blocked`
    // events, consumed by RealtimeGateway (decouples the two — no gateway
    // import inside DevicesModule).
    EventEmitterModule.forRoot(),
    // Backs RealtimeReconciliationService's stale-device sweep +
    // ExamSessionsExpiryService's overdue-session sweep.
    ScheduleModule.forRoot(),
    PrismaModule,
    HealthModule,
    TestModule,
    AuthModule,
    UsersModule,
    CentresModule,
    ExamsModule,
    StudentsModule,
    ExamAccessModule,
    ExamPeriodsModule,
    ExamSessionsModule,
    AnswersModule,
    AuditLogsModule,
    DevicesModule,
    RealtimeModule,
    MonitoringModule,
    ReportsModule,
    NotificationsModule,
    // MapsModule is imported inside CentresModule (its only current consumer),
    // not registered globally here.
  ],
  providers: [
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RedisFaultTolerantThrottlerGuard },
    { provide: APP_INTERCEPTOR, useClass: MustChangePasswordInterceptor },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
})
export class AppModule {}
