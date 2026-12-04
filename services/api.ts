import { API_URL } from '../constants/config';
import { storage } from './storage';

export class ApiError extends Error {
  status: number;
  payload: any;
  constructor(message: string, status: number, payload?: any) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.payload = payload;
  }
}

interface Tokens { accessToken: string; refreshToken: string }

let tokens: Tokens | null = null;
let onAuthLost: (() => void) | null = null;
let refreshing: Promise<boolean> | null = null;

const KEY = 'coins_tokens_v1';

export const setAuthLostHandler = (fn: () => void) => { onAuthLost = fn; };

export async function loadTokens(): Promise<Tokens | null> {
  const raw = await storage.get(KEY);
  tokens = raw ? JSON.parse(raw) : null;
  return tokens;
}
export async function saveTokens(t: Tokens) { tokens = t; await storage.set(KEY, JSON.stringify(t)); }
export async function clearTokens() { tokens = null; await storage.remove(KEY); }
export const hasTokens = () => !!tokens;

/** Turn "/uploads/x.jpg" into a full URL the Image component can load. */
export const resolveUrl = (p?: string | null): string | undefined => {
  if (!p) return undefined;
  if (/^(https?:|file:|data:|content:)/i.test(p)) return p;
  return `${API_URL}${p.startsWith('/') ? '' : '/'}${p}`;
};

const jwtExp = (token: string): number => {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    // eslint-disable-next-line no-undef
    const json = typeof atob === 'function' ? atob(part) : '';
    return JSON.parse(json).exp * 1000;
  } catch { return 0; }
};

async function refreshTokens(): Promise<boolean> {
  if (!tokens?.refreshToken) return false;
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const res = await fetch(`${API_URL}/api/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: tokens!.refreshToken }),
        });
        if (!res.ok) return false;
        const data = await res.json();
        await saveTokens({ accessToken: data.accessToken, refreshToken: data.refreshToken });
        return true;
      } catch { return false; }
      finally { setTimeout(() => { refreshing = null; }, 0); }
    })();
  }
  return refreshing;
}

/** A valid access token (refreshing it first if it is about to expire). Used by the socket. */
export async function getFreshToken(): Promise<string | null> {
  if (!tokens) return null;
  if (jwtExp(tokens.accessToken) - Date.now() < 30_000) await refreshTokens();
  return tokens?.accessToken ?? null;
}

interface Opts { auth?: boolean; form?: FormData; query?: Record<string, any> }

async function request<T = any>(method: string, path: string, body?: any, opts: Opts = {}): Promise<T> {
  const auth = opts.auth !== false;
  let url = `${API_URL}${path}`;
  if (opts.query) {
    const qs = Object.entries(opts.query)
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&');
    if (qs) url += `?${qs}`;
  }

  const send = async () => {
    const headers: Record<string, string> = {};
    if (!opts.form) headers['Content-Type'] = 'application/json';
    if (auth && tokens) headers.Authorization = `Bearer ${tokens.accessToken}`;
    return fetch(url, {
      method,
      headers,
      body: opts.form ? (opts.form as any) : body !== undefined ? JSON.stringify(body) : undefined,
    });
  };

  let res: Response;
  try {
    if (auth && tokens && jwtExp(tokens.accessToken) - Date.now() < 10_000) await refreshTokens();
    res = await send();
    if (res.status === 401 && auth && tokens) {
      if (await refreshTokens()) res = await send();
      else { await clearTokens(); onAuthLost?.(); }
    }
  } catch {
    throw new ApiError('Cannot reach the server. Check your connection and API address.', 0);
  }

  let data: any = null;
  try { data = await res.json(); } catch {}
  if (!res.ok) {
    if (res.status === 401 && auth) { await clearTokens(); onAuthLost?.(); }
    throw new ApiError(data?.error || data?.message || `Request failed (${res.status})`, res.status, data);
  }
  return data as T;
}

export const api = {
  get: <T = any>(path: string, query?: Record<string, any>) => request<T>('GET', path, undefined, { query }),
  post: <T = any>(path: string, body?: any, o?: Opts) => request<T>('POST', path, body ?? {}, o),
  patch: <T = any>(path: string, body?: any) => request<T>('PATCH', path, body ?? {}),
  del: <T = any>(path: string, body?: any) => request<T>('DELETE', path, body),
  upload: <T = any>(method: 'POST' | 'PATCH', path: string, form: FormData) => request<T>(method, path, undefined, { form }),
};

/** Build a multipart file part from an image-picker asset. */
export const filePart = (uri: string, name = 'upload.jpg', type = 'image/jpeg') =>
  ({ uri, name, type } as any);
