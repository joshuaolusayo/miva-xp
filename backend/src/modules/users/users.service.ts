import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '@/prisma/prisma.service';
import { generateTemporaryPassword } from '@/common/utils/password.util';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { ListUsersDto } from './dto/list-users.dto';

const PUBLIC_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  permissions: true,
  status: true,
  mustChangePassword: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateUserDto): Promise<{ user: unknown; temporaryPassword: string }> {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase().trim() } });
    if (existing) throw new BadRequestException('A user with this email already exists.');

    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(temporaryPassword, 12);

    const user = await this.prisma.user.create({
      data: {
        name: dto.name.trim(),
        email: dto.email.toLowerCase().trim(),
        role: dto.role,
        permissions: dto.role === UserRole.PLATFORM_ADMIN ? (dto.permissions ?? []) : [],
        passwordHash,
        mustChangePassword: true,
      },
      select: PUBLIC_SELECT,
    });

    return { user, temporaryPassword };
  }

  async list(params: ListUsersDto) {
    const { page, pageSize, search, role, status } = params;
    const where: Prisma.UserWhereInput = {
      ...(role ? { role } : {}),
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, items] = await this.prisma.$transaction([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        select: PUBLIC_SELECT,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return { items, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
  }

  async findById(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id }, select: PUBLIC_SELECT });
    if (!user) throw new NotFoundException('User not found.');
    return user;
  }

  async update(id: string, dto: UpdateUserDto) {
    const existing = await this.findById(id);
    const nextRole = dto.role ?? existing.role;

    return this.prisma.user.update({
      where: { id },
      data: {
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.role ? { role: dto.role } : {}),
        // Mirrors create()'s rule: only a PLATFORM_ADMIN can hold permission
        // slugs. Without this, demoting a PLATFORM_ADMIN to CENTRE_ADMIN (or
        // any other role) left their old `permissions` array in place —
        // dormant today, but a live privilege-escalation risk the moment
        // PermissionsGuard is actually enforced (see below).
        permissions: nextRole === UserRole.PLATFORM_ADMIN ? (dto.permissions ?? existing.permissions) : [],
        ...(dto.status ? { status: dto.status } : {}),
      },
      select: PUBLIC_SELECT,
    });
  }
}
