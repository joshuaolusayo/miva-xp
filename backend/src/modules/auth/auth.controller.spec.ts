import { Request, Response } from 'express';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

/**
 * Targets one specific, previously-real bug: AuthController.refresh() must
 * write the rotated refresh token back to the SAME cookie it read the
 * presented token from. AuthService.refresh() revokes whatever token it's
 * given (single-use rotation) before issuing the new one — if the new one
 * lands in the wrong cookie, the next refresh attempt presents a token
 * that's already been revoked and 401s. For a student mid-exam, that meant
 * the very first silent access-token refresh (~15 minutes in) looked fine,
 * but silently broke every refresh after it — the student got stuck until
 * a full re-login. See the fix's comment in auth.controller.ts for the
 * full chain.
 */
describe('AuthController.refresh', () => {
  const STUDENT_REFRESH_COOKIE_NAME = 'miva_cbt_student_refresh_token';
  const REFRESH_COOKIE_NAME = 'miva_cbt_refresh_token';

  let authService: { refresh: jest.Mock };
  let controller: AuthController;
  let res: { cookie: jest.Mock; clearCookie: jest.Mock };

  beforeEach(() => {
    authService = { refresh: jest.fn() };
    controller = new AuthController(authService as unknown as AuthService);
    res = { cookie: jest.fn(), clearCookie: jest.fn() };
  });

  function fakeRequest(cookies: Record<string, string>): Request {
    return { cookies, ip: '127.0.0.1', headers: {} } as unknown as Request;
  }

  it('writes a refreshed STUDENT token to the student cookie, not the general one', async () => {
    authService.refresh.mockResolvedValue({
      accessToken: 'new-student-access-token',
      refreshToken: 'new-student-refresh-token',
      refreshTokenExpiresAt: new Date('2030-01-01'),
      student: { id: 'student-1', studentIdentifier: 'MIV/2023/001' },
    });

    await controller.refresh(
      fakeRequest({ [STUDENT_REFRESH_COOKIE_NAME]: 'old-student-refresh-token' }),
      res as unknown as Response,
    );

    expect(res.cookie).toHaveBeenCalledTimes(1);
    expect(res.cookie).toHaveBeenCalledWith(
      STUDENT_REFRESH_COOKIE_NAME,
      'new-student-refresh-token',
      expect.objectContaining({ path: '/api/v1/auth' }),
    );
    // The bug: this must NEVER also (or instead) write to the general cookie.
    expect(res.cookie).not.toHaveBeenCalledWith(REFRESH_COOKIE_NAME, expect.anything(), expect.anything());
  });

  it('writes a refreshed USER token to the general cookie', async () => {
    authService.refresh.mockResolvedValue({
      accessToken: 'new-user-access-token',
      refreshToken: 'new-user-refresh-token',
      refreshTokenExpiresAt: new Date('2030-01-01'),
      user: { id: 'user-1', email: 'admin@miva.university' },
    });

    await controller.refresh(fakeRequest({ [REFRESH_COOKIE_NAME]: 'old-user-refresh-token' }), res as unknown as Response);

    expect(res.cookie).toHaveBeenCalledWith(
      REFRESH_COOKIE_NAME,
      'new-user-refresh-token',
      expect.objectContaining({ path: '/api/v1/auth' }),
    );
    expect(res.cookie).not.toHaveBeenCalledWith(STUDENT_REFRESH_COOKIE_NAME, expect.anything(), expect.anything());
  });

  it('writes a refreshed CENTRE token to the general cookie', async () => {
    authService.refresh.mockResolvedValue({
      accessToken: 'new-centre-access-token',
      refreshToken: 'new-centre-refresh-token',
      refreshTokenExpiresAt: new Date('2030-01-01'),
      centre: { id: 'centre-1', centreId: 'CBT-LAG-00001' },
    });

    await controller.refresh(fakeRequest({ [REFRESH_COOKIE_NAME]: 'old-centre-refresh-token' }), res as unknown as Response);

    expect(res.cookie).toHaveBeenCalledWith(
      REFRESH_COOKIE_NAME,
      'new-centre-refresh-token',
      expect.objectContaining({ path: '/api/v1/auth' }),
    );
    expect(res.cookie).not.toHaveBeenCalledWith(STUDENT_REFRESH_COOKIE_NAME, expect.anything(), expect.anything());
  });

  it('prefers the student cookie over the general one when both are present (student portal holds both)', async () => {
    authService.refresh.mockResolvedValue({
      accessToken: 'new-student-access-token',
      refreshToken: 'new-student-refresh-token',
      refreshTokenExpiresAt: new Date('2030-01-01'),
      student: { id: 'student-1', studentIdentifier: 'MIV/2023/001' },
    });

    await controller.refresh(
      fakeRequest({ [STUDENT_REFRESH_COOKIE_NAME]: 'student-token', [REFRESH_COOKIE_NAME]: 'centre-token' }),
      res as unknown as Response,
    );

    expect(authService.refresh).toHaveBeenCalledWith('student-token', '127.0.0.1', undefined);
  });

  it('with scope=centre reads ONLY the general cookie even when a student cookie is present', async () => {
    authService.refresh.mockResolvedValue({
      accessToken: 'new-centre-access-token',
      refreshToken: 'new-centre-refresh-token',
      refreshTokenExpiresAt: new Date('2030-01-01'),
      centre: { id: 'centre-1', centreId: 'CBT-LAG-00001' },
    });

    await controller.refresh(
      fakeRequest({ [STUDENT_REFRESH_COOKIE_NAME]: 'student-token', [REFRESH_COOKIE_NAME]: 'centre-token' }),
      res as unknown as Response,
      'centre',
    );

    expect(authService.refresh).toHaveBeenCalledWith('centre-token', '127.0.0.1', undefined);
    expect(res.cookie).toHaveBeenCalledWith(
      REFRESH_COOKIE_NAME,
      'new-centre-refresh-token',
      expect.objectContaining({ path: '/api/v1/auth' }),
    );
    expect(res.cookie).not.toHaveBeenCalledWith(STUDENT_REFRESH_COOKIE_NAME, expect.anything(), expect.anything());
  });

  it('rotates BOTH chains when both cookies are present and returns the combined payload', async () => {
    authService.refresh.mockImplementation((token: string) => {
      if (token === 'student-token') {
        return Promise.resolve({
          accessToken: 'new-student-access-token',
          refreshToken: 'new-student-refresh-token',
          refreshTokenExpiresAt: new Date('2030-01-01'),
          student: { id: 'student-1', studentIdentifier: 'MIV/2023/001' },
        });
      }
      return Promise.resolve({
        accessToken: 'new-centre-access-token',
        refreshToken: 'new-centre-refresh-token',
        refreshTokenExpiresAt: new Date('2030-01-01'),
        centre: { id: 'centre-1', centreId: 'CBT-LAG-00001' },
      });
    });

    const body = await controller.refresh(
      fakeRequest({ [STUDENT_REFRESH_COOKIE_NAME]: 'student-token', [REFRESH_COOKIE_NAME]: 'centre-token' }),
      res as unknown as Response,
    );

    // Both chains rotated, each against its own cookie.
    expect(authService.refresh).toHaveBeenCalledTimes(2);
    expect(body).toEqual({
      studentAccessToken: 'new-student-access-token',
      student: { id: 'student-1', studentIdentifier: 'MIV/2023/001' },
      accessToken: 'new-centre-access-token',
      centre: { id: 'centre-1', centreId: 'CBT-LAG-00001' },
    });
    expect(res.cookie).toHaveBeenCalledWith(STUDENT_REFRESH_COOKIE_NAME, 'new-student-refresh-token', expect.anything());
    expect(res.cookie).toHaveBeenCalledWith(REFRESH_COOKIE_NAME, 'new-centre-refresh-token', expect.anything());
  });

  it('keeps the surviving principal when only one chain is dead, clearing the dead cookie', async () => {
    authService.refresh.mockImplementation((token: string) => {
      if (token === 'dead-student-token') return Promise.reject(new Error('revoked'));
      return Promise.resolve({
        accessToken: 'new-centre-access-token',
        refreshToken: 'new-centre-refresh-token',
        refreshTokenExpiresAt: new Date('2030-01-01'),
        centre: { id: 'centre-1', centreId: 'CBT-LAG-00001' },
      });
    });

    const body = await controller.refresh(
      fakeRequest({ [STUDENT_REFRESH_COOKIE_NAME]: 'dead-student-token', [REFRESH_COOKIE_NAME]: 'centre-token' }),
      res as unknown as Response,
    );

    expect(body).toEqual({
      accessToken: 'new-centre-access-token',
      centre: { id: 'centre-1', centreId: 'CBT-LAG-00001' },
    });
    expect(res.cookie).toHaveBeenCalledWith(REFRESH_COOKIE_NAME, 'new-centre-refresh-token', expect.anything());
    expect(res.clearCookie).toHaveBeenCalledWith(STUDENT_REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });
  });

  it('throws when every presented chain is dead', async () => {
    authService.refresh.mockRejectedValue(new Error('revoked'));

    await expect(
      controller.refresh(
        fakeRequest({ [STUDENT_REFRESH_COOKIE_NAME]: 'a', [REFRESH_COOKIE_NAME]: 'b' }),
        res as unknown as Response,
      ),
    ).rejects.toThrow();
  });
});
