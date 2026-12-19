/**
 * Centralized, safe image & static-asset URL resolver for table thumbnails,
 * imported folders, user avatars, and HTML/CSS live preview assets.
 */

export function safeDecodeUriComponent(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/**
 * Normalizes a relative or virtual file path across Windows/POSIX slashes,
 * query strings, hashes, URL encoding, and `.` / `..` segments.
 */
export function normalizeAssetPath(raw: string): string {
  if (!raw) return '';
  const stripped = safeDecodeUriComponent(raw.split('?')[0].split('#')[0].trim())
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
  const parts = stripped.split('/');
  const out: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      out.pop();
    } else {
      out.push(part);
    }
  }
  return out.join('/');
}

/**
 * Rejects unsafe URL schemes (e.g., javascript:, vbscript:, data:text/html)
 * and permits standard image data URIs, blob URLs, http(s) URLs, and safe relative paths.
 */
export function isSafeImageUrl(raw: string): boolean {
  const val = raw.trim();
  if (!val) return false;
  if (/^data:image\/[a-z0-9.+-]+(?:;[^,]*)?,/i.test(val)) return true;
  if (/^blob:/i.test(val)) return true;
  if (/^https?:\/\//i.test(val)) return true;
  if (val.startsWith('/') && !val.startsWith('//')) return true;
  if (/^[a-z][a-z0-9+.-]*:/i.test(val)) return false;
  return true;
}

/**
 * Returns a validated safe avatar/external image URL, or `undefined` when empty/unsafe.
 */
export function sanitizeAvatarUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (!isSafeImageUrl(trimmed)) return undefined;
  if (
    /^data:image\//i.test(trimmed) ||
    /^blob:/i.test(trimmed) ||
    /^https?:\/\//i.test(trimmed) ||
    (trimmed.startsWith('/') && !trimmed.startsWith('//'))
  ) {
    return trimmed;
  }
  return undefined;
}

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|svg|avif|ico|bmp)(?:[?#].*)?$/i;

export function isLikelyImageFilename(raw: string): boolean {
  return IMAGE_EXT_RE.test(raw.trim());
}

/**
 * Looks up a local image path inside an asset dictionary (`table.imageAssets` or preview map)
 * handling slashes, leading `./` or `/`, URL-encoded spaces, case differences, `public/`/`src/`
 * folder nesting, and unique basename matches.
 */
export function lookupAssetInMap(
  rawSrc: string,
  assetMap: ReadonlyMap<string, string>,
  baseFilePath?: string
): string | null {
  if (!rawSrc) return null;
  const trimmed = rawSrc.trim();
  if (!trimmed || /^(https?:|data:|blob:|#)/i.test(trimmed)) return null;

  const cleanSrc = safeDecodeUriComponent(trimmed.split('?')[0].split('#')[0].trim()).replace(/\\/g, '/');
  const normDirect = normalizeAssetPath(cleanSrc);
  const normBaseDir = baseFilePath
    ? (() => {
        const nb = normalizeAssetPath(baseFilePath);
        return nb.includes('/') ? nb.slice(0, nb.lastIndexOf('/')) : '';
      })()
    : '';
  const normRel = normBaseDir && !cleanSrc.startsWith('/') ? normalizeAssetPath(`${normBaseDir}/${cleanSrc}`) : normDirect;
  const baseName = normDirect.split('/').pop() || normDirect;
  const baseLower = baseName.toLowerCase();

  const candidates = [
    cleanSrc,
    normRel,
    normRel.toLowerCase(),
    normDirect,
    normDirect.toLowerCase(),
    `public/${normDirect}`,
    `public/${normDirect}`.toLowerCase(),
    `src/${normDirect}`,
    `src/${normDirect}`.toLowerCase(),
    `static/${normDirect}`,
    `static/${normDirect}`.toLowerCase(),
    baseName,
    baseLower,
  ];

  for (const key of candidates) {
    if (!key) continue;
    const hit = assetMap.get(key);
    if (hit) return hit;
  }

  // Suffix fallback across nested folder roots (e.g. `assets/bags/bag.png` -> `shop/public/assets/bags/bag.png`)
  const targetSuffix = `/${normDirect.toLowerCase()}`;
  const relSuffix = `/${normRel.toLowerCase()}`;
  for (const [k, v] of assetMap.entries()) {
    const kl = k.toLowerCase().replace(/\\/g, '/');
    if (kl === normDirect.toLowerCase() || kl === normRel.toLowerCase()) {
      return v;
    }
    if (normDirect.includes('/') && (kl.endsWith(targetSuffix) || kl.endsWith(relSuffix))) {
      return v;
    }
  }

  // Last resort: case-insensitive filename suffix match
  if (baseLower && baseLower.includes('.')) {
    const fileSuffix = `/${baseLower}`;
    for (const [k, v] of assetMap.entries()) {
      const kl = k.toLowerCase().replace(/\\/g, '/');
      if (kl === baseLower || kl.endsWith(fileSuffix)) {
        return v;
      }
    }
  }

  return null;
}

/**
 * Builds an indexed lookup map from `table.imageAssets` or `AnalyzedSourceFile[]`.
 */
export function buildImageAssetLookupMap(
  entries: Iterable<[string, string]>
): Map<string, string> {
  const map = new Map<string, string>();
  for (const [rawPath, dataUrl] of entries) {
    if (!rawPath || !dataUrl || !isSafeImageUrl(dataUrl)) continue;
    const norm = normalizeAssetPath(rawPath);
    if (!norm) continue;
    const base = norm.split('/').pop() || norm;
    map.set(rawPath, dataUrl);
    map.set(norm, dataUrl);
    map.set(norm.toLowerCase(), dataUrl);
    if (!map.has(base)) map.set(base, dataUrl);
    if (!map.has(base.toLowerCase())) map.set(base.toLowerCase(), dataUrl);
  }
  return map;
}

/**
 * Resolves a table image cell value to a renderable thumbnail `src` URL.
 * Supports `data:image/*`, `blob:`, `http(s)://`, root-relative static paths (`/assets/...`),
 * and fuzzy matching inside `table.imageAssets` (slashes, encoding, casing, nested folders).
 */
export function resolveTableImageSrc(
  rawVal: string,
  imageAssets?: Record<string, string>
): string | undefined {
  const strVal = (rawVal || '').trim();
  if (!strVal || !isSafeImageUrl(strVal)) return undefined;

  if (/^data:image\//i.test(strVal) || /^blob:/i.test(strVal)) {
    return strVal;
  }

  if (/^https?:\/\//i.test(strVal)) {
    return strVal;
  }

  if (imageAssets && Object.keys(imageAssets).length > 0) {
    const exact = imageAssets[strVal];
    if (exact && isSafeImageUrl(exact)) return exact;
    const map = buildImageAssetLookupMap(Object.entries(imageAssets));
    const resolved = lookupAssetInMap(strVal, map);
    if (resolved) return resolved;
  }

  // Root-relative static asset path (e.g. /assets/aistudio/..., /favicon.svg)
  if (strVal.startsWith('/') && !strVal.startsWith('//')) {
    return strVal;
  }

  // Relative static path referencing an image file inside public/
  if (isLikelyImageFilename(strVal)) {
    const norm = normalizeAssetPath(strVal);
    if (norm.startsWith('assets/') || norm.startsWith('images/') || norm.startsWith('public/')) {
      return `/${norm.replace(/^public\//, '')}`;
    }
  }

  return undefined;
}
