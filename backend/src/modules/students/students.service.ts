import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '@/prisma/prisma.service';
import { studentInitialCredentials } from '@/common/utils/password.util';
import { CreateStudentDto } from './dto/create-student.dto';
import { UpdateStudentDto } from './dto/update-student.dto';
import { ListStudentsDto } from './dto/list-students.dto';
import { ImportStudentsDto } from './dto/import-students.dto';

const PUBLIC_SELECT = {
  id: true,
  studentIdentifier: true,
  name: true,
  email: true,
  status: true,
  mustChangePassword: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.StudentSelect;

export interface ImportResult {
  imported: number;
  skipped: number;
  errors: { row: number; message: string }[];
}

@Injectable()
export class StudentsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateStudentDto): Promise<{ student: unknown; temporaryPassword: string }> {
    const studentIdentifier = dto.studentIdentifier.trim().toUpperCase();
    const existing = await this.prisma.student.findUnique({ where: { studentIdentifier } });
    if (existing) throw new BadRequestException('A student with this identifier already exists.');

    const { password: temporaryPassword, mustChangePassword } = studentInitialCredentials();
    const student = await this.prisma.student.create({
      data: {
        studentIdentifier,
        name: dto.name.trim(),
        email: dto.email ? dto.email.toLowerCase().trim() : undefined,
        passwordHash: await bcrypt.hash(temporaryPassword, 12),
        mustChangePassword,
      },
      select: PUBLIC_SELECT,
    });

    return { student, temporaryPassword };
  }

  async list(params: ListStudentsDto) {
    const { page, pageSize, search, status } = params;
    const where: Prisma.StudentWhereInput = {
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { studentIdentifier: { contains: search, mode: 'insensitive' } },
              { name: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, items] = await this.prisma.$transaction([
      this.prisma.student.count({ where }),
      this.prisma.student.findMany({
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
    const student = await this.prisma.student.findUnique({ where: { id }, select: PUBLIC_SELECT });
    if (!student) throw new NotFoundException('Student not found.');
    return student;
  }

  async update(id: string, dto: UpdateStudentDto) {
    await this.findById(id);
    return this.prisma.student.update({
      where: { id },
      data: {
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.email ? { email: dto.email.toLowerCase().trim() } : {}),
        ...(dto.status ? { status: dto.status } : {}),
      },
      select: PUBLIC_SELECT,
    });
  }

  /** Rotates credentials (spec section 29-adjacent) and forces re-authentication everywhere. */
  async resetCredentials(id: string): Promise<{ student: unknown; temporaryPassword: string }> {
    await this.findById(id);
    const { password: temporaryPassword, mustChangePassword } = studentInitialCredentials();
    const student = await this.prisma.student.update({
      where: { id },
      data: { passwordHash: await bcrypt.hash(temporaryPassword, 12), mustChangePassword },
      select: PUBLIC_SELECT,
    });
    await this.prisma.refreshToken.updateMany({
      where: { studentId: id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { student, temporaryPassword };
  }

  async importMany(dto: ImportStudentsDto): Promise<ImportResult> {
    const result: ImportResult = { imported: 0, skipped: 0, errors: [] };

    for (const [index, row] of dto.students.entries()) {
      const rowNumber = index + 2; // 1-based, header row assumed
      try {
        const studentIdentifier = row.studentIdentifier.trim().toUpperCase();
        const existing = await this.prisma.student.findUnique({ where: { studentIdentifier } });
        if (existing) {
          result.skipped += 1;
          continue;
        }
        const credentials = studentInitialCredentials();
        await this.prisma.student.create({
          data: {
            studentIdentifier,
            name: row.name.trim(),
            email: row.email ? row.email.toLowerCase().trim() : undefined,
            passwordHash: await bcrypt.hash(credentials.password, 12),
            mustChangePassword: credentials.mustChangePassword,
          },
        });
        result.imported += 1;
      } catch (error) {
        result.errors.push({ row: rowNumber, message: error instanceof Error ? error.message : 'Unknown import error' });
      }
    }

    return result;
  }
}
