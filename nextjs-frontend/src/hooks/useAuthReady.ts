'use client';

import { useAuthStore } from '@/store/authStore';

/**
 * True only after the persisted auth state has hydrated and any in-flight
 * access-token refresh has settled. Role-guarded layouts must wait for this
 * before redirecting; otherwise a valid refresh-cookie session is bounced to
 * /login on every full page reload.
 */
export function useAuthReady(): boolean {
  const hasHydrated = useAuthStore((s) => s._hasHydrated);
  const refreshing = useAuthStore((s) => s._refreshing);
  return hasHydrated && !refreshing;
}
