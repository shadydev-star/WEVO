import { API_URL } from '../constants/config';
import { storage } from './storage';
import { File as ExpoFile } from 'expo-file-system';

export class ApiError extends Error {
  status: number;
  payload: any;
  code?: string;
  isNetworkError: boolean;
  isTimeout: boolean;

  constructor(
    message: string,
    status: number,
    payload?: any,
    opts?: { code?: string; isTimeout?: boolean }
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.payload = payload;
    this.code = opts?.code;
    this.isTimeout = !!opts?.isTimeout;
    this.isNetworkError = status === 0;
  }
}

interface Tokens { accessToken: string; refreshToken: string }

let tokens: Tokens | null = null;
let onAuthLost: (() => void) | null = null;
let refreshing: Promise<boolean> | null = null;

const KEY = 'coins_tokens_v1';
const REQUEST_TIMEOUT_MS = 15_000;
const UPLOAD_TIMEOUT_MS = 60_000;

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
  if (/^(https?:|file:|data:|content:|blob:)/i.test(p)) return p;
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
      } catch (err: any) {
        console.log('[api] refreshTokens failed:', err?.name, err?.message);
        return false;
      }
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

/** Wrap fetch with a timeout so a dead server doesn't hang forever. */
async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function request<T = any>(method: string, path: string, body?: any, opts: Opts = {}): Promise<T> {
  const auth = opts.auth !== false;
  const timeoutMs = opts.form ? UPLOAD_TIMEOUT_MS : REQUEST_TIMEOUT_MS;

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
    return fetchWithTimeout(
      url,
      {
        method,
        headers,
        body: opts.form ? (opts.form as any) : body !== undefined ? JSON.stringify(body) : undefined,
      },
      timeoutMs
    );
  };

  let res: Response;
  try {
    if (auth && tokens && jwtExp(tokens.accessToken) - Date.now() < 10_000) await refreshTokens();
    res = await send();
    if (res.status === 401 && auth && tokens) {
      if (await refreshTokens()) res = await send();
      else { await clearTokens(); onAuthLost?.(); }
    }
  } catch (err: any) {
    console.log('[api] fetch failed:', method, url, '| name:', err?.name, '| message:', err?.message, '| isForm:', !!opts.form);
    const aborted = err?.name === 'AbortError';
    const message = aborted
      ? 'The server took too long to respond. Check your connection and try again.'
      : 'Cannot reach the server. Check your connection and API address.';
    throw new ApiError(message, 0, undefined, {
      code: aborted ? 'TIMEOUT' : 'NETWORK',
      isTimeout: aborted,
    });
  }

  let data: any = null;
  try { data = await res.json(); } catch (err: any) {
    if (res.status !== 304 && res.status !== 204) {
      console.log('[api] json parse failed:', method, url, '| status:', res.status, '| error:', err?.message);
    }
  }

  if (!res.ok && res.status !== 304) {
    if (res.status === 401 && auth) { await clearTokens(); onAuthLost?.(); }

    console.log('[api] http error:', method, url, '| status:', res.status, '| body:', data);

    const serverMsg = data?.error || data?.message;
    const statusMsg =
      res.status === 413 ? 'The file is too large.' :
      res.status === 415 ? 'Unsupported file type.' :
      res.status === 429 ? 'Too many requests — slow down and try again.' :
      res.status === 502 || res.status === 503 ? 'The server is temporarily unavailable.' :
      res.status >= 500 ? 'Something went wrong on the server.' :
      `Request failed (${res.status})`;

    throw new ApiError(serverMsg || statusMsg, res.status, data, { code: `HTTP_${res.status}` });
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

/**
 * Build a multipart file part for FormData.
 *
 * Expo SDK 56+ ships `expo/fetch` as the global fetch, which rejects the classic
 * React Native `{ uri, name, type }` descriptor with "Unsupported FormDataPart
 * implementation". `expo-file-system`'s `File` extends Blob and is accepted by
 * both `expo/fetch` and the browser's native FormData.
 */
export const filePart = (uri: string, name = 'upload.jpg', type = 'image/jpeg'): Blob => {
  const file = new ExpoFile(uri);
  // Optional: preserve the requested name/type for servers that inspect the filename.
  // `File` already derives the name from the URI; if you need a specific name,
  // set it via FormData.append(form, field, part, name) at the call site.
  return file as unknown as Blob;
};