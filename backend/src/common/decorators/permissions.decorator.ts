import { SetMetadata } from '@nestjs/common';

export const PERMISSIONS_KEY = 'permissions';

/**
 * Restricts a route to callers holding ALL of the given permission slugs
 * (e.g. 'centre.create'). SUPER_ADMIN bypasses this check implicitly.
 * PLATFORM_ADMIN must have every listed slug in User.permissions.
 */
export const RequiresPermissions = (...permissions: string[]) => SetMetadata(PERMISSIONS_KEY, permissions);
