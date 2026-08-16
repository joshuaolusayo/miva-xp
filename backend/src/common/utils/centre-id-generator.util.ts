import { PrismaService } from '@/prisma/prisma.service';

/**
 * Generates the next sequential human-facing Centre ID for a state, e.g.
 * `CBT-LAG-00027`. Split out of CentresService so the create-and-retry
 * caller (which handles the P2002 collision race) stays focused on that
 * orchestration rather than also owning the numbering scheme.
 *
 * Centre onboarding is low-frequency/low-concurrency (admin-driven), so a
 * simple `count(prefix) + 1` scheme is sufficient here — unlike
 * exam-session capacity checks (spec section 71), this does not need a
 * DB-level lock.
 */
export async function generateNextCentreId(prisma: PrismaService, stateCode: string): Promise<string> {
  const prefix = `CBT-${stateCode}-`;
  const count = await prisma.centre.count({ where: { centreId: { startsWith: prefix } } });
  const sequence = (count + 1).toString().padStart(5, '0');
  return `${prefix}${sequence}`;
}
