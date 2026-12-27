import { Platform } from 'react-native';

import type {
  AuthSession,
  CreateTitleInput,
  DiscoveryResult,
  HomeData,
  Room,
  Settings,
  SigninResponse,
  Title,
  TitlesResponse,
} from './types';

const devFallback = typeof __DEV__ !== 'undefined' && __DEV__ ? 'http://localhost:3000' : '';
const base = (process.env.EXPO_PUBLIC_API_URL || (Platform.OS === 'web' ? '' : devFallback)).replace(/\/+$/, '');

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status = 0, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  token?: string | null;
  timeoutMs?: number;
};

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 30000);
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  let response: Response;
  try {
    response = await fetch(`${base}${path}`, {
      method: options.method || 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });
  } catch (error) {
    const aborted = error instanceof Error && error.name === 'AbortError';
    throw new ApiError(aborted ? 'The request timed out. Try again.' : 'Cannot reach Freevie right now. Check your connection.', 0);
  } finally {
    clearTimeout(timeout);
  }
  let data: any = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) {
    throw new ApiError(data?.error || `Request failed (${response.status}).`, response.status, data?.code);
  }
  return data as T;
}

function queryString(params: Record<string, string | number | undefined | null>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const encoded = search.toString();
  return encoded ? `?${encoded}` : '';
}

export const api = {
  home: () => request<HomeData>('/api/home', { timeoutMs: 60000 }),
  titles: (params: { q?: string; genre?: string; sort?: string; limit?: number; offset?: number } = {}) =>
    request<TitlesResponse>(`/api/titles${queryString(params)}`, { timeoutMs: 45000 }),
  title: (id: string | number) => request<{ ok: boolean; title: Title }>(`/api/titles/${encodeURIComponent(String(id))}`),
  createTitle: (token: string, input: CreateTitleInput) =>
    request<{ ok: boolean; title: Title }>('/api/titles', { method: 'POST', body: input, token }),
  settings: () => request<{ ok: boolean; settings: Settings; hostConfigured: boolean }>('/api/settings'),
  saveSettings: (token: string, updates: Partial<Settings>) =>
    request<{ ok: boolean; settings: Settings; saved: string[] }>('/api/settings', { method: 'PUT', body: updates, token }),
  signin: (password: string) =>
    request<SigninResponse>('/api/auth/signin', { method: 'POST', body: { password } }),
  session: (token?: string | null) => request<AuthSession>('/api/auth/session', { token }),
  discover: (token: string, limit = 12) =>
    request<DiscoveryResult>('/api/discover', { method: 'POST', body: { limit }, token, timeoutMs: 90000 }),
  createRoom: (token: string, titleId: number, name: string) =>
    request<{ ok: boolean; code: string; room: Room; title: Title }>('/api/rooms', {
      method: 'POST',
      body: { titleId, name },
      token,
    }),
  room: (code: string, memberId?: string) =>
    request<{ ok: boolean; room: Room }>(`/api/rooms/${encodeURIComponent(code)}${queryString({ memberId })}`),
  joinRoom: (code: string, memberId: string, name: string, token?: string | null) =>
    request<{ ok: boolean; room: Room }>(`/api/rooms/${encodeURIComponent(code)}/join`, {
      method: 'POST',
      body: { memberId, name },
      token,
    }),
  roomAction: (
    code: string,
    body: { memberId: string; action: string; value?: number | string; ready?: boolean },
    token?: string | null
  ) =>
    request<{ ok: boolean; room: Room }>(`/api/rooms/${encodeURIComponent(code)}/action`, {
      method: 'POST',
      body,
      token,
    }),
  leaveRoom: (code: string, memberId: string) =>
    request<{ ok: boolean; room: Room }>(`/api/rooms/${encodeURIComponent(code)}/leave`, {
      method: 'POST',
      body: { memberId },
    }),
};
