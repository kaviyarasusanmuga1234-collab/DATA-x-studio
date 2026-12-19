import type { AnalyzedSourceFile } from './projectAuditor';
import { buildImageAssetLookupMap, lookupAssetInMap, safeDecodeUriComponent } from './imageResolver';

export interface PreviewComponentInfo {
  name: string;
  path: string;
  route: string;
  kind: 'react' | 'html';
}

export interface DetectedAppRoute {
  path: string;
  componentName?: string;
}

const RESOLVE_EXTENSIONS = [
  '',
  '.tsx',
  '.ts',
  '.jsx',
  '.js',
  '.mjs',
  '.cjs',
  '.css',
  '.scss',
  '.json',
  '/index.tsx',
  '/index.ts',
  '/index.jsx',
  '/index.js',
];

export function normalizeVirtualPath(rawPath: string): string {
  const parts = rawPath.replace(/\\/g, '/').replace(/^\/+/, '').split('/');
  const stack: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      stack.pop();
    } else {
      stack.push(part);
    }
  }
  return stack.join('/');
}

/**
 * Resolves relative (`./`, `../`), alias (`@/`, `~/`), absolute-in-project (`/src/...`),
 * or root-relative (`components/...`) imports against a map of normalized virtual file paths,
 * including case-insensitive fallback.
 */
export function resolveVirtualImport(
  importerPath: string,
  specifier: string,
  fileMap: Map<string, string>
): string | null {
  const cleanSpec = specifier.split('?')[0].split('#')[0].trim();
  if (!cleanSpec) return null;

  // Build lowercase lookup only when exact match misses
  let lowerLookup: Map<string, string> | null = null;
  const getLowerMap = () => {
    if (lowerLookup) return lowerLookup;
    lowerLookup = new Map<string, string>();
    for (const k of fileMap.keys()) {
      lowerLookup.set(k.toLowerCase(), k);
    }
    return lowerLookup;
  };

  const tryCandidates = (basePath: string): string | null => {
    const normBase = normalizeVirtualPath(basePath);
    if (!normBase) return null;
    for (const ext of RESOLVE_EXTENSIONS) {
      const candidate = `${normBase}${ext}`;
      if (fileMap.has(candidate)) return candidate;
    }
    const lMap = getLowerMap();
    for (const ext of RESOLVE_EXTENSIONS) {
      const hit = lMap.get(`${normBase}${ext}`.toLowerCase());
      if (hit) return hit;
    }
    return null;
  };

  if (cleanSpec.startsWith('./') || cleanSpec.startsWith('../')) {
    const importerDir = importerPath.includes('/')
      ? importerPath.slice(0, importerPath.lastIndexOf('/'))
      : '';
    const joined = importerDir ? `${importerDir}/${cleanSpec}` : cleanSpec;
    const hit = tryCandidates(joined);
    if (hit) return hit;
  }

  if (cleanSpec.startsWith('@/') || cleanSpec.startsWith('~/') || cleanSpec.startsWith('/')) {
    const stripped = cleanSpec.replace(/^(?:@\/|~\/|\/+)/, '');
    const direct = tryCandidates(stripped) ?? tryCandidates(`src/${stripped}`);
    if (direct) return direct;
    for (const key of fileMap.keys()) {
      const srcIdx = key.toLowerCase().indexOf('/src/');
      if (srcIdx >= 0) {
        const prefix = key.slice(0, srcIdx + 5);
        const hit = tryCandidates(`${prefix}${stripped}`);
        if (hit) return hit;
        const clientPrefix = key.slice(0, srcIdx + 1);
        const hitClient = tryCandidates(`${clientPrefix}${stripped}`);
        if (hitClient) return hitClient;
      }
      const rootIdx = key.indexOf('/');
      if (rootIdx >= 0) {
        const prefix = key.slice(0, rootIdx + 1);
        const hit = tryCandidates(`${prefix}${stripped}`);
        if (hit) return hit;
      }
    }
  }

  // Fallback for tsconfig baseUrl imports (e.g. `context/ToastContext` or `src/pages/AuthPage`)
  if (!cleanSpec.startsWith('.')) {
    const importerDir = importerPath.includes('/')
      ? importerPath.slice(0, importerPath.lastIndexOf('/'))
      : '';
    if (importerDir) {
      const srcIdx = importerDir.toLowerCase().indexOf('/src');
      if (srcIdx >= 0) {
        const srcRoot = importerDir.slice(0, srcIdx + 4);
        const hit = tryCandidates(`${srcRoot}/${cleanSpec}`);
        if (hit) return hit;
      }
    }
  }

  return null;
}

/**
 * Collects all named JS/TS value imports per module specifier across the imported project
 * so the runtime shim can synthesize any missing named exports cleanly without esbuild errors.
 */
export function collectImportedNamedBindings(
  files: Array<{ path: string; content: string }>
): Map<string, string[]> {
  const bySpecifier = new Map<string, Set<string>>();
  const addName = (spec: string, name: string) => {
    const cleanName = name.trim();
    if (!cleanName || !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(cleanName)) return;
    if (!bySpecifier.has(spec)) bySpecifier.set(spec, new Set());
    bySpecifier.get(spec)!.add(cleanName);
  };

  const importStmtRe = /import\s+(?!type\b)([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/g;
  for (const f of files) {
    if (!/\.(tsx?|jsx?|mjs|cjs)$/i.test(f.path)) continue;
    let m: RegExpExecArray | null;
    while ((m = importStmtRe.exec(f.content)) !== null) {
      const clause = m[1] || '';
      const spec = (m[2] || '').trim();
      if (!spec) continue;
      const braceMatch = clause.match(/\{([\s\S]*?)\}/);
      if (braceMatch && braceMatch[1]) {
        const parts = braceMatch[1].split(',');
        for (const rawPart of parts) {
          const part = rawPart.trim();
          if (!part || part.startsWith('type ')) continue;
          const exportedName = part.split(/\s+as\s+/i)[0]?.replace(/^type\s+/, '').trim();
          if (exportedName && exportedName !== 'default') {
            addName(spec, exportedName);
          }
        }
      }
    }
  }

  const out = new Map<string, string[]>();
  for (const [k, set] of bySpecifier.entries()) {
    out.set(k, Array.from(set));
  }
  return out;
}

export function isReactSourceFile(filePath: string, content = ''): boolean {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.test.tsx') || lower.endsWith('.test.jsx') || lower.endsWith('.test.js')) {
    return false;
  }
  if (lower.endsWith('.tsx') || lower.endsWith('.jsx')) return true;
  if (!lower.endsWith('.js')) return false;
  if (/(?:^|\/)(?:vite|webpack|tailwind|postcss|eslint|babel|jest|next)\.config\.js$/i.test(lower)) {
    return false;
  }
  const hasReactSignals =
    /from\s+['"]react['"]|require\(\s*['"]react['"]\s*\)|React\.createElement|<[A-Z][A-Za-z0-9_]*[\s/>]|<[a-z]+[^>]*\bclassName\s*=|<>/m.test(
      content
    );
  return hasReactSignals;
}

/**
 * Extracts `<Route path="..." element={<Comp />} />` definitions from App.tsx / App.jsx / App.js
 * so the split preview route switcher reflects the actual React app routes.
 */
export function extractAppRoutes(
  files: Array<{ path: string; content: string }>
): DetectedAppRoute[] {
  const routes: DetectedAppRoute[] = [];
  const seen = new Set<string>();
  const appFile = files.find((f) => /(?:^|\/)(?:app|router|routes)\.(?:tsx|jsx|js)$/i.test(f.path));
  if (!appFile) return routes;

  const routeTagRe = /<Route\b([^>]*?)\/?>/gi;
  let m: RegExpExecArray | null;
  while ((m = routeTagRe.exec(appFile.content)) !== null) {
    const attrs = m[1] || '';
    const pathMatch = attrs.match(/\bpath\s*=\s*["']([^"']+)["']/i);
    const isIndex = /\bindex\b/i.test(attrs);
    const rawPath = pathMatch ? pathMatch[1].trim() : isIndex ? '/' : '';
    if (!rawPath || rawPath === '*') continue;
    const normalized = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
    // Skip dynamic parameter placeholders in top route tabs by replacing `:id` with `1`
    const runnablePath = normalized.replace(/:([A-Za-z0-9_]+)/g, '1');
    if (seen.has(runnablePath)) continue;
    seen.add(runnablePath);
    const compMatch =
      attrs.match(/element\s*=\s*\{\s*<([A-Z][A-Za-z0-9_]*)/) ||
      attrs.match(/Component\s*=\s*\{\s*([A-Z][A-Za-z0-9_]*)/);
    routes.push({
      path: runnablePath,
      componentName: compMatch?.[1],
    });
  }
  return routes;
}

/**
 * Picks the primary root entry file (`App.tsx` -> `App.jsx` -> `App.js` -> `page.tsx` -> `main.tsx` -> first React component)
 * from an imported project folder.
 */
export function findProjectEntryFile(
  files: Array<{ path: string; content: string }>
): string | null {
  const reactFiles = files.filter((f) => isReactSourceFile(f.path, f.content));
  if (reactFiles.length === 0) return null;

  const score = (p: string): number => {
    const norm = p.replace(/\\/g, '/').toLowerCase();
    const base = norm.split('/').pop() || '';
    if (norm.endsWith('/src/app.tsx') || norm === 'src/app.tsx' || norm === 'app.tsx') return 100;
    if (norm.endsWith('/src/app.jsx') || norm === 'src/app.jsx' || norm === 'app.jsx') return 95;
    if (norm.endsWith('/src/app.js') || norm === 'src/app.js' || norm === 'app.js') return 92;
    if (base === 'app.tsx' || base === 'app.jsx' || base === 'app.js') return 90;
    if (norm.endsWith('/app/page.tsx') || norm.endsWith('/pages/index.tsx') || norm.endsWith('/pages/index.js')) return 85;
    if (base === 'index.tsx' || base === 'index.jsx') return 75;
    if (base === 'main.tsx' || base === 'main.jsx' || base === 'index.js') return 40;
    return 50;
  };

  const sorted = [...reactFiles].sort((a, b) => score(b.path) - score(a.path));
  return sorted[0]?.path ?? null;
}

export function detectUiComponents(
  files: Array<{ path: string; content: string }>
): PreviewComponentInfo[] {
  const results: PreviewComponentInfo[] = [];
  const seen = new Set<string>();

  for (const f of files) {
    const norm = normalizeVirtualPath(f.path);
    const lower = norm.toLowerCase();
    const fileName = norm.split('/').pop() || norm;

    if (lower.endsWith('.html') || lower.endsWith('.htm')) {
      const name = fileName.replace(/\.[^.]+$/, '');
      const route = /^index$/i.test(name) ? '/' : `/${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
      if (!seen.has(`html:${norm}`)) {
        seen.add(`html:${norm}`);
        results.push({ name, path: norm, route, kind: 'html' });
      }
      continue;
    }

    if (isReactSourceFile(f.path, f.content)) {
      const base = fileName.replace(/\.[^.]+$/, '');
      const exportMatches = [
        ...f.content.matchAll(/export\s+(?:default\s+)?function\s+([A-Z][A-Za-z0-9_]*)/g),
        ...f.content.matchAll(/export\s+const\s+([A-Z][A-Za-z0-9_]*)\s*[=:]/g),
      ];
      const detectedName = exportMatches[0]?.[1] || base;
      const cleanRoute =
        /^(app|index|main)$/i.test(base)
          ? '/'
          : `/${base.replace(/page|view|component/gi, '').toLowerCase().replace(/[^a-z0-9]+/g, '-') || base.toLowerCase()}`;
      if (!seen.has(`react:${norm}`)) {
        seen.add(`react:${norm}`);
        results.push({
          name: detectedName,
          path: norm,
          route: cleanRoute,
          kind: 'react',
        });
      }
    }
  }

  return results.slice(0, 24);
}

/**
 * Resolves local CSS `<link>`, JS `<script src>`, CSS `url(...)`, inline `style="background-image:url(...)"`,
 * `srcset`, and local `<img>`/`<source>` assets inside multi-file imported HTML folders so plain
 * HTML/CSS/JS folders run standalone inside srcDoc without broken image icons.
 */
export function inlineHtmlFolderAssets(
  rawHtml: string,
  pagePath: string | undefined,
  files: AnalyzedSourceFile[]
): string {
  if (files.length === 0) return rawHtml;

  const textMap = new Map<string, string>();
  const imageEntries: Array<[string, string]> = [];
  for (const f of files) {
    const norm = normalizeVirtualPath(f.path);
    if (f.imageDataUrl) {
      imageEntries.push([norm, f.imageDataUrl]);
    }
    if (f.content) {
      textMap.set(norm, f.content);
      textMap.set(norm.toLowerCase(), f.content);
      const base = norm.split('/').pop() || norm;
      if (!textMap.has(base)) textMap.set(base, f.content);
      if (!textMap.has(base.toLowerCase())) textMap.set(base.toLowerCase(), f.content);
    }
  }
  const imageMap = buildImageAssetLookupMap(imageEntries);

  const resolveImageAsset = (src: string, baseFilePath?: string): string | null => {
    return lookupAssetInMap(src, imageMap, baseFilePath);
  };

  const inlineCssUrls = (cssText: string, cssFilePath?: string): string => {
    return cssText.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi, (full, _q, assetUrl: string) => {
      const dataUrl = resolveImageAsset(assetUrl, cssFilePath || pagePath);
      return dataUrl ? `url("${dataUrl}")` : full;
    });
  };

  const resolveTextAsset = (href: string): { path?: string; content: string } | null => {
    const decodedHref = safeDecodeUriComponent(href.split('?')[0].split('#')[0].trim());
    const normPage = pagePath ? normalizeVirtualPath(pagePath) : '';
    const byRel = normPage
      ? resolveVirtualImport(normPage, decodedHref.startsWith('.') ? decodedHref : `./${decodedHref}`, textMap)
      : null;
    if (byRel && textMap.has(byRel)) return { path: byRel, content: textMap.get(byRel)! };
    const clean = normalizeVirtualPath(decodedHref);
    const base = clean.split('/').pop() || clean;
    const hit =
      textMap.get(clean) ??
      textMap.get(clean.toLowerCase()) ??
      textMap.get(base) ??
      textMap.get(base.toLowerCase());
    return hit !== undefined ? { path: clean, content: hit } : null;
  };

  const inlineSrcSet = (srcSetVal: string): string => {
    return srcSetVal
      .split(',')
      .map((entry) => {
        const trimmed = entry.trim();
        if (!trimmed) return trimmed;
        const spaceIdx = trimmed.search(/\s/);
        const urlPart = spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx);
        const descriptor = spaceIdx === -1 ? '' : trimmed.slice(spaceIdx);
        const resolved = resolveImageAsset(urlPart, pagePath);
        return resolved ? `${resolved}${descriptor}` : trimmed;
      })
      .join(', ');
  };

  let out = rawHtml.replace(/<link\b([^>]*)>/gi, (full, attrs: string) => {
    if (!/\brel\s*=\s*["'][^"']*stylesheet[^"']*["']/i.test(attrs)) return full;
    const hrefMatch = attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    const href = hrefMatch?.[1];
    if (!href || /^https?:\/\//i.test(href)) return full;
    const resolved = resolveTextAsset(href);
    if (!resolved) return full;
    return `<style data-inline-href="${href}">\n${inlineCssUrls(resolved.content, resolved.path)}\n</style>`;
  });

  out = out.replace(/<script\b([^>]*)>\s*<\/script>/gi, (full, attrs: string) => {
    const srcMatch = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    const src = srcMatch?.[1];
    if (!src || /^https?:\/\//i.test(src)) return full;
    const resolved = resolveTextAsset(src);
    if (!resolved) return full;
    const isModule = /\btype\s*=\s*["']module["']/i.test(attrs);
    return `<script${isModule ? ' type="module"' : ''} data-inline-src="${src}">\n${resolved.content.replace(/<\/script>/gi, '<\\/script>')}\n</script>`;
  });

  out = out.replace(/(<(?:img|source)\b[^>]*\bsrc\s*=\s*["'])([^"']+)(["'][^>]*>)/gi, (full, prefix: string, src: string, suffix: string) => {
    const dataUrl = resolveImageAsset(src, pagePath);
    return dataUrl ? `${prefix}${dataUrl}${suffix}` : full;
  });

  out = out.replace(/(<(?:img|source)\b[^>]*\bsrcset\s*=\s*["'])([^"']+)(["'][^>]*>)/gi, (_full, prefix: string, srcSetVal: string, suffix: string) => {
    return `${prefix}${inlineSrcSet(srcSetVal)}${suffix}`;
  });

  out = out.replace(/(\bstyle\s*=\s*["'])([^"']*url\([^)]+\)[^"']*)(["'])/gi, (_full, prefix: string, styleBody: string, suffix: string) => {
    return `${prefix}${inlineCssUrls(styleBody, pagePath)}${suffix}`;
  });

  out = out.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_full, open: string, cssBody: string, close: string) => {
    return `${open}${inlineCssUrls(cssBody, pagePath)}${close}`;
  });

  return out;
}
