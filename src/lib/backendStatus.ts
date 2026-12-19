const STATIC_HOST_SUFFIXES = [
  '.vercel.app',
  '.netlify.app',
  '.github.io',
  '.pages.dev',
  '.surge.sh',
  '.web.app',
  '.firebaseapp.com',
];

export function isStaticHostingHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  if (!host) return false;
  return STATIC_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

export interface SafeJsonResult<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
  isJson: boolean;
}

/**
 * Fetches JSON safely without ever throwing "Unexpected end of JSON input"
 * on HTTP 404/405 empty bodies, HTML SPA fallbacks, or network failures.
 */
export async function safeJsonFetch<T = Record<string, unknown>>(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<SafeJsonResult<T>> {
  try {
    const res = await fetch(input, init);
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const rawText = await res.text().catch(() => '');
    const trimmed = rawText.trim();

    let parsed: T | null = null;
    let isJson = false;
    if (trimmed) {
      const looksLikeJson =
        contentType.includes('application/json') ||
        contentType.includes('+json') ||
        trimmed.startsWith('{') ||
        trimmed.startsWith('[');
      if (looksLikeJson) {
        try {
          parsed = JSON.parse(trimmed) as T;
          isJson = true;
        } catch {
          parsed = null;
          isJson = false;
        }
      }
    }

    if (!res.ok) {
      const serverError =
        parsed && typeof parsed === 'object' && 'error' in parsed && typeof (parsed as { error?: unknown }).error === 'string'
          ? (parsed as { error: string }).error
          : null;
      return {
        ok: false,
        status: res.status,
        data: parsed,
        error: serverError || (res.status === 405 ? 'API endpoint does not allow POST on this host (405).' : `Request failed (${res.status}).`),
        isJson,
      };
    }

    if (!isJson || parsed === null) {
      return {
        ok: false,
        status: res.status,
        data: null,
        error: trimmed ? 'Server returned non-JSON response.' : 'Server returned an empty response.',
        isJson: false,
      };
    }

    return {
      ok: true,
      status: res.status,
      data: parsed,
      error: null,
      isJson: true,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err instanceof Error ? err.message : 'Network error.',
      isJson: false,
    };
  }
}

export interface GeminiHttpStatus {
  reachable: boolean;
  geminiConfigured: boolean;
  geminiModel: string;
  runtime: string;
}

let cachedBackendCheck: Promise<boolean> | null = null;
let cachedBackendAvailable: boolean | null = null;
let cachedGeminiStatusCheck: Promise<GeminiHttpStatus> | null = null;
let cachedGeminiStatus: GeminiHttpStatus | null = null;

/**
 * Checks once per browser session whether the persistent Express backend (`server.ts`)
 * with WebSocket Live Audio & local file persistence is reachable.
 * Returns `false` on Vercel/static hosts (even when Vercel serverless `/api/ai/*` functions exist).
 */
export function checkBackendAvailable(): Promise<boolean> {
  if (cachedBackendAvailable !== null) {
    return Promise.resolve(cachedBackendAvailable);
  }
  if (
    typeof window !== 'undefined' &&
    window.location?.hostname &&
    isStaticHostingHostname(window.location.hostname)
  ) {
    cachedBackendAvailable = false;
    return Promise.resolve(false);
  }
  if (!cachedBackendCheck) {
    cachedBackendCheck = safeJsonFetch<{
      ok?: boolean;
      runtime?: string;
      websocketLive?: boolean;
    }>('/api/health', { cache: 'no-store' })
      .then((res) => {
        if (!res.ok || !res.data || res.data.ok !== true) return false;
        if (res.data.runtime === 'vercel-serverless' || res.data.websocketLive === false) {
          return false;
        }
        return true;
      })
      .then((ok) => {
        cachedBackendAvailable = ok;
        return ok;
      });
  }
  return cachedBackendCheck;
}

/**
 * Checks whether the serverless or Express Gemini HTTP endpoint (`/api/ai/status`)
 * is reachable and whether `GEMINI_API_KEY` is configured on the server.
 * Safe on Vercel, AI Studio, and local dev — never throws JSON parse errors.
 */
export function checkGeminiHttpAvailable(forceRefresh = false): Promise<GeminiHttpStatus> {
  if (!forceRefresh && cachedGeminiStatus !== null) {
    return Promise.resolve(cachedGeminiStatus);
  }
  if (!forceRefresh && cachedGeminiStatusCheck) {
    return cachedGeminiStatusCheck;
  }
  const req = safeJsonFetch<{
    ok?: boolean;
    geminiConfigured?: boolean;
    geminiModel?: string;
    runtime?: string;
  }>('/api/ai/status', { cache: 'no-store' }).then((res) => {
    if (!res.ok || !res.data) {
      const status: GeminiHttpStatus = {
        reachable: false,
        geminiConfigured: false,
        geminiModel: 'gemini-4-hydrogen',
        runtime: 'unavailable',
      };
      cachedGeminiStatus = status;
      return status;
    }
    const status: GeminiHttpStatus = {
      reachable: true,
      geminiConfigured: Boolean(res.data.geminiConfigured),
      geminiModel: typeof res.data.geminiModel === 'string' && res.data.geminiModel
        ? res.data.geminiModel
        : 'gemini-4-hydrogen',
      runtime: typeof res.data.runtime === 'string' ? res.data.runtime : 'unknown',
    };
    cachedGeminiStatus = status;
    return status;
  });
  cachedGeminiStatusCheck = req;
  return req;
}

export function isBackendKnownUnavailable(): boolean {
  return cachedBackendAvailable === false;
}

export function resetBackendCheckCacheForTests(): void {
  cachedBackendCheck = null;
  cachedBackendAvailable = null;
  cachedGeminiStatusCheck = null;
  cachedGeminiStatus = null;
}
