import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Request, Response } from 'express';

interface StructuredErrorBody {
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}

/**
 * Catches every unhandled exception (HttpException, Prisma errors, and
 * anything else) and normalises it into a single structured JSON shape so
 * both frontends can handle errors consistently. `details`/`hint` are
 * dev-only — never leak internals in production responses.
 */
@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const isDev = process.env.NODE_ENV !== 'production';

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_SERVER_ERROR';
    let message = 'Something went wrong. Please try again.';
    let details: Record<string, unknown> | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      code = HttpStatus[status] ?? 'ERROR';
      if (typeof body === 'string') {
        message = body;
      } else if (typeof body === 'object' && body !== null) {
        const b = body as Record<string, unknown>;
        message = (b.message as string) ?? exception.message;
        if (Array.isArray(b.message)) {
          details = { validationErrors: b.message };
          message = 'Validation failed';
        } else {
          // Pass through any other custom fields a handler threw alongside
          // `message` (e.g. `new BadRequestException({ message, rowErrors })`
          // from the CSV question import) so callers don't have to invent a
          // new top-level response shape per endpoint.
          const extra = Object.fromEntries(
            Object.entries(b).filter(([key]) => !['message', 'statusCode', 'error'].includes(key)),
          );
          if (Object.keys(extra).length > 0) details = extra;
        }
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      status = HttpStatus.BAD_REQUEST;
      code = 'DATABASE_ERROR';
      if (exception.code === 'P2002') {
        status = HttpStatus.CONFLICT;
        code = 'DUPLICATE_ENTRY';
        message = 'A record with these details already exists.';
      } else if (exception.code === 'P2025') {
        status = HttpStatus.NOT_FOUND;
        code = 'NOT_FOUND';
        message = 'The requested record was not found.';
      } else {
        message = 'A database error occurred.';
      }
      if (isDev) {
        details = { prismaCode: exception.code, hint: 'Run `npx prisma generate` if this references a new model.' };
      }
    } else if (exception instanceof Error) {
      message = isDev ? exception.message : message;
      if (isDev) details = { stack: exception.stack };
    }

    if (status >= 500) {
      this.logger.error(`${request.method} ${request.url} -> ${status}`, (exception as Error)?.stack);
    }

    const body: StructuredErrorBody = { error: { code, message, ...(details ? { details } : {}) } };
    response.status(status).json(body);
  }
}
