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

let cachedBackendCheck: Promise<boolean> | null = null;
let cachedBackendAvailable: boolean | null = null;

/**
 * Checks once per browser session whether the Express backend (`server.ts`) is reachable.
 * On static hosts like Vercel (where only `dist/` is deployed without Express WebSockets),
 * this immediately resolves to `false` WITHOUT firing a failing `/api/health` request so
 * the browser console stays completely clean with zero 404 errors.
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

export function resetBackendCheckCacheForTests(): void {
  cachedBackendCheck = null;
  cachedBackendAvailable = null;
}
