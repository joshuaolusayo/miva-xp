import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { AuthenticatedPrincipal } from '@/modules/auth/types/authenticated-principal.type';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
/** actorType values written to audit_log — 'student' added in Phase 5 (self-service selections, exam submissions). */
type AuditActorType = 'user' | 'centre' | 'student' | 'system';
/** Never persist credential-shaped fields into the audit trail, even redacted-in-name-only. */
const SENSITIVE_BODY_KEYS = new Set([
  'password',
  'newPassword',
  'currentPassword',
  'temporaryPassword',
  'token',
  'accessToken',
  'refreshToken',
]);

/**
 * Global fire-and-forget audit trail for every mutating admin request
 * (spec section 51). Runs AFTER the handler succeeds (2xx) — failed
 * requests are not recorded as having happened.
 *
 * `entityType`/`action` are derived from the controller/handler names
 * (e.g. CentresController.suspend -> entityType "centres", action
 * "centres.suspend"). This keeps every new module audited automatically
 * with zero per-route boilerplate; swap in an explicit @AuditAction()
 * decorator later if a module needs a friendlier action label.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly auditLogsService: AuditLogsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest();
    const method: string = request.method;

    if (!MUTATING_METHODS.has(method)) {
      return next.handle();
    }

    const controllerName = context.getClass().name.replace(/Controller$/, '');
    const entityType = controllerName
      .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
      .toLowerCase();
    const handlerName = context.getHandler().name;
    const action = `${entityType}.${handlerName}`;

    return next.handle().pipe(
      tap((result: unknown) => {
        const user = request.user as AuthenticatedPrincipal | undefined;
        const actorId = user?.principalType === 'user' ? user.sub : (user?.centreDbId ?? user?.sub ?? null);
        const actorType: AuditActorType = user?.principalType ?? 'system';
        const entityId = this.resolveEntityId(request, result);
        const body = this.sanitizeBody(request.body);

        void this.auditLogsService.record({
          actorId,
          actorType,
          action,
          entityType,
          entityId,
          ipAddress: request.ip ?? request.headers?.['x-forwarded-for'] ?? null,
          metadata: { method, path: request.originalUrl, ...(body ? { body } : {}) },
        });
      }),
    );
  }

  private resolveEntityId(request: { params?: Record<string, string> }, result: unknown): string | null {
    if (request.params?.id) return request.params.id;
    // Nested resource routes (e.g. `exams/:examId/questions/upload`) have no
    // plain `id` param — fall back to the first `*Id`-suffixed route param
    // instead of always recording `null` for every write under them.
    const idParamKey = Object.keys(request.params ?? {}).find((key) => /Id$/.test(key));
    if (idParamKey) return request.params![idParamKey];
    if (result && typeof result === 'object' && result !== null) {
      const r = result as Record<string, unknown>;
      if (typeof r.id === 'string') return r.id;
      // Some create/reset endpoints wrap the entity alongside a one-time
      // secret, e.g. `{ user, temporaryPassword }` / `{ centre,
      // temporaryPassword }` — without this, every such creation event
      // audit-logged a null entityId despite a real record existing.
      for (const value of Object.values(r)) {
        if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
          return (value as Record<string, unknown>).id as string;
        }
      }
    }
    return null;
  }

  /** Strips credential-shaped fields so request bodies (e.g. a suspend `reason`) can be safely recorded for the audit trail. */
  private sanitizeBody(body: unknown): Record<string, unknown> | undefined {
    if (!body || typeof body !== 'object') return undefined;
    const entries = Object.entries(body as Record<string, unknown>).filter(([key]) => !SENSITIVE_BODY_KEYS.has(key));
    return entries.length > 0 ? Object.fromEntries(entries) : undefined;
  }
}
