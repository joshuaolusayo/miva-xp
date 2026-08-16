import { IsDateString, IsNotEmpty, IsString, MinLength } from 'class-validator';

export class CreateExamPeriodDto {
  @IsString()
  @MinLength(3)
  @IsNotEmpty()
  name!: string;

  @IsDateString()
  startsAt!: string;

  @IsDateString()
  endsAt!: string;
}
