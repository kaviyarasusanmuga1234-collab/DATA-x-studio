import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Bot,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Cpu,
  Database,
  Download,
  Eye,
  FileText,
  FolderPlus,
  Gauge,
  GitBranch,
  History,
  KeyRound,
  Keyboard,
  LayoutGrid,
  Link2,
  Mic,
  Monitor,
  Moon,
  Plus,
  QrCode,
  Rows3,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Table2,
  Trash2,
  Upload,
  User as UserIcon,
  Wrench,
  X,
  ZoomIn,
  ZoomOut,
  Maximize2,
} from 'lucide-react';
import { generateSingleTableSql } from '../engine/sqlGenerator';
import { TABLE_COLOR_PRESETS } from '../engine/schemaPresets';
import {
  COLUMN_DATA_TYPES,
  type CellValue,
  type ColumnDataType,
  type ColumnSchema,
  type DatabaseProject,
  type SqlDialect,
  type TableSchema,
  type ValidationIssue,
} from '../types/schema';

export type MobileTabId = 'schema' | 'canvas' | 'code' | 'preview' | 'tools';

interface MobileStudioShellProps {
  projects: DatabaseProject[];
  activeProject: DatabaseProject;
  selectedTableId: string | null;
  theme: 'dark' | 'light';
  saveFeedback: boolean;
  schemaHealth: {
    score: number;
    status: 'healthy' | 'warning' | 'critical';
    warningCount: number;
    errorCount: number;
  };
  validationIssues: ValidationIssue[];
  isInstalled: boolean;
  canPromptInstall: boolean;
  liveVoiceActive: boolean;
  isPreviewFrame?: boolean;
  activeView: 'designer' | 'dataflow' | 'converter' | 'livepreview';
  canvasZoomPercent: number;
  canvasSlot: React.ReactNode;
  dataflowSlot: React.ReactNode;
  codeSlot: React.ReactNode;
  previewSlot: React.ReactNode;
  onSyncActiveView: (view: 'designer' | 'dataflow' | 'converter' | 'livepreview') => void;
  onSelectProject: (projectId: string) => void;
  onCreateNewProject: () => void;
  onChangeDialect: (dialect: SqlDialect) => void;
  onSelectTable: (tableId: string | null) => void;
  onAddTable: () => void;
  onUpdateTable: (tableId: string, patch: Partial<TableSchema>) => void;
  onDeleteTable: (tableId: string) => void;
  onAddColumn: (tableId: string) => void;
  onUpdateColumn: (tableId: string, colId: string, patch: Partial<ColumnSchema>) => void;
  onDeleteColumn: (tableId: string, colId: string) => void;
  onAddRow: (tableId: string) => void;
  onUpdateCell: (tableId: string, rowId: string, colId: string, value: CellValue) => void;
  onDeleteRow: (tableId: string, rowId: string) => void;
  onDeleteRelationship: (relId: string) => void;
  onOpenForeignKeyModal: (tableId: string, colId: string) => void;
  onZoomCommand: (type: 'in' | 'out' | 'fit') => void;
  onToggleTheme: () => void;
  onSave: () => void;
  onDownloadSql: () => void;
  onExportPdf: () => void;
  onExportZip: () => void;
  onExportTable: (table: TableSchema) => void;
  onImportFileClick: () => void;
  onOpenInstallModal: () => void;
  onOpenQrDownload: () => void;
  onOpenAiSchema: () => void;
  onOpenAiErrorFixer: () => void;
  onOpenProjectBrain: () => void;
  onOpenPentester: () => void;
  onOpenTimeMachine: () => void;
  onOpenPerfLab: () => void;
  onOpenMcpCenter: () => void;
  onOpenIndexDrawer: () => void;
  onOpenAiSettings: () => void;
  onOpenProfile: () => void;
  onOpenTextChat: () => void;
  onToggleVoice: () => void;
  onSwitchToDesktop: () => void;
  onOpenValidation: () => void;
}

const DIALECT_LABEL: Record<SqlDialect, string> = {
  sqlite: 'SQLite',
  mysql: 'MySQL',
  postgresql: 'PostgreSQL',
};

export function MobileStudioShell({
  projects,
  activeProject,
  selectedTableId,
  theme,
  saveFeedback,
  schemaHealth,
  validationIssues,
  isInstalled,
  canPromptInstall,
  liveVoiceActive,
  isPreviewFrame = false,
  activeView,
  canvasZoomPercent,
  canvasSlot,
  dataflowSlot,
  codeSlot,
  previewSlot,
  onSyncActiveView,
  onSelectProject,
  onCreateNewProject,
  onChangeDialect,
  onSelectTable,
  onAddTable,
  onUpdateTable,
  onDeleteTable,
  onAddColumn,
  onUpdateColumn,
  onDeleteColumn,
  onAddRow,
  onUpdateCell,
  onDeleteRow,
  onDeleteRelationship,
  onOpenForeignKeyModal,
  onZoomCommand,
  onToggleTheme,
  onSave,
  onDownloadSql,
  onExportPdf,
  onExportZip,
  onExportTable,
  onImportFileClick,
  onOpenInstallModal,
  onOpenQrDownload,
  onOpenAiSchema,
  onOpenAiErrorFixer,
  onOpenProjectBrain,
  onOpenPentester,
  onOpenTimeMachine,
  onOpenPerfLab,
  onOpenMcpCenter,
  onOpenIndexDrawer,
  onOpenAiSettings,
  onOpenProfile,
  onOpenTextChat,
  onToggleVoice,
  onSwitchToDesktop,
  onOpenValidation,
}: MobileStudioShellProps) {
  const [tab, setTab] = useState<MobileTabId>(() => {
    if (activeView === 'converter') return 'code';
    if (activeView === 'livepreview') return 'preview';
    return 'schema';
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'linked' | 'rows'>('all');
  const [canvasMode, setCanvasMode] = useState<'erd' | 'flow'>(
    activeView === 'dataflow' ? 'flow' : 'erd'
  );
  const [projectSheetOpen, setProjectSheetOpen] = useState(false);
  const [editorTableId, setEditorTableId] = useState<string | null>(null);
  const [editorTab, setEditorTab] = useState<'columns' | 'rows' | 'links' | 'sql'>('columns');
  const [copiedTableSql, setCopiedTableSql] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [installBannerDismissed, setInstallBannerDismissed] = useState(false);
  const [validationSheetOpen, setValidationSheetOpen] = useState(false);

  const editorTable = useMemo(
    () => activeProject.tables.find((t) => t.id === editorTableId) ?? null,
    [activeProject.tables, editorTableId]
  );

  const fkLinkedIds = useMemo(() => {
    const s = new Set<string>();
    for (const rel of activeProject.relationships) {
      s.add(rel.sourceTableId);
      s.add(rel.targetTableId);
    }
    return s;
  }, [activeProject.relationships]);

  const totalColumns = useMemo(
    () => activeProject.tables.reduce((acc, t) => acc + t.columns.length, 0),
    [activeProject.tables]
  );

  const totalRows = useMemo(
    () => activeProject.tables.reduce((acc, t) => acc + t.rows.length, 0),
    [activeProject.tables]
  );

  const filteredTables = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeProject.tables.filter((t) => {
      if (filterMode === 'linked' && !fkLinkedIds.has(t.id)) return false;
      if (filterMode === 'rows' && t.rows.length === 0) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.columns.some((c) => c.name.toLowerCase().includes(q) || c.dataType.toLowerCase().includes(q))
      );
    });
  }, [activeProject.tables, searchQuery, filterMode, fkLinkedIds]);

  const switchTab = (next: MobileTabId) => {
    setTab(next);
    if (next === 'code') onSyncActiveView('converter');
    else if (next === 'preview') onSyncActiveView('livepreview');
    else if (next === 'canvas') onSyncActiveView(canvasMode === 'flow' ? 'dataflow' : 'designer');
    else if (next === 'schema') onSyncActiveView('designer');
  };

  const openTableEditor = (tableId: string) => {
    onSelectTable(tableId);
    setEditorTableId(tableId);
    setEditorTab('columns');
    setConfirmDeleteId(null);
  };

  const tableRelationships = useMemo(() => {
    if (!editorTable) return [];
    return activeProject.relationships.filter(
      (r) => r.sourceTableId === editorTable.id || r.targetTableId === editorTable.id
    );
  }, [activeProject.relationships, editorTable]);

  const editorTableSql = useMemo(() => {
    if (!editorTable) return '';
    try {
      return generateSingleTableSql(activeProject, editorTable.id);
    } catch {
      return '-- Unable to generate SQL for this table.';
    }
  }, [activeProject, editorTable]);

  const issueCountByTable = useMemo(() => {
    const map = new Map<string, number>();
    for (const issue of validationIssues) {
      if (issue.tableId) {
        map.set(issue.tableId, (map.get(issue.tableId) ?? 0) + 1);
      }
    }
    return map;
  }, [validationIssues]);

  return (
    <div
      data-testid="mobile-studio-shell"
      className={`${
        isPreviewFrame ? 'h-full w-full' : 'app-h-screen w-screen'
      } flex flex-col overflow-hidden bg-slate-50 dark:bg-[#070912] text-slate-900 dark:text-slate-100 select-none sm:select-auto`}
    >
      {/* Slim Native Mobile Top App Bar */}
      <header
        data-testid="mobile-app-header"
        className="safe-pt shrink-0 z-30 border-b border-slate-200/80 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B0D18]/95 backdrop-blur-xl"
      >
        <div className="h-14 px-3.5 flex items-center justify-between gap-2">
          <button
            type="button"
            data-testid="mobile-project-switcher-btn"
            onClick={() => setProjectSheetOpen(true)}
            className="flex items-center gap-2.5 min-w-0 max-w-[60%] text-left mobile-tap active:opacity-75 transition-opacity"
          >
            <img
              src="/icons/icon-192.png"
              alt="SchemaPulse"
              className="w-8 h-8 rounded-xl shadow-sm shrink-0 border border-black/5 dark:border-white/10"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1">
                <span className="text-[13.5px] font-bold tracking-tight truncate">
                  {activeProject.name}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </div>
              <div className="flex items-center gap-1.5 text-[10.5px] text-slate-500 dark:text-slate-400 font-medium">
                <span>{DIALECT_LABEL[activeProject.dialect]}</span>
                <span>·</span>
                <span className="tabular-nums">{activeProject.tables.length} tables</span>
              </div>
            </div>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="mobile-health-badge"
              onClick={() => setValidationSheetOpen(true)}
              aria-label={`Schema health ${schemaHealth.score}%`}
              className={`h-9 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 border mobile-tap active:scale-95 transition-transform ${
                schemaHealth.status === 'critical'
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-300'
                  : schemaHealth.status === 'warning'
                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                    : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {schemaHealth.status === 'healthy' ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : schemaHealth.status === 'warning' ? (
                <AlertTriangle className="w-3.5 h-3.5" />
              ) : (
                <ShieldAlert className="w-3.5 h-3.5" />
              )}
              <span className="font-mono tabular-nums">{schemaHealth.score}%</span>
            </button>

            <button
              type="button"
              onClick={onSave}
              aria-label={saveFeedback ? 'Saved' : 'Save project'}
              className="w-9 h-9 rounded-full bg-slate-100 dark:bg-white/[0.06] border border-slate-200/80 dark:border-white/[0.08] flex items-center justify-center text-slate-700 dark:text-slate-200 mobile-tap active:scale-95 transition-transform"
            >
              {saveFeedback ? (
                <Check className="w-4 h-4 text-emerald-500" />
              ) : (
                <Save className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              data-testid="mobile-voice-btn"
              onClick={onToggleVoice}
              aria-label={liveVoiceActive ? 'Stop Voice AI' : 'Start Voice AI'}
              className={`w-9 h-9 rounded-full flex items-center justify-center mobile-tap active:scale-95 transition-all ${
                liveVoiceActive
                  ? 'bg-emerald-500 text-white shadow-md shadow-emerald-500/30 animate-pulse'
                  : 'bg-violet-600 text-white shadow-sm'
              }`}
            >
              <Mic className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 min-h-0 relative overflow-hidden">
        {/* === TAB 1: SCHEMA (Card-Based Mobile Manager) === */}
        {tab === 'schema' && (
          <div className="h-full overflow-y-auto px-3.5 pt-3.5 pb-24 space-y-3.5">
            {/* Compact Install App Prompt Banner (if not installed) */}
            {!isInstalled && !installBannerDismissed && (
              <div
                data-testid="mobile-install-banner"
                className="flex items-center justify-between gap-2.5 p-3 rounded-2xl bg-violet-600 text-white shadow-md"
              >
                <button
                  type="button"
                  onClick={onOpenInstallModal}
                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left mobile-tap"
                >
                  <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                    <Smartphone className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold leading-tight">
                      {canPromptInstall ? 'Install on your phone' : 'Add to Home Screen'}
                    </div>
                    <div className="text-[11px] text-white/80 truncate">
                      Launch full-screen with offline access
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={onOpenInstallModal}
                  className="h-8 px-3 rounded-xl bg-white text-violet-700 text-xs font-bold shrink-0 mobile-tap active:scale-95 transition-transform"
                >
                  Install
                </button>
                <button
                  type="button"
                  onClick={() => setInstallBannerDismissed(true)}
                  aria-label="Dismiss install banner"
                  className="w-7 h-7 rounded-full hover:bg-white/15 flex items-center justify-center shrink-0 mobile-tap"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Quick KPI Metrics Row */}
            <div className="grid grid-cols-3 gap-2">
              <div className="p-3 rounded-2xl bg-white dark:bg-[#0D111E] border border-slate-200/80 dark:border-white/[0.07]">
                <div className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                  Tables
                </div>
                <div className="text-xl font-bold tabular-nums mt-0.5">
                  {activeProject.tables.length}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-white dark:bg-[#0D111E] border border-slate-200/80 dark:border-white/[0.07]">
                <div className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                  Columns
                </div>
                <div className="text-xl font-bold tabular-nums mt-0.5">{totalColumns}</div>
              </div>
              <div className="p-3 rounded-2xl bg-white dark:bg-[#0D111E] border border-slate-200/80 dark:border-white/[0.07]">
                <div className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                  Relations
                </div>
                <div className="text-xl font-bold tabular-nums mt-0.5 text-cyan-600 dark:text-cyan-400">
                  {activeProject.relationships.length}
                </div>
              </div>
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tables or columns…"
                aria-label="Search tables or columns"
                className="w-full h-11 pl-10 pr-10 rounded-2xl bg-white dark:bg-[#0D111E] border border-slate-200/80 dark:border-white/[0.08] text-sm placeholder:text-slate-400 focus:outline-none focus:border-violet-500 transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 mobile-tap"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Horizontal Filter & Action Chips */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              {(
                [
                  { id: 'all', label: `All (${activeProject.tables.length})` },
                  { id: 'linked', label: `FK Linked (${fkLinkedIds.size})` },
                  { id: 'rows', label: `With Data (${totalRows} rows)` },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setFilterMode(chip.id)}
                  className={`h-9 px-3.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors mobile-tap ${
                    filterMode === chip.id
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent'
                      : 'bg-white dark:bg-[#0D111E] text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-white/[0.08]'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
              <button
                type="button"
                onClick={onOpenAiSchema}
                className="h-9 px-3.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 bg-violet-500/12 text-violet-700 dark:text-violet-300 border border-violet-500/25 inline-flex items-center gap-1.5 mobile-tap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>AI Schema</span>
              </button>
            </div>

            {/* Table Cards List */}
            {filteredTables.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-slate-300 dark:border-white/15 p-8 text-center space-y-3 bg-white/50 dark:bg-[#0D111E]/50">
                <div className="w-12 h-12 rounded-2xl bg-violet-500/12 text-violet-500 flex items-center justify-center mx-auto">
                  <Table2 className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-sm font-bold">
                    {activeProject.tables.length === 0 ? 'No tables yet' : 'No matching tables'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {activeProject.tables.length === 0
                      ? 'Create a table manually or generate a full schema with AI.'
                      : 'Try clearing your search or filter.'}
                  </p>
                </div>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onAddTable}
                    className="h-10 px-4 rounded-xl bg-violet-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 mobile-tap"
                  >
                    <Plus className="w-4 h-4" />
                    Add Table
                  </button>
                  {activeProject.tables.length === 0 && (
                    <button
                      type="button"
                      onClick={onOpenAiSchema}
                      className="h-10 px-4 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold inline-flex items-center gap-1.5 mobile-tap"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-violet-500" />
                      AI Build
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredTables.map((table) => {
                  const pkCount = table.columns.filter((c) => c.isPrimaryKey).length;
                  const fkCount = table.columns.filter((c) => c.isForeignKey).length;
                  const issues = issueCountByTable.get(table.id) ?? 0;
                  const isSelected = selectedTableId === table.id;
                  return (
                    <button
                      key={table.id}
                      type="button"
                      data-testid={`mobile-table-card-${table.name}`}
                      onClick={() => openTableEditor(table.id)}
                      className={`w-full text-left p-3.5 rounded-2xl bg-white dark:bg-[#0D111E] border transition-all mobile-tap active:scale-[0.99] shadow-sm ${
                        isSelected
                          ? 'border-violet-500/60 ring-1 ring-violet-500/20'
                          : 'border-slate-200/80 dark:border-white/[0.08]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-3 h-3 rounded-full shrink-0"
                            style={{ backgroundColor: table.accentColor || '#7c3aed' }}
                          />
                          <div className="min-w-0">
                            <div className="text-[14px] font-bold tracking-tight truncate">
                              {table.name}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                              {table.columns.length} cols · {table.rows.length} rows
                              {issues > 0 && (
                                <span className="ml-1.5 text-amber-600 dark:text-amber-400 font-semibold">
                                  · {issues} issue{issues === 1 ? '' : 's'}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {pkCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded-md bg-amber-500/12 text-amber-700 dark:text-amber-300 text-[10px] font-mono font-semibold">
                              PK {pkCount}
                            </span>
                          )}
                          {fkCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded-md bg-cyan-500/12 text-cyan-700 dark:text-cyan-300 text-[10px] font-mono font-semibold">
                              FK {fkCount}
                            </span>
                          )}
                          <ChevronRight className="w-4 h-4 text-slate-400" />
                        </div>
                      </div>

                      {/* Preview first 4 columns */}
                      {table.columns.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-3 pt-2.5 border-t border-slate-100 dark:border-white/[0.06]">
                          {table.columns.slice(0, 4).map((col) => (
                            <span
                              key={col.id}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-white/[0.05] text-[10.5px] font-mono text-slate-700 dark:text-slate-300"
                            >
                              {col.isPrimaryKey && (
                                <KeyRound className="w-2.5 h-2.5 text-amber-500 shrink-0" />
                              )}
                              {!col.isPrimaryKey && col.isForeignKey && (
                                <Link2 className="w-2.5 h-2.5 text-cyan-500 shrink-0" />
                              )}
                              <span className="truncate max-w-[110px]">{col.name}</span>
                              <span className="text-[9.5px] text-slate-400">{col.dataType}</span>
                            </span>
                          ))}
                          {table.columns.length > 4 && (
                            <span className="px-2 py-0.5 rounded-lg text-[10.5px] text-slate-400 font-medium">
                              +{table.columns.length - 4} more
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Floating Action Button to Add Table */}
            <button
              type="button"
              data-testid="mobile-fab-add-table"
              onClick={onAddTable}
              aria-label="Create new table"
              className="fixed sm:absolute right-4 bottom-[84px] safe-pb w-14 h-14 rounded-2xl bg-violet-600 hover:bg-violet-500 active:scale-95 text-white shadow-xl shadow-violet-600/35 flex items-center justify-center z-20 mobile-tap transition-transform"
              style={
                isPreviewFrame
                  ? { position: 'absolute', bottom: '80px', right: '16px' }
                  : undefined
              }
            >
              <Plus className="w-6 h-6" />
            </button>
          </div>
        )}

        {/* === TAB 2: CANVAS (Interactive Touch ERD & Data Flow) === */}
        {tab === 'canvas' && (
          <div className="h-full w-full relative flex flex-col">
            {/* Compact segmented switcher floating at top */}
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 p-1 rounded-full bg-white/95 dark:bg-[#0D111E]/95 border border-slate-200 dark:border-white/10 shadow-lg backdrop-blur-md flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setCanvasMode('erd');
                  onSyncActiveView('designer');
                }}
                className={`h-8 px-3.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-colors mobile-tap ${
                  canvasMode === 'erd'
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Database className="w-3.5 h-3.5" />
                <span>ERD</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCanvasMode('flow');
                  onSyncActiveView('dataflow');
                }}
                className={`h-8 px-3.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-colors mobile-tap ${
                  canvasMode === 'flow'
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <GitBranch className="w-3.5 h-3.5" />
                <span>Flow</span>
              </button>
            </div>

            <div className="flex-1 min-h-0">
              {canvasMode === 'erd' ? canvasSlot : dataflowSlot}
            </div>

            {/* Floating touch control pill at bottom of canvas */}
            {canvasMode === 'erd' && (
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 px-2 py-1.5 rounded-full bg-white/95 dark:bg-[#0D111E]/95 border border-slate-200 dark:border-white/10 shadow-xl backdrop-blur-md">
                <button
                  type="button"
                  onClick={() => onZoomCommand('out')}
                  aria-label="Zoom out"
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/10 mobile-tap"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 min-w-[38px] text-center">
                  {canvasZoomPercent}%
                </span>
                <button
                  type="button"
                  onClick={() => onZoomCommand('in')}
                  aria-label="Zoom in"
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/10 mobile-tap"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onZoomCommand('fit')}
                  aria-label="Fit view"
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/10 mobile-tap"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>
                <span className="w-px h-5 bg-slate-200 dark:bg-white/15 mx-0.5" />
                <button
                  type="button"
                  onClick={onAddTable}
                  className="h-9 px-3 rounded-full bg-violet-600 text-white text-xs font-semibold inline-flex items-center gap-1 mobile-tap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
                {selectedTableId && (
                  <button
                    type="button"
                    onClick={() => openTableEditor(selectedTableId)}
                    className="h-9 px-3 rounded-full bg-slate-100 dark:bg-white/10 text-xs font-semibold mobile-tap"
                  >
                    Edit
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* === TAB 3: CODE (SQL & Multi-Language Converter) === */}
        {tab === 'code' && (
          <div className="h-full w-full overflow-hidden flex flex-col">
            {codeSlot}
          </div>
        )}

        {/* === TAB 4: PREVIEW (Live UI Split Preview) === */}
        {tab === 'preview' && (
          <div className="h-full w-full overflow-hidden flex flex-col">
            {previewSlot}
          </div>
        )}

        {/* === TAB 5: TOOLS & INSTALL HUB === */}
        {tab === 'tools' && (
          <div className="h-full overflow-y-auto px-3.5 pt-3.5 pb-10 space-y-4">
            {/* Install App Hero Card */}
            <div className="p-4 rounded-3xl bg-white dark:bg-[#0D111E] border border-slate-200/80 dark:border-white/[0.08] shadow-sm space-y-3">
              <div className="flex items-center gap-3">
                <img
                  src="/icons/icon-192.png"
                  alt="SchemaPulse"
                  className="w-12 h-12 rounded-2xl shadow-md border border-white/10 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold">SchemaPulse Mobile App</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {isInstalled
                      ? 'Installed on your home screen'
                      : 'Install as a full-screen offline PWA'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                data-testid="mobile-tools-install-btn"
                onClick={onOpenInstallModal}
                className="w-full h-11 rounded-2xl bg-violet-600 hover:bg-violet-500 active:scale-[0.98] text-white text-xs font-bold flex items-center justify-center gap-2 transition-all mobile-tap"
              >
                <Download className="w-4 h-4" />
                <span>
                  {isInstalled
                    ? 'App Installed · View Guide'
                    : canPromptInstall
                      ? 'Install App on Phone'
                      : 'How to Install on Phone'}
                </span>
              </button>
            </div>

            {/* AI & Automation */}
            <div className="space-y-1.5">
              <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                AI &amp; Assistant
              </div>
              <div className="rounded-2xl bg-white dark:bg-[#0D111E] border border-slate-200/80 dark:border-white/[0.08] divide-y divide-slate-100 dark:divide-white/[0.06] overflow-hidden">
                {[
                  { icon: Sparkles, color: 'text-violet-500', label: 'AI Schema Builder', desc: 'Generate tables from prompt', onClick: onOpenAiSchema },
                  { icon: Wrench, color: 'text-fuchsia-500', label: 'AI Error Fixer Agent', desc: 'Auto-fix schema & code errors', onClick: onOpenAiErrorFixer },
                  { icon: Brain, color: 'text-sky-500', label: 'AI Project Brain', desc: 'Impact analysis & module audit', onClick: onOpenProjectBrain },
                  { icon: ShieldCheck, color: 'text-rose-500', label: 'Security Pentester', desc: 'Harden SQL & fix vectors', onClick: onOpenPentester },
                  { icon: Bot, color: 'text-amber-500', label: 'MCP AI Control Center', desc: 'Connect autonomous tools', onClick: onOpenMcpCenter },
                  { icon: Keyboard, color: 'text-cyan-500', label: 'Quick Text Chat', desc: 'Command studio by typing', onClick: onOpenTextChat },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={item.onClick}
                    className="w-full px-3.5 py-3 flex items-center gap-3 text-left hover:bg-slate-50 dark:hover:bg-white/[0.03] active:bg-slate-100 dark:active:bg-white/[0.06] mobile-tap"
                  >
                    <div className={`w-9 h-9 rounded-xl bg-slate-100 dark:bg-white/[0.06] flex items-center justify-center shrink-0 ${item.color}`}>
                      <item.icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-semibold">{item.label}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {item.desc}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                ))}
              </div>
            </div>

            {/* Schema Tools & Export */}
            <div className="space-y-1.5">
              <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Data &amp; Export
              </div>
              <div className="rounded-2xl bg-white dark:bg-[#0D111E] border border-slate-200/80 dark:border-white/[0.08] divide-y divide-slate-100 dark:divide-white/[0.06] overflow-hidden">
                {[
                  { icon: Download, color: 'text-emerald-500', label: `Download ${DIALECT_LABEL[activeProject.dialect]} SQL`, desc: 'Full .sql schema script', onClick: onDownloadSql },
                  { icon: QrCode, color: 'text-sky-500', label: 'Mobile QR Download', desc: 'Share DB via QR code', onClick: onOpenQrDownload },
                  { icon: Upload, color: 'text-indigo-500', label: 'Import File', desc: 'SQL, CSV, JSON, HTML or TSX', onClick: onImportFileClick },
                  { icon: Archive, color: 'text-violet-500', label: 'Export Project ZIP', desc: 'Full linked project archive', onClick: onExportZip },
                  { icon: FileText, color: 'text-rose-500', label: 'Export Diagram PDF', desc: 'Print-ready ERD document', onClick: onExportPdf },
                  { icon: History, color: 'text-cyan-500', label: 'Time Machine & Diff', desc: 'Snapshots & synthetic data', onClick: onOpenTimeMachine },
                  { icon: Gauge, color: 'text-emerald-500', label: 'Performance Lab', desc: 'Indexes & auto documentation', onClick: onOpenPerfLab },
                  { icon: LayoutGrid, color: 'text-amber-500', label: 'Index Manager', desc: 'Composite & unique indexes', onClick: onOpenIndexDrawer },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={item.onClick}
                    className="w-full px-3.5 py-3 flex items-center gap-3 text-left hover:bg-slate-50 dark:hover:bg-white/[0.03] active:bg-slate-100 dark:active:bg-white/[0.06] mobile-tap"
                  >
                    <div className={`w-9 h-9 rounded-xl bg-slate-100 dark:bg-white/[0.06] flex items-center justify-center shrink-0 ${item.color}`}>
                      <item.icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-semibold">{item.label}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {item.desc}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                ))}
              </div>
            </div>

            {/* Settings */}
            <div className="space-y-1.5">
              <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Preferences
              </div>
              <div className="rounded-2xl bg-white dark:bg-[#0D111E] border border-slate-200/80 dark:border-white/[0.08] divide-y divide-slate-100 dark:divide-white/[0.06] overflow-hidden">
                <div className="px-3.5 py-3 flex items-center justify-between gap-3">
                  <div className="text-[13px] font-semibold">SQL Dialect</div>
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-white/[0.06]">
                    {(['sqlite', 'mysql', 'postgresql'] as SqlDialect[]).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => onChangeDialect(d)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors mobile-tap ${
                          activeProject.dialect === d
                            ? 'bg-violet-600 text-white'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {d === 'postgresql' ? 'PG' : d === 'mysql' ? 'MySQL' : 'SQLite'}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onToggleTheme}
                  className="w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left mobile-tap"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-white/[0.06] flex items-center justify-center">
                      {theme === 'dark' ? (
                        <Moon className="w-4 h-4 text-violet-400" />
                      ) : (
                        <Sun className="w-4 h-4 text-amber-500" />
                      )}
                    </div>
                    <span className="text-[13px] font-semibold">Appearance</span>
                  </div>
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400 capitalize">
                    {theme} Mode
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onOpenAiSettings}
                  className="w-full px-3.5 py-3 flex items-center gap-3 text-left mobile-tap"
                >
                  <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-white/[0.06] flex items-center justify-center text-indigo-500">
                    <Cpu className="w-4 h-4" />
                  </div>
                  <div className="flex-1">
                    <div className="text-[13px] font-semibold">AI Engine &amp; Voice Settings</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Gemini, Ollama &amp; offline voice
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                </button>

                <button
                  type="button"
                  onClick={onOpenProfile}
                  className="w-full px-3.5 py-3 flex items-center gap-3 text-left mobile-tap"
                >
                  <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-white/[0.06] flex items-center justify-center text-slate-600 dark:text-slate-300">
                    <UserIcon className="w-4 h-4" />
                  </div>
                  <div className="flex-1">
                    <div className="text-[13px] font-semibold">Profile &amp; Account</div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                </button>

                <button
                  type="button"
                  data-testid="mobile-switch-desktop-btn"
                  onClick={onSwitchToDesktop}
                  className="w-full px-3.5 py-3 flex items-center gap-3 text-left mobile-tap"
                >
                  <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-white/[0.06] flex items-center justify-center text-slate-600 dark:text-slate-300">
                    <Monitor className="w-4 h-4" />
                  </div>
                  <div className="flex-1">
                    <div className="text-[13px] font-semibold">
                      {isPreviewFrame ? 'Exit Mobile Preview' : 'Switch to Desktop UI'}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Open full multi-panel studio
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Native 5-Tab Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Studio Navigation"
        data-testid="mobile-bottom-nav"
        className="safe-pb shrink-0 z-30 border-t border-slate-200/80 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B0D18]/95 backdrop-blur-xl"
      >
        <div className="h-16 grid grid-cols-5 px-1">
          {(
            [
              { id: 'schema', label: 'Schema', icon: Table2 },
              { id: 'canvas', label: 'Canvas', icon: Database },
              { id: 'code', label: 'Code', icon: Code2 },
              { id: 'preview', label: 'Preview', icon: Eye },
              { id: 'tools', label: 'Tools', icon: Wrench },
            ] as { id: MobileTabId; label: string; icon: React.ComponentType<{ className?: string }> }[]
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`mobile-nav-${item.id}`}
                onClick={() => switchTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-1 mobile-tap transition-colors relative ${
                  active
                    ? 'text-violet-600 dark:text-violet-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {active && (
                  <span className="absolute top-0 w-8 h-0.5 rounded-full bg-violet-600 dark:bg-violet-400" />
                )}
                <div
                  className={`w-10 h-7 rounded-full flex items-center justify-center transition-colors ${
                    active ? 'bg-violet-500/12' : ''
                  }`}
                >
                  <item.icon className="w-[18px] h-[18px]" />
                </div>
                <span className={`text-[10.5px] leading-none ${active ? 'font-bold' : 'font-medium'}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* === Project Switcher Bottom Sheet === */}
      {projectSheetOpen && (
        <div
          className={`${isPreviewFrame ? 'absolute' : 'fixed'} inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-end mobile-fade-enter`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setProjectSheetOpen(false);
          }}
        >
          <div className="w-full max-h-[82%] bg-white dark:bg-[#0D111E] rounded-t-3xl border-t border-slate-200 dark:border-white/10 p-4 safe-pb flex flex-col gap-3 mobile-sheet-enter shadow-2xl">
            <div className="flex justify-center -mt-1">
              <span className="w-10 h-1 rounded-full bg-slate-300 dark:bg-white/20" />
            </div>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Workspaces</h2>
              <button
                type="button"
                onClick={() => setProjectSheetOpen(false)}
                aria-label="Close workspace switcher"
                className="w-8 h-8 rounded-full bg-slate-100 dark:bg-white/10 flex items-center justify-center mobile-tap"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto space-y-2 pr-0.5">
              {projects.map((p) => {
                const isActive = p.id === activeProject.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onSelectProject(p.id);
                      setProjectSheetOpen(false);
                    }}
                    className={`w-full p-3.5 rounded-2xl border text-left flex items-center justify-between gap-2 mobile-tap ${
                      isActive
                        ? 'border-violet-500 bg-violet-500/10'
                        : 'border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.03]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold truncate">{p.name}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {DIALECT_LABEL[p.dialect]} · {p.tables.length} tables · {p.relationships.length} links
                      </div>
                    </div>
                    {isActive && <Check className="w-4 h-4 text-violet-500 shrink-0" />}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => {
                onCreateNewProject();
                setProjectSheetOpen(false);
              }}
              className="w-full h-12 rounded-2xl bg-violet-600 text-white text-sm font-semibold flex items-center justify-center gap-2 shrink-0 mobile-tap"
            >
              <FolderPlus className="w-4 h-4" />
              <span>New Workspace</span>
            </button>
          </div>
        </div>
      )}

      {/* === Full-Height Table Editor Sheet === */}
      {editorTable && (
        <div
          data-testid="mobile-table-editor-sheet"
          className={`${isPreviewFrame ? 'absolute' : 'fixed'} inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-end mobile-fade-enter`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditorTableId(null);
          }}
        >
          <div className="w-full h-[90%] bg-white dark:bg-[#0D111E] rounded-t-3xl border-t border-slate-200 dark:border-white/10 flex flex-col overflow-hidden mobile-sheet-enter shadow-2xl">
            {/* Sheet Header */}
            <div className="px-4 pt-2.5 pb-3 border-b border-slate-200/80 dark:border-white/[0.08] space-y-3 shrink-0">
              <div className="flex justify-center">
                <span className="w-10 h-1 rounded-full bg-slate-300 dark:bg-white/20" />
              </div>
              <div className="flex items-center gap-2.5">
                <span
                  className="w-3.5 h-3.5 rounded-full shrink-0"
                  style={{ backgroundColor: editorTable.accentColor || '#7c3aed' }}
                />
                <input
                  type="text"
                  value={editorTable.name}
                  onChange={(e) => onUpdateTable(editorTable.id, { name: e.target.value })}
                  aria-label="Table name"
                  className="flex-1 min-w-0 text-base font-bold bg-transparent border-b border-transparent focus:border-violet-500 focus:outline-none py-0.5"
                />
                <button
                  type="button"
                  onClick={() => setEditorTableId(null)}
                  aria-label="Close table editor"
                  className="w-9 h-9 rounded-full bg-slate-100 dark:bg-white/10 flex items-center justify-center shrink-0 mobile-tap"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Color dots */}
              <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar py-1.5 px-1.5 -mx-1.5">
                {TABLE_COLOR_PRESETS.slice(0, 8).map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    aria-label={`Set table color ${preset.name}`}
                    onClick={() =>
                      onUpdateTable(editorTable.id, {
                        accentColor: preset.accentColor,
                        borderColor: preset.borderColor,
                        bgColor: preset.bgColor,
                      })
                    }
                    className={`w-6 h-6 rounded-full shrink-0 transition-transform mobile-tap ${
                      editorTable.accentColor === preset.accentColor
                        ? 'ring-2 ring-offset-2 ring-violet-500 dark:ring-offset-[#0D111E] scale-110'
                        : 'opacity-75'
                    }`}
                    style={{ backgroundColor: preset.accentColor }}
                  />
                ))}
              </div>

              {/* Segmented Tabs */}
              <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-white/[0.06]">
                {(
                  [
                    { id: 'columns', label: `Cols (${editorTable.columns.length})` },
                    { id: 'rows', label: `Rows (${editorTable.rows.length})` },
                    { id: 'links', label: `Links (${tableRelationships.length})` },
                    { id: 'sql', label: 'SQL' },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setEditorTab(st.id)}
                    className={`h-8 rounded-xl text-[11px] font-semibold transition-all mobile-tap ${
                      editorTab === st.id
                        ? 'bg-white dark:bg-[#192038] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Sheet Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {editorTab === 'columns' && (
                <>
                  {editorTable.columns.map((col) => (
                    <div
                      key={col.id}
                      className="p-3 rounded-2xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/[0.07] space-y-2.5"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={col.name}
                          onChange={(e) =>
                            onUpdateColumn(editorTable.id, col.id, { name: e.target.value })
                          }
                          aria-label="Column name"
                          className="flex-1 min-w-0 h-9 px-2.5 rounded-xl bg-white dark:bg-[#0B0F1E] border border-slate-200 dark:border-white/10 text-xs font-mono font-semibold focus:outline-none focus:border-violet-500"
                        />
                        <select
                          value={col.dataType}
                          onChange={(e) =>
                            onUpdateColumn(editorTable.id, col.id, {
                              dataType: e.target.value as ColumnDataType,
                            })
                          }
                          aria-label="Column data type"
                          className="h-9 px-2 rounded-xl bg-white dark:bg-[#0B0F1E] border border-slate-200 dark:border-white/10 text-[11px] font-mono focus:outline-none focus:border-violet-500"
                        >
                          {COLUMN_DATA_TYPES.map((dt) => (
                            <option key={dt} value={dt}>
                              {dt}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => onDeleteColumn(editorTable.id, col.id)}
                          aria-label={`Delete column ${col.name}`}
                          className="w-9 h-9 rounded-xl text-rose-500 hover:bg-rose-500/10 flex items-center justify-center shrink-0 mobile-tap"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {[
                          { key: 'isPrimaryKey', label: 'PK', activeCls: 'bg-amber-500 text-white' },
                          { key: 'isNotNull', label: 'NN', activeCls: 'bg-violet-600 text-white' },
                          { key: 'isUnique', label: 'UQ', activeCls: 'bg-emerald-600 text-white' },
                          { key: 'isAutoIncrement', label: 'AI', activeCls: 'bg-sky-600 text-white' },
                          { key: 'isIndexed', label: 'IDX', activeCls: 'bg-indigo-600 text-white' },
                        ].map((flag) => {
                          const isOn = Boolean(col[flag.key as keyof ColumnSchema]);
                          return (
                            <button
                              key={flag.key}
                              type="button"
                              onClick={() =>
                                onUpdateColumn(editorTable.id, col.id, {
                                  [flag.key]: !isOn,
                                } as Partial<ColumnSchema>)
                              }
                              className={`h-7 px-2.5 rounded-lg text-[10.5px] font-mono font-bold transition-colors mobile-tap ${
                                isOn
                                  ? flag.activeCls
                                  : 'bg-white dark:bg-white/[0.06] text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-white/10'
                              }`}
                            >
                              {flag.label}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => onOpenForeignKeyModal(editorTable.id, col.id)}
                          className={`h-7 px-2.5 rounded-lg text-[10.5px] font-mono font-bold inline-flex items-center gap-1 mobile-tap ${
                            col.isForeignKey
                              ? 'bg-cyan-600 text-white'
                              : 'bg-white dark:bg-white/[0.06] text-cyan-700 dark:text-cyan-300 border border-cyan-500/30'
                          }`}
                        >
                          <Link2 className="w-3 h-3" />
                          <span>FK</span>
                        </button>
                      </div>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => onAddColumn(editorTable.id)}
                    className="w-full h-11 rounded-2xl border border-dashed border-violet-500/50 bg-violet-500/8 text-violet-700 dark:text-violet-300 text-xs font-bold flex items-center justify-center gap-1.5 mobile-tap"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Column</span>
                  </button>
                </>
              )}

              {editorTab === 'rows' && (
                <>
                  {editorTable.rows.length === 0 ? (
                    <div className="p-6 text-center rounded-2xl bg-slate-50 dark:bg-white/[0.03] border border-dashed border-slate-300 dark:border-white/15">
                      <Rows3 className="w-6 h-6 mx-auto text-slate-400 mb-2" />
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        No sample rows yet. Add a row to preview INSERT SQL.
                      </p>
                    </div>
                  ) : (
                    editorTable.rows.map((row, idx) => (
                      <div
                        key={row.id}
                        className="p-3 rounded-2xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/[0.07] space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-mono font-bold text-slate-500">
                            Row #{idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => onDeleteRow(editorTable.id, row.id)}
                            aria-label={`Delete row ${idx + 1}`}
                            className="text-rose-500 p-1 rounded-lg hover:bg-rose-500/10 mobile-tap"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="grid grid-cols-1 gap-2">
                          {editorTable.columns.map((col) => (
                            <label key={col.id} className="block space-y-1">
                              <span className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400">
                                {col.name}
                              </span>
                              <input
                                type="text"
                                value={row.values[col.id] == null ? '' : String(row.values[col.id])}
                                onChange={(e) =>
                                  onUpdateCell(editorTable.id, row.id, col.id, e.target.value)
                                }
                                placeholder="NULL"
                                className="w-full h-9 px-2.5 rounded-xl bg-white dark:bg-[#0B0F1E] border border-slate-200 dark:border-white/10 text-xs font-mono focus:outline-none focus:border-violet-500"
                              />
                            </label>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                  <button
                    type="button"
                    onClick={() => onAddRow(editorTable.id)}
                    className="w-full h-11 rounded-2xl border border-dashed border-emerald-500/50 bg-emerald-500/8 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5 mobile-tap"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Row</span>
                  </button>
                </>
              )}

              {editorTab === 'links' && (
                <div className="space-y-2.5">
                  {tableRelationships.length === 0 ? (
                    <div className="p-6 text-center rounded-2xl bg-slate-50 dark:bg-white/[0.03] border border-dashed border-slate-300 dark:border-white/15 space-y-2">
                      <Link2 className="w-6 h-6 mx-auto text-slate-400" />
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        No foreign key links yet. Tap <strong>FK</strong> on any column to connect tables.
                      </p>
                    </div>
                  ) : (
                    tableRelationships.map((rel) => {
                      const src = activeProject.tables.find((t) => t.id === rel.sourceTableId);
                      const tgt = activeProject.tables.find((t) => t.id === rel.targetTableId);
                      const srcCol = src?.columns.find((c) => c.id === rel.sourceColumnId);
                      const tgtCol = tgt?.columns.find((c) => c.id === rel.targetColumnId);
                      return (
                        <div
                          key={rel.id}
                          className="p-3 rounded-2xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/[0.07] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-mono font-semibold truncate">
                              {src?.name}.{srcCol?.name} → {tgt?.name}.{tgtCol?.name}
                            </div>
                            <div className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {rel.type} · ON DELETE {rel.onDelete}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onDeleteRelationship(rel.id)}
                            aria-label="Delete relationship"
                            className="w-8 h-8 rounded-xl text-rose-500 hover:bg-rose-500/10 flex items-center justify-center shrink-0 mobile-tap"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {editorTab === 'sql' && (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(editorTableSql);
                          setCopiedTableSql(true);
                          setTimeout(() => setCopiedTableSql(false), 1500);
                        } catch {
                          // ignore
                        }
                      }}
                      className="flex-1 h-10 rounded-xl bg-violet-600 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 mobile-tap"
                    >
                      {copiedTableSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedTableSql ? 'Copied SQL' : 'Copy SQL'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onExportTable(editorTable)}
                      className="flex-1 h-10 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold inline-flex items-center justify-center gap-1.5 mobile-tap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download .sql</span>
                    </button>
                  </div>
                  <pre className="p-3.5 rounded-2xl bg-slate-950 text-emerald-300 text-[11.5px] font-mono overflow-x-auto leading-relaxed border border-white/10">
                    {editorTableSql}
                  </pre>
                </div>
              )}
            </div>

            {/* Sheet Footer */}
            <div className="px-4 py-3 safe-pb border-t border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-2 shrink-0 bg-white dark:bg-[#0D111E]">
              <button
                type="button"
                onClick={() => {
                  if (confirmDeleteId === editorTable.id) {
                    onDeleteTable(editorTable.id);
                    setEditorTableId(null);
                    setConfirmDeleteId(null);
                  } else {
                    setConfirmDeleteId(editorTable.id);
                  }
                }}
                className={`h-10 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 mobile-tap transition-colors ${
                  confirmDeleteId === editorTable.id
                    ? 'bg-rose-600 text-white'
                    : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{confirmDeleteId === editorTable.id ? 'Tap Again to Delete' : 'Delete'}</span>
              </button>
              <button
                type="button"
                onClick={() => setEditorTableId(null)}
                className="h-10 px-5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold mobile-tap"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* === Mobile Schema Health & Validation Sheet === */}
      {validationSheetOpen && (
        <div
          data-testid="mobile-validation-sheet"
          className={`${isPreviewFrame ? 'absolute' : 'fixed'} inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-end mobile-fade-enter`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setValidationSheetOpen(false);
          }}
        >
          <div className="w-full max-h-[82%] bg-white dark:bg-[#0D111E] rounded-t-3xl border-t border-slate-200 dark:border-white/10 p-4 safe-pb flex flex-col gap-3 mobile-sheet-enter shadow-2xl">
            <div className="flex justify-center -mt-1">
              <span className="w-10 h-1 rounded-full bg-slate-300 dark:bg-white/20" />
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span
                  className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                    schemaHealth.status === 'critical'
                      ? 'bg-rose-500/15 text-rose-500'
                      : schemaHealth.status === 'warning'
                        ? 'bg-amber-500/15 text-amber-500'
                        : 'bg-emerald-500/15 text-emerald-500'
                  }`}
                >
                  {schemaHealth.status === 'healthy' ? (
                    <CheckCircle2 className="w-5 h-5" />
                  ) : schemaHealth.status === 'warning' ? (
                    <AlertTriangle className="w-5 h-5" />
                  ) : (
                    <ShieldAlert className="w-5 h-5" />
                  )}
                </span>
                <div>
                  <h2 className="text-base font-bold leading-tight">
                    Schema Health · {schemaHealth.score}%
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {schemaHealth.errorCount} errors · {schemaHealth.warningCount} warnings
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setValidationSheetOpen(false)}
                aria-label="Close health sheet"
                className="w-8 h-8 rounded-full bg-slate-100 dark:bg-white/10 flex items-center justify-center mobile-tap"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto space-y-2 pr-0.5">
              {validationIssues.length === 0 ? (
                <div className="p-6 text-center rounded-2xl bg-emerald-500/8 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-medium">
                  All tables and relationships look healthy. No issues detected.
                </div>
              ) : (
                validationIssues.map((issue) => (
                  <button
                    key={issue.id}
                    type="button"
                    onClick={() => {
                      setValidationSheetOpen(false);
                      if (issue.tableId) {
                        openTableEditor(issue.tableId);
                      }
                    }}
                    className={`w-full text-left p-3 rounded-2xl border space-y-1 mobile-tap ${
                      issue.severity === 'error'
                        ? 'bg-rose-500/8 border-rose-500/25'
                        : 'bg-amber-500/8 border-amber-500/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider ${
                          issue.severity === 'error'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {issue.severity}
                      </span>
                      {issue.tableId && (
                        <span className="text-[10.5px] font-semibold text-violet-600 dark:text-violet-400">
                          Open table →
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-medium text-slate-800 dark:text-slate-100">
                      {issue.message}
                    </div>
                  </button>
                ))
              )}
            </div>

            {validationIssues.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setValidationSheetOpen(false);
                  onOpenAiErrorFixer();
                }}
                className="w-full h-11 rounded-2xl bg-violet-600 text-white text-xs font-bold flex items-center justify-center gap-2 shrink-0 mobile-tap"
              >
                <Sparkles className="w-4 h-4" />
                <span>Auto-Fix Issues with AI</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
