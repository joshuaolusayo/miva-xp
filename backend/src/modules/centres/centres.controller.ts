import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { RequiresPermissions } from '@/common/decorators/permissions.decorator';
import { RolesGuard } from '@/common/guards/roles.guard';
import { PermissionsGuard } from '@/common/guards/permissions.guard';
import { assertCentreAccess } from '@/common/utils/centre-scope.util';
import { AuthenticatedPrincipal } from '@/modules/auth/types/authenticated-principal.type';
import { CentresService } from './centres.service';
import { CreateCentreDto } from './dto/create-centre.dto';
import { UpdateCentreDto } from './dto/update-centre.dto';
import { ListCentresDto } from './dto/list-centres.dto';
import { SuspendCentreDto } from './dto/suspend-centre.dto';

@ApiTags('Centres')
@ApiBearerAuth()
@Controller('centres')
@UseGuards(RolesGuard, PermissionsGuard)
export class CentresController {
  constructor(private readonly centresService: CentresService) {}

  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN)
  @RequiresPermissions('centre.create')
  create(@Body() dto: CreateCentreDto) {
    return this.centresService.create(dto);
  }

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN)
  @RequiresPermissions('centre.view')
  list(@Query() query: ListCentresDto) {
    return this.centresService.list(query);
  }

  @Get('capacity-summary')
  @Roles(UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN)
  @RequiresPermissions('centre.view')
  capacitySummary() {
    return this.centresService.capacitySummary();
  }

  @Get(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN, UserRole.CENTRE_ADMIN)
  @RequiresPermissions('centre.view')
  findOne(@Param('id') id: string, @CurrentUser() user: AuthenticatedPrincipal) {
    assertCentreAccess(user, id);
    return this.centresService.findById(id);
  }

  @Patch(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN)
  @RequiresPermissions('centre.update')
  update(@Param('id') id: string, @Body() dto: UpdateCentreDto) {
    return this.centresService.update(id, dto);
  }

  @Post(':id/suspend')
  @Roles(UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN)
  @RequiresPermissions('centre.suspend')
  suspend(@Param('id') id: string, @Body() dto: SuspendCentreDto) {
    // `dto.reason` isn't stored on the Centre row itself — the global
    // AuditInterceptor captures the request body (minus credential-shaped
    // keys) into the audit log automatically, so validating it here is
    // enough to guarantee every suspension is justified in the trail.
    void dto;
    return this.centresService.suspend(id);
  }

  @Post(':id/activate')
  @Roles(UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN)
  @RequiresPermissions('centre.suspend')
  activate(@Param('id') id: string) {
    return this.centresService.activate(id);
  }

  @Post(':id/reset-credentials')
  @Roles(UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN)
  @RequiresPermissions('centre.update')
  resetCredentials(@Param('id') id: string) {
    return this.centresService.resetCredentials(id);
  }

  @Post(':id/geocode')
  @Roles(UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN)
  @RequiresPermissions('centre.update')
  geocode(@Param('id') id: string) {
    return this.centresService.geocode(id);
  }
}
