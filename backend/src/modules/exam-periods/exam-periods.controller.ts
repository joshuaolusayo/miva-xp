import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '@/common/decorators/roles.decorator';
import { RequiresPermissions } from '@/common/decorators/permissions.decorator';
import { RolesGuard } from '@/common/guards/roles.guard';
import { PermissionsGuard } from '@/common/guards/permissions.guard';
import { ExamPeriodsService } from './exam-periods.service';
import { CreateExamPeriodDto } from './dto/create-exam-period.dto';
import { UpdateExamPeriodDto } from './dto/update-exam-period.dto';
import { AttachExamsToPeriodDto } from './dto/attach-exams-to-period.dto';

/**
 * Exam periods — readable by any authenticated principal (both portals need
 * them to drive the per-period centre selection); only admins can create,
 * edit, manage membership, or delete them.
 */
@ApiTags('Exam periods')
@ApiBearerAuth()
@Controller('exam-periods')
export class ExamPeriodsController {
  constructor(private readonly examPeriodsService: ExamPeriodsService) {}

  @Get('current')
  current() {
    return this.examPeriodsService.findCurrent();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.examPeriodsService.findOne(id);
  }

  @Get()
  list() {
    return this.examPeriodsService.list();
  }

  @Post()
  @UseGuards(RolesGuard, PermissionsGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN)
  @RequiresPermissions('exam.create')
  create(@Body() dto: CreateExamPeriodDto) {
    return this.examPeriodsService.create(dto);
  }

  @Patch(':id')
  @UseGuards(RolesGuard, PermissionsGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN)
  @RequiresPermissions('exam.create')
  update(@Param('id') id: string, @Body() dto: UpdateExamPeriodDto) {
    return this.examPeriodsService.update(id, dto);
  }

  @Post(':id/exams')
  @UseGuards(RolesGuard, PermissionsGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN)
  @RequiresPermissions('exam.create')
  attachExams(@Param('id') id: string, @Body() dto: AttachExamsToPeriodDto) {
    return this.examPeriodsService.attachExams(id, dto.examIds);
  }

  @Delete(':id/exams/:examId')
  @UseGuards(RolesGuard, PermissionsGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN)
  @RequiresPermissions('exam.create')
  removeExam(@Param('id') id: string, @Param('examId') examId: string) {
    return this.examPeriodsService.removeExam(id, examId);
  }

  @Delete(':id')
  @UseGuards(RolesGuard, PermissionsGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN)
  @RequiresPermissions('exam.create')
  remove(@Param('id') id: string) {
    return this.examPeriodsService.remove(id);
  }
}
