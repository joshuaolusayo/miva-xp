import { Body, Controller, ForbiddenException, HttpCode, HttpStatus, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { Public } from '@/common/decorators/public.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { RolesGuard } from '@/common/guards/roles.guard';
import { AuthenticatedPrincipal } from '@/modules/auth/types/authenticated-principal.type';
import {
  AuthService,
  CentreLoginResult,
  LoginResult,
  StudentLoginResult,
  isStudentLoginResult,
  isUserLoginResult,
} from './auth.service';
import { LoginDto } from './dto/login.dto';
import { CentreLoginDto } from './dto/centre-login.dto';
import { StudentLoginDto } from './dto/student-login.dto';
import { ChangePasswordDto } from './dto/change-password.dto';

const REFRESH_COOKIE_NAME = 'miva_cbt_refresh_token';
const STUDENT_REFRESH_COOKIE_NAME = 'miva_cbt_student_refresh_token';
const REFRESH_COOKIE_PATH = '/api/v1/auth';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.authService.login(dto.email, dto.password, req.ip, req.headers['user-agent']);
    this.setRefreshCookie(res, result);
    return { accessToken: result.accessToken, user: result.user };
  }

  /**
   * Centre-as-principal login (spec sections 9/19/21) — used by the Student
   * Portal's "CBT Centre" entry flow, not an admin console. Shares the same
   * refresh-cookie plumbing as the user login above; each frontend has its
   * own cookie jar (separate origins), so there is no collision risk between
   * an admin session and a centre session.
   */
  @Public()
  @Post('centre-login')
  @HttpCode(HttpStatus.OK)
  async centreLogin(@Body() dto: CentreLoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.authService.loginCentre(dto.centreId, dto.password, req.ip, req.headers['user-agent']);
    this.setRefreshCookie(res, result);
    return { accessToken: result.accessToken, centre: result.centre };
  }

  /**
   * Student-as-principal login (spec section 29 — Phase 5). Issued alongside
   * the CBT-centre session in the Student Portal: the centre proves the
   * browser's location, the student proves who they are, and the exam-access
   * step combines both before an ExamSession is allowed. Uses a SEPARATE
   * cookie name so the centre and student sessions can coexist in the same
   * browser (the student portal's cookie jar holds both).
   */
  @Public()
  @Post('student-login')
  @HttpCode(HttpStatus.OK)
  async studentLogin(@Body() dto: StudentLoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.authService.loginStudent(dto.studentIdentifier, dto.password, req.ip, req.headers['user-agent']);
    res.cookie(STUDENT_REFRESH_COOKIE_NAME, result.refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: REFRESH_COOKIE_PATH,
      expires: result.refreshTokenExpiresAt,
    });
    return { accessToken: result.accessToken, student: result.student };
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    // A student portal session holds two cookies; read the student one first
    // (it is the one the exam screen runs on), then fall back to the general one.
    const token = req.cookies?.[STUDENT_REFRESH_COOKIE_NAME] ?? req.cookies?.[REFRESH_COOKIE_NAME];
    const result = await this.authService.refresh(token, req.ip, req.headers['user-agent']);

    if (isStudentLoginResult(result)) {
      // BUG FIX: this used to always go through setRefreshCookie(), which
      // hardcodes REFRESH_COOKIE_NAME — so a student's rotated refresh
      // token landed in the wrong cookie. AuthService.refresh() revokes
      // the token it was just given (single-use rotation, see its "Rotate:
      // revoke the used token" comment) before issuing the new one, so
      // the STILL-PRESENT-BUT-NOW-STALE STUDENT_REFRESH_COOKIE_NAME cookie
      // would be presented on the *next* refresh attempt and get rejected.
      // In practice: an access token expires ~15 minutes into an exam, the
      // first silent refresh succeeds and looks fine, but silently breaks
      // the chain for every refresh after that — the student is stuck
      // until they fully re-authenticate. Writing the rotated token back
      // to the SAME cookie it was read from keeps the chain intact for the
      // whole exam, however long it runs.
      res.cookie(STUDENT_REFRESH_COOKIE_NAME, result.refreshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: REFRESH_COOKIE_PATH,
        expires: result.refreshTokenExpiresAt,
      });
      return { accessToken: result.accessToken, student: result.student };
    }

    this.setRefreshCookie(res, result);
    if (isUserLoginResult(result)) {
      return { accessToken: result.accessToken, user: result.user };
    }
    return { accessToken: result.accessToken, centre: result.centre };
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = req.cookies?.[STUDENT_REFRESH_COOKIE_NAME] ?? req.cookies?.[REFRESH_COOKIE_NAME];
    await this.authService.logout(token);
    res.clearCookie(STUDENT_REFRESH_COOKIE_NAME, { path: REFRESH_COOKIE_PATH });
    res.clearCookie(REFRESH_COOKIE_NAME, { path: REFRESH_COOKIE_PATH });
    return { success: true };
  }

  @UseGuards(RolesGuard)
  @ApiBearerAuth()
  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  async changePassword(@CurrentUser() user: AuthenticatedPrincipal, @Body() dto: ChangePasswordDto) {
    // There is deliberately no centre-principal equivalent — see
    // AuthService.loginCentre's doc comment for why.
    if (user.principalType !== 'user') {
      throw new ForbiddenException('This action requires an administrator account.');
    }
    await this.authService.changePassword(user.sub, dto.currentPassword, dto.newPassword);
    return { success: true };
  }

  private setRefreshCookie(res: Response, result: LoginResult | CentreLoginResult | StudentLoginResult): void {
    res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: REFRESH_COOKIE_PATH,
      expires: result.refreshTokenExpiresAt,
    });
  }
}
