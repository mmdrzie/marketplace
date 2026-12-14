'use client';

import { create } from 'zustand';
import { persist, devtools } from 'zustand/middleware';
import { User } from '@/types';
import { refreshSession } from '@/lib/api';

interface AuthState {
  token: string | null;
  refreshToken: string | null;
  user: User | null;
  isAuthenticated: boolean;
  phoneVerified: boolean;
  emailVerified: boolean;
  pendingAction: string | null;
  _hasHydrated: boolean;
  _refreshing: boolean;
  setAuth: (token: string, user: User, refreshToken?: string) => void;
  setUser: (user: User) => void;
  setPhoneVerified: (v: boolean) => void;
  setPendingAction: (action: string | null) => void;
  logout: () => void;
  setHasHydrated: (v: boolean) => void;
  setRefreshing: (v: boolean) => void;
}

export const useAuthStore = create<AuthState>()(
  devtools(
    persist(
      (set) => ({
        token: null,
        refreshToken: null,
        user: null,
        isAuthenticated: false,
        phoneVerified: false,
        emailVerified: false,
        pendingAction: null,
        _hasHydrated: false,
        _refreshing: false,
        setAuth: (token, user, refreshToken) =>
          set({
            token,
            refreshToken: refreshToken ?? null,
            user,
            isAuthenticated: true,
            phoneVerified: user.phoneVerified ?? false,
            emailVerified: user.emailVerified ?? false,
          }),
        setUser: (user) => set({ user }),
        setPhoneVerified: (v) => set({ phoneVerified: v }),
        setPendingAction: (action) => set({ pendingAction: action }),
        logout: () =>
          set({
            token: null,
            refreshToken: null,
            user: null,
            isAuthenticated: false,
            phoneVerified: false,
            emailVerified: false,
            pendingAction: null,
          }),
        setHasHydrated: (v) => set({ _hasHydrated: v }),
        setRefreshing: (v) => set({ _refreshing: v }),
      }),
      {
        name: 'auth-storage',
        version: 8,
        partialize: (state) => ({
          // Access/refresh tokens are memory-only. The refresh token is already
          // an HttpOnly cookie; persisting it here would defeat that protection.
          user: state.user,
          isAuthenticated: state.isAuthenticated,
          phoneVerified: state.phoneVerified,
          emailVerified: state.emailVerified,
          pendingAction: state.pendingAction,
        }),
        migrate: (persisted: unknown) => {
          const v = persisted as {
            user?: User;
            isAuthenticated?: boolean;
            phoneVerified?: boolean;
            emailVerified?: boolean;
            pendingAction?: string | null;
          };
          return {
            // Never restore tokens from localStorage (versions <= 7 stored them).
            token: null,
            refreshToken: null,
            user: v.user ?? null,
            isAuthenticated: v.isAuthenticated ?? false,
            phoneVerified: v.phoneVerified ?? false,
            emailVerified: v.emailVerified ?? false,
            pendingAction: v.pendingAction ?? null,
            _hasHydrated: true,
            _refreshing: false,
          } as AuthState;
        },
        onRehydrateStorage: () => (state, error) => {
          if (error) return;
          state?.setHasHydrated(true);

          // A persisted user without an access token means the page was
          // reloaded: the tokens are memory-only and the refresh token lives in
          // an HttpOnly cookie, so we must ask the API for a new access token.
          //
          // This callback can run while the module graph is still evaluating
          // (persist rehydrates synchronously from localStorage). `lib/api`
          // imports this store, so touching it here directly can hit a
          // circular-import TDZ error in production builds. Defer one microtask
          // so the module graph finishes initializing first.
          if (!state?.user || state.token) return;
          queueMicrotask(() => {
            const current = useAuthStore.getState();
            if (!current.user || current.token || current._refreshing) return;
            current.setRefreshing(true);
            refreshSession().finally(() => {
              useAuthStore.getState().setRefreshing(false);
            });
          });
        },
      },
    ),
    { name: 'auth-storage' },
  ),
);

export const useIsAuthenticated = () => useAuthStore((s) => !!s.token);
export const useUser = () => useAuthStore((s) => s.user);
export const usePhoneVerified = () => useAuthStore((s) => s.phoneVerified);
export const useEmailVerified = () => useAuthStore((s) => s.emailVerified);
