import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { Public } from '@/common/decorators/public.decorator';
import { PrismaService } from '@/prisma/prisma.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  async check(@Res() res: Response): Promise<void> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      res.status(HttpStatus.OK).json({ status: 'ok', database: 'connected', timestamp: new Date().toISOString() });
    } catch {
      res
        .status(HttpStatus.SERVICE_UNAVAILABLE)
        .json({ status: 'error', database: 'unreachable', timestamp: new Date().toISOString() });
    }
  }

  @Public()
  @Get('liveness')
  liveness(): { status: string } {
    return { status: 'ok' };
  }

  @Public()
  @Get('readiness')
  async readiness(@Res() res: Response): Promise<void> {
    await this.check(res);
  }
}
