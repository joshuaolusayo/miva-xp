'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { NavItem } from './nav-config';

export function SectionLabel({ label }: { label: string }) {
  return (
    <div className="px-3 pt-5 pb-1.5">
      <p className="text-[10px] font-semibold uppercase tracking-widest text-sidebar-foreground/30 select-none">{label}</p>
    </div>
  );
}

export function NavGroup({ item, collapsed }: { item: NavItem; collapsed: boolean }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(
    item.children?.some((c) => pathname === c.href || pathname.startsWith(c.href + '/')) ?? false,
  );

  // The sidebar lives in a persistent layout that never remounts across
  // navigations, so the useState initializer above only ever runs once —
  // without this, navigating straight to a child route (e.g. a link from
  // the dashboard into /centres/[id]) after the first render left its
  // parent group collapsed instead of auto-expanding to show it as active.
  useEffect(() => {
    if (item.children?.some((c) => pathname === c.href || pathname.startsWith(c.href + '/'))) {
      setOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  if (!item.children) {
    const active = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href! + '/'));
    return (
      <Link
        href={item.href!}
        className={cn(
          'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors',
          'text-sidebar-foreground/65 hover:bg-white/10 hover:text-sidebar-foreground',
          active && 'bg-white/15 text-sidebar-foreground border-l-2 border-accent pl-[10px]',
        )}
        title={collapsed ? item.label : undefined}
      >
        <item.icon className={cn('h-[18px] w-[18px] flex-shrink-0', active && 'text-accent')} />
        {!collapsed && <span className="flex-1">{item.label}</span>}
      </Link>
    );
  }

  const isGroupActive = item.children.some((c) => pathname === c.href || pathname.startsWith(c.href + '/'));

  return (
    <div>
      <button
        onClick={() => setOpen(!open)}
        className={cn(
          'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium w-full transition-colors',
          'text-sidebar-foreground/65 hover:bg-white/10 hover:text-sidebar-foreground',
          isGroupActive && 'text-sidebar-foreground',
        )}
      >
        <item.icon className={cn('h-[18px] w-[18px] flex-shrink-0', isGroupActive && 'text-accent')} />
        {!collapsed && (
          <>
            <span className="flex-1 text-left">{item.label}</span>
            {open ? <ChevronDown className="h-3.5 w-3.5 opacity-60" /> : <ChevronRight className="h-3.5 w-3.5 opacity-60" />}
          </>
        )}
      </button>
      {!collapsed && open && (
        <div className="ml-7 mt-1 mb-1 space-y-0.5 border-l border-sidebar-border pl-3">
          {item.children.map((child) => {
            const active = pathname === child.href || pathname.startsWith(child.href + '/');
            return (
              <Link
                key={child.href}
                href={child.href}
                className={cn(
                  'block px-2.5 py-2 rounded-md text-[13px] transition-colors',
                  'text-sidebar-foreground/55 hover:text-sidebar-foreground hover:bg-white/5',
                  active && 'text-sidebar-foreground bg-white/10 font-medium',
                )}
              >
                {child.label}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
