import { Controller, Get, HttpCode, HttpStatus, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { RolesGuard } from '@/common/guards/roles.guard';
import { AuthenticatedPrincipal } from '@/modules/auth/types/authenticated-principal.type';
import { NotificationsService } from './notifications.service';
import { NotificationListQueryDto } from './dto/notification-list-query.dto';

const ADMIN_ROLES = [UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN, UserRole.CENTRE_ADMIN];
const PLATFORM_ROLES = [UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN];

/**
 * Per-recipient notification inbox (spec sections 49/88). Every route is
 * strictly scoped to the authenticated user's own rows — `recipientUserId`
 * is derived from the JWT principal, never from a request param, so one admin
 * can never read or mark another's notifications.
 */
@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
@UseGuards(RolesGuard)
@Roles(...ADMIN_ROLES)
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedPrincipal, @Query() query: NotificationListQueryDto) {
    return this.notificationsService.listForUser(user.sub, query);
  }

  @Get('unread-count')
  unreadCount(@CurrentUser() user: AuthenticatedPrincipal) {
    return this.notificationsService.unreadCount(user.sub);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.OK)
  markRead(@CurrentUser() user: AuthenticatedPrincipal, @Param('id') id: string) {
    return this.notificationsService.markRead(user.sub, id);
  }

  /** Exercises the configured email/SMS providers with a real message (platform admins only). */
  @Post('test')
  @Roles(...PLATFORM_ROLES)
  test(@CurrentUser() user: AuthenticatedPrincipal) {
    return this.notificationsService.sendTest(user.sub);
  }
}
