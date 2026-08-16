import { Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { RolesGuard } from '@/common/guards/roles.guard';
import { assertCentreAccess } from '@/common/utils/centre-scope.util';
import { AuthenticatedPrincipal } from '@/modules/auth/types/authenticated-principal.type';
import { DevicesService } from './devices.service';
import { ListDevicesDto } from './dto/list-devices.dto';
import { DeviceSummaryQueryDto } from './dto/device-summary-query.dto';

@ApiTags('Devices')
@ApiBearerAuth()
@Controller('devices')
@UseGuards(RolesGuard)
export class DevicesController {
  constructor(private readonly devicesService: DevicesService) {}

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN, UserRole.CENTRE_ADMIN)
  list(@Query() query: ListDevicesDto, @CurrentUser() user: AuthenticatedPrincipal) {
    if (query.centreId) assertCentreAccess(user, query.centreId);

    if (user.role === UserRole.CENTRE_ADMIN && !query.centreId) {
      // No explicit centre requested — a CENTRE_ADMIN sees only their own centre(s), never the whole platform.
      return this.devicesService.list({ ...query, centreIds: user.scopedCentreIds ?? [] });
    }
    return this.devicesService.list(query);
  }

  @Get('summary')
  @Roles(UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN, UserRole.CENTRE_ADMIN)
  summary(@Query() query: DeviceSummaryQueryDto, @CurrentUser() user: AuthenticatedPrincipal) {
    const { centreId } = query;
    if (centreId) assertCentreAccess(user, centreId);

    if (user.role === UserRole.CENTRE_ADMIN && !centreId) {
      return this.devicesService.summary({ centreIds: user.scopedCentreIds ?? [] });
    }
    return this.devicesService.summary({ centreId });
  }

  @Post(':id/block')
  @Roles(UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN)
  block(@Param('id') id: string) {
    return this.devicesService.block(id);
  }

  @Post(':id/unblock')
  @Roles(UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN)
  unblock(@Param('id') id: string) {
    return this.devicesService.unblock(id);
  }
}
