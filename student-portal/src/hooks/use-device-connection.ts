'use client';

import { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { useCentreSessionStore } from '@/store/centre-session-store';
import { api } from '@/lib/api-client';

const WS_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? 'http://localhost:4001';
const DEVICE_ID_STORAGE_KEY = 'miva-cbt-device-identifier';
const HEARTBEAT_INTERVAL_MS = 20_000;

export type DeviceConnectionStatus = 'idle' | 'connecting' | 'connected' | 'blocked' | 'error';

/**
 * A client-generated, persistent identifier — never derived from IP or
 * hardware fingerprint (spec's "privacy-conscious device identity"
 * requirement). Stored in localStorage so the same browser/kiosk reconnects
 * as the same logical device across reloads.
 */
function getOrCreateDeviceIdentifier(): string {
  if (typeof window === 'undefined') return '';
  const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
  if (existing) return existing;
  const generated = crypto.randomUUID();
  localStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
  return generated;
}

/**
 * Establishes this browser's live device presence with the platform once a
 * centre session exists (spec sections 8/71, Phase 3). The socket
 * connection itself IS the "this device is online" signal server-side —
 * see backend RealtimeGateway. Kept intentionally minimal: no exam-specific
 * behaviour here, that lands with the Phase 5 exam-taking flow.
 */
export function useDeviceConnection(): { status: DeviceConnectionStatus; error: string | null } {
  const centre = useCentreSessionStore((s) => s.centre);
  const [status, setStatus] = useState<DeviceConnectionStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    if (!centre) {
      setStatus('idle');
      return;
    }
    const token = api.getToken();
    if (!token) {
      setStatus('error');
      setError('No active centre session.');
      return;
    }

    setStatus('connecting');
    // `auth` as a function (not a plain object) is re-invoked by socket.io-
    // client before EVERY connection attempt, including its own automatic
    // reconnects after a network blip — not just the first one. That's the
    // whole point: a plain object would get captured once here and resent
    // verbatim on every retry, so if the access token expired somewhere
    // during the disconnected window (JWT_EXPIRES_IN=15m — entirely
    // possible for a longer network hiccup), EVERY reconnect attempt would
    // fail auth identically and forever, leaving the device stuck OFFLINE
    // in the admin dashboard no matter how many times the network comes
    // back or the admin refreshes their own page — refreshing the ADMIN's
    // page can't fix a token that's stale on the DEVICE's end.
    // ensureFreshToken() refreshes first if needed so every attempt — the
    // very first connection and every reconnect after it — hands the server
    // a token that's actually still valid.
    const socket = io(WS_URL, {
      auth: (cb) => {
        api
          .ensureFreshToken()
          .then((freshToken) => cb({ token: freshToken, deviceIdentifier: getOrCreateDeviceIdentifier() }))
          .catch(() => cb({ token: api.getToken(), deviceIdentifier: getOrCreateDeviceIdentifier() }));
      },
      transports: ['websocket'],
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setStatus('connected');
      setError(null);
    });
    socket.on('error', (payload: { message?: string }) => {
      setStatus('error');
      setError(payload?.message ?? 'Connection rejected.');
    });
    // Fires on the initial handshake failure AND on every failed automatic
    // reconnect attempt — without this the UI just sits on "Connecting…"
    // forever if the backend is unreachable or rejects the handshake.
    socket.on('connect_error', (err: Error) => {
      setStatus('error');
      setError(err?.message ?? 'Could not connect to the platform.');
    });
    socket.on('device:blocked', () => {
      setStatus('blocked');
      setError('This device has been blocked by a platform administrator.');
    });
    socket.on('disconnect', (reason: Socket.DisconnectReason) => {
      setStatus((prev) => {
        if (prev === 'blocked') return prev;
        // 'io server disconnect' / 'io client disconnect' are terminal — the
        // client library will NOT try to reconnect on its own. Every other
        // reason (transport drop, ping timeout, etc.) triggers socket.io's
        // built-in automatic reconnection, so collapsing straight to 'idle'
        // here would misreport a brief network blip as fully disconnected.
        if (reason === 'io server disconnect' || reason === 'io client disconnect') return 'idle';
        return 'connecting';
      });
    });
    socket.io.on('reconnect_failed', () => {
      setStatus('error');
      setError('Could not reconnect to the platform. Check the network connection and reload.');
    });

    const sendHeartbeat = () => {
      if (socket.connected) socket.emit('device:heartbeat');
    };
    const heartbeat = setInterval(sendHeartbeat, HEARTBEAT_INTERVAL_MS);

    // Browsers throttle `setInterval` timers in backgrounded/minimized tabs
    // (Chrome/Firefox can drop this to ~once/minute or less), so a kiosk
    // left idle can miss enough heartbeat ticks to look "stale" to the
    // backend even though the socket itself is still connected. Firing one
    // immediately whenever the tab becomes visible again closes most of
    // that gap fast; the backend's reconciliation sweep additionally trusts
    // the live socket over a stale timestamp, so this is defense-in-depth,
    // not the only thing keeping the status accurate.
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') sendHeartbeat();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [centre]);

  return { status, error };
}
