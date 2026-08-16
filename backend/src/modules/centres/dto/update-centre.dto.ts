import { PartialType } from '@nestjs/swagger';
import { CreateCentreDto } from './create-centre.dto';

/** Centre ID is server-generated and immutable — there is deliberately no field for it here. */
export class UpdateCentreDto extends PartialType(CreateCentreDto) {}
