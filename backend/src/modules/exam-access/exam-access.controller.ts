import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { RequirePrincipalType } from '@/common/decorators/principal-type.decorator';
import { PrincipalTypeGuard } from '@/common/guards/principal-type.guard';
import { AuthenticatedPrincipal } from '@/modules/auth/types/authenticated-principal.type';
import { ExamAccessService } from './exam-access.service';
import { ValidateCentreAccessDto } from './dto/validate-centre-access.dto';

/** Centre-facing clearance + exam-picker endpoints (spec sections 21, 96.2). */
@ApiTags('Exam Access')
@ApiBearerAuth()
@Controller('exam-access/centre')
@UseGuards(PrincipalTypeGuard)
@RequirePrincipalType('centre')
export class CentreExamAccessController {
  constructor(private readonly examAccessService: ExamAccessService) {}

  @Get('exams')
  listExams(@CurrentUser() user: AuthenticatedPrincipal) {
    return this.examAccessService.listCentreExams(user.sub);
  }

  @Post('validate')
  validate(@CurrentUser() user: AuthenticatedPrincipal, @Body() dto: ValidateCentreAccessDto) {
    return this.examAccessService.validateAtCentre(dto, user.sub);
  }
}

/** Student-facing "which exams am I eligible for / selected into?" (spec sections 28, 74, 96.1). */
@ApiTags('Exam Access')
@ApiBearerAuth()
@Controller('exam-access')
@UseGuards(PrincipalTypeGuard)
@RequirePrincipalType('student')
export class StudentExamAccessController {
  constructor(private readonly examAccessService: ExamAccessService) {}

  @Get('available')
  available(@CurrentUser() user: AuthenticatedPrincipal) {
    return this.examAccessService.availableForStudent(user.sub);
  }

  @Get('centres')
  centres(@Query('state') state?: string) {
    return this.examAccessService.listCentresForStudents(state);
  }
}
