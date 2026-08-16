import { Body, Controller, Get, Param, Patch, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '@/common/decorators/roles.decorator';
import { RequiresPermissions } from '@/common/decorators/permissions.decorator';
import { RolesGuard } from '@/common/guards/roles.guard';
import { PermissionsGuard } from '@/common/guards/permissions.guard';
import { ExamCentresService } from './exam-centres.service';
import { AssignExamCentresDto } from './dto/assign-exam-centres.dto';
import { UpdateExamCentreDto } from './dto/update-exam-centre.dto';

@ApiTags('Examinations')
@ApiBearerAuth()
@Controller('exams/:examId/centres')
@UseGuards(RolesGuard, PermissionsGuard)
@Roles(UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN)
export class ExamCentresController {
  constructor(private readonly examCentresService: ExamCentresService) {}

  @Get()
  list(@Param('examId') examId: string) {
    return this.examCentresService.list(examId);
  }

  @Put()
  @RequiresPermissions('exam.assign_centre')
  assign(@Param('examId') examId: string, @Body() dto: AssignExamCentresDto) {
    return this.examCentresService.assign(examId, dto.centreIds);
  }

  @Patch(':centreId')
  @RequiresPermissions('exam.assign_centre')
  update(@Param('examId') examId: string, @Param('centreId') centreId: string, @Body() dto: UpdateExamCentreDto) {
    return this.examCentresService.update(examId, centreId, dto);
  }
}
