'use client';

const DEVICE_ID_STORAGE_KEY = 'miva-cbt-device-identifier';

/**
 * A client-generated, persistent identifier — never derived from IP or
 * hardware fingerprint (spec's "privacy-conscious device identity"
 * requirement). Stored in localStorage so the same browser/kiosk reconnects
 * as the same logical device across reloads. Shared by the socket auth
 * handshake and every exam-session start so both always bind the SAME
 * device row.
 */
export function getOrCreateDeviceIdentifier(): string {
  if (typeof window === 'undefined') return '';
  const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
  if (existing) return existing;
  const generated = crypto.randomUUID();
  localStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
  return generated;
}

/** The stored identifier, or null when this browser has never connected. */
export function getDeviceIdentifier(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
}
