import { Transform } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';
import { ExamSessionStatus } from '@prisma/client';

export class LiveSessionsQueryDto {
  @IsOptional()
  @IsUUID()
  examId?: string;

  @IsOptional()
  @IsUUID()
  centreId?: string;

  @IsOptional()
  @IsEnum(ExamSessionStatus)
  status?: ExamSessionStatus;

  @IsOptional()
  @Transform(({ value }) => (value === undefined ? 100 : Number(value)))
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}
