'use client';

import { useRouter } from 'next/navigation';
import { LogOut, User as UserIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/auth-store';
import { useSidebarStore } from '@/store/sidebar-store';
import { api } from '@/lib/api-client';

export function TopNav() {
  const collapsed = useSidebarStore((s) => s.collapsed);
  const user = useAuthStore((s) => s.user);
  const clearAuth = useAuthStore((s) => s.clearAuth);
  const router = useRouter();

  async function handleLogout() {
    await api.post('/auth/logout').catch(() => undefined);
    clearAuth();
    router.replace('/login');
  }

  return (
    <header
      className={cn(
        'fixed top-0 right-0 h-[68px] bg-background border-b border-border z-30 flex items-center justify-between px-6 transition-all duration-200',
        collapsed ? 'left-16' : 'left-64',
      )}
    >
      <div />
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2 text-sm">
          <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center">
            <UserIcon className="h-4 w-4 text-primary" />
          </div>
          <div className="leading-tight">
            <p className="font-medium text-foreground">{user?.name ?? '—'}</p>
            <p className="text-xs text-muted-foreground">{user?.role?.replace('_', ' ')}</p>
          </div>
        </div>
        <button
          onClick={handleLogout}
          className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <LogOut className="h-4 w-4" />
          Log out
        </button>
      </div>
    </header>
  );
}
