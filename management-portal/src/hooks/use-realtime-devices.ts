'use client';

import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/store/auth-store';
import { api } from '@/lib/api-client';

const WS_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? 'http://localhost:4001';

/**
 * Opens a single admin-observer WebSocket connection once authenticated and
 * invalidates the devices query cache whenever the backend reports a
 * change. Deliberately NOT a parallel realtime data store — the socket is
 * only a "something changed, refetch" signal; actual data always comes from
 * REST via use-devices.ts, so there is exactly one source of truth.
 *
 * `auth` is a function, not a plain object — socket.io-client re-invokes it
 * before every (re)connection attempt, including its own automatic
 * reconnects after a network blip, so a token that expired while
 * disconnected gets refreshed before the next attempt instead of that
 * attempt (and every one after it) failing auth identically forever. This
 * only affects how fast this feed's live "something changed" pings recover
 * after a blip on the ADMIN's own connection — actual device/exam state
 * always comes from a fresh REST fetch (use-devices.ts / use-monitoring.ts),
 * so this was never why a manual page refresh could fail to clear a stuck
 * count; that points at the DEVICE side instead (see use-device-connection.ts
 * in student-portal, which had the same bug with much higher stakes).
 */
export function useRealtimeDevices(): void {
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

    socket.on('centre:device-summary', () => {
      queryClient.invalidateQueries({ queryKey: ['devices'] });
    });

    return () => {
      socket.disconnect();
    };
  }, [isAuthenticated, queryClient]);
}
