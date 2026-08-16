'use client';

import { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/auth-store';
import { useSidebarStore } from '@/store/sidebar-store';
import { useRealtimeDevices } from '@/hooks/use-realtime-devices';
import { useRealtimeMonitoring } from '@/hooks/use-realtime-monitoring';
import { Sidebar } from './sidebar';
import { TopNav } from './top-nav';

export function PortalLayout({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);
  const hydrated = useAuthStore((s) => s.hydrated);
  const collapsed = useSidebarStore((s) => s.collapsed);
  const router = useRouter();
  const pathname = usePathname();

  // Live device-count updates (Phase 3) — active across every authenticated portal page.
  useRealtimeDevices();
  // Live operational-alert feed (Phase 6) — same "refetch on change" pattern.
  useRealtimeMonitoring();

  useEffect(() => {
    if (!hydrated) return;
    if (!isAuthenticated) {
      router.replace(`/login?returnUrl=${encodeURIComponent(pathname)}`);
      return;
    }
    // Force password change on first login (spec section 9).
    if (user?.mustChangePassword && pathname !== '/change-password') {
      router.replace('/change-password');
    }
  }, [hydrated, isAuthenticated, user, router, pathname]);

  if (!hydrated || !isAuthenticated) return null;

  const isChangePassword = pathname === '/change-password';
  if (user?.mustChangePassword && !isChangePassword) return null;
  if (user?.mustChangePassword && isChangePassword) return <>{children}</>;

  return (
    <div className="min-h-screen bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:z-[100] focus:top-4 focus:left-4 focus:bg-primary focus:text-primary-foreground focus:px-4 focus:py-2 focus:rounded-md focus:outline-none focus:ring-2 focus:ring-ring"
      >
        Skip to content
      </a>
      <Sidebar />
      <TopNav />
      <main id="main-content" className={cn('pt-[68px] transition-all duration-200', collapsed ? 'ml-16' : 'ml-64')}>
        <div className="px-8 py-8 max-w-[1600px]">{children}</div>
      </main>
    </div>
  );
}
