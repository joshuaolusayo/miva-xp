import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { RequirePrincipalType } from '@/common/decorators/principal-type.decorator';
import { PrincipalTypeGuard } from '@/common/guards/principal-type.guard';
import { AuthenticatedPrincipal } from '@/modules/auth/types/authenticated-principal.type';
import { CentreSelectionService } from './centre-selection.service';
import { DeclareHomePreferenceDto } from './dto/declare-home-preference.dto';
import { SelectStudentCentreDto } from './dto/select-student-centre.dto';

/**
 * Student-facing self-service routes (spec section 96.1) — the per-period
 * centre selection. Only reachable with a Student principal (Phase 5).
 */
@ApiTags('Students')
@ApiBearerAuth()
@Controller('students/me')
@UseGuards(PrincipalTypeGuard)
@RequirePrincipalType('student')
export class StudentCentreSelectionController {
  constructor(private readonly centreSelectionService: CentreSelectionService) {}

  @Get('selections')
  listSelections(@CurrentUser() user: AuthenticatedPrincipal) {
    return this.centreSelectionService.listSelectionsForStudent(user.sub);
  }

  @Get('selections/:periodId')
  getSelection(@CurrentUser() user: AuthenticatedPrincipal, @Param('periodId') periodId: string) {
    return this.centreSelectionService.getSelectionForPeriod(user.sub, periodId);
  }

  @Post('selections')
  select(@CurrentUser() user: AuthenticatedPrincipal, @Body() dto: SelectStudentCentreDto) {
    return this.centreSelectionService.studentSelect(user.sub, dto);
  }

  @Post('preference')
  declareHome(@CurrentUser() user: AuthenticatedPrincipal, @Body() dto: DeclareHomePreferenceDto) {
    return this.centreSelectionService.declareHome(user.sub, dto);
  }
}
