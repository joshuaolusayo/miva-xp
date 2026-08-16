import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { RequiresPermissions } from '@/common/decorators/permissions.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { RolesGuard } from '@/common/guards/roles.guard';
import { PermissionsGuard } from '@/common/guards/permissions.guard';
import { assertCentreAccess } from '@/common/utils/centre-scope.util';
import { AuthenticatedPrincipal } from '@/modules/auth/types/authenticated-principal.type';
import { ReportsService } from './reports.service';
import {
  CentreAttendanceQueryDto,
  ExamSummaryQueryDto,
  UniqueStudentsQueryDto,
  UtilisationQueryDto,
} from './dto/report-query.dto';

const ADMIN_ROLES = [UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN, UserRole.CENTRE_ADMIN];
const PLATFORM_ROLES = [UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN];

/**
 * Report data endpoints (spec sections 34-40). Attendance reports reuse the
 * monitoring module's AttendanceService; utilisation and unique-student
 * aggregation live in ReportsService. Export *jobs* live on ExportsController
 * under the same module — data here is JSON for the portal UI, exports are the
 * file pipeline.
 */
@ApiTags('Reports')
@ApiBearerAuth()
@Controller('reports')
@UseGuards(RolesGuard, PermissionsGuard)
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('exam-summary')
  @Roles(...PLATFORM_ROLES)
  @RequiresPermissions('attendance.view')
  examSummary(@Query() query: ExamSummaryQueryDto) {
    return this.reportsService.examSummary(query.examId);
  }

  @Get('centre-attendance')
  @Roles(...ADMIN_ROLES)
  @RequiresPermissions('attendance.view')
  centreAttendance(@Query() query: CentreAttendanceQueryDto, @CurrentUser() user: AuthenticatedPrincipal) {
    assertCentreAccess(user, query.centreId);
    return this.reportsService.centreAttendance(query.centreId, query.examId);
  }

  @Get('centre-utilisation')
  @Roles(...ADMIN_ROLES)
  @RequiresPermissions('attendance.view')
  centreUtilisation(@Query() query: UtilisationQueryDto, @CurrentUser() user: AuthenticatedPrincipal) {
    const centreIds = user.role === UserRole.CENTRE_ADMIN ? user.scopedCentreIds ?? [] : undefined;
    return this.reportsService.centreUtilisation({
      state: query.state,
      city: query.city,
      from: query.from ? new Date(query.from) : undefined,
      to: query.to ? new Date(query.to) : undefined,
      centreIds,
    });
  }

  @Get('unique-students')
  @Roles(...ADMIN_ROLES)
  @RequiresPermissions('attendance.view')
  uniqueStudents(@Query() query: UniqueStudentsQueryDto, @CurrentUser() user: AuthenticatedPrincipal) {
    if (query.centreId) assertCentreAccess(user, query.centreId);
    const centreIds = user.role === UserRole.CENTRE_ADMIN ? user.scopedCentreIds ?? [] : undefined;
    return this.reportsService.uniqueStudents({
      by: query.by,
      examId: query.examId,
      centreId: query.centreId,
      from: query.from ? new Date(query.from) : undefined,
      to: query.to ? new Date(query.to) : undefined,
      centreIds,
    });
  }
}
