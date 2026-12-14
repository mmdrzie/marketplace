import axios, { AxiosError, type AxiosRequestConfig } from 'axios';
import axiosRetry from 'axios-retry';
import { useAuthStore } from '@/store/authStore';
import type { ApiResponse } from '@/types/api';

type RefreshPromise = Promise<string | null> | null;
type ErrorCallback = (error: AxiosError) => void;

let onApiError: ErrorCallback | null = null;

export function setOnApiError(callback: ErrorCallback | null) {
  onApiError = callback;
}

export function getApiErrorMessage(error: AxiosError): string {
  const status = error.response?.status;
  if (status && status >= 500) return 'خطایی در ارتباط با سرور رخ داد';
  const data = error.response?.data as
    | { error?: { message?: string } }
    | { message?: string }
    | undefined;
  if (data && 'error' in data && data.error?.message) return data.error.message;
  const msg = (data as { message?: string } | undefined)?.message;
  return msg || (status === 404 ? 'منبع مورد نظر یافت نشد' : 'خطایی در ارتباط با سرور رخ داد');
}

// Server components need an absolute URL. The browser uses the public URL (or
// an empty base for the same-origin dev proxy); SSR uses the internal URL.
const SERVER_API_BASE =
  process.env.API_INTERNAL_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://127.0.0.1:4000';
const apiBaseURL = typeof window === 'undefined'
  ? `${SERVER_API_BASE.replace(/\/$/, '')}/api/v1`
  : `${process.env.NEXT_PUBLIC_API_URL || ''}/api/v1`;

const api = axios.create({
  baseURL: apiBaseURL,
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  },
  withCredentials: true,
  timeout: 15000,
});

axiosRetry(api, {
  retries: 3,
  retryDelay: axiosRetry.exponentialDelay,
  retryCondition: (error) => {
    return (
      axiosRetry.isNetworkOrIdempotentRequestError(error) ||
      (error.response?.status !== undefined && error.response.status >= 500)
    );
  },
  onRetry: (retryCount, error) => {
    console.warn(`[api] retry ${retryCount}/3 after ${error.response?.status || 'network error'}`);
  },
});

let refreshPromise: RefreshPromise = null;
let refreshAttempts = 0;
const MAX_REFRESH_ATTEMPTS = 3;

async function requestNewAccessToken(): Promise<string | null> {
  try {
    const store = useAuthStore.getState();
    // The refresh token lives in an HttpOnly cookie. Never read it from JS.
    const res = await axios.post(
      `${api.defaults.baseURL}/auth/refresh`,
      {},
      { withCredentials: true },
    );
    const newToken: string = res.data.data?.token || res.data.token;
    const newRefreshToken: string | undefined = res.data.data?.refreshToken;
    const user = store.user;
    if (user) {
      store.setAuth(newToken, user, newRefreshToken);
    }
    return newToken;
  } catch {
    useAuthStore.getState().logout();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('auth:logout'));
    }
    return null;
  } finally {
    refreshAttempts++;
    if (refreshAttempts >= MAX_REFRESH_ATTEMPTS) {
      refreshAttempts = 0;
      refreshPromise = null;
    }
  }
}

/**
 * Restore a session from the HttpOnly refresh cookie. Exposed so the auth
 * store can restore the access token on page reload (persist hydration) using
 * the exact same flow as the 401 interceptor.
 */
export const refreshSession = requestNewAccessToken;

api.interceptors.request.use((config) => {
  // Server Components share this axios instance but have no browser auth store
  // (and importing it during SSR creates a circular-module initialization
  // trap). They call public endpoints only, so skip Authorization there.
  if (typeof window === 'undefined') return config;
  const token = useAuthStore.getState?.()?.token;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const status = error.response?.status;
    const url = error.config?.url || '';

    if (status === 401) {
      // No refresh flow on the server; a 401 there is a real error.
      if (typeof window === 'undefined') return Promise.reject(error);
      const skipRefresh = ['/auth/me', '/auth/refresh', '/auth/login', '/auth/register'];
      if (skipRefresh.some((p) => url.includes(p))) {
        return Promise.reject(error);
      }
      if (!refreshPromise) {
        refreshPromise = requestNewAccessToken();
      }
      const newToken = await refreshPromise;
      refreshPromise = null;
      if (newToken && error.config) {
        error.config.headers.Authorization = `Bearer ${newToken}`;
        return api(error.config);
      }
    }

    onApiError?.(error);

    return Promise.reject(error);
  },
);

export async function apiGet<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
  const res = await api.get<ApiResponse<T>>(url, config);
  return res.data.data;
}

export async function apiPost<T, B = unknown>(url: string, body?: B, config?: AxiosRequestConfig): Promise<T> {
  const res = await api.post<ApiResponse<T>>(url, body, config);
  return res.data.data;
}

export async function apiPut<T, B = unknown>(url: string, body?: B, config?: AxiosRequestConfig): Promise<T> {
  const res = await api.put<ApiResponse<T>>(url, body, config);
  return res.data.data;
}

export async function apiDelete<T = void>(url: string, config?: AxiosRequestConfig): Promise<T> {
  const res = await api.delete<ApiResponse<T>>(url, config);
  return res.data.data;
}

export default api;
