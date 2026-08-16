'use client';

import { GraduationCap, PanelLeftClose, PanelLeft } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSidebarStore } from '@/store/sidebar-store';
import { NAV_SECTIONS } from './nav-config';
import { NavGroup, SectionLabel } from './nav-group';

export function Sidebar() {
  const collapsed = useSidebarStore((s) => s.collapsed);
  const toggle = useSidebarStore((s) => s.toggle);

  return (
    <aside
      className={cn(
        'fixed left-0 top-0 h-screen bg-sidebar z-40 flex flex-col transition-all duration-200 border-r border-sidebar-border',
        collapsed ? 'w-16' : 'w-64',
      )}
    >
      <div className="h-[68px] flex items-center gap-3 px-4 border-b border-sidebar-border flex-shrink-0">
        <div
          className="h-9 w-9 flex items-center justify-center rounded-xl flex-shrink-0"
          style={{ background: 'rgba(189,158,127,0.15)', border: '1px solid rgba(189,158,127,0.3)' }}
        >
          <GraduationCap className="h-5 w-5 text-accent" />
        </div>
        {!collapsed && (
          <div>
            <span className="text-[15px] font-bold text-sidebar-foreground block leading-tight tracking-tight">MIVA CBT</span>
            <span className="text-[9px] text-accent font-bold tracking-[0.2em] uppercase">Management Portal</span>
          </div>
        )}
      </div>

      <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-2 py-3">
        {NAV_SECTIONS.map((section, si) => (
          <div key={si}>
            {!collapsed && section.group && <SectionLabel label={section.group} />}
            {collapsed && si > 0 && <div className="my-2 mx-3 border-t border-sidebar-border/40" />}
            <div className="space-y-0.5">
              {section.items.map((item) => (
                <NavGroup key={item.label} item={item} collapsed={collapsed} />
              ))}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-sidebar-border p-3 flex-shrink-0">
        <button
          onClick={toggle}
          className="flex items-center gap-2.5 w-full px-3 py-2.5 rounded-lg text-sidebar-foreground/50 hover:text-sidebar-foreground hover:bg-white/10 transition-colors text-xs font-medium"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? (
            <PanelLeft className="h-[18px] w-[18px]" />
          ) : (
            <>
              <PanelLeftClose className="h-[18px] w-[18px]" />
              <span>Collapse</span>
            </>
          )}
        </button>
      </div>
    </aside>
  );
}
