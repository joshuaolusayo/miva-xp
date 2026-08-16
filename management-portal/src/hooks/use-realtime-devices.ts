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
 * Known simplification: the socket authenticates once with whatever access
 * token is in memory at connect time and is never proactively
 * re-authenticated as that token rotates — acceptable for a read-only
 * monitoring feed at MVP scale. Reconnect (e.g. after a network blip) picks
 * up the current token again since this effect re-runs on auth changes.
 */
export function useRealtimeDevices(): void {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!isAuthenticated) return;
    const token = api.getToken();
    if (!token) return;

    const socket = io(WS_URL, { auth: { token }, transports: ['websocket'] });

    socket.on('centre:device-summary', () => {
      queryClient.invalidateQueries({ queryKey: ['devices'] });
    });

    return () => {
      socket.disconnect();
    };
  }, [isAuthenticated, queryClient]);
}
