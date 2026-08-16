import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

/**
 * The "write from home" declaration (the student's pending task alongside
 * centre selection): row existence in StudentHomePreference == HOME. Mutually
 * exclusive with a StudentCentreSelection for the same period, and once made
 * it sticks (see CentreSelectionService.declareHome).
 */
export class DeclareHomePreferenceDto {
  @IsUUID()
  periodId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
