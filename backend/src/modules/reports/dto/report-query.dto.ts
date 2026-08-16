import { Type } from 'class-transformer';
import { IsDateString, IsEnum, IsIn, IsObject, IsOptional, IsString, IsUUID } from 'class-validator';
import { ExportFormat, ReportType } from '@prisma/client';

export class ExamSummaryQueryDto {
  @IsUUID()
  examId!: string;
}

export class CentreAttendanceQueryDto {
  @IsUUID()
  centreId!: string;

  @IsOptional()
  @IsUUID()
  examId?: string;
}

export class UtilisationQueryDto {
  @IsOptional()
  @IsString()
  state?: string;

  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;
}

export class UniqueStudentsQueryDto {
  @IsIn(['exam', 'centre', 'state', 'date'])
  by!: 'exam' | 'centre' | 'state' | 'date';

  @IsOptional()
  @IsUUID()
  examId?: string;

  @IsOptional()
  @IsUUID()
  centreId?: string;

  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;
}

export class CreateExportDto {
  @IsEnum(ReportType)
  reportType!: ReportType;

  @IsOptional()
  @IsEnum(ExportFormat)
  format?: ExportFormat;

  @IsOptional()
  @IsObject()
  params?: Record<string, unknown>;
}

export class ExportsListQueryDto {
  @IsOptional()
  @Type(() => Number)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  pageSize?: number;
}
