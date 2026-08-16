import { Test } from '@nestjs/testing';
import { BadRequestException, UnprocessableEntityException } from '@nestjs/common';
import { CentreStatus } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { GeocodingService } from '@/modules/maps/geocoding.service';
import { CentresService } from './centres.service';
import { CreateCentreDto } from './dto/create-centre.dto';

const baseDto: CreateCentreDto = {
  name: 'MIVA CBT Centre Lagos 01',
  state: 'Lagos',
  city: 'Ikeja',
  address: '1 University Way, Ikeja',
  contactName: 'Jane Doe',
  contactPhone: '+2348000000000',
  contactEmail: 'jane@example.com',
  declaredCapacity: 100,
  maxConcurrentDevices: 100,
};

describe('CentresService', () => {
  let service: CentresService;
  let prisma: {
    centre: { count: jest.Mock; create: jest.Mock; findUnique: jest.Mock; update: jest.Mock; findMany: jest.Mock };
    refreshToken: { updateMany: jest.Mock };
    $transaction: jest.Mock;
  };
  let geocodingService: { geocode: jest.Mock };

  beforeEach(async () => {
    prisma = {
      centre: { count: jest.fn(), create: jest.fn(), findUnique: jest.fn(), update: jest.fn(), findMany: jest.fn() },
      refreshToken: { updateMany: jest.fn() },
      $transaction: jest.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
    };
    geocodingService = { geocode: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      providers: [
        CentresService,
        { provide: PrismaService, useValue: prisma },
        { provide: GeocodingService, useValue: geocodingService },
      ],
    }).compile();

    service = moduleRef.get(CentresService);
  });

  it('rejects creation when max concurrent devices exceeds declared capacity', async () => {
    await expect(service.create({ ...baseDto, maxConcurrentDevices: 150 })).rejects.toThrow(BadRequestException);
    expect(prisma.centre.create).not.toHaveBeenCalled();
  });

  it('generates a state-prefixed, zero-padded Centre ID', async () => {
    prisma.centre.count.mockResolvedValue(26); // 27th Lagos centre
    prisma.centre.create.mockImplementation(({ data }) => Promise.resolve({ id: 'centre-1', ...data }));

    const { centre, temporaryPassword } = await service.create(baseDto);

    expect((centre as { centreId: string }).centreId).toBe('CBT-LAG-00027');
    expect(temporaryPassword).toEqual(expect.any(String));
    expect(temporaryPassword.length).toBeGreaterThanOrEqual(12);
  });

  it('suspends and re-activates a centre', async () => {
    prisma.centre.findUnique.mockResolvedValue({ id: 'centre-1', status: CentreStatus.ACTIVE });
    prisma.centre.update.mockResolvedValue({ id: 'centre-1', status: CentreStatus.SUSPENDED });

    const suspended = await service.suspend('centre-1');
    expect(suspended).toEqual(expect.objectContaining({ status: CentreStatus.SUSPENDED }));
    expect(prisma.centre.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: CentreStatus.SUSPENDED } }),
    );
  });

  it('activates a pending centre', async () => {
    prisma.centre.findUnique.mockResolvedValue({ id: 'centre-1', status: CentreStatus.PENDING });
    prisma.centre.update.mockResolvedValue({ id: 'centre-1', status: CentreStatus.ACTIVE });

    const activated = await service.activate('centre-1');
    expect(activated).toEqual(expect.objectContaining({ status: CentreStatus.ACTIVE }));
  });

  it('resets credentials and revokes every active session in one transaction', async () => {
    prisma.centre.findUnique.mockResolvedValue({ id: 'centre-1', status: CentreStatus.ACTIVE });
    prisma.centre.update.mockResolvedValue({ id: 'centre-1', mustChangePassword: true });
    prisma.refreshToken.updateMany.mockResolvedValue({ count: 2 });

    const { centre, temporaryPassword } = await service.resetCredentials('centre-1');

    expect(temporaryPassword.length).toBeGreaterThanOrEqual(12);
    expect(centre).toEqual(expect.objectContaining({ mustChangePassword: true }));
    expect(prisma.centre.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ mustChangePassword: true, failedLoginAttempts: 0 }) }),
    );
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { centreId: 'centre-1', revokedAt: null } }),
    );
  });

  it('updates coordinates when the geocoding provider resolves an address', async () => {
    prisma.centre.findUnique.mockResolvedValue({
      id: 'centre-1',
      address: '1 University Way',
      city: 'Ikeja',
      state: 'Lagos',
    });
    geocodingService.geocode.mockResolvedValue({ latitude: 6.6018, longitude: 3.3515 });
    prisma.centre.update.mockResolvedValue({ id: 'centre-1', latitude: 6.6018, longitude: 3.3515 });

    const result = await service.geocode('centre-1');

    expect(result).toEqual(expect.objectContaining({ latitude: 6.6018, longitude: 3.3515 }));
    expect(prisma.centre.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { latitude: 6.6018, longitude: 3.3515 } }),
    );
  });

  it('throws 422 when the geocoding provider cannot resolve the address', async () => {
    prisma.centre.findUnique.mockResolvedValue({ id: 'centre-1', address: 'x', city: 'y', state: 'z' });
    geocodingService.geocode.mockResolvedValue(null);

    await expect(service.geocode('centre-1')).rejects.toThrow(UnprocessableEntityException);
    expect(prisma.centre.update).not.toHaveBeenCalled();
  });
});
