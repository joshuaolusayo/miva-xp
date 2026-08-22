import { Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { RolesGuard } from '@/common/guards/roles.guard';
import { assertCentreAccess } from '@/common/utils/centre-scope.util';
import { AuthenticatedPrincipal } from '@/modules/auth/types/authenticated-principal.type';
import { AlertsQueryDto } from './dto/alerts-query.dto';
import { CentreMonitoringListQueryDto } from './dto/centre-monitoring-list-query.dto';
import { LiveSessionsQueryDto } from './dto/live-sessions-query.dto';
import { StudentRosterQueryDto } from './dto/student-roster-query.dto';
import { AttendanceRosterService } from './attendance-roster.service';
import { AttendanceService } from './attendance.service';
import { MonitoringAlertsService } from './monitoring-alerts.service';
import { MonitoringService } from './monitoring.service';

const ADMIN_ROLES = [UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN, UserRole.CENTRE_ADMIN];
const PLATFORM_ROLES = [UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN];

/**
 * Read-only monitoring surface (spec sections 38-43, 50): live examination and
 * centre dashboards, the centre monitoring list, live student sessions, derived
 * attendance, and the operational alert feed. CENTRE_ADMIN accounts are scoped
 * to their own centres via `scopedCentreIds`; exam-level views are platform-only.
 */
@ApiTags('Monitoring')
@ApiBearerAuth()
@Controller('monitoring')
@UseGuards(RolesGuard)
export class MonitoringController {
  constructor(
    private readonly monitoringService: MonitoringService,
    private readonly attendanceService: AttendanceService,
    private readonly rosterService: AttendanceRosterService,
    private readonly alertsService: MonitoringAlertsService,
  ) {}

  @Get('exams')
  @Roles(...ADMIN_ROLES)
  liveExams() {
    return this.monitoringService.getLiveExams();
  }

  @Get('exams/:examId')
  @Roles(...PLATFORM_ROLES)
  examMonitoring(@Param('examId') examId: string) {
    return this.monitoringService.getExamMonitoring(examId);
  }

  @Get('exams/:examId/attendance')
  @Roles(...PLATFORM_ROLES)
  examAttendance(@Param('examId') examId: string) {
    return this.attendanceService.getExamAttendance(examId);
  }

  /** Person-level roster behind the attendance aggregates (writing / submitted / absent per student). */
  @Get('exams/:examId/students')
  @Roles(...PLATFORM_ROLES)
  examStudentRoster(@Param('examId') examId: string, @Query() query: StudentRosterQueryDto) {
    return this.rosterService.getExamStudentRoster(examId, query);
  }

  @Get('centres')
  @Roles(...ADMIN_ROLES)
  centreList(@Query() query: CentreMonitoringListQueryDto, @CurrentUser() user: AuthenticatedPrincipal) {
    const centreIds = user.role === UserRole.CENTRE_ADMIN ? (user.scopedCentreIds ?? []) : undefined;
    return this.monitoringService.getCentreMonitoringList({ ...query, centreIds });
  }

  @Get('centres/:centreId')
  @Roles(...ADMIN_ROLES)
  centreMonitoring(@Param('centreId') centreId: string, @CurrentUser() user: AuthenticatedPrincipal) {
    assertCentreAccess(user, centreId);
    return this.monitoringService.getCentreMonitoring(centreId);
  }

  @Get('centres/:centreId/attendance')
  @Roles(...ADMIN_ROLES)
  centreAttendance(@Param('centreId') centreId: string, @CurrentUser() user: AuthenticatedPrincipal) {
    assertCentreAccess(user, centreId);
    return this.attendanceService.getCentreAttendance(centreId);
  }

  @Get('sessions')
  @Roles(...ADMIN_ROLES)
  liveSessions(@Query() query: LiveSessionsQueryDto, @CurrentUser() user: AuthenticatedPrincipal) {
    if (query.centreId) assertCentreAccess(user, query.centreId);
    const centreIds =
      user.role === UserRole.CENTRE_ADMIN && !query.centreId ? user.scopedCentreIds ?? [] : undefined;
    return this.monitoringService.getLiveSessions({
      ...query,
      centreIds,
      limit: query.limit ?? 100,
    });
  }

  @Get('alerts')
  @Roles(...ADMIN_ROLES)
  alerts(@Query() query: AlertsQueryDto, @CurrentUser() user: AuthenticatedPrincipal) {
    if (query.centreId) assertCentreAccess(user, query.centreId);
    const centreIds =
      user.role === UserRole.CENTRE_ADMIN && !query.centreId ? user.scopedCentreIds ?? [] : undefined;
    return this.alertsService.list({
      centreId: query.centreId,
      centreIds,
      examId: query.examId,
      type: query.type,
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 50,
    });
  }

  @Post('alerts/:id/acknowledge')
  @Roles(...ADMIN_ROLES)
  acknowledge(@Param('id') id: string, @CurrentUser() user: AuthenticatedPrincipal) {
    return this.alertsService.acknowledge(id, user.sub);
  }
}
