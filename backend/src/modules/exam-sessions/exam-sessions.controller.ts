import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { RequirePrincipalType } from '@/common/decorators/principal-type.decorator';
import { PrincipalTypeGuard } from '@/common/guards/principal-type.guard';
import { AuthenticatedPrincipal } from '@/modules/auth/types/authenticated-principal.type';
import { ExamSessionsService } from './exam-sessions.service';
import { StartExamSessionDto } from './dto/start-exam-session.dto';

@ApiTags('Exam Sessions')
@ApiBearerAuth()
@Controller('exam-sessions')
@UseGuards(PrincipalTypeGuard)
@RequirePrincipalType('student')
export class ExamSessionsController {
  constructor(private readonly examSessionsService: ExamSessionsService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedPrincipal) {
    return this.examSessionsService.listByStudent(user.sub);
  }

  @Post()
  start(@CurrentUser() user: AuthenticatedPrincipal, @Body() dto: StartExamSessionDto) {
    return this.examSessionsService.start(user.sub, dto);
  }

  @Get(':id')
  findOne(@CurrentUser() user: AuthenticatedPrincipal, @Param('id') id: string) {
    return this.examSessionsService.findById(user.sub, id);
  }

  @Post(':id/submit')
  submit(@CurrentUser() user: AuthenticatedPrincipal, @Param('id') id: string) {
    return this.examSessionsService.submit(user.sub, id);
  }
}
