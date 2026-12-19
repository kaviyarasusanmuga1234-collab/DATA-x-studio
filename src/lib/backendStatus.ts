let cachedBackendCheck: Promise<boolean> | null = null;
let cachedBackendAvailable: boolean | null = null;

/**
 * Checks once per browser session whether the Express backend (`server.ts`) is reachable.
 * On static hosts like Vercel (where only `dist/` is deployed without Express WebSockets),
 * this resolves to `false` so the app avoids repeated 404 `/api/*` requests and falls back
 * smoothly to localStorage persistence + Offline Local Voice (Web Speech API).
 */
export function checkBackendAvailable(): Promise<boolean> {
  if (cachedBackendAvailable !== null) {
    return Promise.resolve(cachedBackendAvailable);
  }
  if (!cachedBackendCheck) {
    cachedBackendCheck = fetch('/api/health', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return false;
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('application/json')) return false;
        const json = (await res.json().catch(() => null)) as { ok?: boolean } | null;
        return json?.ok === true;
      })
      .catch(() => false)
      .then((ok) => {
        cachedBackendAvailable = ok;
        return ok;
      });
  }
  return cachedBackendCheck;
}

export function isBackendKnownUnavailable(): boolean {
  return cachedBackendAvailable === false;
}
