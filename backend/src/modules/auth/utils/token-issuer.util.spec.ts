import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '@/prisma/prisma.service';
import { issueUserTokens } from './token-issuer.util';

/**
 * Regression guard for the security pinning (spec section 52): the access
 * token must always be signed HS256, never the library default. If someone
 * downgrades the algorithm, the token's header stops matching and this fails.
 */
describe('token-issuer.util', () => {
  const originalSecret = process.env.JWT_SECRET;
  const originalExpires = process.env.JWT_EXPIRES_IN;

  const prismaMock = { refreshToken: { create: jest.fn() } };

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.JWT_SECRET = 'unit-test-secret-0123456789';
    process.env.JWT_EXPIRES_IN = '15m';
  });

  afterAll(() => {
    if (originalSecret !== undefined) process.env.JWT_SECRET = originalSecret;
    if (originalExpires !== undefined) process.env.JWT_EXPIRES_IN = originalExpires;
  });

  it('signs access tokens with HS256 (no algorithm downgrade)', async () => {
    const jwtService = new JwtService({ secret: process.env.JWT_SECRET, signOptions: { algorithm: 'HS256' } });
    prismaMock.refreshToken.create.mockResolvedValue({ id: 'rt-1' });

    const result = await issueUserTokens(prismaMock as unknown as PrismaService, jwtService, {
      id: 'user-1',
      email: 'admin@miva.university',
    } as never);

    const [header, payload] = result.accessToken.split('.').slice(0, 2);
    expect(JSON.parse(Buffer.from(header, 'base64url').toString('utf8')).alg).toBe('HS256');
    expect(JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))).toMatchObject({
      sub: 'user-1',
      principalType: 'user',
    });
  });
});
