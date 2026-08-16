'use client';

import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/store/auth-store';
import { api } from '@/lib/api-client';

const WS_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? 'http://localhost:4001';

/**
 * Admin-observer socket for the Phase 6 live monitoring feed. Same shape as
 * use-realtime-devices.ts: the socket is only a "something changed, refetch"
 * signal — the actual data always comes from REST via use-monitoring.ts, so
 * there is exactly one source of truth. Every new operational alert
 * (monitoring:alert) invalidates the alert feed; device-summary events
 * invalidate the centre monitoring list too.
 *
 * `auth` is a function, not a plain object — see use-realtime-devices.ts's
 * doc comment for why (socket.io-client re-invokes it on every reconnect
 * attempt, so a token that expired mid-disconnect gets refreshed before the
 * next attempt instead of every attempt failing identically forever).
 */
export function useRealtimeMonitoring(): void {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!isAuthenticated) return;
    if (!api.getToken()) return;

    const socket = io(WS_URL, {
      auth: (cb) => {
        api
          .ensureFreshToken()
          .then((token) => cb({ token }))
          .catch(() => cb({ token: api.getToken() }));
      },
      transports: ['websocket'],
    });

    socket.on('monitoring:alert', () => {
      queryClient.invalidateQueries({ queryKey: ['monitoring', 'alerts'] });
    });
    socket.on('monitoring:state-changed', () => {
      queryClient.invalidateQueries({ queryKey: ['monitoring', 'exams'] });
      queryClient.invalidateQueries({ queryKey: ['monitoring', 'centres'] });
      queryClient.invalidateQueries({ queryKey: ['monitoring', 'sessions'] });
    });
    socket.on('centre:device-summary', () => {
      queryClient.invalidateQueries({ queryKey: ['monitoring', 'centres'] });
    });

    return () => {
      socket.disconnect();
    };
  }, [isAuthenticated, queryClient]);
}
