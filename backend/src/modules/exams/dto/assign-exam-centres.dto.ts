import { ArrayNotEmpty, IsArray, IsUUID } from 'class-validator';

/** Full replace of an exam's centre assignment — see ExamCentresService.assign(). */
export class AssignExamCentresDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsUUID('4', { each: true })
  centreIds!: string[];
}
