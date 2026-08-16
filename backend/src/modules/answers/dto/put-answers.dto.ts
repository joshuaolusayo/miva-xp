import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsOptional, IsString, IsUUID, ValidateNested } from 'class-validator';

class AnswerRow {
  @IsUUID()
  questionId!: string;

  @IsOptional()
  @IsString()
  answer?: string;
}

/**
 * Bulk upsert of a candidate's answers for one session (spec section 75).
 * The session must still be IN_PROGRESS — answered-after-expiry writes are
 * rejected by the service, never silently stored.
 */
export class PutAnswersDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => AnswerRow)
  answers!: AnswerRow[];
}
