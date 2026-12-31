import axios, { type AxiosInstance } from 'axios';
import { tokenStorage } from '../auth/tokenStorage';
import { normalizeError } from './errors';

/** The only place the backend address is defined: set VITE_API_BASE_URL in frontend/.env.local. */
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080').replace(/\/+$/, '');

/** Endpoints where a 401 means "wrong credentials", not "your session expired". */
const PUBLIC_AUTH_PATHS = ['/api/auth/login', '/api/auth/register'];

let onUnauthorized: (() => void) | null = null;
/** The auth provider registers how to react to an expired/invalid session (clear state, go to login). */
export function setUnauthorizedHandler(handler: (() => void) | null): void { onUnauthorized = handler; }

export const apiClient: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: { Accept: 'application/json' },
});

apiClient.interceptors.request.use((config) => {
  const token = tokenStorage.get();
  if (token) config.headers.set('Authorization', `Bearer ${token}`);
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    const apiError = normalizeError(error);
    const url = axios.isAxiosError(error) ? (error.config?.url ?? '') : '';
    const hadToken = axios.isAxiosError(error) && !!error.config?.headers?.get?.('Authorization');
    // 401 on a protected call with a token => the session is over. We log out ONCE and never retry the request,
    // so there is no refresh loop and no non-idempotent request is ever replayed.
    if (apiError.isUnauthorized && hadToken && !PUBLIC_AUTH_PATHS.some((p) => url.includes(p))) {
      onUnauthorized?.();
    }
    // 403 is passed through untouched: the user is logged in but not allowed; pages render a "not allowed" state.
    return Promise.reject(apiError);
  },
);
