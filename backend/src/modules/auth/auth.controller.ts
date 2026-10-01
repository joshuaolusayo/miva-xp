import { Body, Controller, ForbiddenException, HttpCode, HttpStatus, Post, Query, Req, Res, UnauthorizedException, UseGuards } from '@nestjs/common';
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
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Query('scope') scope?: string) {
    const ip = req.ip;
    const userAgent = req.headers['user-agent'];
    const studentCookie = req.cookies?.[STUDENT_REFRESH_COOKIE_NAME];
    const generalCookie = req.cookies?.[REFRESH_COOKIE_NAME];

    // `scope=centre` refreshes ONLY the general cookie. A kiosk browser
    // mid-exam holds BOTH cookies (centre proves where, candidate proves
    // who), and the device-presence WebSocket must refresh the CENTRE chain —
    // without this there is no way to get a centre access token once a
    // candidate is signed in, so any socket reconnect would authenticate as
    // the student instead and the laptop silently drops out of live
    // monitoring while its candidate keeps writing.
    if (scope === 'centre') {
      const result = await this.authService.refresh(generalCookie, ip, userAgent);
      if (isStudentLoginResult(result)) throw new UnauthorizedException('Not a centre session.');
      this.setRefreshCookie(res, result);
      if (isUserLoginResult(result)) return { accessToken: result.accessToken, user: result.user };
      return { accessToken: result.accessToken, centre: result.centre };
    }

    // Kiosk with both sessions alive: rotate BOTH chains and return the
    // combined payload ({ accessToken/centre|user } + { studentAccessToken/
    // student }). SessionHydrator restores each principal from its slot of
    // exactly this shape; before this branch existed the single-principal
    // response only ever carried one side, so every page reload mid-exam
    // wiped the centre session client-side (`body.centre` missing → clear)
    // and the laptop fell out of live monitoring for the rest of the exam.
    // Each chain rotates independently against its own cookie, so running
    // them together cannot revoke each other.
    if (studentCookie && generalCookie) {
      const [studentAttempt, generalAttempt] = await Promise.allSettled([
        this.authService.refresh(studentCookie, ip, userAgent),
        this.authService.refresh(generalCookie, ip, userAgent),
      ]);

      let responded = false;
      const body: Record<string, unknown> = {};

      if (studentAttempt.status === 'fulfilled' && isStudentLoginResult(studentAttempt.value)) {
        // Write the rotated token back to the SAME cookie it was read from —
        // AuthService.refresh() revokes the presented token (single-use
        // rotation) before issuing the new pair, so landing it anywhere else
        // strands the next refresh attempt with an already-revoked token:
        // the first silent refresh ~15 minutes into an exam looks fine but
        // breaks every refresh after it.
        res.cookie(STUDENT_REFRESH_COOKIE_NAME, studentAttempt.value.refreshToken, {
          httpOnly: true,
          secure: process.env.NODE_ENV === 'production',
          sameSite: 'lax',
          path: REFRESH_COOKIE_PATH,
          expires: studentAttempt.value.refreshTokenExpiresAt,
        });
        body.studentAccessToken = studentAttempt.value.accessToken;
        body.student = studentAttempt.value.student;
        responded = true;
      } else {
        // Dead chain — stop presenting it on every future refresh.
        res.clearCookie(STUDENT_REFRESH_COOKIE_NAME, { path: REFRESH_COOKIE_PATH });
      }

      if (generalAttempt.status === 'fulfilled' && !isStudentLoginResult(generalAttempt.value)) {
        this.setRefreshCookie(res, generalAttempt.value);
        if (isUserLoginResult(generalAttempt.value)) {
          body.accessToken = generalAttempt.value.accessToken;
          body.user = generalAttempt.value.user;
        } else {
          body.accessToken = generalAttempt.value.accessToken;
          body.centre = generalAttempt.value.centre;
        }
        responded = true;
      } else {
        res.clearCookie(REFRESH_COOKIE_NAME, { path: REFRESH_COOKIE_PATH });
      }

      if (!responded) throw new UnauthorizedException('Session expired. Please log in again.');
      return body;
    }

    // Single-session browsers (management portal, or the student portal
    // before a candidate signs in): unchanged behaviour — prefer the student
    // cookie when present.
    const result = await this.authService.refresh(studentCookie ?? generalCookie, ip, userAgent);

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
    // Revoke BOTH chains: a kiosk browser can hold a centre cookie and a
    // student cookie at once, and the cookies below are cleared for both, so
    // leaving either token alive server-side would make logout half-done.
    await Promise.all([
      this.authService.logout(req.cookies?.[STUDENT_REFRESH_COOKIE_NAME]),
      this.authService.logout(req.cookies?.[REFRESH_COOKIE_NAME]),
    ]);
    res.clearCookie(STUDENT_REFRESH_COOKIE_NAME, { path: REFRESH_COOKIE_PATH });
    res.clearCookie(REFRESH_COOKIE_NAME, { path: REFRESH_COOKIE_PATH });
    return { success: true };
  }

  /**
   * Signs out ONLY the candidate. After an exam at a CBT centre the kiosk must
   * drop the student but stay signed in as the centre so the next candidate can
   * start — the general /logout above clears both cookies and would also end
   * the centre's session.
   */
  @Public()
  @Post('student-logout')
  @HttpCode(HttpStatus.OK)
  async studentLogout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.authService.logout(req.cookies?.[STUDENT_REFRESH_COOKIE_NAME]);
    res.clearCookie(STUDENT_REFRESH_COOKIE_NAME, { path: REFRESH_COOKIE_PATH });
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
