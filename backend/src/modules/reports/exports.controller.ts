import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Response } from 'express';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { RequiresPermissions } from '@/common/decorators/permissions.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { RolesGuard } from '@/common/guards/roles.guard';
import { PermissionsGuard } from '@/common/guards/permissions.guard';
import { AuthenticatedPrincipal } from '@/modules/auth/types/authenticated-principal.type';
import { ExportsService } from './exports.service';
import { CreateExportDto, ExportsListQueryDto } from './dto/report-query.dto';

const ADMIN_ROLES = [UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN, UserRole.CENTRE_ADMIN];

/**
 * Async export pipeline (spec sections 46-47): request → poll → download.
 * Creation returns 202 with the queued job; the worker in ExportsService
 * turns it into a CSV/XLSX file whose READY row is served by GET :id/download
 * with Content-Disposition attachment. GET routes are exempt from the global
 * AuditInterceptor (only the POST is audited), so file generation is logged
 * once per export job.
 */
@ApiTags('Reports')
@ApiBearerAuth()
@Controller('reports/exports')
@UseGuards(RolesGuard, PermissionsGuard)
export class ExportsController {
  constructor(private readonly exportsService: ExportsService) {}

  @Post()
  @Roles(...ADMIN_ROLES)
  @RequiresPermissions('attendance.export')
  @HttpCode(202)
  create(@Body() dto: CreateExportDto, @CurrentUser() user: AuthenticatedPrincipal) {
    const scopedCentreIds = user.role === UserRole.CENTRE_ADMIN ? user.scopedCentreIds ?? [] : undefined;
    return this.exportsService.create(user.sub, user.role ?? '', scopedCentreIds, {
      reportType: dto.reportType,
      format: dto.format ?? 'CSV',
      params: dto.params ?? {},
    });
  }

  @Get()
  @Roles(...ADMIN_ROLES)
  @RequiresPermissions('attendance.export')
  list(@Query() query: ExportsListQueryDto, @CurrentUser() user: AuthenticatedPrincipal) {
    return this.exportsService.list(user.sub, user.role ?? '', query.page ?? 1, query.pageSize ?? 20);
  }

  @Get(':id')
  @Roles(...ADMIN_ROLES)
  @RequiresPermissions('attendance.export')
  get(@Param('id') id: string, @CurrentUser() user: AuthenticatedPrincipal) {
    return this.exportsService.get(user.sub, user.role ?? '', id);
  }

  @Get(':id/download')
  @Roles(...ADMIN_ROLES)
  @RequiresPermissions('attendance.export')
  async download(@Param('id') id: string, @CurrentUser() user: AuthenticatedPrincipal, @Res({ passthrough: true }) res: Response) {
    const { buffer, fileName, mimeType } = await this.exportsService.download(user.sub, user.role ?? '', id);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('Content-Length', String(buffer.length));
    return new StreamableFile(buffer);
  }
}
