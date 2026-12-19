import type { CellValue, ColumnDataType, ColumnSchema, DatabaseProject, TableSchema } from '../types/schema';
import {
  extractAppRoutes,
  findProjectEntryFile,
  inlineHtmlFolderAssets,
  isReactSourceFile,
} from './previewBundler';
import type { AnalyzedSourceFile } from './projectAuditor';

export interface PreviewPageDef {
  id: string;
  title: string;
  route: string;
  kind: 'html' | 'react' | 'generated';
  sourcePath?: string;
  bundleEntryPath?: string;
  code: string;
  linkedTableIds: string[];
  isEntryApp?: boolean;
}

export interface PreviewAnchorElement {
  anchorId: string;
  label: string;
  tag: 'form' | 'button' | 'section' | 'input';
  route: string;
  fieldKey?: string;
  inputType?: string;
  tableHint?: string;
  rect: { top: number; left: number; width: number; height: number };
}

export interface PreviewConnectionBinding {
  id: string;
  wireId?: string;
  tableId: string;
  tableName: string;
  columnId?: string;
  columnName?: string;
  anchorId: string;
  anchorLabel: string;
  fieldKey?: string;
  route: string;
  color: string;
  isCustom?: boolean;
}

export interface LivePreviewFieldMetaItem {
  anchorId: string;
  key: string;
  label: string;
  inputType: string;
  value: string;
}

export const WIRE_UNIQUE_COLORS = [
  '#06b6d4', // cyan
  '#a855f7', // purple
  '#10b981', // emerald
  '#f59e0b', // amber
  '#f43f5e', // rose
  '#3b82f6', // blue
  '#ec4899', // pink
  '#84cc16', // lime
  '#f97316', // orange
  '#14b8a6', // teal
  '#8b5cf6', // violet
  '#eab308', // yellow
  '#0ea5e9', // sky
  '#e879f9', // fuchsia
  '#22c55e', // green
  '#ef4444', // red
];

const ROUTE_COLORS = WIRE_UNIQUE_COLORS;

export function assignUniqueWireColor(
  preferred: string | undefined,
  usedColors: Set<string>,
  fallbackIndex: number
): string {
  const normPref = preferred?.trim().toLowerCase();
  if (normPref && !usedColors.has(normPref)) {
    usedColors.add(normPref);
    return preferred!.trim();
  }
  for (let offset = 0; offset < WIRE_UNIQUE_COLORS.length; offset += 1) {
    const candidate = WIRE_UNIQUE_COLORS[(fallbackIndex + offset) % WIRE_UNIQUE_COLORS.length];
    if (!usedColors.has(candidate.toLowerCase())) {
      usedColors.add(candidate.toLowerCase());
      return candidate;
    }
  }
  const fallback = WIRE_UNIQUE_COLORS[fallbackIndex % WIRE_UNIQUE_COLORS.length];
  usedColors.add(fallback.toLowerCase());
  return fallback;
}

const FIELD_ALIAS_GROUPS: string[][] = [
  ['email', 'emailaddress', 'mail', 'useremail', 'loginemail'],
  ['password', 'passwd', 'pass', 'pwd', 'passcode', 'passwordhash'],
  ['username', 'user', 'login', 'account'],
  ['name', 'fullname', 'displayname', 'customername', 'studentname', 'productname', 'title'],
  ['phone', 'phonenumber', 'mobile', 'tel', 'contact'],
];

function normalizeFieldToken(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function findMatchingColumnForKey(columns: ColumnSchema[], rawKey: string): ColumnSchema | undefined {
  const normK = normalizeFieldToken(rawKey);
  if (!normK) return undefined;

  const exact = columns.find((c) => normalizeFieldToken(c.name) === normK);
  if (exact) return exact;

  const aliasGroup = FIELD_ALIAS_GROUPS.find((grp) => grp.includes(normK));
  if (aliasGroup) {
    const byAlias = columns.find((c) => aliasGroup.includes(normalizeFieldToken(c.name)));
    if (byAlias) return byAlias;
  }

  return columns.find((c) => {
    const colKey = normalizeFieldToken(c.name);
    if (!colKey || colKey.length < 3 || normK.length < 3) return false;
    return colKey.includes(normK) || normK.includes(colKey);
  });
}

function inferLiveColumnType(colName: string, val: string): ColumnDataType {
  const lower = colName.toLowerCase();
  if (/price|amount|total|cost|rate|fee|balance|gpa/.test(lower)) return 'DECIMAL(10,2)';
  if (/qty|quantity|count|age|stock/.test(lower) && /^-?\d+$/.test(val.trim())) return 'INT';
  if (/active|enabled|verified|checked/.test(lower)) return 'BOOLEAN';
  if (val.trim().length > 180) return 'TEXT';
  return 'VARCHAR(255)';
}

function sanitizeColumnName(rawKey: string): string {
  const cleaned = rawKey
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned) return '';
  return cleaned.slice(0, 40);
}

/**
 * Applies live UI form/input values (plus optional explicit custom wire column overrides)
 * into a database table, either updating an active live draft row or committing a new row.
 * Missing columns for meaningful non-empty fields are auto-created so typed Email/Password/inputs
 * always show up immediately inside the database table.
 */
export function applyLivePreviewValuesToTable(
  table: TableSchema,
  rowDataMap: Record<string, string>,
  options?: {
    existingRowId?: string;
    fallbackRowId?: string;
    columnOverrides?: Record<string, string>;
    autoCreateMissingColumns?: boolean;
    strictWiredOnly?: boolean;
  }
): { nextTable: TableSchema; rowId: string; createdColumns: string[] } {
  const existingRow = options?.existingRowId
    ? table.rows.find((r) => r.id === options.existingRowId)
    : undefined;
  const rowId =
    existingRow?.id ??
    options?.fallbackRowId ??
    `row_preview_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;

  const nextColumns = [...table.columns];
  const createdColumns: string[] = [];
  const columnOverrides = options?.columnOverrides ?? {};
  const autoCreate = options?.autoCreateMissingColumns !== false;
  const strictWiredOnly = Boolean(options?.strictWiredOnly && Object.keys(columnOverrides).length > 0);

  const assignedValues: Record<string, CellValue> = existingRow ? { ...existingRow.values } : {};

  // 1. Apply explicit custom wire column overrides first (highest priority)
  for (const [colId, val] of Object.entries(columnOverrides)) {
    if (nextColumns.some((c) => c.id === colId)) {
      const prevVal = assignedValues[colId];
      if (val === '' && prevVal !== undefined && prevVal !== null && String(prevVal).trim() !== '') {
        continue;
      }
      assignedValues[colId] = val;
    }
  }

  // 2. Match named/inferred input keys against existing columns or auto-create missing columns
  //    Skipped when strictWiredOnly is active so connected inputs write strictly to their connected column(s).
  if (!strictWiredOnly) {
    const entryPairs = Object.entries(rowDataMap);
    for (const [rawKey, rawVal] of entryPairs) {
      const strVal = typeof rawVal === 'string' ? rawVal : String(rawVal ?? '');
      if (normalizeFieldToken(rawKey) === '') continue;

      const matchedCol = findMatchingColumnForKey(nextColumns, rawKey);
      if (matchedCol) {
        if (matchedCol.isPrimaryKey && matchedCol.isAutoIncrement) continue;
        if (!(matchedCol.id in columnOverrides)) {
          const prevVal = assignedValues[matchedCol.id];
          if (strVal === '' && prevVal !== undefined && prevVal !== null && String(prevVal).trim() !== '') {
            continue;
          }
          assignedValues[matchedCol.id] = strVal;
        }
      } else if (autoCreate && strVal.trim().length > 0 && !/^field_\d+$/i.test(rawKey)) {
        const safeName = sanitizeColumnName(rawKey);
        if (
          safeName &&
          !nextColumns.some((c) => c.name.toLowerCase() === safeName.toLowerCase()) &&
          nextColumns.length < 24
        ) {
          const newColId = `col_live_${Date.now()}_${nextColumns.length}_${Math.random().toString(36).slice(2, 4)}`;
          const newCol: ColumnSchema = {
            id: newColId,
            name: safeName,
            dataType: inferLiveColumnType(safeName, strVal),
            isPrimaryKey: false,
            isForeignKey: false,
            isUnique: false,
            isNotNull: false,
            isAutoIncrement: false,
            isIndexed: false,
          };
          nextColumns.push(newCol);
          createdColumns.push(safeName);
          assignedValues[newColId] = strVal;
        }
      }
    }
  }

  // 3. Ensure all columns on the row have clean values (auto-increment PK, defaults for new row)
  const finalValues: Record<string, CellValue> = {};
  for (const col of nextColumns) {
    if (col.id in assignedValues) {
      finalValues[col.id] = assignedValues[col.id];
      continue;
    }
    if (existingRow && col.id in existingRow.values) {
      finalValues[col.id] = existingRow.values[col.id];
      continue;
    }
    if (col.isPrimaryKey && col.isAutoIncrement) {
      const maxVal = table.rows.reduce((max, r) => {
        const n = Number(r.values[col.id]);
        return Number.isFinite(n) ? Math.max(max, n) : max;
      }, 0);
      finalValues[col.id] = maxVal + 1;
    } else if (col.dataType === 'DATETIME') {
      finalValues[col.id] = new Date().toISOString().slice(0, 19).replace('T', ' ');
    } else if (col.dataType === 'BOOLEAN') {
      finalValues[col.id] = true;
    } else {
      finalValues[col.id] = col.defaultValue ?? '';
    }
  }

  const nextRows = existingRow
    ? table.rows.map((r) => (r.id === existingRow.id ? { ...r, values: finalValues } : r))
    : [...table.rows, { id: rowId, values: finalValues }];

  return {
    nextTable: {
      ...table,
      columns: nextColumns,
      rows: nextRows,
      showRowsOnCanvas: true,
    },
    rowId,
    createdColumns,
  };
}

function inferRouteFromPath(filePath: string, forceRoot = false): { route: string; title: string } {
  const base = filePath.split('/').pop()?.replace(/\.[^.]+$/, '') || 'Home';
  if (forceRoot) return { route: '/', title: `${base} (App)` };
  const clean = base.replace(/page|view|screen|component/gi, '').trim() || base;
  const lower = clean.toLowerCase();
  if (/^(index|home|app|main)$/.test(lower)) return { route: '/', title: base };
  if (/login|signin|auth/.test(lower)) return { route: '/login', title: clean };
  if (/register|signup/.test(lower)) return { route: '/signup', title: clean };
  if (/product|catalog|shop|store|item|menu/.test(lower)) return { route: '/products', title: clean };
  if (/cart|bag|basket/.test(lower)) return { route: '/cart', title: clean };
  if (/order|checkout|payment/.test(lower)) return { route: '/orders', title: clean };
  if (/profile|account|user|dashboard/.test(lower)) return { route: '/profile', title: clean };
  return { route: `/${lower.replace(/[^a-z0-9]+/g, '-')}`, title: clean };
}

export function matchTablesForPage(
  route: string,
  title: string,
  code: string,
  tables: TableSchema[]
): string[] {
  const routeLow = route.toLowerCase();
  const titleLow = title.toLowerCase();
  const routeTitle = `${routeLow} ${titleLow}`;
  const explicitTableHints = new Set<string>();
  const dataAttrRe = /data-db-table\s*=\s*["']([^"']+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = dataAttrRe.exec(code)) !== null) {
    if (m[1]) explicitTableHints.add(m[1].trim().toLowerCase());
  }
  const apiMatches = Array.from(code.matchAll(/\/api\/([a-z0-9_-]+)/gi)).map((x) =>
    x[1].toLowerCase()
  );

  const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const wordMatch = (text: string, token: string): boolean => {
    if (!token || token.length < 3) return false;
    return new RegExp(`\\b${escapeRe(token)}\\b`, 'i').test(text);
  };

  const matched = tables
    .filter((t) => {
      const tLow = t.name.toLowerCase();
      const singular = tLow.replace(/s$/, '');
      if (explicitTableHints.has(tLow) || (singular.length > 2 && explicitTableHints.has(singular))) {
        return true;
      }
      if (t.pageRoute && routeLow === t.pageRoute.toLowerCase()) return true;
      if (apiMatches.some((seg) => seg === tLow || (singular.length > 2 && seg === singular))) {
        return true;
      }
      if (wordMatch(routeTitle, tLow) || (singular.length > 2 && wordMatch(routeTitle, singular))) {
        return true;
      }
      if (
        /login|auth|signin|signup|register/.test(routeTitle) &&
        (/login|auth|user|session|account|credential|member/.test(tLow) ||
          t.columns.some((c) => /password|passwd|pwd|password_hash/i.test(c.name)))
      ) {
        return true;
      }
      if (/product|catalog|shop|store|menu/.test(routeTitle) && /product|catalog|inventory|bag|course/.test(tLow)) {
        return true;
      }
      if (/cart|bag|basket/.test(routeTitle) && /cart|bag|basket|order_item/.test(tLow)) {
        return true;
      }
      if (/order|checkout|payment|invoice|billing/.test(routeTitle) && /order|payment|checkout|invoice|transaction|enroll/.test(tLow)) {
        return true;
      }
      if (/profile|account|dashboard/.test(routeTitle) && /profile|account|user|customer|student|member/.test(tLow)) {
        return true;
      }
      return false;
    })
    .map((t) => t.id);

  // Never fall back blindly to tables[0] — unrelated pages should have zero auto lines.
  return matched;
}

function isViteOrReactMountHtml(html: string): boolean {
  const hasMountDiv = /<div[^>]+id=["'](?:root|app)["'][^>]*>\s*<\/div>/i.test(html);
  if (!hasMountDiv) return false;
  if (/<script[^>]+src=["'][^"']*(?:main|index)\.(?:tsx?|jsx?)["']/i.test(html)) return true;
  const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const bodyInner = (bodyMatch?.[1] ?? html)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return bodyInner.length < 40;
}

/**
 * Extracts multi-page preview definitions from imported HTML or React JSX/TSX/JS project folders.
 * When a multi-file React project is imported with App routes, switching pages navigates the
 * live App router (preserving Providers, Navbar, CSS, and context), while sibling standalone
 * components/pages remain accessible without build errors.
 */
export function extractPreviewPages(
  project: DatabaseProject,
  analyzedFiles: AnalyzedSourceFile[]
): PreviewPageDef[] {
  const allReactCandidates = analyzedFiles.filter((f) => isReactSourceFile(f.path, f.content));
  const hasAppEntry = allReactCandidates.some((f) =>
    /(?:^|\/)app\.(?:tsx|jsx|js)$/i.test(f.path.replace(/\\/g, '/'))
  );

  const reactFiles = allReactCandidates.filter((f) => {
    const lower = f.path.replace(/\\/g, '/').toLowerCase();
    if (/\/main\.(tsx|jsx|js)$/i.test(lower) || /^(main\.(tsx|jsx|js))$/i.test(lower)) {
      return false;
    }
    if (hasAppEntry && (/(?:^|\/)src\/index\.(tsx|jsx|js)$/i.test(lower) || lower === 'index.js')) {
      return false;
    }
    return true;
  });

  const entryPath = findProjectEntryFile(reactFiles);
  const hasReactApp = reactFiles.length > 0 && Boolean(entryPath);
  const appRoutes = hasReactApp ? extractAppRoutes(reactFiles) : [];

  const htmlFiles = analyzedFiles.filter((f) => {
    const lower = f.path.toLowerCase();
    if (!lower.endsWith('.html') && !lower.endsWith('.htm')) return false;
    if (hasReactApp && /(^|\/)index\.html?$/i.test(lower) && isViteOrReactMountHtml(f.content)) {
      return false;
    }
    return true;
  });

  if (hasReactApp && entryPath) {
    const pages: PreviewPageDef[] = [];
    const seenRoutes = new Set<string>();
    const usedFilePaths = new Set<string>();

    const entryFileObj = reactFiles.find((f) => f.path === entryPath)!;
    seenRoutes.add('/');
    usedFilePaths.add(entryPath);
    pages.push({
      id: 'page_1_app_root',
      title: 'App',
      route: '/',
      kind: 'react',
      sourcePath: entryPath,
      bundleEntryPath: entryPath,
      code: entryFileObj.content,
      isEntryApp: true,
      linkedTableIds: matchTablesForPage('/', 'App', entryFileObj.content, project.tables),
    });

    // 1. Add real routes extracted from `<Route path="..." element={<Comp />} />` running inside App.tsx
    for (const ar of appRoutes) {
      if (ar.path === '/' || seenRoutes.has(ar.path)) continue;
      seenRoutes.add(ar.path);
      const matchedPageFile = ar.componentName
        ? reactFiles.find((f) =>
            f.path.toLowerCase().includes(`/${ar.componentName!.toLowerCase()}.`) ||
            f.path.toLowerCase().startsWith(`${ar.componentName!.toLowerCase()}.`)
          )
        : undefined;
      if (matchedPageFile) usedFilePaths.add(matchedPageFile.path);
      const cleanTitle =
        ar.componentName?.replace(/page|view|screen/gi, '') ||
        ar.path.replace(/^\//, '') ||
        'Page';
      pages.push({
        id: `page_${pages.length + 1}_${ar.path.replace(/[^a-z0-9]/gi, '_')}`,
        title: cleanTitle,
        route: ar.path,
        kind: 'react',
        sourcePath: matchedPageFile?.path ?? entryPath,
        bundleEntryPath: entryPath,
        code: matchedPageFile?.content ?? entryFileObj.content,
        isEntryApp: false,
        linkedTableIds: matchTablesForPage(
          ar.path,
          cleanTitle,
          matchedPageFile?.content ?? entryFileObj.content,
          project.tables
        ),
      });
    }

    // 2. Add other page/component TSX/JSX files & HTML files
    const remainingFiles = [
      ...reactFiles.filter((f) => !usedFilePaths.has(f.path)),
      ...htmlFiles,
    ];
    for (const file of remainingFiles) {
      if (pages.length >= 18) break;
      const isReact = isReactSourceFile(file.path, file.content);
      const { route, title } = inferRouteFromPath(file.path, false);
      const uniqueRoute = seenRoutes.has(route)
        ? `${route === '/' ? '/view' : route}-${pages.length + 1}`
        : route;
      seenRoutes.add(uniqueRoute);
      const resolvedCode = isReact
        ? file.content
        : inlineHtmlFolderAssets(file.content, file.path, analyzedFiles);

      pages.push({
        id: `page_${pages.length + 1}_${uniqueRoute.replace(/[^a-z0-9]/gi, '_')}`,
        title,
        route: uniqueRoute,
        kind: isReact ? 'react' : 'html',
        sourcePath: file.path,
        bundleEntryPath: isReact ? file.path : undefined,
        code: resolvedCode,
        isEntryApp: false,
        linkedTableIds: matchTablesForPage(uniqueRoute, title, resolvedCode, project.tables),
      });
    }
    return pages;
  }

  const orderedHtml = [
    ...htmlFiles.filter((f) => /(^|\/)index\.html?$/i.test(f.path)),
    ...htmlFiles.filter((f) => !/(^|\/)index\.html?$/i.test(f.path)),
  ];

  if (orderedHtml.length > 0) {
    const pages: PreviewPageDef[] = [];
    const seenRoutes = new Set<string>();
    for (const file of orderedHtml.slice(0, 14)) {
      const { route, title } = inferRouteFromPath(file.path, false);
      const uniqueRoute = seenRoutes.has(route)
        ? `${route === '/' ? '/view' : route}-${pages.length + 1}`
        : route;
      seenRoutes.add(uniqueRoute);
      const resolvedCode = inlineHtmlFolderAssets(file.content, file.path, analyzedFiles);
      pages.push({
        id: `page_${pages.length + 1}_${uniqueRoute.replace(/[^a-z0-9]/gi, '_')}`,
        title,
        route: uniqueRoute,
        kind: 'html',
        sourcePath: file.path,
        code: resolvedCode,
        linkedTableIds: matchTablesForPage(uniqueRoute, title, resolvedCode, project.tables),
      });
    }
    return pages;
  }

  // Fallback: generate live multi-page interactive storefront/app preview backed by active tables
  const tableCardsHtml = project.tables.map((tbl, idx) => {
    const fieldsHtml = tbl.columns
      .filter((c) => !(c.isPrimaryKey && c.isAutoIncrement))
      .slice(0, 4)
      .map(
        (col) => `
          <label style="display:block;margin-bottom:10px;font-size:12px;color:#cbd5e1;">
            <span style="display:block;margin-bottom:4px;font-weight:600;">${col.name}</span>
            <input name="${col.name}" type="${/password/i.test(col.name) ? 'password' : /email/i.test(col.name) ? 'email' : col.dataType === 'INT' || col.dataType === 'FLOAT' ? 'number' : 'text'}" placeholder="Enter ${col.name}..." style="width:100%;padding:8px 10px;border-radius:8px;border:1px solid #334155;background:#0f172a;color:#f8fafc;font-size:12px;" />
          </label>`
      )
      .join('\n');

    const route = tbl.pageRoute || (idx === 0 ? '/login' : `/${tbl.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`);
    return {
      id: `gen_${tbl.id}`,
      title: `${tbl.name} Page`,
      route,
      kind: 'generated' as const,
      linkedTableIds: [tbl.id],
      code: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; font-family: system-ui, -apple-system, sans-serif; }
  body { margin: 0; padding: 20px; background: #090d1a; color: #f8fafc; }
  .card { background: #111827; border: 1px solid #1e293b; border-radius: 14px; padding: 18px; margin-bottom: 16px; }
  .btn { cursor: pointer; background: linear-gradient(90deg,#7c3aed,#6366f1); color: #fff; border: none; padding: 10px 16px; border-radius: 10px; font-weight: 600; font-size: 12px; }
  .btn:hover { filter: brightness(1.1); }
  .row-pill { display:flex; justify-content:space-between; padding:6px 10px; border-radius:8px; background:#0f172a; border:1px solid #1e293b; font-size:11px; margin-top:6px; }
</style>
</head>
<body>
  <section class="card" data-db-table="${tbl.name}" data-db-label="${tbl.name} UI Form">
    <h2 style="margin:0 0 6px;font-size:16px;">${tbl.name} · Live Connected View</h2>
    <p style="margin:0 0 14px;font-size:12px;color:#94a3b8;">Route: ${route} · Connected to table <strong>${tbl.name}</strong> (${tbl.rows.length} rows)</p>
    <form data-db-table="${tbl.name}" data-db-label="Submit ${tbl.name} Form">
      ${fieldsHtml || '<p style="font-size:12px;color:#94a3b8;">Ready to insert row</p>'}
      <button type="submit" class="btn" data-db-table="${tbl.name}" data-db-label="Save to ${tbl.name}">Save to ${tbl.name}</button>
    </form>
  </section>
  <section class="card" data-db-table="${tbl.name}" data-db-label="${tbl.name} Live Records">
    <h3 style="margin:0 0 8px;font-size:13px;">Live Records (${tbl.rows.length})</h3>
    ${tbl.rows.slice(-4).map((r) => `<div class="row-pill"><span>${Object.values(r.values).slice(0, 3).join(' · ')}</span><span style="color:#34d399;">Synced</span></div>`).join('')}
  </section>
</body>
</html>`,
    };
  });

  if (tableCardsHtml.length === 0) {
    return [
      {
        id: 'gen_empty',
        title: 'Starter Page',
        route: '/',
        kind: 'generated',
        linkedTableIds: [],
        code: '<body style="background:#090d1a;color:#cbd5e1;font-family:sans-serif;padding:24px;"><h2>No Tables Yet</h2><p>Create a table or import an HTML/React project folder to preview live database wires.</p></body>',
      },
    ];
  }

  return tableCardsHtml;
}

/**
 * Injects DOM anchor instrumentation (viewport-filtered + rAF scroll-tracked),
 * live DB fetch bridge, and interactive highlight/navigation messaging into any HTML or React preview document.
 */
export function buildInstrumentedHtmlDoc(
  rawHtmlOrFragment: string,
  page: PreviewPageDef,
  project: DatabaseProject
): string {
  const hasHtmlTag = /<html/i.test(rawHtmlOrFragment);
  const wrapped = hasHtmlTag
    ? rawHtmlOrFragment
    : `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>body{margin:0;padding:18px;font-family:system-ui,sans-serif;background:#090d1a;color:#f8fafc;}input,button,select,textarea{font-family:inherit;}</style></head><body>${rawHtmlOrFragment}</body></html>`;

  const serializedDbTables = project.tables.map((t) => ({
    id: t.id,
    name: t.name,
    rows: t.rows.slice(0, 20).map((r) => {
      const obj: Record<string, unknown> = { id: r.id };
      t.columns.forEach((c) => {
        obj[c.name] = r.values[c.id];
      });
      return obj;
    }),
  }));

  const earlySandboxGuard = `
<script id="jarvis-sandbox-polyfills">
(function(){
  try {
    var testLs = window.localStorage;
    testLs.setItem('__jv_t', '1');
    testLs.removeItem('__jv_t');
  } catch (_e) {
    var createMemStorage = function() {
      var store = Object.create(null);
      return {
        getItem: function(k) { return Object.prototype.hasOwnProperty.call(store, String(k)) ? store[String(k)] : null; },
        setItem: function(k, v) { store[String(k)] = String(v); },
        removeItem: function(k) { delete store[String(k)]; },
        clear: function() { store = Object.create(null); },
        key: function(i) { return Object.keys(store)[i] || null; },
        get length() { return Object.keys(store).length; }
      };
    };
    try { Object.defineProperty(window, 'localStorage', { configurable: true, value: createMemStorage() }); } catch (_e2) {}
    try { Object.defineProperty(window, 'sessionStorage', { configurable: true, value: createMemStorage() }); } catch (_e3) {}
  }
  try {
    var origPush = window.history && window.history.pushState;
    if (origPush) {
      window.history.pushState = function(s, t, u) {
        try { return origPush.call(window.history, s, t, u); } catch (_e) {}
      };
    }
    var origReplace = window.history && window.history.replaceState;
    if (origReplace) {
      window.history.replaceState = function(s, t, u) {
        try { return origReplace.call(window.history, s, t, u); } catch (_e) {}
      };
    }
  } catch (_e4) {}
  window.alert = function() {};
  window.confirm = function() { return true; };
  window.prompt = function(_m, d) { return d || ''; };
})();
</script>`;

  const highlightCss = `
<style id="jarvis-preview-highlight-style">
  [data-jarvis-highlighted="true"] {
    outline: 2.5px solid var(--jarvis-hl-color, #22d3ee) !important;
    outline-offset: 3px !important;
    box-shadow:
      0 0 0 4px color-mix(in srgb, var(--jarvis-hl-color, #22d3ee) 28%, transparent),
      0 0 24px color-mix(in srgb, var(--jarvis-hl-color, #22d3ee) 75%, transparent),
      0 0 44px color-mix(in srgb, var(--jarvis-hl-color, #22d3ee) 40%, transparent) !important;
    border-radius: 6px !important;
    transition: box-shadow 180ms ease, outline 180ms ease !important;
  }
</style>`;

  const bridgeScript = `
<script>
(function(){
  var PAGE_ID = ${JSON.stringify(page.id)};
  var CURRENT_ROUTE = ${JSON.stringify(page.route)};
  var TABLE_NAMES = ${JSON.stringify(project.tables.map((t) => t.name))};
  var DB_TABLES = ${JSON.stringify(serializedDbTables).replace(/<\/script>/gi, '<\\/script>')};
  var anchorElMap = new Map();
  var rafScheduled = false;

  // Bridge imported frontend fetch('/api/...') calls seamlessly to JARVIS live DB tables
  if (typeof window.fetch === 'function') {
    var origFetch = window.fetch.bind(window);
    window.fetch = function(input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      var isExternalApi = (url.indexOf('/api/') === 0 || url.indexOf('http://localhost') === 0 || url.indexOf('https://localhost') === 0) &&
        url.indexOf('/api/preview/') !== 0 &&
        url.indexOf('/api/live-link/') !== 0;
      if (!isExternalApi) {
        return origFetch(input, init);
      }
      var method = ((init && init.method) || 'GET').toUpperCase();
      var lowerUrl = url.toLowerCase();
      var matchedTable = DB_TABLES.find(function(t) {
        var low = t.name.toLowerCase();
        var sing = low.replace(/s$/, '');
        return lowerUrl.indexOf(low) >= 0 || (sing.length > 2 && lowerUrl.indexOf(sing) >= 0);
      }) || DB_TABLES[0];

      if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
        var payload = {};
        try {
          if (init && typeof init.body === 'string') payload = JSON.parse(init.body);
        } catch (_e) {}
        if (matchedTable) {
          window.parent.postMessage({
            type: 'jarvis_preview_submit',
            pageId: PAGE_ID,
            route: CURRENT_ROUTE,
            tableHint: matchedTable.name,
            values: payload
          }, '*');
        }
        var resPayload = /auth|login|register/.test(lowerUrl)
          ? { ok: true, token: 'jarvis-session', user: { id: 1, name: payload.name || 'User', email: payload.email || 'user@shop.com', role: 'customer' } }
          : { ok: true, id: Date.now(), data: payload };
        return Promise.resolve(new Response(JSON.stringify(resPayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        }));
      }

      if (lowerUrl.indexOf('auth/me') >= 0 || lowerUrl.indexOf('/profile') >= 0) {
        return Promise.resolve(new Response(JSON.stringify({ user: { id: 1, name: 'Demo User', email: 'user@shop.com', role: 'customer' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        }));
      }

      var rows = matchedTable ? matchedTable.rows : [];
      return Promise.resolve(new Response(JSON.stringify(rows), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      }));
    };
  }

  function guessTable(el) {
    var explicit = el.getAttribute('data-db-table');
    if (explicit) return explicit;
    var text = (
      (el.textContent || '') + ' ' +
      (el.getAttribute('name') || '') + ' ' +
      (el.getAttribute('placeholder') || '') + ' ' +
      (el.getAttribute('aria-label') || '') + ' ' +
      (el.getAttribute('action') || '') + ' ' +
      (el.getAttribute('href') || '')
    ).toLowerCase();
    for (var i = 0; i < TABLE_NAMES.length; i++) {
      var tn = TABLE_NAMES[i];
      var low = tn.toLowerCase();
      var singular = low.replace(/s$/, '');
      if (text.indexOf(low) >= 0 || (singular.length > 2 && text.indexOf(singular) >= 0)) return tn;
    }
    if (/login|signin|sign in|password|email|auth|register|signup|sign up/.test(text)) {
      return TABLE_NAMES.find(function(n){ return /user|login|auth|session|account|member/i.test(n); });
    }
    if (/cart|bag|add to|basket/.test(text)) {
      return TABLE_NAMES.find(function(n){ return /cart|bag|basket/i.test(n); });
    }
    if (/order|checkout|pay|invoice/.test(text)) {
      return TABLE_NAMES.find(function(n){ return /order|payment|checkout|enroll|invoice/i.test(n); });
    }
    if (/product|catalog|course|student|department/.test(text)) {
      return TABLE_NAMES.find(function(n){ return /product|catalog|course|student|department/i.test(n); });
    }
    return undefined;
  }

  function getStableAnchorId(el, fallbackIdx) {
    var existing = el.getAttribute('data-jarvis-anchor-id');
    if (existing) return existing;
    var tag = el.tagName.toLowerCase();
    var token = (
      el.getAttribute('data-db-label') ||
      el.getAttribute('id') ||
      el.getAttribute('name') ||
      el.getAttribute('type') ||
      el.getAttribute('placeholder') ||
      el.getAttribute('aria-label') ||
      (el.innerText || '').trim().slice(0, 24) ||
      'item'
    ).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24);
    var id = 'el_' + tag + '_' + (token || 'node') + '_' + fallbackIdx;
    el.setAttribute('data-jarvis-anchor-id', id);
    return id;
  }

  function getFieldLabel(el) {
    var aria = el.getAttribute('aria-label');
    if (aria) return aria.trim();
    var eid = el.getAttribute('id');
    if (eid) {
      try {
        var lbl = document.querySelector('label[for="' + eid.replace(/"/g, '\\"') + '"]');
        if (lbl && lbl.textContent) return lbl.textContent.trim();
      } catch (_e) {}
    }
    var parentLbl = el.closest && el.closest('label');
    if (parentLbl) {
      var cloneTxt = (parentLbl.textContent || '').trim();
      if (cloneTxt) return cloneTxt;
    }
    var ph = el.getAttribute('placeholder');
    if (ph) return ph.trim();
    var nm = el.getAttribute('name');
    if (nm) return nm.trim();
    var tp = (el.getAttribute('type') || '').toLowerCase();
    if (tp && tp !== 'text') return tp;
    return el.tagName.toLowerCase();
  }

  function getFieldKey(el, fallbackIdx) {
    var explicit = el.getAttribute('name') || el.getAttribute('data-field') || el.getAttribute('id');
    if (explicit && explicit.trim()) return explicit.trim();
    var tp = (el.getAttribute('type') || '').toLowerCase();
    var label = getFieldLabel(el).toLowerCase();
    if (tp === 'email' || /e-?mail/.test(label)) return 'email';
    if (tp === 'password' || /pass/.test(label)) return 'password';
    if (tp === 'tel' || /phone|mobile/.test(label)) return 'phone';
    if (tp === 'search' || /search|query/.test(label)) return 'search';
    if (tp === 'number' || /amount|price|qty|quantity|total/.test(label)) return 'amount';
    if (/user/.test(label)) return 'username';
    if (/name|title/.test(label)) return 'name';
    var cleaned = label.replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 28);
    return cleaned || ('field_' + (typeof fallbackIdx === 'number' ? fallbackIdx : 0));
  }

  function collectFieldsFromContainer(container) {
    var scope = container || document.body;
    if (!scope || !scope.querySelectorAll) return { values: {}, fieldMeta: [] };
    var inputs = Array.from(scope.querySelectorAll(
      'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]), select, textarea'
    ));
    var values = {};
    var fieldMeta = [];
    inputs.forEach(function(inp, idx) {
      var tp = (inp.getAttribute('type') || inp.tagName || 'text').toLowerCase();
      var val = '';
      if (tp === 'checkbox') {
        val = inp.checked ? (inp.value && inp.value !== 'on' ? inp.value : 'true') : 'false';
      } else if (tp === 'radio') {
        if (!inp.checked) return;
        val = String(inp.value || '');
      } else {
        val = String(inp.value || '');
      }
      var key = getFieldKey(inp, idx);
      var finalKey = key;
      if (Object.prototype.hasOwnProperty.call(values, finalKey) && values[finalKey] !== val) {
        finalKey = key + '_' + (idx + 1);
      }
      values[finalKey] = val;
      var anchorId = getStableAnchorId(inp, idx);
      fieldMeta.push({
        anchorId: anchorId,
        key: finalKey,
        label: getFieldLabel(inp).slice(0, 40),
        inputType: tp,
        value: val
      });
    });
    return { values: values, fieldMeta: fieldMeta };
  }

  function findInputContainer(el) {
    if (!el) return document.body;
    var form = el.closest && el.closest('form');
    if (form) return form;
    var curr = el.parentElement;
    for (var depth = 0; depth < 5 && curr && curr !== document.body; depth++) {
      var count = curr.querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="button"]), select, textarea').length;
      if (count >= 1) return curr;
      curr = curr.parentElement;
    }
    return document.body;
  }

  function reportAnchors() {
    rafScheduled = false;
    anchorElMap.clear();
    var vw = window.innerWidth || document.documentElement.clientWidth || 800;
    var vh = window.innerHeight || document.documentElement.clientHeight || 600;

    var interactive = Array.from(document.querySelectorAll(
      'input:not([type="hidden"]):not([type="submit"]):not([type="button"]), select, textarea, button, form, a[href], [data-db-table], [data-db-label]'
    ));
    var containers = Array.from(document.querySelectorAll('section, article, table'));

    var seenEls = new Set();
    var filtered = [];
    var tryAdd = function(el) {
      if (seenEls.has(el)) return false;
      var r = el.getBoundingClientRect();
      if (r.width < 12 || r.height < 12) return false;
      if (r.bottom < 2 || r.top > vh - 2 || r.right < 2 || r.left > vw - 2) return false;
      seenEls.add(el);
      filtered.push(el);
      return true;
    };

    for (var i = 0; i < interactive.length && filtered.length < 28; i++) {
      tryAdd(interactive[i]);
    }
    if (filtered.length < 12) {
      for (var j = 0; j < containers.length && filtered.length < 28; j++) {
        tryAdd(containers[j]);
      }
    }

    var anchors = filtered.map(function(el, idx) {
      var r = el.getBoundingClientRect();
      var tag = el.tagName.toLowerCase();
      var isInputLike = tag === 'input' || tag === 'select' || tag === 'textarea';
      var rawLabel = (
        el.getAttribute('data-db-label') ||
        (isInputLike ? getFieldLabel(el) : '') ||
        el.getAttribute('aria-label') ||
        (el.querySelector && (el.querySelector('h1,h2,h3,h4') && el.querySelector('h1,h2,h3,h4').textContent)) ||
        el.innerText ||
        el.getAttribute('name') ||
        el.getAttribute('placeholder') ||
        tag
      ).trim().replace(/\\s+/g, ' ').slice(0, 48);
      var anchorId = getStableAnchorId(el, idx);
      anchorElMap.set(anchorId, el);
      return {
        anchorId: anchorId,
        label: rawLabel || ('Component ' + (idx + 1)),
        tag: isInputLike ? 'input' : (tag === 'form' || tag === 'button') ? tag : 'section',
        route: CURRENT_ROUTE,
        fieldKey: isInputLike ? getFieldKey(el, idx) : undefined,
        inputType: isInputLike ? (el.getAttribute('type') || tag).toLowerCase() : undefined,
        tableHint: guessTable(el),
        rect: { top: r.top, left: r.left, width: r.width, height: r.height }
      };
    });
    window.parent.postMessage({
      type: 'jarvis_preview_anchors',
      pageId: PAGE_ID,
      route: CURRENT_ROUTE,
      anchors: anchors
    }, '*');
    var rootNode = document.getElementById('root');
    var docHeight = rootNode && rootNode.offsetHeight > 40
      ? rootNode.offsetHeight + 24
      : (document.body ? Math.max(document.body.offsetHeight, document.body.scrollHeight) : 0);
    if (docHeight > 40) {
      window.parent.postMessage({
        type: 'jarvis_preview_height',
        pageId: PAGE_ID,
        route: CURRENT_ROUTE,
        height: docHeight
      }, '*');
    }
  }

  function scheduleReportAnchors() {
    if (rafScheduled) return;
    rafScheduled = true;
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(reportAnchors);
    } else {
      setTimeout(reportAnchors, 16);
    }
  }

  window.addEventListener('jarvis_internal_route', function(ev) {
    if (ev && typeof ev.detail === 'string') {
      CURRENT_ROUTE = ev.detail;
      setTimeout(reportAnchors, 60);
      setTimeout(reportAnchors, 240);
    }
  });

  window.addEventListener('message', function(e) {
    var d = e.data;
    if (!d || typeof d !== 'object') return;
    if (d.type === 'jarvis_set_route' && typeof d.pathname === 'string') {
      CURRENT_ROUTE = d.pathname;
      setTimeout(reportAnchors, 80);
      setTimeout(reportAnchors, 260);
    } else if (d.type === 'jarvis_report_anchors') {
      reportAnchors();
    } else if (d.type === 'jarvis_db_sync' && Array.isArray(d.tables)) {
      DB_TABLES = d.tables;
      TABLE_NAMES = d.tables.map(function(t) { return t.name; });
    } else if (d.type === 'jarvis_highlight_anchor') {
      document.querySelectorAll('[data-jarvis-highlighted="true"]').forEach(function(el) {
        el.removeAttribute('data-jarvis-highlighted');
        el.style.removeProperty('--jarvis-hl-color');
      });
      var ids = Array.isArray(d.anchorIds) ? d.anchorIds : (d.anchorId ? [d.anchorId] : []);
      var defaultColor = typeof d.color === 'string' && d.color ? d.color : '#22d3ee';
      var colorMap = d.colorMap && typeof d.colorMap === 'object' ? d.colorMap : null;
      ids.forEach(function(id, i) {
        var target = anchorElMap.get(id);
        if (target) {
          var hlColor = (colorMap && colorMap[id]) ? colorMap[id] : defaultColor;
          target.style.setProperty('--jarvis-hl-color', hlColor);
          target.setAttribute('data-jarvis-highlighted', 'true');
          if (d.scrollIntoView && i === 0 && target.scrollIntoView) {
            target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
        }
      });
    } else if (d.type === 'jarvis_run_live_test') {
      var testMappings = Array.isArray(d.fieldMappings) ? d.fieldMappings : [];
      var testValues = d.values && typeof d.values === 'object' ? d.values : {};
      var allInputs = Array.from(document.querySelectorAll(
        'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]), select, textarea'
      ));
      var nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
      var nativeTextAreaSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value');
      var setElVal = function(el, nextVal) {
        if (!el) return;
        var tagN = (el.tagName || '').toLowerCase();
        if (tagN === 'input' && nativeSetter && nativeSetter.set) {
          nativeSetter.set.call(el, nextVal);
        } else if (tagN === 'textarea' && nativeTextAreaSetter && nativeTextAreaSetter.set) {
          nativeTextAreaSetter.set.call(el, nextVal);
        } else {
          el.value = nextVal;
        }
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };

      var touchedScope = null;
      testMappings.forEach(function(m) {
        var targetEl = m.anchorId ? anchorElMap.get(m.anchorId) : null;
        if (!targetEl && m.fieldKey) {
          var fk = String(m.fieldKey).toLowerCase();
          targetEl = allInputs.find(function(inp, idx) {
            return getFieldKey(inp, idx).toLowerCase().includes(fk) || getFieldLabel(inp).toLowerCase().includes(fk);
          });
        }
        if (targetEl) {
          setElVal(targetEl, String(m.value ?? ''));
          touchedScope = findInputContainer(targetEl);
        }
      });

      Object.keys(testValues).forEach(function(k) {
        var kLow = k.toLowerCase();
        var matchEl = allInputs.find(function(inp, idx) {
          var fk = getFieldKey(inp, idx).toLowerCase();
          var tp = (inp.getAttribute('type') || '').toLowerCase();
          var lbl = getFieldLabel(inp).toLowerCase();
          return fk === kLow || fk.includes(kLow) || tp === kLow || lbl.includes(kLow);
        });
        if (matchEl) {
          setElVal(matchEl, String(testValues[k] ?? ''));
          touchedScope = findInputContainer(matchEl);
        }
      });

      if (d.submit !== false) {
        var submitScope = touchedScope || document.querySelector('form') || document.body;
        var submitBtn = (submitScope && submitScope.querySelector && submitScope.querySelector('button[type="submit"], input[type="submit"], button')) || null;
        setTimeout(function() {
          emitSubmitPayload(submitScope, submitBtn);
        }, 80);
      }
    }
  });

  var liveInputTimer = null;
  var lastSubmitSig = '';
  var lastSubmitAt = 0;

  function emitLiveInput(el) {
    if (!el || !el.tagName) return;
    var tag = el.tagName.toLowerCase();
    if (tag !== 'input' && tag !== 'textarea' && tag !== 'select') return;
    var tp = (el.getAttribute('type') || '').toLowerCase();
    if (tp === 'hidden' || tp === 'submit' || tp === 'button' || tp === 'reset') return;
    var scope = findInputContainer(el);
    var collected = collectFieldsFromContainer(scope);
    var hasAnyValue = Object.keys(collected.values).some(function(k) {
      return String(collected.values[k] || '').trim().length > 0;
    });
    if (!hasAnyValue) return;
    var anchorId = getStableAnchorId(el, 0);
    window.parent.postMessage({
      type: 'jarvis_preview_live_input',
      pageId: PAGE_ID,
      route: CURRENT_ROUTE,
      anchorId: anchorId,
      fieldKey: getFieldKey(el, 0),
      tableHint: guessTable(scope === document.body ? el : scope),
      values: collected.values,
      fieldMeta: collected.fieldMeta
    }, '*');
  }

  document.addEventListener('input', function(e) {
    var target = e.target;
    if (liveInputTimer) clearTimeout(liveInputTimer);
    liveInputTimer = setTimeout(function() {
      emitLiveInput(target);
    }, 160);
  }, true);

  document.addEventListener('change', function(e) {
    if (liveInputTimer) clearTimeout(liveInputTimer);
    emitLiveInput(e.target);
  }, true);

  function emitSubmitPayload(scopeEl, triggerEl) {
    var collected = collectFieldsFromContainer(scopeEl);
    var sig = CURRENT_ROUTE + '|' + JSON.stringify(collected.values);
    var now = Date.now();
    if (sig === lastSubmitSig && now - lastSubmitAt < 250) {
      return;
    }
    lastSubmitSig = sig;
    lastSubmitAt = now;
    var triggerAnchorId = triggerEl ? getStableAnchorId(triggerEl, 0) : '';
    window.parent.postMessage({
      type: 'jarvis_preview_submit',
      pageId: PAGE_ID,
      route: CURRENT_ROUTE,
      triggerAnchorId: triggerAnchorId,
      tableHint: guessTable(scopeEl),
      values: collected.values,
      fieldMeta: collected.fieldMeta
    }, '*');
  }

  document.addEventListener('submit', function(e) {
    e.preventDefault();
    var form = e.target;
    var submitter = e.submitter || (form && form.querySelector && form.querySelector('button[type="submit"], button:not([type])')) || form;
    emitSubmitPayload(form, submitter);
  }, true);

  document.addEventListener('click', function(e) {
    var link = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (link) {
      var href = link.getAttribute('href') || '';
      if (href && !/^https?:|^mailto:|^#/i.test(href)) {
        if (${JSON.stringify(page.kind)} !== 'react') {
          e.preventDefault();
          window.parent.postMessage({ type: 'jarvis_preview_navigate', pageId: PAGE_ID, href: href }, '*');
          return;
        }
      }
    }
    var btn = e.target && e.target.closest ? e.target.closest('button, input[type="submit"], [role="button"]') : null;
    if (!btn) return;
    var form = btn.closest && btn.closest('form');
    var btnType = (btn.getAttribute('type') || '').toLowerCase();
    var isFormSubmitBtn = Boolean(form) && (btnType === 'submit' || !btnType);
    if (isFormSubmitBtn) {
      // Wait briefly to see if native submit event fires; if blocked by React onClick, still sync form inputs!
      var prevAt = lastSubmitAt;
      setTimeout(function() {
        if (lastSubmitAt === prevAt) {
          emitSubmitPayload(form, btn);
        }
      }, 60);
      return;
    }

    var scope = findInputContainer(btn);
    var collected = collectFieldsFromContainer(scope);
    var hasFilledInputs = Object.keys(collected.values).some(function(k) {
      return String(collected.values[k] || '').trim().length > 0;
    });

    if (hasFilledInputs) {
      emitSubmitPayload(scope, btn);
    } else {
      window.parent.postMessage({
        type: 'jarvis_preview_action',
        pageId: PAGE_ID,
        route: CURRENT_ROUTE,
        anchorId: getStableAnchorId(btn, 0),
        tableHint: guessTable(btn),
        label: (btn.innerText || btn.value || 'Click').trim().slice(0, 40)
      }, '*');
    }
  }, true);

  document.addEventListener('contextmenu', function(e) {
    var targetEl = e.target && e.target.closest
      ? e.target.closest('button, input:not([type="hidden"]), select, textarea, form, [data-db-table], [data-db-label]')
      : null;
    if (!targetEl) return;
    e.preventDefault();
    var r = targetEl.getBoundingClientRect();
    var tag = targetEl.tagName.toLowerCase();
    var isInputLike = tag === 'input' || tag === 'select' || tag === 'textarea';
    var anchorId = getStableAnchorId(targetEl, 0);
    anchorElMap.set(anchorId, targetEl);
    var rawLabel = (
      targetEl.getAttribute('data-db-label') ||
      (isInputLike ? getFieldLabel(targetEl) : '') ||
      targetEl.getAttribute('aria-label') ||
      targetEl.innerText ||
      targetEl.getAttribute('name') ||
      targetEl.getAttribute('placeholder') ||
      tag
    ).trim().replace(/\\s+/g, ' ').slice(0, 48);

    window.parent.postMessage({
      type: 'jarvis_preview_contextmenu',
      pageId: PAGE_ID,
      route: CURRENT_ROUTE,
      clientX: e.clientX,
      clientY: e.clientY,
      anchor: {
        anchorId: anchorId,
        label: rawLabel || tag,
        tag: isInputLike ? 'input' : (tag === 'form' || tag === 'button') ? tag : 'section',
        route: CURRENT_ROUTE,
        fieldKey: isInputLike ? getFieldKey(targetEl, 0) : undefined,
        inputType: isInputLike ? (targetEl.getAttribute('type') || tag).toLowerCase() : undefined,
        tableHint: guessTable(targetEl),
        rect: { top: r.top, left: r.left, width: r.width, height: r.height }
      }
    }, '*');
  }, true);

  var mutTimer = null;
  if (typeof MutationObserver !== 'undefined') {
    var mo = new MutationObserver(function() {
      if (mutTimer) clearTimeout(mutTimer);
      mutTimer = setTimeout(reportAnchors, 60);
    });
    var startObserve = function() {
      if (document.body) {
        mo.observe(document.body, { childList: true, subtree: true, attributes: false });
      }
    };
    if (document.body) startObserve();
    else window.addEventListener('DOMContentLoaded', startObserve);
  }

  window.addEventListener('load', function() { setTimeout(reportAnchors, 60); });
  window.addEventListener('resize', scheduleReportAnchors);
  window.addEventListener('scroll', scheduleReportAnchors, true);
  document.addEventListener('scroll', scheduleReportAnchors, true);
  setTimeout(reportAnchors, 120);
  setTimeout(reportAnchors, 480);
})();
</script>`;

  let out = wrapped;
  if (/<head[^>]*>/i.test(out)) {
    out = out.replace(/<head[^>]*>/i, (m) => `${m}\n${earlySandboxGuard}`);
  } else {
    out = `${earlySandboxGuard}\n${out}`;
  }

  if (out.includes('</head>')) {
    out = out.replace('</head>', `${highlightCss}</head>`);
  } else {
    out = `${highlightCss}${out}`;
  }

  if (out.includes('</body>')) {
    return out.replace('</body>', `${bridgeScript}</body>`);
  }
  return `${out}${bridgeScript}`;
}

const GENERIC_NON_DB_BUTTON_RE =
  /^(cancel|close|dismiss|back|home|menu|nav|toggle|theme|dark|light|help|about|contact|faq|forgot|reset|clear|copy|share|print|more|next|prev|previous|skip|continue shopping|view all|learn more|read more|show|hide|ok|got it)$/i;

export function resolveBindingsForPage(
  page: PreviewPageDef,
  project: DatabaseProject,
  anchors: PreviewAnchorElement[]
): PreviewConnectionBinding[] {
  const bindings: PreviewConnectionBinding[] = [];
  const tables = project.tables;
  if (tables.length === 0) return bindings;

  const usedColors = new Set<string>();
  const customSeen = new Set<string>();
  const customWires = (project.previewWires ?? []).filter(
    (w) =>
      w.pageRoute.toLowerCase() === page.route.toLowerCase() ||
      (page.sourcePath && w.sourcePath && w.sourcePath === page.sourcePath)
  );

  // 1. Always preserve every explicit user-created custom wire with a unique color.
  customWires.forEach((wire, idx) => {
    const tbl = tables.find((t) => t.id === wire.tableId);
    if (!tbl) return;
    const col = wire.columnId ? tbl.columns.find((c) => c.id === wire.columnId) : undefined;
    const matchedAnchor =
      anchors.find((a) => a.anchorId === wire.anchorId) ||
      (wire.fieldKey
        ? anchors.find((a) => a.fieldKey && a.fieldKey.toLowerCase() === wire.fieldKey!.toLowerCase())
        : undefined);
    const resolvedAnchorId = matchedAnchor?.anchorId ?? wire.anchorId;
    customSeen.add(`${resolvedAnchorId}::${tbl.id}`);
    bindings.push({
      id: `wire_${wire.id}`,
      wireId: wire.id,
      tableId: tbl.id,
      tableName: tbl.name,
      columnId: col?.id,
      columnName: col?.name,
      anchorId: resolvedAnchorId,
      anchorLabel: matchedAnchor?.label ?? wire.anchorLabel,
      fieldKey: wire.fieldKey ?? matchedAnchor?.fieldKey,
      route: page.route,
      color: assignUniqueWireColor(wire.color, usedColors, idx),
      isCustom: true,
    });
  });

  // 2. Auto-connect ONLY to relevant database table COLUMNS — exclude arbitrary UI/submit buttons!
  const linkedTables = tables.filter((t) => page.linkedTableIds.includes(t.id));
  const tablesWithCustomWire = new Set(customWires.map((w) => w.tableId));
  const wiredColumnKeys = new Set<string>();

  const hasTableColumnMatch = (tbl: TableSchema, fieldKey?: string): ColumnSchema | undefined => {
    if (!fieldKey) return undefined;
    return findMatchingColumnForKey(tbl.columns, fieldKey);
  };

  // Pass A: Direct Input Field -> Database Table Column wires (highest priority & precision)
  const tablesWithColumnWire = new Set<string>();
  anchors.forEach((anchor, idx) => {
    if (anchor.tag !== 'input' || !anchor.fieldKey) return;
    const explicitTbl = anchor.tableHint
      ? tables.find((t) => t.name.toLowerCase() === anchor.tableHint!.toLowerCase())
      : undefined;

    let matchedTable: TableSchema | undefined;
    let matchedCol: ColumnSchema | undefined;
    if (explicitTbl) {
      const col = hasTableColumnMatch(explicitTbl, anchor.fieldKey);
      if (col) {
        matchedTable = explicitTbl;
        matchedCol = col;
      }
    }
    if (!matchedTable) {
      for (const tbl of linkedTables) {
        const col = hasTableColumnMatch(tbl, anchor.fieldKey);
        if (col) {
          matchedTable = tbl;
          matchedCol = col;
          break;
        }
      }
    }
    if (!matchedTable || !matchedCol) return;
    if (tablesWithCustomWire.has(matchedTable.id)) return;
    if (customSeen.has(`${anchor.anchorId}::${matchedTable.id}`)) return;
    const colKey = `${matchedTable.id}::${matchedCol.id}`;
    if (wiredColumnKeys.has(colKey)) return;

    wiredColumnKeys.add(colKey);
    tablesWithColumnWire.add(matchedTable.id);
    bindings.push({
      id: `bind_${page.id}_${anchor.anchorId}`,
      tableId: matchedTable.id,
      tableName: matchedTable.name,
      columnId: matchedCol.id,
      columnName: matchedCol.name,
      anchorId: anchor.anchorId,
      anchorLabel: anchor.label,
      fieldKey: anchor.fieldKey,
      route: page.route,
      color: assignUniqueWireColor(undefined, usedColors, bindings.length + idx),
      isCustom: false,
    });
  });

  // Pass B: Explicitly annotated <form data-db-table="..."> (only when that table has NO column-specific wires yet).
  // Arbitrary buttons are excluded from auto-wiring.
  anchors.forEach((anchor, idx) => {
    if (anchor.tag !== 'form') return;
    const labelClean = (anchor.label || '').trim();
    if (GENERIC_NON_DB_BUTTON_RE.test(labelClean)) return;

    const explicitTbl = anchor.tableHint
      ? tables.find((t) => t.name.toLowerCase() === anchor.tableHint!.toLowerCase())
      : undefined;
    if (!explicitTbl) return;
    if (tablesWithCustomWire.has(explicitTbl.id) || tablesWithColumnWire.has(explicitTbl.id)) return;
    if (customSeen.has(`${anchor.anchorId}::${explicitTbl.id}`)) return;

    tablesWithColumnWire.add(explicitTbl.id);
    const defaultCol =
      explicitTbl.columns.find((c) => !c.isPrimaryKey) ?? explicitTbl.columns[0];
    bindings.push({
      id: `bind_${page.id}_${anchor.anchorId}`,
      tableId: explicitTbl.id,
      tableName: explicitTbl.name,
      columnId: defaultCol?.id,
      columnName: defaultCol?.name,
      anchorId: anchor.anchorId,
      anchorLabel: anchor.label,
      fieldKey: anchor.fieldKey,
      route: page.route,
      color: assignUniqueWireColor(undefined, usedColors, bindings.length + idx),
      isCustom: false,
    });
  });

  // Pass C: Clean page-level table link ONLY when the page genuinely matches a DB table
  // and no column/form wire was established yet.
  if (bindings.length === 0 && linkedTables.length > 0) {
    linkedTables.forEach((tbl, idx) => {
      const firstDataCol = tbl.columns.find((c) => !c.isPrimaryKey) ?? tbl.columns[0];
      bindings.push({
        id: `bind_page_${page.id}_${tbl.id}`,
        tableId: tbl.id,
        tableName: tbl.name,
        columnId: firstDataCol?.id,
        columnName: firstDataCol?.name,
        anchorId: 'page_root',
        anchorLabel: `${page.title} (${page.route})`,
        route: page.route,
        color: assignUniqueWireColor(undefined, usedColors, idx),
        isCustom: false,
      });
    });
  }

  // Final safety pass ensuring every returned wire carries a distinct color
  const finalUsed = new Set<string>();
  return bindings.map((b, idx) => ({
    ...b,
    color: assignUniqueWireColor(b.color, finalUsed, idx),
  }));
}
