import { ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AuthenticatedPrincipal } from '@/modules/auth/types/authenticated-principal.type';

/**
 * A CENTRE_ADMIN user is scoped to the centre(s) listed on their
 * AuthenticatedPrincipal.scopedCentreIds (spec section 47). Every other
 * role bypasses this check. Shared by CentresController and
 * DevicesController so the rule can't drift between the two.
 */
export function assertCentreAccess(user: AuthenticatedPrincipal, centreId: string): void {
  if (user.role !== UserRole.CENTRE_ADMIN) return;
  if (!(user.scopedCentreIds ?? []).includes(centreId)) {
    throw new ForbiddenException('You do not have access to this centre.');
  }
}
