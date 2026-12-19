import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Archive,
  Cable,
  Check,
  Code2,
  Columns3,
  Component as ComponentIcon,
  Database,
  Edit3,
  Eye,
  FolderInput,
  Globe,
  GripVertical,
  KeyRound,
  Layers,
  Link2,
  Maximize2,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Rows3,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlink,
  Upload,
  X,
} from 'lucide-react';
import {
  assignUniqueWireColor,
  buildInstrumentedHtmlDoc,
  extractPreviewPages,
  resolveBindingsForPage,
  type LivePreviewFieldMetaItem,
  type PreviewAnchorElement,
  type PreviewConnectionBinding,
  type PreviewPageDef,
} from '../engine/livePreviewBuilder';
import { detectUiComponents } from '../engine/previewBundler';
import { checkBackendAvailable, safeJsonFetch } from '../lib/backendStatus';
import type { AnalyzedSourceFile } from '../engine/projectAuditor';
import { TABLE_COLOR_PRESETS } from '../engine/schemaPresets';
import type { VoicePreviewAnchorInfo } from '../engine/voiceActions';
import {
  COLUMN_DATA_TYPES,
  type CellValue,
  type ColumnDataType,
  type ColumnSchema,
  type DatabaseProject,
  type PreviewWireConnection,
  type TableSchema,
} from '../types/schema';

interface LivePreviewSplitViewProps {
  project: DatabaseProject;
  analyzedFiles: AnalyzedSourceFile[];
  flashingRowIds?: Set<string>;
  onSelectTable: (tableId: string) => void;
  onInsertLiveRow: (tableId: string, rowDataMap: Record<string, string>) => void;
  onSyncLiveRow?: (
    tableId: string,
    rowDataMap: Record<string, string>,
    options?: {
      mode?: 'draft' | 'commit';
      existingRowId?: string;
      columnOverrides?: Record<string, string>;
      autoCreateMissingColumns?: boolean;
      strictWiredOnly?: boolean;
    }
  ) => string;
  onAddNamedTable?: (name: string, presetKind?: 'blank' | 'login' | 'products') => void;
  onUpdateTable?: (tableId: string, patch: Partial<TableSchema>) => void;
  onDeleteTable?: (tableId: string) => void;
  onAddNamedColumn?: (tableId: string, name: string, dataType: ColumnDataType) => void;
  onUpdateColumn?: (tableId: string, colId: string, patch: Partial<ColumnSchema>) => void;
  onDeleteColumn?: (tableId: string, colId: string) => void;
  onAddRow?: (tableId: string) => void;
  onUpdateCell?: (tableId: string, rowId: string, colId: string, value: CellValue) => void;
  onDeleteRow?: (tableId: string, rowId: string) => void;
  onAddPreviewWire?: (wire: Omit<PreviewWireConnection, 'id' | 'createdAt'>) => void;
  onDeletePreviewWire?: (wireId: string) => void;
  onImportFiles: (files: FileList) => void;
  onImportSingleFile: (file: File) => void;
  onDeleteImportedFile?: (filePath: string) => void;
  onClearImportedFiles?: () => void;
  onFixAndSecure?: () => {
    fixedCount: number;
    securityScore: number;
    vectorsPatched: number;
    vectorsChecked: number;
    summary: string;
  };
  onExportProjectZip?: () => Promise<void>;
  onAnchorsRegistryChange?: (anchors: VoicePreviewAnchorInfo[]) => void;
  externalLiveTestRequest?: {
    nonce: number;
    values: Record<string, string>;
    pageRoute?: string;
    submit?: boolean;
  } | null;
  externalConnectWireRequest?: {
    nonce: number;
    tableId: string;
    columnId?: string;
    tableName: string;
    columnName?: string;
    uiTarget: string;
    pageRoute?: string;
    color?: string;
  } | null;
  onOpenLiveLinkModal: () => void;
}

interface SvgWireLine {
  id: string;
  wireId?: string;
  pageId: string;
  tableId: string;
  tableName: string;
  columnId?: string;
  columnName?: string;
  anchorId: string;
  anchorLabel: string;
  color: string;
  isCustom?: boolean;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface CompiledBundleEntry {
  js: string | null;
  css: string;
  error: string | null;
}

type PendingWireSession =
  | {
      origin: 'anchor';
      pageId: string;
      route: string;
      sourcePath?: string;
      anchorId: string;
      anchorLabel: string;
      anchorTag: 'form' | 'button' | 'section' | 'input';
      fieldKey?: string;
      startX: number;
      startY: number;
      isPointerDrag?: boolean;
    }
  | {
      origin: 'column';
      tableId: string;
      tableName: string;
      columnId?: string;
      columnName?: string;
      startX: number;
      startY: number;
      isPointerDrag?: boolean;
    };

type PreviewContextMenuState =
  | { kind: 'table'; x: number; y: number; tableId: string }
  | { kind: 'column'; x: number; y: number; tableId: string; columnId: string }
  | { kind: 'wire'; x: number; y: number; line: SvgWireLine }
  | { kind: 'anchor'; x: number; y: number; page: PreviewPageDef; anchor: PreviewAnchorElement }
  | null;

const MAX_STACKED_PAGES = 10;

function normalizeToken(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function LivePreviewSplitView({
  project,
  analyzedFiles,
  flashingRowIds,
  onSelectTable,
  onInsertLiveRow,
  onSyncLiveRow,
  onAddNamedTable,
  onUpdateTable,
  onDeleteTable,
  onAddNamedColumn,
  onUpdateColumn,
  onDeleteColumn,
  onAddRow,
  onUpdateCell,
  onDeleteRow,
  onAddPreviewWire,
  onDeletePreviewWire,
  onImportFiles,
  onImportSingleFile,
  onDeleteImportedFile,
  onClearImportedFiles,
  onFixAndSecure,
  onExportProjectZip,
  onAnchorsRegistryChange,
  externalLiveTestRequest,
  externalConnectWireRequest,
  onOpenLiveLinkModal,
}: LivePreviewSplitViewProps) {
  // Structural fingerprint ignores row content so typing in live inputs never reloads iframes
  const schemaStructureSig = useMemo(
    () =>
      project.tables
        .map(
          (t) =>
            `${t.id}:${t.name}:${t.accentColor}:${t.columns
              .map((c) => `${c.id}:${c.name}:${c.dataType}:${c.isPrimaryKey}:${c.isForeignKey}`)
              .join(',')}`
        )
        .join('|'),
    [project.tables]
  );

  // Memoize pages structurally so row additions/typing NEVER re-trigger bundling or iframe reloads
  const structuralProjectForPages = useMemo(
    () => ({
      ...project,
      tables: project.tables.map((t) => ({ ...t, rows: [] })),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [project.id, schemaStructureSig]
  );

  const pages = useMemo(
    () => extractPreviewPages(structuralProjectForPages, analyzedFiles),
    [structuralProjectForPages, analyzedFiles]
  );

  const detectedComponents = useMemo(
    () => detectUiComponents(analyzedFiles),
    [analyzedFiles]
  );

  const [viewMode, setViewMode] = useState<'all' | 'single'>(() =>
    pages.length > 1 ? 'all' : 'single'
  );
  const [activePageId, setActivePageId] = useState<string>(() => pages[0]?.id ?? '');
  const [activeScrollPageId, setActiveScrollPageId] = useState<string>(() => pages[0]?.id ?? '');
  const [anchorsByPage, setAnchorsByPage] = useState<Record<string, PreviewAnchorElement[]>>({});
  const [pageHeights, setPageHeights] = useState<Record<string, number>>({});
  const [bundleCache, setBundleCache] = useState<Record<string, CompiledBundleEntry>>({});
  const [bundleErrors, setBundleErrors] = useState<Record<string, string>>({});
  const [isBundling, setIsBundling] = useState(false);
  const [hoveredTableId, setHoveredTableId] = useState<string | null>(null);
  const [draggingTableId, setDraggingTableId] = useState<string | null>(null);
  const [hoveredBindingId, setHoveredBindingId] = useState<string | null>(null);
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null);
  const [liveSyncNotice, setLiveSyncNotice] = useState<string | null>(null);
  const [wireLines, setWireLines] = useState<SvgWireLine[]>([]);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [tableOffsets, setTableOffsets] = useState<Record<string, { x: number; y: number }>>({});
  const [hiddenAutoWireIds, setHiddenAutoWireIds] = useState<Set<string>>(() => new Set());
  const [exportingZip, setExportingZip] = useState(false);

  // Interactive wire-drawing & right-click context menus
  const [wireDrawMode, setWireDrawMode] = useState(false);
  const [pendingWire, setPendingWire] = useState<PendingWireSession | null>(null);
  const [wireCursorPos, setWireCursorPos] = useState<{ x: number; y: number } | null>(null);
  const [previewCtxMenu, setPreviewCtxMenu] = useState<PreviewContextMenuState>(null);

  // In-preview DB grid editing states
  const [showAddTableForm, setShowAddTableForm] = useState(false);
  const [newTableName, setNewTableName] = useState('');
  const [newTablePreset, setNewTablePreset] = useState<'blank' | 'login' | 'products'>('login');
  const [addingColTableId, setAddingColTableId] = useState<string | null>(null);
  const [newColName, setNewColName] = useState('');
  const [newColType, setNewColType] = useState<ColumnDataType>('VARCHAR(255)');
  const [editingTableId, setEditingTableId] = useState<string | null>(null);
  const [editingTableNameVal, setEditingTableNameVal] = useState('');
  const [editingColKey, setEditingColKey] = useState<string | null>(null);
  const [editingColNameVal, setEditingColNameVal] = useState('');
  const [editingCellKey, setEditingCellKey] = useState<string | null>(null);
  const [editingCellVal, setEditingCellVal] = useState('');
  const [expandedRowsTables, setExpandedRowsTables] = useState<Record<string, boolean>>({});
  const [liveDraftRowIds, setLiveDraftRowIds] = useState<Record<string, string>>({});

  const splitContainerRef = useRef<HTMLDivElement>(null);
  const leftPaneRef = useRef<HTMLDivElement>(null);
  const rightPaneScrollRef = useRef<HTMLDivElement>(null);
  const ctxMenuRef = useRef<HTMLDivElement>(null);
  const singleIframeRef = useRef<HTMLIFrameElement>(null);
  const stackedIframeRefs = useRef<Map<string, HTMLIFrameElement>>(new Map());
  const pageCardRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const tableCardRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const columnPortRefs = useRef<Map<string, HTMLElement>>(new Map());
  const folderPickerRef = useRef<HTMLInputElement>(null);
  const filePickerRef = useRef<HTMLInputElement>(null);
  const lastFilesSigRef = useRef<string>('');
  const lastLeftManualScrollAtRef = useRef<number>(0);
  const liveDraftRowsRef = useRef<Record<string, string>>({});
  const recentSubmitRef = useRef<{ sig: string; at: number }>({ sig: '', at: 0 });
  const latestProjectRef = useRef<DatabaseProject>(project);
  latestProjectRef.current = project;
  const dragWireOriginPosRef = useRef<{ clientX: number; clientY: number } | null>(null);
  const dragSessionRef = useRef<{
    tableId: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const filesFingerprint = useMemo(
    () => analyzedFiles.map((f) => `${f.path}:${f.size}`).join('|'),
    [analyzedFiles]
  );

  // Switch cleanly to All Pages scroll view whenever a multi-page folder/project loads
  useEffect(() => {
    const sig = `${project.id}::${filesFingerprint}::${pages.length}`;
    if (lastFilesSigRef.current !== sig) {
      lastFilesSigRef.current = sig;
      setAnchorsByPage({});
      setPageHeights({});
      setViewMode(pages.length > 1 ? 'all' : 'single');
      setActivePageId(pages[0]?.id ?? '');
      setActiveScrollPageId(pages[0]?.id ?? '');
    } else if (!pages.some((p) => p.id === activePageId)) {
      setActivePageId(pages[0]?.id ?? '');
    }
  }, [pages, activePageId, project.id, filesFingerprint]);

  // Publish flattened UI anchors upward so Gemini Live knows exact Preview UI elements
  useEffect(() => {
    if (!onAnchorsRegistryChange) return;
    const flat: VoicePreviewAnchorInfo[] = [];
    for (const pg of pages) {
      for (const a of anchorsByPage[pg.id] ?? []) {
        flat.push({
          pageRoute: pg.route,
          anchorId: a.anchorId,
          label: a.label,
          tag: a.tag,
          fieldKey: a.fieldKey,
        });
      }
    }
    onAnchorsRegistryChange(flat);
  }, [anchorsByPage, onAnchorsRegistryChange, pages]);

  // Close context menu on outside click / Escape
  useEffect(() => {
    if (!previewCtxMenu) return;
    const onDown = (e: MouseEvent) => {
      if (ctxMenuRef.current && !ctxMenuRef.current.contains(e.target as Node)) {
        setPreviewCtxMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewCtxMenu(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [previewCtxMenu]);

  const activePage = useMemo(
    () => pages.find((p) => p.id === activePageId) ?? pages[0] ?? null,
    [pages, activePageId]
  );

  const stackedPages = useMemo(() => pages.slice(0, MAX_STACKED_PAGES), [pages]);

  const activeSingleBundleEntry = activePage
    ? activePage.bundleEntryPath || activePage.sourcePath || `${activePage.title}.tsx`
    : '';

  const bundleTargetsSig = useMemo(() => {
    const list = viewMode === 'all' ? stackedPages : activePage ? [activePage] : [];
    return list
      .filter((pg) => pg.kind === 'react')
      .map((pg) => `${pg.bundleEntryPath || pg.sourcePath || pg.title}@${pg.route}`)
      .join('|');
  }, [viewMode, stackedPages, activePage]);

  const latestBundleListRef = useRef<{ pagesToBundle: PreviewPageDef[] }>({ pagesToBundle: [] });
  latestBundleListRef.current.pagesToBundle =
    viewMode === 'all' ? stackedPages : activePage ? [activePage] : [];

  // Compile all needed React entry points once per folder change / refresh
  useEffect(() => {
    const pagesToBundle = latestBundleListRef.current.pagesToBundle;
    const entryMap = new Map<string, PreviewPageDef>();
    for (const pg of pagesToBundle) {
      if (pg.kind !== 'react') continue;
      const entry = pg.bundleEntryPath || pg.sourcePath || `${pg.title}.tsx`;
      if (!entryMap.has(entry)) entryMap.set(entry, pg);
    }

    if (entryMap.size === 0) {
      setIsBundling(false);
      return;
    }

    let cancelled = false;
    setIsBundling(true);

    const bundleFiles = analyzedFiles
      .filter((f) => /\.(tsx?|jsx?|mjs|cjs|css|scss|json|svg|png|jpe?g|webp|gif|avif|ico|bmp)$/i.test(f.path))
      .map((f) => ({
        path: f.path,
        content: f.content,
        imageDataUrl: f.imageDataUrl,
      }));

    checkBackendAvailable()
      .then(async (backendOk) => {
        if (!backendOk) {
          return Array.from(entryMap.keys()).map(
            (entry) =>
              [
                entry,
                {
                  js: null,
                  css: '',
                  error: 'Static preview mode — showing standalone HTML fallback preview.',
                } satisfies CompiledBundleEntry,
              ] as const
          );
        }
        return Promise.all(
          Array.from(entryMap.entries()).map(async ([entry, samplePage]) => {
            try {
              const resp = await safeJsonFetch<{ ok?: boolean; js?: string; css?: string; error?: string }>(
                '/api/preview/bundle',
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    entryPath: entry,
                    initialRoute: samplePage.route,
                    files: bundleFiles,
                    code: samplePage.code,
                    filePath: entry,
                  }),
                }
              );
              if (resp.ok && resp.data?.ok && typeof resp.data.js === 'string') {
                return [
                  entry,
                  {
                    js: resp.data.js,
                    css: typeof resp.data.css === 'string' ? resp.data.css : '',
                    error: null,
                  } satisfies CompiledBundleEntry,
                ] as const;
              }
              return [
                entry,
                {
                  js: null,
                  css: '',
                  error: resp.error || resp.data?.error || 'Could not compile React preview.',
                } satisfies CompiledBundleEntry,
              ] as const;
            } catch {
              return [
                entry,
                {
                  js: null,
                  css: '',
                  error: 'React bundler unavailable — showing fallback preview.',
                } satisfies CompiledBundleEntry,
              ] as const;
            }
          })
        );
      })
      .then((entries) => {
        if (cancelled) return;
        setBundleCache((prev) => {
          let changed = false;
          const next = { ...prev };
          for (const [entry, compiled] of entries) {
            const existing = prev[entry];
            if (
              !existing ||
              existing.js !== compiled.js ||
              existing.css !== compiled.css ||
              existing.error !== compiled.error
            ) {
              next[entry] = compiled;
              changed = true;
            }
          }
          return changed ? next : prev;
        });
        setBundleErrors((prev) => {
          const nextErrs: Record<string, string> = {};
          for (const [entry, compiled] of entries) {
            if (compiled.error) nextErrs[entry] = compiled.error;
          }
          return JSON.stringify(prev) === JSON.stringify(nextErrs) ? prev : nextErrs;
        });
      })
      .finally(() => {
        if (!cancelled) setIsBundling(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bundleTargetsSig, filesFingerprint, refreshNonce]);

  // Keep single-page React Router synced when user clicks route tabs
  useEffect(() => {
    if (viewMode !== 'single' || !activePage || activePage.kind !== 'react') return;
    const compiled = bundleCache[activeSingleBundleEntry];
    if (compiled?.js) {
      singleIframeRef.current?.contentWindow?.postMessage(
        { type: 'jarvis_set_route', pathname: activePage.route },
        '*'
      );
    }
  }, [viewMode, activePage, activeSingleBundleEntry, bundleCache]);

  // Push live DB row updates into iframes via postMessage without reloading srcDoc
  useEffect(() => {
    const serialized = project.tables.map((t) => ({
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
    if (viewMode === 'single') {
      singleIframeRef.current?.contentWindow?.postMessage(
        { type: 'jarvis_db_sync', tables: serialized },
        '*'
      );
    } else {
      for (const pg of stackedPages) {
        stackedIframeRefs.current.get(pg.id)?.contentWindow?.postMessage(
          { type: 'jarvis_db_sync', tables: serialized },
          '*'
        );
      }
    }
  }, [project.tables, viewMode, stackedPages]);

  // Handle Gemini Live external Live Preview Form Test trigger
  useEffect(() => {
    if (!externalLiveTestRequest) return;
    const payload = {
      type: 'jarvis_run_live_test',
      values: externalLiveTestRequest.values,
      submit: externalLiveTestRequest.submit !== false,
    };
    if (viewMode === 'single') {
      singleIframeRef.current?.contentWindow?.postMessage(payload, '*');
    } else {
      const targetRoute = externalLiveTestRequest.pageRoute?.toLowerCase();
      const targetPage =
        (targetRoute ? stackedPages.find((p) => p.route.toLowerCase() === targetRoute) : null) ??
        stackedPages[0];
      if (targetPage) {
        stackedIframeRefs.current.get(targetPage.id)?.contentWindow?.postMessage(payload, '*');
      }
    }
  }, [externalLiveTestRequest, stackedPages, viewMode]);

  // Handle Gemini Live external UI <-> Column Wire Connection trigger
  useEffect(() => {
    if (!externalConnectWireRequest || !onAddPreviewWire) return;
    const targetLow = externalConnectWireRequest.uiTarget.toLowerCase();
    const routeLow = externalConnectWireRequest.pageRoute?.toLowerCase();

    const candidatePages = routeLow
      ? pages.filter((p) => p.route.toLowerCase() === routeLow)
      : pages;
    let matchedPage: PreviewPageDef | undefined;
    let matchedAnchor: PreviewAnchorElement | undefined;

    for (const pg of candidatePages) {
      const anchors = anchorsByPage[pg.id] ?? [];
      const found = anchors.find(
        (a) =>
          a.label.toLowerCase().includes(targetLow) ||
          (a.fieldKey && a.fieldKey.toLowerCase().includes(targetLow)) ||
          (a.inputType && a.inputType.toLowerCase() === targetLow) ||
          normalizeToken(a.label) === normalizeToken(targetLow)
      );
      if (found) {
        matchedPage = pg;
        matchedAnchor = found;
        break;
      }
    }

    const fallbackPage = matchedPage ?? candidatePages[0] ?? pages[0];
    if (!fallbackPage) return;

    const anchorId = matchedAnchor?.anchorId ?? `ai_anchor_${normalizeToken(targetLow) || 'input'}`;
    const anchorLabel = matchedAnchor?.label ?? externalConnectWireRequest.uiTarget;
    const anchorTag = matchedAnchor?.tag ?? (/btn|button|submit|login|sign/i.test(targetLow) ? 'button' : 'input');
    const fieldKey = matchedAnchor?.fieldKey ?? (anchorTag === 'input' ? targetLow.replace(/[^a-z0-9_]+/g, '_') : undefined);

    onAddPreviewWire({
      pageRoute: fallbackPage.route,
      sourcePath: fallbackPage.sourcePath,
      anchorId,
      anchorLabel,
      anchorTag,
      fieldKey,
      tableId: externalConnectWireRequest.tableId,
      columnId: externalConnectWireRequest.columnId,
      color: externalConnectWireRequest.color,
    });
    setLiveSyncNotice(
      `AI Connected "${anchorLabel}" → "${externalConnectWireRequest.tableName}${externalConnectWireRequest.columnName ? '.' + externalConnectWireRequest.columnName : ''}"`
    );
    setTimeout(() => setLiveSyncNotice(null), 3200);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalConnectWireRequest]);

  const shellProjectRef = useRef<DatabaseProject>(project);
  shellProjectRef.current = project;

  const buildPageSrcDoc = useCallback(
    (page: PreviewPageDef, initialRouteOverride?: string): string => {
      const snapProject = shellProjectRef.current;
      if (page.kind === 'react') {
        const entry = page.bundleEntryPath || page.sourcePath || `${page.title}.tsx`;
        const compiled = bundleCache[entry];
        if (compiled?.js) {
          const safeJs = compiled.js.replace(/<\/script>/gi, '<\\/script>');
          const safeCss = compiled.css.replace(/<\/style>/gi, '<\\/style>');
          const routeSeed = initialRouteOverride ?? page.route ?? '/';
          const reactShell = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 12px; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #090d1a; color: #f8fafc; }
    button { cursor: pointer; }
    input, select, textarea { font-family: inherit; }
  </style>
  ${safeCss ? `<style id="jarvis-imported-css">${safeCss}</style>` : ''}
</head>
<body>
  <div id="root"></div>
  <script>
    window.__JARVIS_INITIAL_ROUTE__ = ${JSON.stringify(routeSeed)};
    (function(){
      try {
        ${safeJs}
      } catch (err) {
        var root = document.getElementById('root');
        if (root) {
          root.innerHTML = '<section style="background:#111827;border:1px solid #ef4444;border-radius:14px;padding:16px;color:#fecaca;"><h3 style="margin:0 0 6px;">Runtime Preview Notice</h3><p style="margin:0;font-size:12px;">' + String(err && err.message ? err.message : err) + '</p></section>';
        }
      }
    })();
  </script>
</body>
</html>`;
          return buildInstrumentedHtmlDoc(reactShell, page, snapProject);
        }

        const errMsg = bundleErrors[entry];
        const fallbackHtml = `<section style="background:#111827;border:1px solid #1e293b;border-radius:14px;padding:18px;" data-db-table="${snapProject.tables[0]?.name || ''}" data-db-label="${page.title} TSX Preview">
          <h3 style="margin:0 0 6px;">${page.title} · React Folder Runtime (${page.route})</h3>
          <p style="margin:0 0 12px;font-size:12px;color:#94a3b8;">${isBundling ? 'Bundling React components & styles...' : errMsg || 'Preparing interactive React preview...'}</p>
          <form data-db-table="${snapProject.tables[0]?.name || ''}" data-db-label="Submit ${page.title}">
            <input name="email" type="email" placeholder="Email address..." style="padding:8px 10px;border-radius:8px;border:1px solid #334155;background:#0f172a;color:#f8fafc;margin-right:8px;" />
            <input name="password" type="password" placeholder="Password..." style="padding:8px 10px;border-radius:8px;border:1px solid #334155;background:#0f172a;color:#f8fafc;margin-right:8px;" />
            <button type="submit" style="padding:8px 14px;border-radius:8px;border:none;background:#7c3aed;color:#fff;font-weight:600;cursor:pointer;">Test Live Wire</button>
          </form>
        </section>`;
        return buildInstrumentedHtmlDoc(fallbackHtml, page, snapProject);
      }

      return buildInstrumentedHtmlDoc(page.code, page, snapProject);
    },
    [bundleCache, bundleErrors, isBundling]
  );

  // Cache single-mode initial route seed so switching tabs via React Router doesn't reload iframe
  const initialRouteForSingleRef = useRef<string>('/');
  const lastSingleSeedSigRef = useRef<string>('');
  const singleCompiled = bundleCache[activeSingleBundleEntry];
  if (
    viewMode === 'single' &&
    activePage &&
    singleCompiled?.js &&
    lastSingleSeedSigRef.current !== `${activeSingleBundleEntry}::${singleCompiled.js.length}`
  ) {
    lastSingleSeedSigRef.current = `${activeSingleBundleEntry}::${singleCompiled.js.length}`;
    initialRouteForSingleRef.current = activePage.route || '/';
  }

  const singleIframeSrcDoc = useMemo(() => {
    if (viewMode !== 'single' || !activePage) return '';
    return buildPageSrcDoc(
      activePage,
      activePage.kind === 'react' ? initialRouteForSingleRef.current : undefined
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    viewMode,
    activePage?.id,
    activePage?.kind,
    activeSingleBundleEntry,
    bundleCache,
    bundleErrors,
    isBundling,
    project.id,
    schemaStructureSig,
    filesFingerprint,
    refreshNonce,
  ]);

  const stackedIframeDocs = useMemo(() => {
    if (viewMode !== 'all') return {};
    const out: Record<string, string> = {};
    for (const pg of stackedPages) {
      out[pg.id] = buildPageSrcDoc(pg, pg.route);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    viewMode,
    stackedPages.length,
    bundleCache,
    bundleErrors,
    isBundling,
    project.id,
    schemaStructureSig,
    filesFingerprint,
    refreshNonce,
  ]);

  const focusedScrollPage = useMemo(
    () =>
      (viewMode === 'all'
        ? pages.find((p) => p.id === activeScrollPageId) ?? pages[0]
        : activePage) ?? null,
    [viewMode, pages, activeScrollPageId, activePage]
  );

  useEffect(() => {
    if (Date.now() - lastLeftManualScrollAtRef.current < 450) return;
    const primaryTableId = focusedScrollPage?.linkedTableIds?.[0];
    const leftEl = leftPaneRef.current;
    if (!primaryTableId || !leftEl) return;
    const cardEl = tableCardRefs.current.get(primaryTableId);
    if (!cardEl) return;
    const lRect = leftEl.getBoundingClientRect();
    const cRect = cardEl.getBoundingClientRect();
    if (cRect.top < lRect.top + 8 || cRect.bottom > lRect.bottom - 8) {
      cardEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [focusedScrollPage?.id, focusedScrollPage?.linkedTableIds]);

  const currentBindings = useMemo(() => {
    const usedColors = new Set<string>();
    if (viewMode === 'single') {
      if (!activePage) return [];
      return resolveBindingsForPage(activePage, project, anchorsByPage[activePage.id] ?? [])
        .filter((b) => b.isCustom || !hiddenAutoWireIds.has(b.id))
        .map((b, idx) => ({
          ...b,
          color: assignUniqueWireColor(b.color, usedColors, idx),
        }));
    }
    const allBindings: (PreviewConnectionBinding & { pageId: string; wireKey: string })[] = [];
    for (const pg of stackedPages) {
      const pageAnchors = anchorsByPage[pg.id] ?? [];
      const resolved = resolveBindingsForPage(pg, project, pageAnchors).filter(
        (b) => b.isCustom || !hiddenAutoWireIds.has(`${pg.id}__${b.id}`)
      );
      resolved.forEach((b) => {
        allBindings.push({
          ...b,
          pageId: pg.id,
          wireKey: `${pg.id}__${b.id}`,
          color: assignUniqueWireColor(b.color, usedColors, allBindings.length),
        });
      });
    }
    return allBindings;
  }, [viewMode, activePage, stackedPages, project, anchorsByPage, hiddenAutoWireIds]);

  const selectedWire = useMemo(
    () => (selectedWireId ? wireLines.find((w) => w.id === selectedWireId) ?? null : null),
    [selectedWireId, wireLines]
  );

  // Clear selected wire on Escape (when not drawing a wire)
  useEffect(() => {
    if (!selectedWireId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !pendingWire) {
        setSelectedWireId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedWireId, pendingWire]);

  // Smoothly scroll the selected wire's DB table card into view on left pane
  useEffect(() => {
    if (!selectedWire) return;
    const cardEl = tableCardRefs.current.get(selectedWire.tableId);
    if (cardEl && leftPaneRef.current) {
      cardEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [selectedWire]);

  const activeFocusTableId = draggingTableId ?? hoveredTableId;

  useEffect(() => {
    const sendHighlight = (
      win: Window | null | undefined,
      pageId: string,
      pageBindings: PreviewConnectionBinding[]
    ) => {
      if (!win) return;
      if (selectedWire) {
        if (selectedWire.pageId === pageId) {
          win.postMessage(
            {
              type: 'jarvis_highlight_anchor',
              anchorIds: [selectedWire.anchorId],
              color: selectedWire.color,
              colorMap: { [selectedWire.anchorId]: selectedWire.color },
              scrollIntoView: true,
            },
            '*'
          );
        } else {
          win.postMessage({ type: 'jarvis_highlight_anchor', anchorIds: [] }, '*');
        }
        return;
      }
      if (hoveredBindingId) {
        const targetBinding = pageBindings.find(
          (b) => b.id === hoveredBindingId || `${pageId}__${b.id}` === hoveredBindingId
        );
        win.postMessage(
          {
            type: 'jarvis_highlight_anchor',
            anchorIds: targetBinding ? [targetBinding.anchorId] : [],
            color: targetBinding?.color,
            colorMap: targetBinding ? { [targetBinding.anchorId]: targetBinding.color } : undefined,
          },
          '*'
        );
        return;
      }
      if (activeFocusTableId) {
        const matchingBindings = pageBindings.filter((b) => b.tableId === activeFocusTableId);
        const colorMap: Record<string, string> = {};
        matchingBindings.forEach((b) => {
          colorMap[b.anchorId] = b.color;
        });
        win.postMessage(
          {
            type: 'jarvis_highlight_anchor',
            anchorIds: matchingBindings.map((b) => b.anchorId),
            color: matchingBindings[0]?.color,
            colorMap,
            scrollIntoView: viewMode === 'single' && Boolean(draggingTableId),
          },
          '*'
        );
      } else {
        win.postMessage({ type: 'jarvis_highlight_anchor', anchorIds: [] }, '*');
      }
    };

    if (viewMode === 'single') {
      if (activePage) {
        sendHighlight(singleIframeRef.current?.contentWindow, activePage.id, currentBindings);
      }
    } else {
      for (const pg of stackedPages) {
        const pgWin = stackedIframeRefs.current.get(pg.id)?.contentWindow;
        const pgBindings = currentBindings.filter(
          (b) => b.route.toLowerCase() === pg.route.toLowerCase()
        );
        sendHighlight(pgWin, pg.id, pgBindings);
      }
    }
  }, [
    viewMode,
    activePage,
    selectedWire,
    activeFocusTableId,
    hoveredBindingId,
    draggingTableId,
    currentBindings,
    stackedPages,
  ]);

  const computeWireCoordinates = useCallback(() => {
    const container = splitContainerRef.current;
    if (!container) {
      setWireLines([]);
      return;
    }
    const cRect = container.getBoundingClientRect();
    const nextLines: SvgWireLine[] = [];

    const getSourcePoint = (tableId: string, columnId?: string): { x1: number; y1: number } | null => {
      const cardEl = tableCardRefs.current.get(tableId);
      if (!cardEl) return null;
      const tRect = cardEl.getBoundingClientRect();
      if (tRect.bottom < cRect.top || tRect.top > cRect.bottom) return null;

      if (columnId) {
        const colEl = columnPortRefs.current.get(`${tableId}::${columnId}`);
        if (colEl) {
          const pRect = colEl.getBoundingClientRect();
          if (pRect.bottom >= cRect.top && pRect.top <= cRect.bottom) {
            return {
              x1: Math.max(0, pRect.right - cRect.left),
              y1: Math.min(Math.max(14, pRect.top + pRect.height / 2 - cRect.top), cRect.height - 14),
            };
          }
        }
      }

      return {
        x1: Math.max(0, tRect.right - cRect.left),
        y1: Math.min(Math.max(16, tRect.top + tRect.height / 2 - cRect.top), cRect.height - 16),
      };
    };

    if (viewMode === 'single') {
      const iframe = singleIframeRef.current;
      if (!iframe || !activePage) {
        setWireLines([]);
        return;
      }
      const pageAnchors = anchorsByPage[activePage.id] ?? [];
      const pageBindings = resolveBindingsForPage(activePage, project, pageAnchors).filter(
        (b) => b.isCustom || !hiddenAutoWireIds.has(b.id)
      );
      if (pageBindings.length === 0) {
        setWireLines([]);
        return;
      }
      const iRect = iframe.getBoundingClientRect();
      const anchorMap = new Map(pageAnchors.map((a) => [a.anchorId, a]));

      pageBindings.forEach((b, idx) => {
        const srcPt = getSourcePoint(b.tableId, b.columnId);
        if (!srcPt) return;

        const anchor = anchorMap.get(b.anchorId);
        const x2 = anchor
          ? iRect.left - cRect.left + Math.max(8, Math.min(anchor.rect.left + 2, iRect.width - 14))
          : iRect.left - cRect.left + 16;

        const rawY2 = anchor
          ? iRect.top - cRect.top + anchor.rect.top + anchor.rect.height / 2
          : iRect.top - cRect.top + Math.min(iRect.height - 30, 80 + idx * 54);

        const y2 = Math.min(
          Math.max(iRect.top - cRect.top + 20, rawY2),
          iRect.bottom - cRect.top - 16
        );

        nextLines.push({
          id: b.id,
          wireId: b.wireId,
          pageId: activePage.id,
          tableId: b.tableId,
          tableName: b.tableName,
          columnId: b.columnId,
          columnName: b.columnName,
          anchorId: b.anchorId,
          anchorLabel: b.anchorLabel,
          color: b.color,
          isCustom: b.isCustom,
          x1: srcPt.x1,
          y1: srcPt.y1,
          x2,
          y2,
        });
      });

      setWireLines(nextLines);
      return;
    }

    const rightScrollEl = rightPaneScrollRef.current;
    if (!rightScrollEl) {
      setWireLines([]);
      return;
    }
    const usedGlobalColors = new Set<string>();
    const rRect = rightScrollEl.getBoundingClientRect();
    const rCenterY = rRect.top + rRect.height / 2;
    let closestPageId = stackedPages[0]?.id ?? '';
    let closestDist = Infinity;

    for (const pg of stackedPages) {
      const cardContainer = pageCardRefs.current.get(pg.id);
      const iframe = stackedIframeRefs.current.get(pg.id);
      if (!cardContainer || !iframe) continue;

      const cardRect = cardContainer.getBoundingClientRect();
      const iRect = iframe.getBoundingClientRect();

      const pageCenterY = cardRect.top + cardRect.height / 2;
      const dist = Math.abs(pageCenterY - rCenterY);
      if (cardRect.bottom > rRect.top + 20 && cardRect.top < rRect.bottom - 20 && dist < closestDist) {
        closestDist = dist;
        closestPageId = pg.id;
      }

      if (cardRect.bottom < rRect.top + 10 || cardRect.top > rRect.bottom - 10) {
        continue;
      }

      const pageAnchors = anchorsByPage[pg.id] ?? [];
      const pageBindings = resolveBindingsForPage(pg, project, pageAnchors).filter(
        (b) => b.isCustom || !hiddenAutoWireIds.has(`${pg.id}__${b.id}`)
      );
      const anchorMap = new Map(pageAnchors.map((a) => [a.anchorId, a]));
      const countPerTable = new Map<string, number>();

      pageBindings.forEach((b) => {
        const wireKey = `${pg.id}__${b.id}`;
        const isTableFocused =
          b.isCustom ||
          selectedWireId === wireKey ||
          activeFocusTableId === b.tableId ||
          hoveredBindingId === wireKey ||
          hoveredBindingId === b.id;
        const usedForTable = countPerTable.get(b.tableId) ?? 0;
        if (!isTableFocused && usedForTable >= 6) return;

        const srcPt = getSourcePoint(b.tableId, b.columnId);
        if (!srcPt) return;

        const anchor = anchorMap.get(b.anchorId);
        const absY2 = anchor
          ? iRect.top + anchor.rect.top + anchor.rect.height / 2
          : cardRect.top + Math.min(84, cardRect.height / 2);

        if (absY2 < rRect.top + 12 || absY2 > rRect.bottom - 12) {
          return;
        }

        if (!b.isCustom) {
          countPerTable.set(b.tableId, usedForTable + 1);
        }

        const x2 = anchor
          ? iRect.left - cRect.left + Math.max(8, Math.min(anchor.rect.left + 2, iRect.width - 14))
          : cardRect.left - cRect.left + 16;
        const y2 = absY2 - cRect.top;

        nextLines.push({
          id: wireKey,
          wireId: b.wireId,
          pageId: pg.id,
          tableId: b.tableId,
          tableName: b.tableName,
          columnId: b.columnId,
          columnName: b.columnName,
          anchorId: b.anchorId,
          anchorLabel: `${pg.route}: ${b.anchorLabel}`,
          color: assignUniqueWireColor(b.color, usedGlobalColors, nextLines.length),
          isCustom: b.isCustom,
          x1: srcPt.x1,
          y1: srcPt.y1,
          x2,
          y2,
        });
      });
    }

    if (closestPageId) {
      setActiveScrollPageId((prev) => (prev === closestPageId ? prev : closestPageId));
    }
    setWireLines(nextLines);
  }, [
    viewMode,
    activePage,
    stackedPages,
    anchorsByPage,
    project,
    activeFocusTableId,
    hoveredBindingId,
    selectedWireId,
    hiddenAutoWireIds,
  ]);

  useLayoutEffect(() => {
    const raf = requestAnimationFrame(() => computeWireCoordinates());
    return () => cancelAnimationFrame(raf);
  }, [computeWireCoordinates, project.tables, project.previewWires, activePageId, tableOffsets, pageHeights]);

  useEffect(() => {
    let raf = 0;
    const scheduleWireRecalc = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        computeWireCoordinates();
      });
    };
    const onLeftScroll = () => {
      lastLeftManualScrollAtRef.current = Date.now();
      scheduleWireRecalc();
    };
    window.addEventListener('resize', scheduleWireRecalc);
    const leftEl = leftPaneRef.current;
    const rightScrollEl = rightPaneScrollRef.current;
    leftEl?.addEventListener('scroll', onLeftScroll, { passive: true });
    rightScrollEl?.addEventListener('scroll', scheduleWireRecalc, { passive: true });

    const observer =
      typeof ResizeObserver !== 'undefined' && splitContainerRef.current
        ? new ResizeObserver(() => scheduleWireRecalc())
        : null;
    if (observer && splitContainerRef.current) {
      observer.observe(splitContainerRef.current);
    }

    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('resize', scheduleWireRecalc);
      leftEl?.removeEventListener('scroll', onLeftScroll);
      rightScrollEl?.removeEventListener('scroll', scheduleWireRecalc);
      observer?.disconnect();
    };
  }, [computeWireCoordinates, viewMode]);

  // Helper to complete connection cleanly
  const completeWireBetweenColumnAndAnchor = useCallback(
    (
      tbl: { id: string; name: string; accentColor?: string },
      colId: string | undefined,
      colName: string | undefined,
      pg: PreviewPageDef,
      anchor: PreviewAnchorElement
    ) => {
      const usedColors = new Set(
        (project.previewWires ?? []).map((w) => (w.color ?? '').toLowerCase()).filter(Boolean)
      );
      const uniqueColor = assignUniqueWireColor(
        undefined,
        usedColors,
        (project.previewWires ?? []).length
      );
      onAddPreviewWire?.({
        pageRoute: pg.route,
        sourcePath: pg.sourcePath,
        anchorId: anchor.anchorId,
        anchorLabel: anchor.label,
        anchorTag: anchor.tag,
        fieldKey: anchor.fieldKey,
        tableId: tbl.id,
        columnId: colId,
        color: uniqueColor,
      });
      setPendingWire(null);
      setWireCursorPos(null);
      setWireDrawMode(false);
      setLiveSyncNotice(
        `Connected "${anchor.label}" ↔ "${tbl.name}${colName ? '.' + colName : ''}" (strict single-column sync)`
      );
      setTimeout(() => setLiveSyncNotice(null), 3200);
    },
    [onAddPreviewWire, project.previewWires]
  );

  // Track cursor while connecting + complete Drag-to-Connect drops cleanly
  useEffect(() => {
    if (!pendingWire) {
      setWireCursorPos(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPendingWire(null);
        setWireCursorPos(null);
        dragWireOriginPosRef.current = null;
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      const container = splitContainerRef.current;
      if (!container) return;
      const r = container.getBoundingClientRect();
      setWireCursorPos({
        x: Math.max(0, Math.min(r.width, e.clientX - r.left)),
        y: Math.max(0, Math.min(r.height, e.clientY - r.top)),
      });
    };
    const onPointerUp = (e: PointerEvent) => {
      if (!pendingWire.isPointerDrag) return;
      const startOrigin = dragWireOriginPosRef.current;
      dragWireOriginPosRef.current = null;
      const movedDist = startOrigin
        ? Math.hypot(e.clientX - startOrigin.clientX, e.clientY - startOrigin.clientY)
        : 0;
      if (movedDist < 14) {
        // Treat as normal click-to-connect start
        setPendingWire((cur) => (cur ? { ...cur, isPointerDrag: false } : null));
        return;
      }

      if (pendingWire.origin === 'column') {
        // Hit-test across right preview iframe(s) & anchors
        const framesToCheck: { page: PreviewPageDef; iframe: HTMLIFrameElement }[] = [];
        if (viewMode === 'single' && activePage && singleIframeRef.current) {
          framesToCheck.push({ page: activePage, iframe: singleIframeRef.current });
        } else {
          for (const pg of stackedPages) {
            const ifr = stackedIframeRefs.current.get(pg.id);
            if (ifr) framesToCheck.push({ page: pg, iframe: ifr });
          }
        }
        for (const { page: pg, iframe } of framesToCheck) {
          const iRect = iframe.getBoundingClientRect();
          if (
            e.clientX >= iRect.left - 8 &&
            e.clientX <= iRect.right + 8 &&
            e.clientY >= iRect.top - 8 &&
            e.clientY <= iRect.bottom + 8
          ) {
            const relX = e.clientX - iRect.left;
            const relY = e.clientY - iRect.top;
            const anchors = anchorsByPage[pg.id] ?? [];
            let hitAnchor = anchors.find(
              (a) =>
                relX >= a.rect.left - 12 &&
                relX <= a.rect.left + a.rect.width + 12 &&
                relY >= a.rect.top - 12 &&
                relY <= a.rect.top + a.rect.height + 12
            );
            if (!hitAnchor && anchors.length > 0) {
              // Find closest vertical anchor inside that iframe
              let bestDist = Infinity;
              for (const a of anchors) {
                const cy = a.rect.top + a.rect.height / 2;
                const d = Math.abs(cy - relY);
                if (d < bestDist && d < 60) {
                  bestDist = d;
                  hitAnchor = a;
                }
              }
            }
            if (hitAnchor) {
              completeWireBetweenColumnAndAnchor(
                { id: pendingWire.tableId, name: pendingWire.tableName },
                pendingWire.columnId,
                pendingWire.columnName,
                pg,
                hitAnchor
              );
              return;
            }
          }
        }
      } else if (pendingWire.origin === 'anchor') {
        const els = document.elementsFromPoint(e.clientX, e.clientY);
        const colTarget = els.find((el) => el instanceof HTMLElement && el.dataset.wireDropColumn === 'true') as
          | HTMLElement
          | undefined;
        if (colTarget?.dataset.tableId) {
          const tbl = project.tables.find((t) => t.id === colTarget.dataset.tableId);
          const col = tbl?.columns.find((c) => c.id === colTarget.dataset.columnId);
          if (tbl) {
            const srcPg = pages.find((p) => p.id === pendingWire.pageId);
            if (srcPg) {
              completeWireBetweenColumnAndAnchor(tbl, col?.id, col?.name, srcPg, {
                anchorId: pendingWire.anchorId,
                label: pendingWire.anchorLabel,
                tag: pendingWire.anchorTag,
                route: pendingWire.route,
                fieldKey: pendingWire.fieldKey,
                rect: { top: 0, left: 0, width: 0, height: 0 },
              });
              return;
            }
          }
        }
      }
      setPendingWire(null);
      setWireCursorPos(null);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [
    pendingWire,
    viewMode,
    activePage,
    stackedPages,
    anchorsByPage,
    project.tables,
    pages,
    completeWireBetweenColumnAndAnchor,
  ]);

  // Drag-to-move Database Table Cards while keeping SVG wires live-connected
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const sess = dragSessionRef.current;
      if (!sess) return;
      const nextX = Math.max(0, Math.min(120, Math.round(sess.origX + (e.clientX - sess.startX))));
      const nextY = Math.max(-140, Math.min(260, Math.round(sess.origY + (e.clientY - sess.startY))));
      setTableOffsets((prev) => ({
        ...prev,
        [sess.tableId]: { x: nextX, y: nextY },
      }));
    };
    const onPointerUp = () => {
      if (dragSessionRef.current) {
        dragSessionRef.current = null;
        setDraggingTableId(null);
      }
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  // Route live typing & form/button submits from iframes directly to bound tables & columns
  // Strict single-column rule: any UI element custom-wired to a Table.Column writes STRICTLY into that connected column!
  const routeIncomingUiValues = useCallback(
    (params: {
      pageId: string;
      route: string;
      tableHint: string;
      triggerAnchorId?: string;
      rawValues: Record<string, string>;
      fieldMeta?: LivePreviewFieldMetaItem[];
      mode: 'draft' | 'commit';
    }) => {
      const proj = latestProjectRef.current;
      if (proj.tables.length === 0) return;

      const sourcePage = pages.find((p) => p.id === params.pageId) ?? activePage;
      const routeLow = (params.route || sourcePage?.route || '/').toLowerCase();
      const customWires = (proj.previewWires ?? []).filter(
        (w) =>
          w.pageRoute.toLowerCase() === routeLow ||
          (sourcePage?.sourcePath && w.sourcePath && w.sourcePath === sourcePage.sourcePath)
      );

      if (params.mode === 'commit') {
        const sig = `${params.pageId}::${JSON.stringify(params.rawValues)}`;
        const now = Date.now();
        if (sig === recentSubmitRef.current.sig && now - recentSubmitRef.current.at < 450) {
          return;
        }
        recentSubmitRef.current = { sig, at: now };
      }

      const tablePayloads = new Map<
        string,
        { rawValues: Record<string, string>; columnOverrides: Record<string, string>; strictWiredOnly: boolean }
      >();

      const getBucket = (tableId: string, strictWiredOnly = false) => {
        let bucket = tablePayloads.get(tableId);
        if (!bucket) {
          bucket = { rawValues: {}, columnOverrides: {}, strictWiredOnly };
          tablePayloads.set(tableId, bucket);
        }
        if (strictWiredOnly) bucket.strictWiredOnly = true;
        return bucket;
      };

      const claimedKeys = new Set<string>();
      const metaList = Array.isArray(params.fieldMeta) ? params.fieldMeta : [];

      // 1. Apply exact custom wires from UI inputs -> specific Table + Column (strict isolation)
      for (const item of metaList) {
        const matchingWires = customWires.filter(
          (w) =>
            w.anchorId === item.anchorId ||
            (w.fieldKey &&
              item.key &&
              normalizeToken(w.fieldKey) === normalizeToken(item.key))
        );
        if (matchingWires.length === 0) continue;
        claimedKeys.add(item.key);
        for (const wire of matchingWires) {
          const tbl = proj.tables.find((t) => t.id === wire.tableId);
          if (!tbl) continue;
          const bucket = getBucket(tbl.id, Boolean(wire.columnId));
          if (wire.columnId) {
            bucket.columnOverrides[wire.columnId] = item.value;
          } else {
            bucket.rawValues[item.key] = item.value;
          }
        }
      }

      // 2. Check if the clicked submit/action button itself has a custom wire to a Table (+ Column)
      const buttonWire = params.triggerAnchorId
        ? customWires.find((w) => w.anchorId === params.triggerAnchorId)
        : undefined;

      if (buttonWire && buttonWire.columnId) {
        const tbl = proj.tables.find((t) => t.id === buttonWire.tableId);
        if (tbl) {
          const bucket = getBucket(tbl.id, true);
          const firstNonEmpty = Object.values(params.rawValues).find((v) => String(v).trim().length > 0);
          if (!(buttonWire.columnId in bucket.columnOverrides)) {
            bucket.columnOverrides[buttonWire.columnId] = firstNonEmpty ?? 'Triggered';
          }
        }
      }

      // 3. Only route remaining unclaimed values if there are unclaimed keys and no strict column wire already handled the form
      const remainingEntries = Object.entries(params.rawValues).filter(([k]) => !claimedKeys.has(k));
      const hasAnyCustomColumnWire = customWires.some((w) => Boolean(w.columnId));
      if (remainingEntries.length > 0 && (!hasAnyCustomColumnWire || tablePayloads.size === 0)) {
        const remainingMap = Object.fromEntries(remainingEntries);
        const inputKeysNorm = Object.keys(remainingMap).map(normalizeToken).filter(Boolean);

        const bestColumnMatchTable =
          inputKeysNorm.length > 0
            ? proj.tables.find((t) =>
                t.columns.some((c) => {
                  const ck = normalizeToken(c.name);
                  return inputKeysNorm.some((ik) => ck === ik || (ik.length >= 4 && ck.includes(ik)));
                })
              )
            : undefined;

        const fallbackTable =
          (buttonWire ? proj.tables.find((t) => t.id === buttonWire.tableId) : undefined) ??
          proj.tables.find(
            (t) => params.tableHint && t.name.toLowerCase() === params.tableHint.toLowerCase()
          ) ??
          bestColumnMatchTable ??
          proj.tables.find((t) => sourcePage?.linkedTableIds.includes(t.id)) ??
          proj.tables[0];

        if (fallbackTable) {
          const existingBucket = tablePayloads.get(fallbackTable.id);
          if (!existingBucket?.strictWiredOnly) {
            const bucket = getBucket(fallbackTable.id, false);
            for (const [k, v] of remainingEntries) {
              bucket.rawValues[k] = v;
            }
          }
        }
      }

      const touchedNames: string[] = [];
      for (const [targetTableId, bucket] of tablePayloads.entries()) {
        const tbl = proj.tables.find((t) => t.id === targetTableId);
        if (!tbl) continue;
        const draftKey = `${params.pageId}::${targetTableId}`;
        const existingDraftId = liveDraftRowsRef.current[draftKey];

        if (onSyncLiveRow) {
          const rowId = onSyncLiveRow(targetTableId, bucket.rawValues, {
            mode: params.mode,
            existingRowId: existingDraftId,
            columnOverrides: bucket.columnOverrides,
            autoCreateMissingColumns: !bucket.strictWiredOnly,
            strictWiredOnly: bucket.strictWiredOnly,
          });
          if (params.mode === 'draft' && rowId) {
            liveDraftRowsRef.current[draftKey] = rowId;
            setLiveDraftRowIds((prev) =>
              prev[draftKey] === rowId ? prev : { ...prev, [draftKey]: rowId }
            );
          } else if (params.mode === 'commit') {
            delete liveDraftRowsRef.current[draftKey];
            setLiveDraftRowIds((prev) => {
              if (!(draftKey in prev)) return prev;
              const copy = { ...prev };
              delete copy[draftKey];
              return copy;
            });
          }
        } else if (params.mode === 'commit') {
          onInsertLiveRow(targetTableId, bucket.rawValues);
        }
        touchedNames.push(tbl.name);
      }

      if (touchedNames.length > 0) {
        setLiveSyncNotice(
          params.mode === 'draft'
            ? `Live typing synced → "${touchedNames.join(', ')}"`
            : `Saved & pulsed → "${touchedNames.join(', ')}"`
        );
        setTimeout(() => setLiveSyncNotice(null), 3200);
      }
    },
    [pages, activePage, onSyncLiveRow, onInsertLiveRow]
  );

  // Listen for instrumentation, live inputs, right-click contextmenu, height & navigation messages from preview iframe(s)
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const data = e.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'jarvis_preview_anchors' && Array.isArray(data.anchors)) {
        const msgPageId =
          typeof data.pageId === 'string' && data.pageId
            ? data.pageId
            : activePage?.id || '';
        if (!msgPageId) return;
        setAnchorsByPage((prev) => ({
          ...prev,
          [msgPageId]: data.anchors as PreviewAnchorElement[],
        }));
      } else if (data.type === 'jarvis_preview_height' && typeof data.height === 'number') {
        const msgPageId = typeof data.pageId === 'string' ? data.pageId : '';
        if (!msgPageId) return;
        const clamped = Math.max(190, Math.min(520, Math.round(data.height) + 12));
        setPageHeights((prev) => (prev[msgPageId] === clamped ? prev : { ...prev, [msgPageId]: clamped }));
      } else if (data.type === 'jarvis_react_route_changed' && typeof data.pathname === 'string') {
        const nextPath = data.pathname.toLowerCase();
        const target = pages.find((p) => p.route.toLowerCase() === nextPath);
        if (target && target.id !== activePageId && viewMode === 'single') {
          setActivePageId(target.id);
        }
      } else if (data.type === 'jarvis_preview_navigate' && typeof data.href === 'string') {
        const cleanHref = data.href.replace(/^\.?\//, '').toLowerCase();
        const target = pages.find(
          (p) =>
            p.route.toLowerCase() === `/${cleanHref}` ||
            p.route.toLowerCase() === cleanHref ||
            (p.sourcePath && p.sourcePath.toLowerCase().endsWith(cleanHref))
        );
        if (target) {
          if (viewMode === 'all') {
            pageCardRefs.current.get(target.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            setActiveScrollPageId(target.id);
          } else {
            setActivePageId(target.id);
          }
        }
      } else if (data.type === 'jarvis_preview_contextmenu' && data.anchor) {
        const msgPageId = typeof data.pageId === 'string' ? data.pageId : activePage?.id ?? '';
        const targetPg = pages.find((p) => p.id === msgPageId) ?? activePage;
        if (!targetPg) return;
        const targetIframe =
          viewMode === 'single'
            ? singleIframeRef.current
            : stackedIframeRefs.current.get(targetPg.id);
        const iRect = targetIframe?.getBoundingClientRect();
        const vx = iRect ? iRect.left + Number(data.clientX ?? 20) : 640;
        const vy = iRect ? iRect.top + Number(data.clientY ?? 20) : 260;
        setPreviewCtxMenu({
          kind: 'anchor',
          x: vx,
          y: vy,
          page: targetPg,
          anchor: data.anchor as PreviewAnchorElement,
        });
      } else if (data.type === 'jarvis_preview_live_input') {
        const msgPageId = typeof data.pageId === 'string' ? data.pageId : activePage?.id ?? '';
        const route = typeof data.route === 'string' ? data.route : activePage?.route ?? '/';
        const tableHint = typeof data.tableHint === 'string' ? data.tableHint : '';
        const rawValues =
          data.values && typeof data.values === 'object'
            ? (data.values as Record<string, string>)
            : {};
        const fieldMeta = Array.isArray(data.fieldMeta)
          ? (data.fieldMeta as LivePreviewFieldMetaItem[])
          : [];
        routeIncomingUiValues({
          pageId: msgPageId,
          route,
          tableHint,
          rawValues,
          fieldMeta,
          mode: 'draft',
        });
      } else if (data.type === 'jarvis_preview_submit') {
        const msgPageId = typeof data.pageId === 'string' ? data.pageId : activePage?.id ?? '';
        const route = typeof data.route === 'string' ? data.route : activePage?.route ?? '/';
        const tableHint = typeof data.tableHint === 'string' ? data.tableHint : '';
        const triggerAnchorId =
          typeof data.triggerAnchorId === 'string' ? data.triggerAnchorId : undefined;
        const rawValues =
          data.values && typeof data.values === 'object'
            ? (data.values as Record<string, string>)
            : {};
        const fieldMeta = Array.isArray(data.fieldMeta)
          ? (data.fieldMeta as LivePreviewFieldMetaItem[])
          : [];
        routeIncomingUiValues({
          pageId: msgPageId,
          route,
          tableHint,
          triggerAnchorId,
          rawValues,
          fieldMeta,
          mode: 'commit',
        });
      } else if (data.type === 'jarvis_preview_action') {
        const hint = typeof data.tableHint === 'string' ? data.tableHint : '';
        const targetTable =
          project.tables.find((t) => hint && t.name.toLowerCase() === hint.toLowerCase()) ??
          project.tables[0];
        const label = typeof data.label === 'string' ? data.label : 'Button click';
        if (targetTable) {
          setHoveredTableId(targetTable.id);
          setLiveSyncNotice(`UI Action "${label}" -> connected to "${targetTable.name}"`);
          setTimeout(() => {
            setHoveredTableId(null);
            setLiveSyncNotice(null);
          }, 2200);
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [activePage, activePageId, viewMode, pages, project.tables, routeIncomingUiValues]);

  const handleSelectAnchorForWire = useCallback(
    (
      page: PreviewPageDef,
      anchor: PreviewAnchorElement,
      clickClientX: number,
      clickClientY: number,
      isPointerDrag = false
    ) => {
      const container = splitContainerRef.current;
      const cRect = container?.getBoundingClientRect();
      const relX = cRect ? clickClientX - cRect.left : 600;
      const relY = cRect ? clickClientY - cRect.top : 200;

      if (pendingWire && pendingWire.origin === 'column') {
        completeWireBetweenColumnAndAnchor(
          { id: pendingWire.tableId, name: pendingWire.tableName },
          pendingWire.columnId,
          pendingWire.columnName,
          page,
          anchor
        );
        return;
      }

      dragWireOriginPosRef.current = isPointerDrag ? { clientX: clickClientX, clientY: clickClientY } : null;
      setPendingWire({
        origin: 'anchor',
        pageId: page.id,
        route: page.route,
        sourcePath: page.sourcePath,
        anchorId: anchor.anchorId,
        anchorLabel: anchor.label,
        anchorTag: anchor.tag,
        fieldKey: anchor.fieldKey,
        startX: relX,
        startY: relY,
        isPointerDrag,
      });
      setWireCursorPos({ x: relX, y: relY });
    },
    [pendingWire, completeWireBetweenColumnAndAnchor]
  );

  const handleSelectColumnForWire = useCallback(
    (
      tbl: TableSchema,
      col: ColumnSchema | undefined,
      clickClientX: number,
      clickClientY: number,
      isPointerDrag = false
    ) => {
      const container = splitContainerRef.current;
      const cRect = container?.getBoundingClientRect();
      const relX = cRect ? clickClientX - cRect.left : 220;
      const relY = cRect ? clickClientY - cRect.top : 200;

      if (pendingWire && pendingWire.origin === 'anchor') {
        const srcPage = pages.find((p) => p.id === pendingWire.pageId) ?? {
          id: pendingWire.pageId,
          route: pendingWire.route,
          sourcePath: pendingWire.sourcePath,
          title: pendingWire.route,
          kind: 'html' as const,
          code: '',
          linkedTableIds: [tbl.id],
        };
        completeWireBetweenColumnAndAnchor(tbl, col?.id, col?.name, srcPage, {
          anchorId: pendingWire.anchorId,
          label: pendingWire.anchorLabel,
          tag: pendingWire.anchorTag,
          route: pendingWire.route,
          fieldKey: pendingWire.fieldKey,
          rect: { top: 0, left: 0, width: 0, height: 0 },
        });
        return;
      }

      dragWireOriginPosRef.current = isPointerDrag ? { clientX: clickClientX, clientY: clickClientY } : null;
      setPendingWire({
        origin: 'column',
        tableId: tbl.id,
        tableName: tbl.name,
        columnId: col?.id,
        columnName: col?.name,
        startX: relX,
        startY: relY,
        isPointerDrag,
      });
      setWireCursorPos({ x: relX, y: relY });
    },
    [pendingWire, pages, completeWireBetweenColumnAndAnchor]
  );

  const renderAnchorWireOverlay = (pg: PreviewPageDef, anchors: PreviewAnchorElement[]) => {
    const showHotspots = wireDrawMode || pendingWire !== null;
    if (!showHotspots || anchors.length === 0) return null;
    const isInteractiveTarget = !pendingWire || pendingWire.origin === 'column';

    return (
      <div
        data-testid={`preview-wire-overlay-${pg.route}`}
        className={`absolute inset-0 z-20 ${
          isInteractiveTarget ? 'pointer-events-auto bg-slate-950/20' : 'pointer-events-none'
        }`}
      >
        {anchors.map((anchor) => {
          const isStartedHere =
            pendingWire?.origin === 'anchor' &&
            pendingWire.anchorId === anchor.anchorId &&
            pendingWire.pageId === pg.id;
          const isBoundCustom = (project.previewWires ?? []).some(
            (w) => w.anchorId === anchor.anchorId && w.pageRoute.toLowerCase() === pg.route.toLowerCase()
          );
          return (
            <button
              key={anchor.anchorId}
              type="button"
              data-testid={`preview-ui-anchor-${anchor.anchorId}`}
              onPointerDown={(e) => {
                if (e.button !== 0 || pendingWire?.origin === 'column') return;
                e.stopPropagation();
                handleSelectAnchorForWire(pg, anchor, e.clientX, e.clientY, true);
              }}
              onClick={(e) => {
                e.stopPropagation();
                handleSelectAnchorForWire(pg, anchor, e.clientX, e.clientY, false);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setPreviewCtxMenu({
                  kind: 'anchor',
                  x: e.clientX,
                  y: e.clientY,
                  page: pg,
                  anchor,
                });
              }}
              style={{
                top: `${Math.max(2, anchor.rect.top)}px`,
                left: `${Math.max(2, anchor.rect.left)}px`,
                width: `${Math.max(28, anchor.rect.width)}px`,
                height: `${Math.max(24, anchor.rect.height)}px`,
              }}
              title={`Click, drag, or right-click "${anchor.label}" to wire directly to a Table / Column`}
              className={`absolute rounded-lg border-2 transition-all flex items-center justify-end pr-1 group ${
                isStartedHere
                  ? 'border-cyan-400 bg-cyan-400/20 ring-2 ring-cyan-400/50'
                  : isBoundCustom
                    ? 'border-emerald-400/90 bg-emerald-500/10 hover:bg-emerald-500/20'
                    : 'border-violet-400/80 border-dashed bg-violet-500/10 hover:bg-cyan-500/20 hover:border-cyan-400'
              }`}
            >
              <span className="px-1.5 py-0.5 rounded bg-slate-950/90 border border-cyan-400/70 text-[9.5px] font-mono text-cyan-200 whitespace-nowrap shadow-md pointer-events-none flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-cyan-400 inline-block" />
                {isStartedHere
                  ? 'Source'
                  : `${anchor.tag === 'input' ? 'Input' : anchor.tag === 'button' ? 'Btn' : 'UI'}: ${anchor.label.slice(0, 14)}`}
              </span>
            </button>
          );
        })}
      </div>
    );
  };

  const handleCreateTableSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onAddNamedTable?.(newTableName, newTablePreset);
    setNewTableName('');
    setShowAddTableForm(false);
  };

  const handleCreateColumnSubmit = (tableId: string, e: React.FormEvent) => {
    e.preventDefault();
    if (!newColName.trim()) return;
    onAddNamedColumn?.(tableId, newColName, newColType);
    setNewColName('');
    setAddingColTableId(null);
  };

  const handleTriggerFixAndSecure = () => {
    if (!onFixAndSecure) return;
    const report = onFixAndSecure();
    setLiveSyncNotice(report.summary);
    setTimeout(() => setLiveSyncNotice(null), 4200);
  };

  const handleTriggerExportZip = async () => {
    if (!onExportProjectZip || exportingZip) return;
    setExportingZip(true);
    try {
      await onExportProjectZip();
      setLiveSyncNotice('Downloaded full-stack connected project (.zip) with DB wires & SQL schema.');
      setTimeout(() => setLiveSyncNotice(null), 3500);
    } finally {
      setExportingZip(false);
    }
  };

  const hasMovedCards = Object.values(tableOffsets).some((o) => o.x !== 0 || o.y !== 0);
  const focusedTable = project.tables.find((t) => t.id === activeFocusTableId) ?? null;
  const focusedBindings = activeFocusTableId
    ? currentBindings.filter((b) => b.tableId === activeFocusTableId)
    : [];
  const activeDraftSet = new Set(Object.values(liveDraftRowIds));

  // Context menu target resolution
  const ctxTable =
    previewCtxMenu?.kind === 'table' || previewCtxMenu?.kind === 'column'
      ? project.tables.find((t) => t.id === previewCtxMenu.tableId)
      : undefined;
  const ctxColumn =
    previewCtxMenu?.kind === 'column'
      ? ctxTable?.columns.find((c) => c.id === previewCtxMenu.columnId)
      : undefined;

  return (
    <div
      data-testid="live-preview-split-view"
      className="flex-1 flex flex-col min-h-0 overflow-hidden bg-slate-50 dark:bg-[#070912]"
    >
      {/* Top Preview Control Bar */}
      <div className="px-3 sm:px-4 py-2 border-b border-slate-200 dark:border-[#1E223D] bg-white/95 dark:bg-[#0B0D18] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-violet-600 to-cyan-500 text-white inline-flex items-center justify-center shadow-sm shrink-0">
            <Eye className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
              Live Split Preview · Database Grid (Left) ↔ Project UI (Right)
            </h2>
            <p className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
              Right-click tables/columns/wires or drag ports to connect • Submit UI inputs for glowing live DB sync
            </p>
          </div>
        </div>

        {/* Route Switcher, Draw Wire, Import, Fix & Secure, Export Zip */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <div
            role="tablist"
            aria-label="Preview application routes"
            className="flex items-center gap-1 p-0.5 rounded-xl border border-slate-200 dark:border-[#242A4A] bg-slate-100 dark:bg-[#101324] overflow-x-auto max-w-[360px]"
          >
            {pages.length > 1 && (
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'all'}
                data-testid="preview-route-all"
                onClick={() => setViewMode('all')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-all inline-flex items-center gap-1 ${
                  viewMode === 'all'
                    ? 'bg-gradient-to-r from-[#0891B2] to-[#7C3AED] text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Layers className="w-3 h-3 shrink-0" />
                <span>All Pages ({stackedPages.length})</span>
              </button>
            )}
            {pages.map((p) => {
              const isSelectedTab = viewMode === 'single' && activePage?.id === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelectedTab}
                  data-testid={`preview-route-${p.route}`}
                  onClick={() => {
                    setViewMode('single');
                    setActivePageId(p.id);
                    setActiveScrollPageId(p.id);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap transition-all inline-flex items-center gap-1 ${
                    isSelectedTab
                      ? 'bg-gradient-to-r from-[#7C3AED] to-[#8B5CF6] text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Globe className="w-3 h-3 shrink-0" />
                  <span>{p.isEntryApp ? `${p.route} (${p.title.replace(/\s*\(App\)/, '')})` : p.route}</span>
                </button>
              );
            })}
          </div>

          <input
            ref={filePickerRef}
            type="file"
            multiple
            accept=".html,.htm,.tsx,.jsx,.css,.js,.ts"
            className="hidden"
            onChange={(e) => {
              const files = e.target.files;
              if (files && files.length > 1) {
                setTableOffsets({});
                onImportFiles(files);
              } else if (files && files[0]) {
                onImportSingleFile(files[0]);
              }
              e.target.value = '';
            }}
          />
          <input
            ref={folderPickerRef}
            data-testid="preview-folder-input"
            type="file"
            multiple
            webkitdirectory=""
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                setTableOffsets({});
                onImportFiles(e.target.files);
              }
              e.target.value = '';
            }}
          />

          <button
            type="button"
            data-testid="preview-draw-wire-btn"
            onClick={() => {
              setWireDrawMode((prev) => !prev);
              setPendingWire(null);
              setWireCursorPos(null);
            }}
            className={`h-7 px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-all ${
              wireDrawMode || pendingWire
                ? 'border-cyan-400 bg-cyan-500/20 text-cyan-700 dark:text-cyan-200 ring-1 ring-cyan-400/50'
                : 'border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300 hover:bg-violet-500/20'
            }`}
          >
            <Cable className="w-3 h-3" />
            <span>{wireDrawMode || pendingWire ? 'Wiring Active' : 'Draw Wire'}</span>
          </button>

          <button
            type="button"
            data-testid="preview-import-file-btn"
            onClick={() => filePickerRef.current?.click()}
            className="h-7 px-2 rounded-lg border border-slate-300 dark:border-[#252B48] bg-white dark:bg-[#111528] text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-sky-400 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Upload className="w-3 h-3 text-sky-500" />
            <span className="hidden sm:inline">Import File</span>
          </button>
          <button
            type="button"
            data-testid="preview-import-folder-btn"
            onClick={() => folderPickerRef.current?.click()}
            className="h-7 px-2 rounded-lg border border-emerald-500/50 bg-emerald-500/10 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <FolderInput className="w-3 h-3 text-emerald-500" />
            <span>Import Folder</span>
          </button>

          {onFixAndSecure && (
            <button
              type="button"
              data-testid="preview-fix-secure-btn"
              onClick={handleTriggerFixAndSecure}
              title="Fix schema/wire errors, run security hacker pentest probes, and auto-harden"
              className="h-7 px-2.5 rounded-lg border border-rose-500/50 bg-rose-500/12 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-3 h-3 text-rose-400" />
              <span>Fix & Secure</span>
            </button>
          )}

          {onExportProjectZip && (
            <button
              type="button"
              data-testid="preview-export-zip-btn"
              disabled={exportingZip}
              onClick={() => void handleTriggerExportZip()}
              title="Export connected UI + Express API + Schema SQL + db-connections.json as .zip"
              className="h-7 px-2.5 rounded-lg bg-gradient-to-r from-cyan-600 to-violet-600 hover:brightness-110 text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Archive className="w-3 h-3" />
              <span>{exportingZip ? 'Zipping...' : 'Export .zip'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenLiveLinkModal}
            className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Link2 className="w-3 h-3" />
            <span>Live Link</span>
          </button>
          <button
            type="button"
            aria-label="Refresh live preview"
            onClick={() => setRefreshNonce((n) => n + 1)}
            className="h-7 w-7 rounded-lg border border-slate-300 dark:border-[#252B48] bg-white dark:bg-[#111528] text-slate-600 dark:text-slate-300 hover:border-violet-400 inline-flex items-center justify-center shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Imported Folder Components Strip + Delete File Actions */}
      {(detectedComponents.length > 0 || analyzedFiles.length > 0 || focusedTable) && (
        <div
          data-testid="preview-components-strip"
          className="px-3 sm:px-4 py-1.5 border-b border-slate-200 dark:border-[#1E223D] bg-slate-100/80 dark:bg-[#090C18] flex items-center justify-between gap-3 text-[11px] shrink-0 overflow-x-auto"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200 shrink-0">
              <ComponentIcon className="w-3.5 h-3.5 text-cyan-500" />
              <span>Imported Files & UI ({detectedComponents.length || analyzedFiles.length}):</span>
            </span>
            <div className="flex items-center gap-1 overflow-x-auto">
              {detectedComponents.map((comp) => {
                const isSelected = focusedScrollPage?.sourcePath === comp.path;
                return (
                  <div
                    key={comp.path}
                    className={`inline-flex items-center rounded-md border font-mono text-[10.5px] whitespace-nowrap transition-all ${
                      isSelected
                        ? 'border-cyan-500/70 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111528] text-slate-600 dark:text-slate-300 hover:border-cyan-400'
                    }`}
                  >
                    <button
                      type="button"
                      data-testid={`preview-component-chip-${comp.name}`}
                      onClick={() => {
                        const target = pages.find((p) => p.sourcePath === comp.path);
                        if (!target) return;
                        if (viewMode === 'all' && pageCardRefs.current.has(target.id)) {
                          pageCardRefs.current.get(target.id)?.scrollIntoView({
                            behavior: 'smooth',
                            block: 'start',
                          });
                          setActiveScrollPageId(target.id);
                        } else {
                          setViewMode('single');
                          setActivePageId(target.id);
                        }
                      }}
                      className="px-2 py-0.5 text-left"
                      title={comp.path}
                    >
                      {comp.name}
                    </button>
                    {onDeleteImportedFile && (
                      <button
                        type="button"
                        data-testid={`preview-delete-chip-${comp.name}`}
                        aria-label={`Delete imported file ${comp.path}`}
                        title={`Delete ${comp.path}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteImportedFile(comp.path);
                        }}
                        className="pr-1.5 pl-0.5 py-0.5 text-slate-400 hover:text-rose-400"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>
                );
              })}

              {onClearImportedFiles && analyzedFiles.length > 0 && (
                <button
                  type="button"
                  data-testid="preview-clear-imported-btn"
                  onClick={onClearImportedFiles}
                  className="px-2 py-0.5 rounded-md border border-rose-500/40 bg-rose-500/10 text-[10px] font-medium text-rose-600 dark:text-rose-300 hover:bg-rose-500/20 whitespace-nowrap"
                >
                  Clear Files
                </button>
              )}
            </div>
          </div>

          {focusedTable && (
            <div
              data-testid="live-connection-tracker-pill"
              className="px-2.5 py-0.5 rounded-full border border-cyan-500/50 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 font-mono text-[10.5px] whitespace-nowrap shrink-0"
            >
              {focusedTable.name} →{' '}
              {focusedBindings.length > 0
                ? focusedBindings.map((b) => b.anchorLabel).slice(0, 2).join(', ')
                : 'Ready to bind'}
            </div>
          )}
        </div>
      )}

      {/* Wire Drawing Guidance Banner */}
      {(wireDrawMode || pendingWire) && (
        <div
          data-testid="preview-wire-banner"
          className="px-4 py-1.5 bg-cyan-500/15 border-b border-cyan-500/40 text-cyan-800 dark:text-cyan-200 text-xs font-medium flex items-center justify-between gap-2 shrink-0"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Cable className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
            <span className="truncate">
              {pendingWire?.origin === 'anchor'
                ? `Connecting "${pendingWire.anchorLabel}" — click or drop onto any Column on the left to bind strictly to that column.`
                : pendingWire?.origin === 'column'
                  ? `Add Connection from "${pendingWire.tableName}${pendingWire.columnName ? '.' + pendingWire.columnName : ''}" — click or right-click ("Connect This") any Button or Input on the right!`
                  : 'Wire Mode Active: Drag between a Column port and UI Input/Button, or click any element on either side.'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setPendingWire(null);
              setWireCursorPos(null);
              setWireDrawMode(false);
            }}
            className="px-2 py-0.5 rounded border border-cyan-400/50 hover:bg-cyan-500/20 text-[11px] font-semibold shrink-0"
          >
            Done
          </button>
        </div>
      )}

      {selectedWire && (
        <div
          data-testid="selected-wire-banner"
          className="px-4 py-1.5 border-b text-xs font-medium flex items-center justify-between gap-2 shrink-0 transition-all"
          style={{
            backgroundColor: `${selectedWire.color}20`,
            borderColor: `${selectedWire.color}80`,
            color: selectedWire.color,
            boxShadow: `inset 0 0 24px ${selectedWire.color}25`,
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 animate-pulse"
              style={{
                backgroundColor: selectedWire.color,
                boxShadow: `0 0 10px ${selectedWire.color}`,
              }}
            />
            <span className="truncate font-mono font-semibold text-white">
              {selectedWire.tableName}
              {selectedWire.columnName ? `.${selectedWire.columnName}` : ''} ↔ {selectedWire.anchorLabel}
            </span>
          </div>
          <button
            type="button"
            data-testid="selected-wire-clear-btn"
            onClick={() => setSelectedWireId(null)}
            className="px-2 py-0.5 rounded border text-[11px] font-semibold text-white/90 hover:text-white shrink-0"
            style={{ borderColor: `${selectedWire.color}90`, backgroundColor: `${selectedWire.color}30` }}
          >
            Clear Glow
          </button>
        </div>
      )}

      {liveSyncNotice && (
        <div
          role="status"
          data-testid="live-preview-sync-banner"
          className="px-4 py-1.5 bg-emerald-500/15 border-b border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-medium flex items-center gap-2 shrink-0"
        >
          <Activity className="w-3.5 h-3.5 animate-pulse shrink-0" />
          <span>{liveSyncNotice}</span>
        </div>
      )}

      {/* Split Workspace + Interactive SVG Wire Layer */}
      <div
        ref={splitContainerRef}
        className="relative flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 lg:grid-rows-[minmax(0,1fr)] gap-0 overflow-hidden"
      >
        {/* Dynamic Connecting Wires SVG Layer */}
        <svg
          data-testid="live-preview-wires-svg"
          aria-hidden="true"
          className="hidden lg:block pointer-events-none absolute inset-0 w-full h-full z-30"
        >
          <defs>
            <filter id="jarvisWireGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          {wireLines.map((line, wireIdx) => {
            const isSelected = selectedWireId === line.id;
            const hasSelection = Boolean(selectedWireId);
            const isHighlighted =
              isSelected ||
              hoveredBindingId === line.id ||
              (!hasSelection &&
                (line.isCustom ||
                  activeFocusTableId === line.tableId ||
                  (viewMode === 'all' && activeScrollPageId === line.pageId)));
            const dx = Math.max(60, Math.abs(line.x2 - line.x1) * 0.45);
            const pathD = `M ${line.x1} ${line.y1} C ${line.x1 + dx} ${line.y1}, ${line.x2 - dx} ${line.y2}, ${line.x2} ${line.y2}`;
            const midX = (line.x1 + line.x2) / 2;
            const midY = (line.y1 + line.y2) / 2;
            const yBadgeOffset = wireIdx % 2 === 0 ? -15 : 15;
            const targetLabel = line.columnName
              ? `${line.tableName}.${line.columnName}`
              : line.tableName;
            const toggleSelect = (e: React.MouseEvent) => {
              e.stopPropagation();
              setSelectedWireId((prev) => (prev === line.id ? null : line.id));
            };
            return (
              <g
                key={line.id}
                style={{
                  opacity: hasSelection && !isSelected ? 0.22 : 1,
                  transition: 'opacity 180ms ease',
                  filter: isSelected ? `drop-shadow(0 0 8px ${line.color})` : undefined,
                }}
              >
                {/* Wide invisible hit target for easy click-to-glow & right-click Disconnect */}
                <path
                  d={pathD}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={18}
                  data-testid={`preview-wire-hit-${line.id}`}
                  data-wire-color={line.color}
                  data-wire-selected={isSelected ? 'true' : 'false'}
                  className="pointer-events-auto cursor-pointer"
                  onClick={toggleSelect}
                  onMouseEnter={() => setHoveredBindingId(line.id)}
                  onMouseLeave={() => setHoveredBindingId(null)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setPreviewCtxMenu({ kind: 'wire', x: e.clientX, y: e.clientY, line });
                  }}
                />
                <path
                  d={pathD}
                  fill="none"
                  stroke={line.color}
                  strokeOpacity={isSelected ? 0.92 : isHighlighted ? 0.58 : 0.34}
                  strokeWidth={isSelected ? 10 : isHighlighted ? 6 : 4}
                  filter="url(#jarvisWireGlow)"
                />
                <path
                  d={pathD}
                  fill="none"
                  stroke={isSelected ? '#ffffff' : line.color}
                  strokeOpacity={isSelected ? 0.9 : 1}
                  strokeWidth={isSelected ? 3 : line.isCustom ? 2.8 : isHighlighted ? 2.4 : 2}
                  className="jarvis-edge-flow"
                />
                <circle
                  cx={line.x1}
                  cy={line.y1}
                  r={isSelected ? 7.5 : isHighlighted ? 5.5 : 4.2}
                  fill={line.color}
                  stroke={isSelected ? '#ffffff' : 'none'}
                  strokeWidth={isSelected ? 2 : 0}
                />
                <circle
                  cx={line.x2}
                  cy={line.y2}
                  r={isSelected ? 7.5 : isHighlighted ? 5.5 : 4.2}
                  fill={line.color}
                  stroke={isSelected ? '#ffffff' : 'none'}
                  strokeWidth={isSelected ? 2 : 0}
                />
                {(isSelected || line.isCustom || activeFocusTableId === line.tableId || hoveredBindingId === line.id) && (
                  <g
                    transform={`translate(${midX}, ${midY + yBadgeOffset})`}
                    className="pointer-events-auto cursor-pointer"
                    onClick={toggleSelect}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setPreviewCtxMenu({ kind: 'wire', x: e.clientX, y: e.clientY, line });
                    }}
                  >
                    <rect
                      x={-102}
                      y={-12}
                      width={204}
                      height={22}
                      rx={6}
                      fill={isSelected ? line.color : '#0f172a'}
                      fillOpacity={isSelected ? 0.92 : 0.95}
                      stroke={isSelected ? '#ffffff' : line.color}
                      strokeWidth={isSelected ? 1.8 : 1.4}
                    />
                    <text
                      x={0}
                      y={3}
                      textAnchor="middle"
                      fill={isSelected ? '#020617' : '#f8fafc'}
                      fontWeight={isSelected ? '700' : '600'}
                      fontSize={10}
                      fontFamily="monospace"
                    >
                      {`${targetLabel} ↔ ${line.anchorLabel.slice(0, 16)}`}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* Live Rubber-Band Wire Preview While Drawing / Dragging */}
          {pendingWire && wireCursorPos && (
            <g>
              <path
                d={`M ${pendingWire.startX} ${pendingWire.startY} C ${(pendingWire.startX + wireCursorPos.x) / 2} ${pendingWire.startY}, ${(pendingWire.startX + wireCursorPos.x) / 2} ${wireCursorPos.y}, ${wireCursorPos.x} ${wireCursorPos.y}`}
                fill="none"
                stroke="#22d3ee"
                strokeWidth={3}
                strokeDasharray="6 4"
                filter="url(#jarvisWireGlow)"
              />
              <circle cx={pendingWire.startX} cy={pendingWire.startY} r={6} fill="#22d3ee" />
              <circle cx={wireCursorPos.x} cy={wireCursorPos.y} r={5} fill="#8b5cf6" />
            </g>
          )}
        </svg>

        {/* Left Pane: Database Designer Grid-Style Tables */}
        <div
          ref={leftPaneRef}
          data-testid="live-preview-db-pane"
          className="lg:col-span-5 h-full overflow-y-auto overflow-x-hidden p-4 space-y-3 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-[#1E223D] bg-slate-100/70 dark:bg-[#090C18] relative z-10"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100 min-w-0">
              <Database className="w-4 h-4 text-violet-500 shrink-0" />
              <span className="truncate">Database Tables Grid ({project.tables.length})</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {onAddNamedTable && (
                <button
                  type="button"
                  data-testid="preview-add-table-btn"
                  onClick={() => setShowAddTableForm((v) => !v)}
                  className="px-2 py-1 rounded-lg bg-gradient-to-r from-violet-600 to-indigo-600 hover:brightness-110 text-white text-[10.5px] font-semibold inline-flex items-center gap-1 shadow-sm"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Table</span>
                </button>
              )}
              {hasMovedCards && (
                <button
                  type="button"
                  data-testid="preview-reset-db-layout-btn"
                  onClick={() => setTableOffsets({})}
                  className="px-2 py-0.5 rounded-md border border-slate-300 dark:border-slate-700 text-[10px] font-medium text-slate-600 dark:text-slate-300 hover:border-cyan-400 inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>Reset</span>
                </button>
              )}
              <span className="text-[10.5px] font-mono text-emerald-600 dark:text-emerald-400 hidden sm:inline">
                {wireLines.length} Wire{wireLines.length === 1 ? '' : 's'}
              </span>
            </div>
          </div>

          {/* Inline Create Table / Box Form */}
          {showAddTableForm && (
            <form
              data-testid="preview-add-table-form"
              onSubmit={handleCreateTableSubmit}
              className="p-3 rounded-xl border border-violet-500/40 bg-white dark:bg-[#11152A] shadow-md space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-800 dark:text-white">
                  Create New Table / Box in Preview
                </span>
                <button
                  type="button"
                  onClick={() => setShowAddTableForm(false)}
                  className="p-0.5 text-slate-400 hover:text-slate-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  data-testid="preview-new-table-name-input"
                  type="text"
                  value={newTableName}
                  onChange={(e) => setNewTableName(e.target.value)}
                  placeholder="Table name (e.g. Logins, Users)"
                  autoFocus
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090C18] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-cyan-400"
                />
                <button
                  type="submit"
                  data-testid="preview-create-table-submit"
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shrink-0"
                >
                  Create
                </button>
              </div>
              <div className="flex items-center gap-1.5 text-[10px]">
                <span className="text-slate-500">Template:</span>
                {(['login', 'blank', 'products'] as const).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => setNewTablePreset(kind)}
                    className={`px-2 py-0.5 rounded border font-medium ${
                      newTablePreset === kind
                        ? 'border-cyan-500 bg-cyan-500/15 text-cyan-600 dark:text-cyan-300'
                        : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {kind === 'login' ? 'Login (Email + Password)' : kind === 'products' ? 'Products' : 'Blank Box'}
                  </button>
                ))}
              </div>
            </form>
          )}

          {project.tables.map((tbl) => {
            const tableBindings = currentBindings.filter((b) => b.tableId === tbl.id);
            const customTableWires = tableBindings.filter((b) => b.isCustom);
            const isLinkedToFocused = Boolean(focusedScrollPage?.linkedTableIds.includes(tbl.id));
            const isActive = activeFocusTableId === tbl.id;
            const offset = tableOffsets[tbl.id] ?? { x: 0, y: 0 };
            const isExpandedRows = Boolean(expandedRowsTables[tbl.id]);
            const visibleRows = isExpandedRows ? tbl.rows : tbl.rows.slice(-5);
            const isAnchorWireWaiting = pendingWire?.origin === 'anchor';

            return (
              <div
                key={tbl.id}
                ref={(el) => {
                  if (el) tableCardRefs.current.set(tbl.id, el);
                  else tableCardRefs.current.delete(tbl.id);
                }}
                data-testid={`preview-db-table-${tbl.name}`}
                onMouseEnter={() => setHoveredTableId(tbl.id)}
                onMouseLeave={() => {
                  if (draggingTableId !== tbl.id) setHoveredTableId(null);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onSelectTable(tbl.id);
                  setPreviewCtxMenu({ kind: 'table', x: e.clientX, y: e.clientY, tableId: tbl.id });
                }}
                onClick={(e) => {
                  if (pendingWire?.origin === 'anchor') {
                    e.stopPropagation();
                    handleSelectColumnForWire(tbl, tbl.columns[0], e.clientX, e.clientY);
                    return;
                  }
                  setSelectedWireId(null);
                  setHoveredTableId(tbl.id);
                  onSelectTable(tbl.id);
                }}
                data-wire-glow-color={selectedWire?.tableId === tbl.id ? selectedWire.color : undefined}
                style={{
                  borderColor:
                    selectedWire?.tableId === tbl.id
                      ? selectedWire.color
                      : isActive || isLinkedToFocused
                        ? tbl.accentColor
                        : tbl.borderColor,
                  boxShadow:
                    selectedWire?.tableId === tbl.id
                      ? `0 0 0 2px ${selectedWire.color}, 0 0 28px ${selectedWire.color}88`
                      : undefined,
                  transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
                }}
                className={`rounded-2xl border-2 bg-white dark:bg-[#0D1120] shadow-md transition-all overflow-hidden relative ${
                  isAnchorWireWaiting
                    ? 'ring-2 ring-cyan-400/70 hover:ring-emerald-400'
                    : selectedWire?.tableId === tbl.id
                      ? 'z-30'
                      : isActive
                        ? 'shadow-xl ring-2 ring-cyan-400/50 z-30'
                        : isLinkedToFocused
                          ? 'ring-1 ring-violet-500/40'
                          : ''
                }`}
              >
                {/* Database Designer Style Table Title Bar */}
                <div
                  className="px-3 py-2 flex items-center justify-between gap-1.5 border-b border-slate-200 dark:border-slate-800"
                  style={{ backgroundColor: `${tbl.accentColor}22` }}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <button
                      type="button"
                      data-testid={`preview-drag-table-${tbl.name}`}
                      aria-label={`Drag ${tbl.name} card to inspect connections`}
                      title="Drag card or right-click to edit table"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setDraggingTableId(tbl.id);
                        setHoveredTableId(tbl.id);
                        dragSessionRef.current = {
                          tableId: tbl.id,
                          startX: e.clientX,
                          startY: e.clientY,
                          origX: offset.x,
                          origY: offset.y,
                        };
                      }}
                      className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400 hover:text-cyan-400 cursor-grab active:cursor-grabbing shrink-0"
                    >
                      <GripVertical className="w-3.5 h-3.5" />
                    </button>
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: tbl.accentColor }}
                    />
                    {editingTableId === tbl.id ? (
                      <input
                        type="text"
                        value={editingTableNameVal}
                        autoFocus
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setEditingTableNameVal(e.target.value)}
                        onBlur={() => {
                          if (editingTableNameVal.trim() && editingTableNameVal.trim() !== tbl.name) {
                            onUpdateTable?.(tbl.id, { name: editingTableNameVal.trim() });
                          }
                          setEditingTableId(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            if (editingTableNameVal.trim() && editingTableNameVal.trim() !== tbl.name) {
                              onUpdateTable?.(tbl.id, { name: editingTableNameVal.trim() });
                            }
                            setEditingTableId(null);
                          } else if (e.key === 'Escape') {
                            setEditingTableId(null);
                          }
                        }}
                        className="px-1.5 py-0.5 rounded border border-cyan-400 bg-slate-900 text-xs font-bold text-white w-28"
                      />
                    ) : (
                      <span
                        onDoubleClick={(e) => {
                          if (!onUpdateTable) return;
                          e.stopPropagation();
                          setEditingTableId(tbl.id);
                          setEditingTableNameVal(tbl.name);
                        }}
                        title="Double-click or right-click to edit table"
                        className="text-xs font-bold text-slate-900 dark:text-white truncate"
                      >
                        {tbl.name}
                      </span>
                    )}
                    {onUpdateTable && editingTableId !== tbl.id && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingTableId(tbl.id);
                          setEditingTableNameVal(tbl.name);
                        }}
                        title="Rename table"
                        className="p-0.5 text-slate-400 hover:text-cyan-400 shrink-0"
                      >
                        <Pencil className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                      {tbl.columns.length}c · {tbl.rows.length}r
                    </span>
                    {onAddNamedColumn && (
                      <button
                        type="button"
                        data-testid={`preview-add-col-${tbl.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setAddingColTableId((cur) => (cur === tbl.id ? null : tbl.id));
                          setNewColName('');
                        }}
                        title={`Add column to ${tbl.name}`}
                        className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 text-[10px] font-semibold hover:bg-cyan-500/25 inline-flex items-center gap-0.5"
                      >
                        <Plus className="w-2.5 h-2.5" />
                        Col
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid={`preview-add-row-${tbl.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (onAddRow) onAddRow(tbl.id);
                        else onInsertLiveRow(tbl.id, {});
                      }}
                      title={`Insert row into ${tbl.name}`}
                      className="px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-600 dark:text-violet-300 text-[10px] font-semibold hover:bg-violet-500/25 inline-flex items-center gap-0.5"
                    >
                      <Plus className="w-2.5 h-2.5" />
                      Row
                    </button>
                    {onDeleteTable && project.tables.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteTable(tbl.id);
                        }}
                        title={`Delete ${tbl.name}`}
                        className="p-0.5 rounded text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Inline Add Column Bar */}
                {addingColTableId === tbl.id && (
                  <form
                    data-testid={`preview-add-col-form-${tbl.name}`}
                    onSubmit={(e) => handleCreateColumnSubmit(tbl.id, e)}
                    onClick={(e) => e.stopPropagation()}
                    className="p-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F1E] flex items-center gap-1.5"
                  >
                    <input
                      data-testid="preview-col-name-input"
                      type="text"
                      value={newColName}
                      onChange={(e) => setNewColName(e.target.value)}
                      placeholder="Column name (e.g. email)"
                      autoFocus
                      className="flex-1 min-w-0 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#090C18] text-[11px] text-slate-900 dark:text-white focus:outline-none focus:border-cyan-400"
                    />
                    <select
                      value={newColType}
                      onChange={(e) => setNewColType(e.target.value as ColumnDataType)}
                      className="px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#090C18] text-[10.5px] font-mono text-slate-700 dark:text-slate-200"
                    >
                      {COLUMN_DATA_TYPES.map((dt) => (
                        <option key={dt} value={dt}>
                          {dt}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      data-testid="preview-col-submit-btn"
                      className="px-2 py-1 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-[10.5px] font-semibold shrink-0"
                    >
                      Add
                    </button>
                  </form>
                )}

                {/* Custom User-Drawn Wires Strip */}
                {customTableWires.length > 0 && (
                  <div className="px-2.5 py-1.5 bg-emerald-500/5 border-b border-slate-200 dark:border-slate-800/80 flex items-center flex-wrap gap-1">
                    {customTableWires.map((cw) => (
                      <span
                        key={cw.id}
                        className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-[9.5px] font-mono text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1"
                      >
                        <span>
                          {cw.anchorLabel.slice(0, 14)} → .{cw.columnName ?? 'row'}
                        </span>
                        {cw.wireId && onDeletePreviewWire && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeletePreviewWire(cw.wireId!);
                            }}
                            title="Disconnect wire"
                            className="hover:text-rose-400"
                          >
                            <X className="w-2.5 h-2.5" />
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                )}

                {/* Database Designer Style Spreadsheet Table Grid */}
                <div className="overflow-x-auto bg-white dark:bg-[#090C18]">
                  <table className="w-full border-collapse text-[10.5px] font-mono">
                    <thead>
                      <tr className="bg-slate-100/90 dark:bg-[#11162B] border-b border-slate-200 dark:border-slate-800">
                        {tbl.columns.map((col) => {
                          const colFullKey = `${tbl.id}::${col.id}`;
                          const colWire = wireLines.find(
                            (w) => w.tableId === tbl.id && w.columnId === col.id
                          );
                          const isColSelectedByWire =
                            selectedWire?.tableId === tbl.id && selectedWire?.columnId === col.id;
                          const isColBound =
                            customTableWires.some((w) => w.columnId === col.id) || Boolean(colWire);
                          const colAccent = isColSelectedByWire
                            ? selectedWire!.color
                            : colWire?.color;
                          const isColPending =
                            pendingWire?.origin === 'column' && pendingWire.columnId === col.id;
                          return (
                            <th
                              key={col.id}
                              data-wire-drop-column="true"
                              data-table-id={tbl.id}
                              data-column-id={col.id}
                              data-testid={`preview-col-row-${tbl.name}-${col.name}`}
                              data-wire-glow-color={isColSelectedByWire ? selectedWire!.color : undefined}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setPreviewCtxMenu({
                                  kind: 'column',
                                  x: e.clientX,
                                  y: e.clientY,
                                  tableId: tbl.id,
                                  columnId: col.id,
                                });
                              }}
                              onClick={(e) => {
                                if (pendingWire?.origin === 'anchor') {
                                  e.stopPropagation();
                                  handleSelectColumnForWire(tbl, col, e.clientX, e.clientY);
                                  return;
                                }
                                if (colWire) {
                                  e.stopPropagation();
                                  setSelectedWireId((prev) =>
                                    prev === colWire.id ? null : colWire.id
                                  );
                                }
                              }}
                              style={
                                isColSelectedByWire && selectedWire
                                  ? {
                                      backgroundColor: `${selectedWire.color}2E`,
                                      boxShadow: `inset 0 0 0 2px ${selectedWire.color}, 0 0 18px ${selectedWire.color}77`,
                                    }
                                  : colAccent
                                    ? {
                                        backgroundColor: `${colAccent}14`,
                                        borderBottom: `2px solid ${colAccent}`,
                                      }
                                    : undefined
                              }
                              className={`px-2 py-1.5 text-left border-r last:border-r-0 border-slate-200 dark:border-slate-800/80 align-top transition-all ${
                                isColPending
                                  ? 'bg-cyan-500/20 text-cyan-200'
                                  : isAnchorWireWaiting
                                    ? 'bg-cyan-500/10 hover:bg-emerald-500/20 cursor-crosshair'
                                    : ''
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 min-w-[78px]">
                                <div className="flex items-center gap-1 min-w-0">
                                  {col.isPrimaryKey && (
                                    <KeyRound className="w-2.5 h-2.5 text-amber-400 shrink-0" />
                                  )}
                                  {col.isForeignKey && (
                                    <Link2 className="w-2.5 h-2.5 text-sky-400 shrink-0" />
                                  )}
                                  {editingColKey === colFullKey ? (
                                    <input
                                      type="text"
                                      value={editingColNameVal}
                                      autoFocus
                                      onClick={(e) => e.stopPropagation()}
                                      onChange={(e) => setEditingColNameVal(e.target.value)}
                                      onBlur={() => {
                                        if (
                                          editingColNameVal.trim() &&
                                          editingColNameVal.trim() !== col.name
                                        ) {
                                          onUpdateColumn?.(tbl.id, col.id, {
                                            name: editingColNameVal.trim(),
                                          });
                                        }
                                        setEditingColKey(null);
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          if (
                                            editingColNameVal.trim() &&
                                            editingColNameVal.trim() !== col.name
                                          ) {
                                            onUpdateColumn?.(tbl.id, col.id, {
                                              name: editingColNameVal.trim(),
                                            });
                                          }
                                          setEditingColKey(null);
                                        } else if (e.key === 'Escape') {
                                          setEditingColKey(null);
                                        }
                                      }}
                                      className="px-1 py-0.5 rounded border border-cyan-400 bg-slate-900 text-[10px] text-white w-20"
                                    />
                                  ) : (
                                      <span
                                        onDoubleClick={(e) => {
                                          if (!onUpdateColumn) return;
                                          e.stopPropagation();
                                          setEditingColKey(colFullKey);
                                          setEditingColNameVal(col.name);
                                        }}
                                        title={`${col.name} (${col.dataType}) — right-click for Add Connection`}
                                        style={
                                          colAccent
                                            ? {
                                                color: colAccent,
                                                textShadow: isColSelectedByWire
                                                  ? `0 0 10px ${colAccent}`
                                                  : undefined,
                                              }
                                            : undefined
                                        }
                                        className={`font-bold truncate ${
                                          colAccent ? '' : 'text-slate-800 dark:text-slate-100'
                                        }`}
                                      >
                                        {col.name}
                                      </span>
                                    )}
                                  </div>

                                  {/* Draggable & Clickable Column Wire Port */}
                                  <button
                                    type="button"
                                    ref={(el) => {
                                      if (el) columnPortRefs.current.set(colFullKey, el);
                                      else columnPortRefs.current.delete(colFullKey);
                                    }}
                                    data-wire-drop-column="true"
                                    data-table-id={tbl.id}
                                    data-column-id={col.id}
                                    data-testid={`preview-col-wire-port-${tbl.name}-${col.name}`}
                                    onPointerDown={(e) => {
                                      if (e.button !== 0 || pendingWire?.origin === 'anchor') return;
                                      e.stopPropagation();
                                      handleSelectColumnForWire(tbl, col, e.clientX, e.clientY, true);
                                    }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleSelectColumnForWire(tbl, col, e.clientX, e.clientY, false);
                                    }}
                                    title={`Drag or click to connect ${tbl.name}.${col.name} to a UI element`}
                                    style={
                                      colAccent
                                        ? {
                                            backgroundColor: isColSelectedByWire
                                              ? colAccent
                                              : `${colAccent}33`,
                                            borderColor: isColSelectedByWire ? '#ffffff' : colAccent,
                                            color: isColSelectedByWire ? '#020617' : colAccent,
                                            boxShadow: isColSelectedByWire
                                              ? `0 0 14px ${colAccent}`
                                              : undefined,
                                          }
                                        : undefined
                                    }
                                    className={`w-4 h-4 rounded-full border inline-flex items-center justify-center shrink-0 transition-all cursor-grab active:cursor-grabbing ${
                                      isColPending
                                        ? 'bg-cyan-400 border-white text-slate-950 scale-110'
                                        : isAnchorWireWaiting
                                          ? 'bg-emerald-500 border-white text-white animate-pulse'
                                          : colAccent
                                            ? ''
                                            : isColBound
                                              ? 'bg-emerald-500/30 border-emerald-400 text-emerald-400'
                                              : 'bg-slate-800 border-slate-600 text-cyan-300 hover:border-cyan-400 hover:bg-cyan-500/20'
                                    }`}
                                  >
                                    <Link2 className="w-2.5 h-2.5" />
                                  </button>
                                </div>
                              <div className="text-[8.5px] text-slate-400 font-normal mt-0.5 truncate">
                                {col.dataType}
                              </div>
                            </th>
                          );
                        })}
                        <th className="w-12 px-1.5 py-1.5 text-center text-[9px] text-slate-400">
                          ACT
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleRows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={tbl.columns.length + 1}
                            className="px-3 py-3 text-center text-[10.5px] text-slate-400 italic"
                          >
                            No rows yet — interact with the UI form on the right or click + Row
                          </td>
                        </tr>
                      ) : (
                        visibleRows.map((row) => {
                          const isLiveDraft = activeDraftSet.has(row.id);
                          const isFlashing = Boolean(flashingRowIds?.has(row.id));
                          return (
                            <tr
                              key={row.id}
                              data-testid={`preview-data-row-${tbl.name}`}
                              onClick={(e) => e.stopPropagation()}
                              className={`border-b last:border-b-0 border-slate-200/70 dark:border-slate-800/70 transition-colors ${
                                isFlashing
                                  ? 'jarvis-row-flash'
                                  : isLiveDraft
                                    ? 'jarvis-live-draft-pulse'
                                    : 'hover:bg-slate-100/70 dark:hover:bg-slate-900/60'
                              }`}
                            >
                              {tbl.columns.map((c) => {
                                const cellKey = `${tbl.id}::${row.id}::${c.id}`;
                                const rawCell = row.values[c.id];
                                const displayVal =
                                  rawCell === null || rawCell === undefined ? '' : String(rawCell);
                                const isEditingThis = editingCellKey === cellKey;
                                const isCellGlowing =
                                  selectedWire?.tableId === tbl.id &&
                                  selectedWire?.columnId === c.id;
                                return (
                                  <td
                                    key={c.id}
                                    style={
                                      isCellGlowing && selectedWire
                                        ? {
                                            backgroundColor: `${selectedWire.color}20`,
                                            boxShadow: `inset 0 0 0 1px ${selectedWire.color}AA`,
                                          }
                                        : undefined
                                    }
                                    className="px-2 py-1.5 border-r last:border-r-0 border-slate-200/60 dark:border-slate-800/60 max-w-[140px] transition-all"
                                  >
                                    {isEditingThis ? (
                                      <input
                                        type="text"
                                        value={editingCellVal}
                                        autoFocus
                                        onChange={(e) => setEditingCellVal(e.target.value)}
                                        onBlur={() => {
                                          onUpdateCell?.(tbl.id, row.id, c.id, editingCellVal);
                                          setEditingCellKey(null);
                                        }}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') {
                                            onUpdateCell?.(tbl.id, row.id, c.id, editingCellVal);
                                            setEditingCellKey(null);
                                          } else if (e.key === 'Escape') {
                                            setEditingCellKey(null);
                                          }
                                        }}
                                        className="px-1 py-0.5 rounded border border-cyan-400 bg-slate-900 text-white text-[10.5px] w-full"
                                      />
                                    ) : (
                                      <button
                                        type="button"
                                        data-testid={`preview-cell-${tbl.name}-${c.name}`}
                                        onClick={() => {
                                          if (!onUpdateCell) return;
                                          setEditingCellKey(cellKey);
                                          setEditingCellVal(displayVal);
                                        }}
                                        title="Click to edit cell value"
                                        className="w-full text-left text-slate-800 dark:text-slate-100 hover:text-cyan-400 truncate block"
                                      >
                                        {displayVal || '—'}
                                      </button>
                                    )}
                                  </td>
                                );
                              })}
                              <td className="px-1.5 py-1.5 text-center whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  <span
                                    className={`text-[8.5px] font-bold ${
                                      isFlashing
                                        ? 'text-emerald-400'
                                        : isLiveDraft
                                          ? 'text-cyan-400 animate-pulse'
                                          : 'text-emerald-500/80'
                                    }`}
                                  >
                                    {isLiveDraft ? 'SYNC' : 'LIVE'}
                                  </span>
                                  {onDeleteRow && (
                                    <button
                                      type="button"
                                      onClick={() => onDeleteRow(tbl.id, row.id)}
                                      title="Delete row"
                                      className="p-0.5 text-slate-400 hover:text-rose-400"
                                    >
                                      <X className="w-2.5 h-2.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                  {tbl.rows.length > 5 && (
                    <div className="px-2.5 py-1 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F1E] flex justify-end">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedRowsTables((prev) => ({
                            ...prev,
                            [tbl.id]: !prev[tbl.id],
                          }));
                        }}
                        className="text-[10px] font-mono text-cyan-500 hover:underline"
                      >
                        {isExpandedRows ? 'Show latest 5' : `Show all (${tbl.rows.length} rows)`}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Right Pane: Interactive Scrollable Web/React Folder Preview */}
        <div
          data-testid="live-preview-ui-pane"
          className="lg:col-span-7 h-full flex flex-col min-h-0 overflow-hidden bg-slate-950 relative z-10"
        >
          <div className="px-3.5 py-2 border-b border-slate-800 bg-[#0D1021] flex items-center justify-between gap-2 text-[11px] text-slate-300 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <Code2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span className="font-semibold truncate">
                {viewMode === 'all'
                  ? `Scrollable Project Flow (${stackedPages.length} Pages) · Active: ${focusedScrollPage?.route ?? '/'}`
                  : activePage
                    ? `${activePage.title} (${activePage.route})`
                    : 'Interactive Preview'}
              </span>
              {focusedScrollPage && (
                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] font-mono text-cyan-300 uppercase">
                  {focusedScrollPage.kind}
                </span>
              )}
              {viewMode === 'single' && activePage?.sourcePath && onDeleteImportedFile && (
                <button
                  type="button"
                  data-testid={`preview-delete-file-${activePage.sourcePath}`}
                  onClick={() => onDeleteImportedFile(activePage.sourcePath!)}
                  title={`Delete imported file ${activePage.sourcePath}`}
                  className="px-1.5 py-0.5 rounded border border-slate-700 hover:border-rose-400 text-[10px] text-slate-300 hover:text-rose-300 inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Delete</span>
                </button>
              )}
              {isBundling && (
                <span className="text-[10px] font-mono text-violet-300 animate-pulse">
                  Bundling folder...
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto max-w-[55%]">
              {currentBindings.slice(0, 6).map((b) => {
                const candidateWireId =
                  viewMode === 'single' ? b.id : ('wireKey' in b ? String((b as { wireKey?: string }).wireKey ?? b.id) : b.id);
                const isPillSelected = selectedWireId === candidateWireId;
                return (
                  <button
                    type="button"
                    key={candidateWireId}
                    data-testid={`preview-wire-pill-${candidateWireId}`}
                    onMouseEnter={() => setHoveredBindingId(candidateWireId)}
                    onMouseLeave={() => setHoveredBindingId(null)}
                    onClick={() =>
                      setSelectedWireId((prev) =>
                        prev === candidateWireId ? null : candidateWireId
                      )
                    }
                    className="px-2 py-0.5 rounded-full border text-[10px] font-mono whitespace-nowrap cursor-pointer inline-flex items-center gap-1 transition-all"
                    style={{
                      borderColor: b.color,
                      color: isPillSelected ? '#020617' : b.color,
                      backgroundColor: isPillSelected ? b.color : '#0f172a',
                      boxShadow: isPillSelected ? `0 0 14px ${b.color}` : undefined,
                    }}
                  >
                    {b.isCustom && <Check className="w-2.5 h-2.5" />}
                    <span>
                      {b.columnName ? `${b.tableName}.${b.columnName}` : b.tableName} ↔ {b.anchorLabel.slice(0, 14)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {viewMode === 'all' ? (
            <div
              ref={rightPaneScrollRef}
              data-testid="live-preview-ui-scroll"
              className="flex-1 min-h-0 overflow-y-auto p-4 space-y-5 bg-[#070912]"
            >
              {stackedPages.map((pg, idx) => {
                const isFocusedPage = activeScrollPageId === pg.id;
                const linkedTables = project.tables.filter((t) => pg.linkedTableIds.includes(t.id));
                const frameHeight = pageHeights[pg.id] ?? 280;
                const pgAnchors = anchorsByPage[pg.id] ?? [];
                  const isPageGlowActive = selectedWire?.pageId === pg.id;
                  return (
                  <div
                    key={pg.id}
                    ref={(el) => {
                      if (el) pageCardRefs.current.set(pg.id, el);
                      else pageCardRefs.current.delete(pg.id);
                    }}
                    data-testid={`preview-page-card-${pg.route}`}
                    data-wire-glow-color={isPageGlowActive ? selectedWire!.color : undefined}
                    style={
                      isPageGlowActive && selectedWire
                        ? {
                            borderColor: selectedWire.color,
                            boxShadow: `0 0 0 2px ${selectedWire.color}, 0 0 32px ${selectedWire.color}70`,
                          }
                        : undefined
                    }
                    className={`rounded-2xl border-2 overflow-hidden bg-[#0B0F1E] transition-all ${
                      isPageGlowActive
                        ? ''
                        : isFocusedPage
                          ? 'border-cyan-500/70 shadow-lg shadow-cyan-500/10'
                          : 'border-slate-800'
                    }`}
                  >
                    <div className="px-3.5 py-2 border-b border-slate-800 bg-[#0F1529] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-5 h-5 rounded-md bg-violet-600/20 text-violet-300 font-mono text-[10px] font-bold inline-flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <span className="text-xs font-bold text-white truncate">{pg.title}</span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] font-mono text-cyan-300">
                          {pg.route}
                        </span>
                        {pg.sourcePath && (
                          <span className="text-[10px] font-mono text-slate-400 truncate hidden sm:inline">
                            {pg.sourcePath}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {linkedTables.slice(0, 2).map((lt) => (
                          <span
                            key={lt.id}
                            className="px-2 py-0.5 rounded-full text-[10px] font-mono border bg-slate-900/90"
                            style={{ borderColor: lt.accentColor, color: lt.accentColor }}
                          >
                            {lt.name}
                          </span>
                        ))}
                        <button
                          type="button"
                          onClick={() => {
                            setViewMode('single');
                            setActivePageId(pg.id);
                            setActiveScrollPageId(pg.id);
                          }}
                          title={`Focus ${pg.title}`}
                          className="px-2 py-0.5 rounded-md border border-slate-700 hover:border-cyan-400 text-[10px] text-slate-300 hover:text-white inline-flex items-center gap-1"
                        >
                          <Maximize2 className="w-2.5 h-2.5" />
                          <span>Focus</span>
                        </button>
                        {pg.sourcePath && onDeleteImportedFile && (
                          <button
                            type="button"
                            data-testid={`preview-delete-file-${pg.sourcePath}`}
                            onClick={() => onDeleteImportedFile(pg.sourcePath!)}
                            title={`Delete imported file ${pg.sourcePath}`}
                            className="p-1 rounded-md border border-slate-700 hover:border-rose-400 text-slate-400 hover:text-rose-400"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="relative">
                      <iframe
                        ref={(el) => {
                          if (el) stackedIframeRefs.current.set(pg.id, el);
                          else stackedIframeRefs.current.delete(pg.id);
                        }}
                        data-testid={`live-preview-iframe-${pg.route}`}
                        title={`Live UI Preview ${pg.route}`}
                        srcDoc={stackedIframeDocs[pg.id] ?? ''}
                        sandbox="allow-scripts allow-forms"
                        style={{ height: `${frameHeight}px` }}
                        onLoad={() => setTimeout(computeWireCoordinates, 140)}
                        className="w-full block bg-[#090d1a]"
                      />
                      {renderAnchorWireOverlay(pg, pgAnchors)}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex-1 min-h-0 p-3 bg-[#070912] relative">
              {activePage ? (
                <div
                  data-testid={`preview-page-card-${activePage.route}`}
                  data-wire-glow-color={selectedWire ? selectedWire.color : undefined}
                  style={
                    selectedWire
                      ? {
                          borderColor: selectedWire.color,
                          boxShadow: `0 0 0 2px ${selectedWire.color}, 0 0 32px ${selectedWire.color}70`,
                        }
                      : undefined
                  }
                  className={`relative w-full h-full rounded-2xl border-2 overflow-hidden bg-[#090d1a] shadow-2xl transition-all ${
                    selectedWire ? '' : 'border-slate-800'
                  }`}
                >
                  <iframe
                    ref={singleIframeRef}
                    data-testid="live-preview-iframe"
                    title={`Live UI Preview ${activePage.route}`}
                    srcDoc={singleIframeSrcDoc}
                    sandbox="allow-scripts allow-forms"
                    onLoad={() => setTimeout(computeWireCoordinates, 120)}
                    className="w-full h-full block bg-[#090d1a]"
                  />
                  {renderAnchorWireOverlay(activePage, anchorsByPage[activePage.id] ?? [])}
                </div>
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-slate-400 text-xs gap-2">
                  <Sparkles className="w-6 h-6 text-violet-400" />
                  <span>Create a table or import an HTML/React project folder to preview.</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Unified Floating Right-Click Context Menu for Table, Column, Wire Line & UI Button/Input */}
      {previewCtxMenu && (
        <div
          ref={ctxMenuRef}
          role="menu"
          data-testid="preview-context-menu"
          style={{
            left: Math.max(8, Math.min(previewCtxMenu.x, window.innerWidth - 265)),
            top: Math.max(8, Math.min(previewCtxMenu.y, window.innerHeight - 320)),
          }}
          className="fixed z-50 w-64 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-2xl py-1.5 text-xs text-slate-800 dark:text-slate-100"
        >
          {previewCtxMenu.kind === 'table' && ctxTable && (
            <>
              <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-400 border-b border-slate-200 dark:border-slate-800 mb-1 truncate">
                Table: {ctxTable.name}
              </div>
              <button
                type="button"
                role="menuitem"
                data-testid="preview-ctx-add-connection"
                onClick={() => {
                  const preferredCol =
                    ctxTable.columns.find((c) => !c.isPrimaryKey) ?? ctxTable.columns[0];
                  handleSelectColumnForWire(
                    ctxTable,
                    preferredCol,
                    previewCtxMenu.x,
                    previewCtxMenu.y,
                    false
                  );
                  setWireDrawMode(true);
                  setPreviewCtxMenu(null);
                }}
                className="w-full flex items-center gap-2 px-3 py-1.5 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-700 dark:text-cyan-200 font-semibold text-left"
              >
                <Cable className="w-3.5 h-3.5 text-cyan-400" /> Add Connection
              </button>
              <button
                type="button"
                role="menuitem"
                data-testid="preview-ctx-edit-table"
                onClick={() => {
                  setEditingTableId(ctxTable.id);
                  setEditingTableNameVal(ctxTable.name);
                  setPreviewCtxMenu(null);
                }}
                className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-sky-500/15 text-left"
              >
                <Edit3 className="w-3.5 h-3.5 text-slate-400" /> Edit / Rename Table
              </button>
              {onAddNamedColumn && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setAddingColTableId(ctxTable.id);
                    setNewColName('');
                    setPreviewCtxMenu(null);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-sky-500/15 text-left"
                >
                  <Columns3 className="w-3.5 h-3.5 text-sky-500" /> Add Column
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  if (onAddRow) onAddRow(ctxTable.id);
                  else onInsertLiveRow(ctxTable.id, {});
                  setPreviewCtxMenu(null);
                }}
                className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-sky-500/15 text-left"
              >
                <Rows3 className="w-3.5 h-3.5 text-emerald-500" /> Add Row
              </button>
              {onUpdateTable && (
                <div className="px-3 py-1.5 border-y border-slate-200 dark:border-slate-800 my-1">
                  <div className="flex items-center gap-1.5 text-[10.5px] text-slate-400 mb-1.5">
                    <Palette className="w-3 h-3" /> Color Theme
                  </div>
                  <div className="flex items-center gap-1.5">
                    {TABLE_COLOR_PRESETS.map((p) => (
                      <button
                        key={p.name}
                        type="button"
                        aria-label={`Color ${p.name}`}
                        onClick={() => {
                          onUpdateTable(ctxTable.id, {
                            accentColor: p.accentColor,
                            borderColor: p.borderColor,
                            bgColor: p.bgColor,
                          });
                          setPreviewCtxMenu(null);
                        }}
                        style={{ backgroundColor: p.accentColor }}
                        className="w-4 h-4 rounded hover:scale-110 transition-transform"
                      />
                    ))}
                  </div>
                </div>
              )}
              {onDeleteTable && project.tables.length > 1 && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onDeleteTable(ctxTable.id);
                    setPreviewCtxMenu(null);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-rose-500/15 text-rose-500 text-left"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete Table
                </button>
              )}
            </>
          )}

          {previewCtxMenu.kind === 'column' && ctxTable && ctxColumn && (
            <>
              <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-400 border-b border-slate-200 dark:border-slate-800 mb-1 truncate">
                Column: {ctxTable.name}.{ctxColumn.name}
              </div>
              <button
                type="button"
                role="menuitem"
                data-testid="preview-ctx-add-connection"
                onClick={() => {
                  handleSelectColumnForWire(
                    ctxTable,
                    ctxColumn,
                    previewCtxMenu.x,
                    previewCtxMenu.y,
                    false
                  );
                  setWireDrawMode(true);
                  setPreviewCtxMenu(null);
                }}
                className="w-full flex items-center gap-2 px-3 py-1.5 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-700 dark:text-cyan-200 font-semibold text-left"
              >
                <Cable className="w-3.5 h-3.5 text-cyan-400" /> Add Connection
              </button>
              {onUpdateColumn && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setEditingColKey(`${ctxTable.id}::${ctxColumn.id}`);
                    setEditingColNameVal(ctxColumn.name);
                    setPreviewCtxMenu(null);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-sky-500/15 text-left"
                >
                  <Edit3 className="w-3.5 h-3.5 text-slate-400" /> Rename Column
                </button>
              )}
              {onDeleteColumn && ctxTable.columns.length > 1 && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onDeleteColumn(ctxTable.id, ctxColumn.id);
                    setPreviewCtxMenu(null);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-rose-500/15 text-rose-500 text-left"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete Column
                </button>
              )}
            </>
          )}

          {previewCtxMenu.kind === 'wire' && (
            <>
              <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-400 border-b border-slate-200 dark:border-slate-800 mb-1 truncate">
                {previewCtxMenu.line.tableName}
                {previewCtxMenu.line.columnName ? `.${previewCtxMenu.line.columnName}` : ''} ↔{' '}
                {previewCtxMenu.line.anchorLabel}
              </div>
              <button
                type="button"
                role="menuitem"
                data-testid="preview-ctx-disconnect-wire"
                onClick={() => {
                  const targetLine = previewCtxMenu.line;
                  if (targetLine.wireId && onDeletePreviewWire) {
                    onDeletePreviewWire(targetLine.wireId);
                  } else {
                    setHiddenAutoWireIds((prev) => {
                      const next = new Set(prev);
                      next.add(targetLine.id);
                      return next;
                    });
                  }
                  setLiveSyncNotice(`Disconnected "${targetLine.anchorLabel}" from "${targetLine.tableName}"`);
                  setTimeout(() => setLiveSyncNotice(null), 2600);
                  setPreviewCtxMenu(null);
                }}
                className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-rose-500/15 text-rose-500 font-semibold text-left"
              >
                <Unlink className="w-3.5 h-3.5" /> Disconnect Line
              </button>
            </>
          )}

          {previewCtxMenu.kind === 'anchor' && (
            <>
              <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-400 border-b border-slate-200 dark:border-slate-800 mb-1 truncate">
                UI Element: {previewCtxMenu.anchor.label} ({previewCtxMenu.anchor.tag})
              </div>
              {pendingWire?.origin === 'column' ? (
                <button
                  type="button"
                  role="menuitem"
                  data-testid="preview-ctx-connect-this"
                  onClick={() => {
                    completeWireBetweenColumnAndAnchor(
                      { id: pendingWire.tableId, name: pendingWire.tableName },
                      pendingWire.columnId,
                      pendingWire.columnName,
                      previewCtxMenu.page,
                      previewCtxMenu.anchor
                    );
                    setPreviewCtxMenu(null);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-200 font-semibold text-left"
                >
                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate">
                    Connect This → {pendingWire.tableName}
                    {pendingWire.columnName ? `.${pendingWire.columnName}` : ''}
                  </span>
                </button>
              ) : (
                <div className="max-h-52 overflow-y-auto py-0.5">
                  <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Connect This To Column:
                  </div>
                  {project.tables.flatMap((t) =>
                    t.columns.slice(0, 5).map((c) => (
                      <button
                        key={`${t.id}_${c.id}`}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          completeWireBetweenColumnAndAnchor(
                            t,
                            c.id,
                            c.name,
                            previewCtxMenu.page,
                            previewCtxMenu.anchor
                          );
                          setPreviewCtxMenu(null);
                        }}
                        className="w-full flex items-center justify-between gap-2 px-3 py-1.5 hover:bg-cyan-500/15 text-left font-mono text-[11px]"
                      >
                        <span className="truncate">
                          {t.name}.{c.name}
                        </span>
                        <Link2 className="w-3 h-3 text-cyan-400 shrink-0" />
                      </button>
                    ))
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
