import {
  LayoutDashboard,
  Building2,
  FileSpreadsheet,
  ClipboardCheck,
  BarChart2,
  ShieldCheck,
  ScrollText,
  GraduationCap,
  Settings,
} from 'lucide-react';

export interface NavItem {
  label: string;
  href?: string;
  icon: React.ElementType;
  children?: { label: string; href: string }[];
}

export interface NavSection {
  group?: string;
  items: NavItem[];
}

// Mirrors the Management Portal architecture from the spec (section 64).
// Sections without a built page yet route to a "coming soon" placeholder
// (see app/(portal)/_coming-soon) rather than a dead link.
export const NAV_SECTIONS: NavSection[] = [
  {
    items: [{ label: 'Overview', href: '/dashboard', icon: LayoutDashboard }],
  },
  {
    group: 'Operations',
    items: [
      {
        label: 'Centres',
        icon: Building2,
        children: [
          { label: 'All centres', href: '/centres' },
          { label: 'Onboard a centre', href: '/centres/new' },
          { label: 'Map', href: '/centres/map' },
        ],
      },
      {
        label: 'Examinations',
        icon: FileSpreadsheet,
        children: [
          { label: 'All examinations', href: '/examinations' },
          { label: 'Create examination', href: '/examinations/new' },
          { label: 'Exam periods', href: '/exam-periods' },
          { label: 'Live monitoring', href: '/examinations/monitoring' },
        ],
      },
      { label: 'Attendance', href: '/attendance', icon: ClipboardCheck },
    ],
  },
  {
    group: 'Analytics',
    items: [{ label: 'Reports', href: '/reports', icon: BarChart2 }],
  },
  {
    group: 'Administration',
    items: [
      { label: 'Users & Roles', href: '/administration/users', icon: ShieldCheck },
      { label: 'Students', href: '/administration/students', icon: GraduationCap },
      { label: 'Audit Log', href: '/administration/audit-log', icon: ScrollText },
      { label: 'Settings', href: '/settings', icon: Settings },
    ],
  },
];
