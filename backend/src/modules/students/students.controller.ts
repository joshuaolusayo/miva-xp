import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { RequiresPermissions } from '@/common/decorators/permissions.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { PermissionsGuard } from '@/common/guards/permissions.guard';
import { RolesGuard } from '@/common/guards/roles.guard';
import { StudentsService } from './students.service';
import { CentreSelectionService } from './centre-selection.service';
import { CreateStudentDto } from './dto/create-student.dto';
import { UpdateStudentDto } from './dto/update-student.dto';
import { ListStudentsDto } from './dto/list-students.dto';
import { ImportStudentsDto } from './dto/import-students.dto';
import { AssignStudentCentreDto } from './dto/assign-student-centre.dto';

@ApiTags('Students')
@ApiBearerAuth()
@Controller('students')
@UseGuards(RolesGuard, PermissionsGuard)
@Roles(UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN)
export class StudentsController {
  constructor(
    private readonly studentsService: StudentsService,
    private readonly centreSelectionService: CentreSelectionService,
  ) {}

  @Post()
  @RequiresPermissions('students.manage')
  create(@Body() dto: CreateStudentDto) {
    return this.studentsService.create(dto);
  }

  @Post('import')
  @RequiresPermissions('students.manage')
  import(@Body() dto: ImportStudentsDto) {
    return this.studentsService.importMany(dto);
  }

  @Get()
  list(@Query() query: ListStudentsDto) {
    return this.studentsService.list(query);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.studentsService.findById(id);
  }

  @Patch(':id')
  @RequiresPermissions('students.manage')
  update(@Param('id') id: string, @Body() dto: UpdateStudentDto) {
    return this.studentsService.update(id, dto);
  }

  @Post(':id/reset-credentials')
  @RequiresPermissions('students.manage')
  resetCredentials(@Param('id') id: string) {
    return this.studentsService.resetCredentials(id);
  }

  /**
   * Admin-mediated centre reassignment (spec sections 73, 96.3) — the ONLY way
   * to resolve a centre mismatch once the selection window has closed.
   */
  @Post(':id/centre-assignment')
  @RequiresPermissions('students.manage')
  assignCentre(@Param('id') id: string, @Body() dto: AssignStudentCentreDto) {
    return this.centreSelectionService.adminReassign(id, dto);
  }
}
