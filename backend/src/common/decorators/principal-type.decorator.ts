import { SetMetadata } from '@nestjs/common';
import { PrincipalType as PrincipalTypeValue } from '@/modules/auth/types/authenticated-principal.type';

export const PRINCIPAL_TYPE_KEY = 'principalType';
export const RequirePrincipalType = (type: PrincipalTypeValue) => SetMetadata(PRINCIPAL_TYPE_KEY, type);
