import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '@/common/decorators/roles.decorator';
import { RequiresPermissions } from '@/common/decorators/permissions.decorator';
import { RolesGuard } from '@/common/guards/roles.guard';
import { PermissionsGuard } from '@/common/guards/permissions.guard';
import { ExamsService } from './exams.service';
import { CreateExamDto } from './dto/create-exam.dto';
import { UpdateExamDto } from './dto/update-exam.dto';
import { ListExamsDto } from './dto/list-exams.dto';

@ApiTags('Examinations')
@ApiBearerAuth()
@Controller('exams')
@UseGuards(RolesGuard, PermissionsGuard)
@Roles(UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN)
export class ExamsController {
  constructor(private readonly examsService: ExamsService) {}

  @Post()
  @RequiresPermissions('exam.create')
  create(@Body() dto: CreateExamDto) {
    return this.examsService.create(dto);
  }

  @Get()
  list(@Query() query: ListExamsDto) {
    return this.examsService.list(query);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.examsService.findById(id);
  }

  @Patch(':id')
  @RequiresPermissions('exam.update')
  update(@Param('id') id: string, @Body() dto: UpdateExamDto) {
    return this.examsService.update(id, dto);
  }

  @Post(':id/schedule')
  @RequiresPermissions('exam.publish')
  schedule(@Param('id') id: string) {
    return this.examsService.schedule(id);
  }

  @Post(':id/publish')
  @RequiresPermissions('exam.publish')
  publish(@Param('id') id: string) {
    return this.examsService.publish(id);
  }

  @Post(':id/pause')
  @RequiresPermissions('exam.publish')
  pause(@Param('id') id: string) {
    return this.examsService.pause(id);
  }

  @Post(':id/resume')
  @RequiresPermissions('exam.publish')
  resume(@Param('id') id: string) {
    return this.examsService.resume(id);
  }

  @Post(':id/close')
  @RequiresPermissions('exam.publish')
  close(@Param('id') id: string) {
    return this.examsService.close(id);
  }

  @Post(':id/archive')
  @RequiresPermissions('exam.publish')
  archive(@Param('id') id: string) {
    return this.examsService.archive(id);
  }

  @Post(':id/reopen')
  @RequiresPermissions('exam.publish')
  reopen(@Param('id') id: string) {
    return this.examsService.reopen(id);
  }
}
