import { BadRequestException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { CentreStatus, Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '@/prisma/prisma.service';
import { generateTemporaryPassword } from '@/common/utils/password.util';
import { stateToCentreCode } from '@/common/utils/nigerian-state-codes.util';
import { generateNextCentreId } from '@/common/utils/centre-id-generator.util';
import { GeocodingService } from '@/modules/maps/geocoding.service';
import { CreateCentreDto } from './dto/create-centre.dto';
import { UpdateCentreDto } from './dto/update-centre.dto';
import { ListCentresDto } from './dto/list-centres.dto';

const PUBLIC_SELECT = {
  id: true,
  centreId: true,
  name: true,
  organisationName: true,
  state: true,
  city: true,
  address: true,
  latitude: true,
  longitude: true,
  contactName: true,
  contactPhone: true,
  contactEmail: true,
  declaredCapacity: true,
  maxConcurrentDevices: true,
  status: true,
  mustChangePassword: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.CentreSelect;

const MAX_ID_GENERATION_ATTEMPTS = 5;

@Injectable()
export class CentresService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly geocodingService: GeocodingService,
  ) {}

  async create(dto: CreateCentreDto): Promise<{ centre: unknown; temporaryPassword: string }> {
    if (dto.maxConcurrentDevices > dto.declaredCapacity) {
      throw new BadRequestException('Maximum concurrent devices cannot exceed declared capacity.');
    }

    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(temporaryPassword, 12);
    const stateCode = stateToCentreCode(dto.state);

    let attempt = 0;
    // Centre onboarding is low-frequency/low-concurrency (admin-driven), so a
    // simple generate-and-retry-on-collision loop is sufficient here — unlike
    // exam-session capacity checks (spec section 71), this does not need a
    // DB-level lock.
    while (attempt < MAX_ID_GENERATION_ATTEMPTS) {
      const centreId = await generateNextCentreId(this.prisma, stateCode);
      try {
        const centre = await this.prisma.centre.create({
          data: {
            centreId,
            name: dto.name.trim(),
            organisationName: dto.organisationName?.trim(),
            state: dto.state.trim(),
            city: dto.city.trim(),
            address: dto.address.trim(),
            latitude: dto.latitude,
            longitude: dto.longitude,
            contactName: dto.contactName.trim(),
            contactPhone: dto.contactPhone.trim(),
            contactEmail: dto.contactEmail.trim(),
            declaredCapacity: dto.declaredCapacity,
            maxConcurrentDevices: dto.maxConcurrentDevices,
            passwordHash,
            status: CentreStatus.PENDING,
            mustChangePassword: true,
          },
          select: PUBLIC_SELECT,
        });
        return { centre, temporaryPassword };
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          attempt += 1;
          continue;
        }
        throw err;
      }
    }

    throw new BadRequestException('Could not generate a unique Centre ID. Please try again.');
  }

  async list(params: ListCentresDto) {
    const { page, pageSize, search, state, city, status } = params;
    const where: Prisma.CentreWhereInput = {
      ...(state ? { state: { equals: state, mode: 'insensitive' } } : {}),
      ...(city ? { city: { equals: city, mode: 'insensitive' } } : {}),
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { centreId: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, items] = await this.prisma.$transaction([
      this.prisma.centre.count({ where }),
      this.prisma.centre.findMany({
        where,
        select: PUBLIC_SELECT,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return { items, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
  }

  /**
   * Platform-wide capacity total — a dedicated aggregate rather than
   * summing whatever page the frontend last fetched (list() is paginated,
   * so `items.reduce(...)` over one page silently undercounts once there
   * are more centres than fit on a single page).
   */
  async capacitySummary(): Promise<{ totalDeclaredCapacity: number; centreCount: number }> {
    const result = await this.prisma.centre.aggregate({ _sum: { declaredCapacity: true }, _count: true });
    return { totalDeclaredCapacity: result._sum.declaredCapacity ?? 0, centreCount: result._count };
  }

  async findById(id: string) {
    const centre = await this.prisma.centre.findUnique({ where: { id }, select: PUBLIC_SELECT });
    if (!centre) throw new NotFoundException('Centre not found.');
    return centre;
  }

  async update(id: string, dto: UpdateCentreDto) {
    const existing = await this.findById(id);

    // Compare against whichever value isn't part of THIS update — otherwise
    // e.g. raising maxConcurrentDevices alone (without touching
    // declaredCapacity in the same request) would skip the check entirely.
    const effectiveDeclaredCapacity = dto.declaredCapacity ?? existing.declaredCapacity;
    const effectiveMaxConcurrent = dto.maxConcurrentDevices ?? existing.maxConcurrentDevices;
    if (effectiveMaxConcurrent > effectiveDeclaredCapacity) {
      throw new BadRequestException('Maximum concurrent devices cannot exceed declared capacity.');
    }

    return this.prisma.centre.update({
      where: { id },
      data: {
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.organisationName !== undefined ? { organisationName: dto.organisationName?.trim() } : {}),
        ...(dto.state ? { state: dto.state.trim() } : {}),
        ...(dto.city ? { city: dto.city.trim() } : {}),
        ...(dto.address ? { address: dto.address.trim() } : {}),
        ...(dto.latitude !== undefined ? { latitude: dto.latitude } : {}),
        ...(dto.longitude !== undefined ? { longitude: dto.longitude } : {}),
        ...(dto.contactName ? { contactName: dto.contactName.trim() } : {}),
        ...(dto.contactPhone ? { contactPhone: dto.contactPhone.trim() } : {}),
        ...(dto.contactEmail ? { contactEmail: dto.contactEmail.trim() } : {}),
        ...(dto.declaredCapacity !== undefined ? { declaredCapacity: dto.declaredCapacity } : {}),
        ...(dto.maxConcurrentDevices !== undefined ? { maxConcurrentDevices: dto.maxConcurrentDevices } : {}),
      },
      select: PUBLIC_SELECT,
    });
  }

  /** A suspended/inactive centre must not be able to authenticate devices (spec section 8). */
  async suspend(id: string) {
    await this.findById(id);
    return this.prisma.centre.update({ where: { id }, data: { status: CentreStatus.SUSPENDED }, select: PUBLIC_SELECT });
  }

  async activate(id: string) {
    await this.findById(id);
    return this.prisma.centre.update({ where: { id }, data: { status: CentreStatus.ACTIVE }, select: PUBLIC_SELECT });
  }

  /**
   * Admin-initiated credential rotation (spec section 10). This is the only
   * way a centre's password changes — there is deliberately no self-service
   * flow from the Student Portal (see AuthService.loginCentre). Revokes every
   * active session for the centre so the old password stops working
   * immediately, not just once the access token expires.
   */
  async resetCredentials(id: string): Promise<{ centre: unknown; temporaryPassword: string }> {
    await this.findById(id);

    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(temporaryPassword, 12);

    const [centre] = await this.prisma.$transaction([
      this.prisma.centre.update({
        where: { id },
        data: { passwordHash, mustChangePassword: true, failedLoginAttempts: 0, lockedUntil: null },
        select: PUBLIC_SELECT,
      }),
      this.prisma.refreshToken.updateMany({ where: { centreId: id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);

    return { centre, temporaryPassword };
  }

  /**
   * Attempts to resolve latitude/longitude from the centre's stored address
   * via the configured GeocodingService (spec section 6 — provider is
   * swappable, defaults to a manual no-op — see MapsModule). Throws 422
   * rather than silently leaving coordinates unchanged, so the admin knows
   * to enter them by hand instead.
   */
  async geocode(id: string) {
    const centre = await this.findById(id);
    const result = await this.geocodingService.geocode({
      address: centre.address,
      city: centre.city,
      state: centre.state,
    });

    if (!result) {
      throw new UnprocessableEntityException(
        'Could not resolve coordinates for this address automatically. Enter latitude/longitude manually instead.',
      );
    }

    return this.prisma.centre.update({
      where: { id },
      data: { latitude: result.latitude, longitude: result.longitude },
      select: PUBLIC_SELECT,
    });
  }
}
