import { Body, Controller, Param, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { RequirePrincipalType } from '@/common/decorators/principal-type.decorator';
import { PrincipalTypeGuard } from '@/common/guards/principal-type.guard';
import { AuthenticatedPrincipal } from '@/modules/auth/types/authenticated-principal.type';
import { AnswersService } from './answers.service';
import { PutAnswersDto } from './dto/put-answers.dto';

@ApiTags('Exam Sessions')
@ApiBearerAuth()
@Controller('exam-sessions/:id/answers')
@UseGuards(PrincipalTypeGuard)
@RequirePrincipalType('student')
export class AnswersController {
  constructor(private readonly answersService: AnswersService) {}

  @Put()
  upsert(@CurrentUser() user: AuthenticatedPrincipal, @Param('id') id: string, @Body() dto: PutAnswersDto) {
    return this.answersService.upsertAnswers(user.sub, id, dto);
  }
}
