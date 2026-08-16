import { BadRequestException, Controller, Get, Header, Param, Post, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { UserRole } from '@prisma/client';
import { Roles } from '@/common/decorators/roles.decorator';
import { RolesGuard } from '@/common/guards/roles.guard';
import { ExamQuestionsService } from './exam-questions.service';

const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024;

@ApiTags('Examinations')
@ApiBearerAuth()
@Controller('exams/:examId/questions')
@UseGuards(RolesGuard)
@Roles(UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN)
export class ExamQuestionsController {
  constructor(private readonly examQuestionsService: ExamQuestionsService) {}

  @Get()
  list(@Param('examId') examId: string) {
    return this.examQuestionsService.list(examId);
  }

  @Get('template')
  @Header('Content-Type', 'text/csv')
  @Header('Content-Disposition', 'attachment; filename="question-import-template.csv"')
  template(@Res() res: Response) {
    res.send(this.examQuestionsService.csvTemplate());
  }

  @Post('upload')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_FILE_SIZE_BYTES } }))
  upload(@Param('examId') examId: string, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Attach a CSV file under the "file" field.');
    return this.examQuestionsService.importFromCsv(examId, file);
  }
}
