/**
 * Configurable permission slugs for PLATFORM_ADMIN accounts (spec section 47).
 * SUPER_ADMIN implicitly has all of these and more — this list only matters
 * for the permission picker shown when creating/editing a Platform Admin.
 */
export const PERMISSION_GROUPS = [
  {
    group: 'Centres',
    permissions: [
      { slug: 'centre.create', label: 'Create centres' },
      { slug: 'centre.update', label: 'Edit centre details' },
      { slug: 'centre.suspend', label: 'Suspend / activate centres' },
      { slug: 'centre.view', label: 'View centres' },
    ],
  },
  {
    group: 'Examinations',
    permissions: [
      { slug: 'exam.create', label: 'Create examinations' },
      { slug: 'exam.update', label: 'Edit examinations' },
      { slug: 'exam.publish', label: 'Publish / pause / close examinations' },
      { slug: 'exam.assign_centre', label: 'Assign examinations to centres' },
    ],
  },
  {
    group: 'Students',
    permissions: [
      { slug: 'students.manage', label: 'Manage students (create / edit / import / reassign centres)' },
    ],
  },
  {
    group: 'Attendance & Monitoring',
    permissions: [
      { slug: 'attendance.view', label: 'View attendance' },
      { slug: 'attendance.export', label: 'Export attendance reports' },
      { slug: 'monitoring.view', label: 'View live monitoring dashboards' },
    ],
  },
  {
    group: 'Administration',
    permissions: [{ slug: 'audit.view', label: 'View audit logs' }],
  },
] as const;

export const ALL_PERMISSION_SLUGS: string[] = PERMISSION_GROUPS.flatMap((g) => g.permissions.map((p) => p.slug));
