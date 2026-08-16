import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';

export interface RecordAuditEventInput {
  actorId?: string | null;
  /** 'student' added in Phase 5 (student self-service selections, exam submissions). */
  actorType?: 'user' | 'centre' | 'student' | 'system';
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
  previousValue?: Record<string, unknown> | null;
  newValue?: Record<string, unknown> | null;
  ipAddress?: string | null;
}

/**
 * Writes to audit_log. Every write is fire-and-forget from the caller's
 * point of view (the AuditInterceptor never awaits this in a way that
 * blocks the response) but is itself awaited internally so failures are
 * logged rather than silently swallowed.
 *
 * Audit records are immutable to normal administrators — this service
 * intentionally exposes no update/delete methods.
 */
@Injectable()
export class AuditLogsService {
  private readonly logger = new Logger(AuditLogsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(input: RecordAuditEventInput): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          actorId: input.actorId ?? null,
          actorType: input.actorType ?? 'user',
          action: input.action,
          entityType: input.entityType,
          entityId: input.entityId ?? null,
          metadata: input.metadata as never,
          previousValue: input.previousValue as never,
          newValue: input.newValue as never,
          ipAddress: input.ipAddress ?? null,
        },
      });
    } catch (err) {
      // Never let audit logging break the primary request.
      this.logger.error(`Failed to record audit event "${input.action}"`, (err as Error)?.stack);
    }
  }

  async list(params: { page: number; pageSize: number; entityType?: string; actorId?: string }) {
    const { page, pageSize, entityType, actorId } = params;
    const where = {
      ...(entityType ? { entityType } : {}),
      ...(actorId ? { actorId } : {}),
    };

    const [total, items] = await this.prisma.$transaction([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { actor: { select: { id: true, name: true, email: true } } },
      }),
    ]);

    return { items, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
  }
}
