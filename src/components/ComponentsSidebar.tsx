import React, { useMemo, useState } from 'react';
import {
  Bot,
  Brain,
  Code2,
  Columns3,
  Cpu,
  Database,
  Download,
  Eye,
  FileImage,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  Filter,
  FolderInput,
  FolderOpen,
  Gauge,
  GitBranch,
  GitFork,
  History,
  ImagePlus,
  Key,
  Layers,
  LayoutGrid,
  Link2,
  ListFilter,
  Map as MapIcon,
  Moon,
  Network,
  Plus,
  PlusSquare,
  QrCode,
  Redo2,
  Rows3,
  Search,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  TerminalSquare,
  Trash2,
  Undo2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { getSidebarDensityMode, type UiComponentScale } from '../engine/layoutUtils';
import { TABLE_TEMPLATES } from '../engine/schemaPresets';
import {
  ColumnSchema,
  DatabaseProject,
  SqlDialect,
  TableSchema,
  TableTemplate,
} from '../types/schema';

export type SidebarRailTab = 'components' | 'actions' | 'spaces' | 'templates' | 'tables';

interface ComponentsSidebarProps {
  tables: TableSchema[];
  selectedTableId: string | null;
  selectedColumnId: string | null;
  selectedColumn?: ColumnSchema | null;
  onCreateTable: () => void;
  onAddColumn: () => void;
  onAddRow: () => void;
  onStartRelationshipMode: () => void;
  onTogglePrimaryKey: () => void;
  onOpenForeignKeyModal: () => void;
  onToggleUnique: () => void;
  onToggleIndex: () => void;
  onToggleNotNull: () => void;
  onSelectTable: (tableId: string) => void;
  onApplyTemplate: (tpl: TableTemplate) => void;
  onOpenProjects?: () => void;
  onOpenProjectBrain?: () => void;
  onOpenDataFlow?: () => void;
  width?: number;
  componentScale?: UiComponentScale;
  onClose?: () => void;

  // Canva-style Left Actions & Workspace Spaces props
  activeRailTab?: SidebarRailTab;
  onRailTabChange?: (tab: SidebarRailTab) => void;
  dialect?: SqlDialect;
  onChangeDialect?: (d: SqlDialect) => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onImportFile?: () => void;
  onImportFolder?: () => void;
  onAttachImage?: () => void;
  onDownloadSql?: () => void;
  onExportPdf?: () => void;
  onExportPng?: () => void;
  onExportJson?: () => void;
  onExportCsv?: () => void;
  tabs?: DatabaseProject[];
  activeTabId?: string;
  onSelectTab?: (tabId: string) => void;
  onCloseTab?: (tabId: string) => void;
  onOpenNewTab?: () => void;
  onNewSession?: () => void;
  onClearAllTabs?: () => void;
  showMiniMap?: boolean;
  onToggleMiniMap?: () => void;
  showLiveSql?: boolean;
  onToggleLiveSql?: () => void;
  showIndexDrawer?: boolean;
  onToggleIndexDrawer?: () => void;
  onAutoSpaceTables?: () => void;
  onClearAllTables?: () => void;
  onOpenAiConnections?: () => void;
  onOpenAnalysisAi?: () => void;
  onOpenLiveLink?: () => void;
  onOpenMysqlServer?: () => void;
  onOpenTimeMachine?: () => void;
  onOpenPerfLab?: () => void;
  onOpenMcpCenter?: () => void;
  fkConnectedOnly?: boolean;
  onToggleFkConnectedOnly?: () => void;
  showModuleBar?: boolean;
  onToggleModuleBar?: () => void;
  onShowAllTables?: () => void;
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
  onOpenUiAdjuster?: () => void;
  onOpenAiAgent?: () => void;
  onOpenQrDownload?: () => void;
  onOpenHackerPentest?: () => void;
  onOpenAiSettings?: () => void;
  onOpenLivePreview?: () => void;
}

export function ComponentsSidebar({
  tables,
  selectedTableId,
  selectedColumnId,
  selectedColumn,
  onCreateTable,
  onAddColumn,
  onAddRow,
  onStartRelationshipMode,
  onTogglePrimaryKey,
  onOpenForeignKeyModal,
  onToggleUnique,
  onToggleIndex,
  onToggleNotNull,
  onSelectTable,
  onApplyTemplate,
  onOpenProjects,
  onOpenProjectBrain,
  onOpenDataFlow,
  width,
  componentScale = 'standard',
  onClose,
  activeRailTab,
  onRailTabChange,
  dialect = 'sqlite',
  onChangeDialect,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  onImportFile,
  onImportFolder,
  onAttachImage,
  onDownloadSql,
  onExportPdf,
  onExportPng,
  onExportJson,
  onExportCsv,
  tabs = [],
  activeTabId,
  onSelectTab,
  onCloseTab,
  onOpenNewTab,
  onNewSession,
  onClearAllTabs,
  showMiniMap = false,
  onToggleMiniMap,
  showLiveSql = false,
  onToggleLiveSql,
  showIndexDrawer = false,
  onToggleIndexDrawer,
  onAutoSpaceTables,
  onClearAllTables,
  onOpenAiConnections,
  onOpenAnalysisAi,
  onOpenLiveLink,
  onOpenMysqlServer,
  onOpenTimeMachine,
  onOpenPerfLab,
  onOpenMcpCenter,
  fkConnectedOnly = false,
  onToggleFkConnectedOnly,
  showModuleBar = false,
  onToggleModuleBar,
  onShowAllTables,
  theme = 'dark',
  onToggleTheme,
  onOpenUiAdjuster,
  onOpenAiAgent,
  onOpenQrDownload,
  onOpenHackerPentest,
  onOpenAiSettings,
  onOpenLivePreview,
}: ComponentsSidebarProps) {
  const [internalRailTab, setInternalRailTab] = useState<SidebarRailTab>('components');
  const railTab = activeRailTab ?? internalRailTab;
  const setRailTab = (next: SidebarRailTab) => {
    setInternalRailTab(next);
    onRailTabChange?.(next);
  };
  const [drawerFilter, setDrawerFilter] = useState('');

  const effectiveWidth = width ?? 316;
  const density = getSidebarDensityMode(effectiveWidth);
  const tileGridClass = density === 'compact' ? 'grid-cols-2' : 'grid-cols-3';
  const templatesGridClass = density === 'wide' ? 'grid grid-cols-2 gap-1.5' : 'space-y-1.5';
  const tablesOutlineClass = density === 'wide' ? 'grid grid-cols-2 gap-1' : 'space-y-1';

  const tileHeightClass =
    componentScale === 'compact'
      ? 'min-h-[50px] py-1.5'
      : componentScale === 'large'
        ? 'min-h-[70px] py-3'
        : 'min-h-[58px] py-2';
  const tileTextClass =
    componentScale === 'compact'
      ? 'text-[9.5px]'
      : componentScale === 'large'
        ? 'text-[11px]'
        : 'text-[10px]';

  const handleDragStart = (
    e: React.DragEvent,
    componentType: string,
    templateId?: string
  ) => {
    e.dataTransfer.setData('application/jarvis-component', componentType);
    if (templateId) {
      e.dataTransfer.setData('application/jarvis-template', templateId);
    }
    e.dataTransfer.effectAllowed = 'copy';
  };

  const normalizedFilter = drawerFilter.trim().toLowerCase();

  const filteredTemplates = useMemo(() => {
    if (!normalizedFilter) return TABLE_TEMPLATES;
    return TABLE_TEMPLATES.filter(
      (t) =>
        t.name.toLowerCase().includes(normalizedFilter) ||
        t.description.toLowerCase().includes(normalizedFilter)
    );
  }, [normalizedFilter]);

  const filteredTables = useMemo(() => {
    if (!normalizedFilter) return tables;
    return tables.filter((t) => t.name.toLowerCase().includes(normalizedFilter));
  }, [tables, normalizedFilter]);

  const structureItems = [
    {
      id: 'add_column',
      label: 'Add Column',
      icon: Columns3,
      accent: 'text-sky-500 dark:text-sky-400',
      onClick: onAddColumn,
      disabled: false,
      active: false,
    },
    {
      id: 'add_row',
      label: 'Add Row',
      icon: Rows3,
      accent: 'text-emerald-500 dark:text-emerald-400',
      onClick: onAddRow,
      disabled: false,
      active: false,
    },
    {
      id: 'relationship',
      label: 'Connect FK',
      icon: GitBranch,
      accent: 'text-violet-500 dark:text-violet-400',
      onClick: onStartRelationshipMode,
      disabled: false,
      active: false,
    },
    {
      id: 'foreign_key',
      label: 'Foreign Key',
      icon: Link2,
      accent: 'text-violet-500 dark:text-violet-400',
      onClick: onOpenForeignKeyModal,
      disabled: !selectedColumnId,
      active: Boolean(selectedColumn?.isForeignKey),
    },
  ];

  const keyItems = [
    {
      id: 'primary_key',
      label: 'Primary Key',
      icon: Key,
      accent: 'text-amber-500 dark:text-amber-400',
      activeBg: 'border-amber-500/60 bg-amber-500/15 text-amber-700 dark:text-amber-300',
      onClick: onTogglePrimaryKey,
      active: Boolean(selectedColumn?.isPrimaryKey),
    },
    {
      id: 'unique_key',
      label: 'Unique Key',
      icon: ShieldCheck,
      accent: 'text-emerald-500 dark:text-emerald-400',
      activeBg: 'border-emerald-500/60 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
      onClick: onToggleUnique,
      active: Boolean(selectedColumn?.isUnique),
    },
    {
      id: 'index',
      label: 'Index',
      icon: ListFilter,
      accent: 'text-cyan-500 dark:text-cyan-400',
      activeBg: 'border-cyan-500/60 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300',
      onClick: onToggleIndex,
      active: Boolean(selectedColumn?.isIndexed),
    },
    {
      id: 'constraints',
      label: 'NOT NULL',
      icon: Layers,
      accent: 'text-violet-500 dark:text-violet-300',
      activeBg: 'border-violet-500/60 bg-violet-500/15 text-violet-700 dark:text-violet-300',
      onClick: onToggleNotNull,
      active: Boolean(selectedColumn?.isNotNull),
    },
  ];

  const canvaActionTiles = [
    {
      id: 'undo',
      label: 'Undo',
      title: 'Undo (Ctrl+Z)',
      icon: Undo2,
      accent: 'text-slate-300',
      onClick: onUndo,
      disabled: !canUndo,
      active: false,
    },
    {
      id: 'redo',
      label: 'Redo',
      title: 'Redo (Ctrl+Shift+Z)',
      icon: Redo2,
      accent: 'text-slate-300',
      onClick: onRedo,
      disabled: !canRedo,
      active: false,
    },
    {
      id: 'new_tab',
      label: 'New Tab',
      title: 'Open new workspace tab',
      icon: Plus,
      accent: 'text-violet-400',
      onClick: onOpenNewTab,
      disabled: false,
      active: false,
    },
    {
      id: 'new_session',
      label: 'New Space',
      title: 'Save current & start fresh session',
      icon: FilePlus2,
      accent: 'text-emerald-400',
      onClick: onNewSession,
      disabled: false,
      active: false,
    },
    {
      id: 'download_sql',
      label: 'SQL File',
      title: `Download ${dialect.toUpperCase()} SQL script`,
      icon: Download,
      accent: 'text-emerald-400',
      onClick: onDownloadSql,
      disabled: false,
      active: false,
    },
    {
      id: 'export_pdf',
      label: 'PDF',
      title: 'Export diagram as PDF',
      icon: FileText,
      accent: 'text-violet-400',
      onClick: onExportPdf,
      disabled: false,
      active: false,
    },
    {
      id: 'export_png',
      label: 'PNG',
      title: 'Export diagram as PNG image',
      icon: FileImage,
      accent: 'text-sky-400',
      onClick: onExportPng,
      disabled: false,
      active: false,
    },
    {
      id: 'import_file',
      label: 'Import File',
      title: 'Import HTML, CSV, JSON or SQL file',
      icon: Upload,
      accent: 'text-sky-400',
      onClick: onImportFile,
      disabled: false,
      active: false,
    },
    {
      id: 'import_folder',
      label: 'Folder',
      title: 'Import full project folder',
      icon: FolderInput,
      accent: 'text-emerald-400',
      onClick: onImportFolder,
      disabled: false,
      active: false,
    },
    {
      id: 'attach_image',
      label: 'Image',
      title: 'Attach or insert image into table',
      icon: ImagePlus,
      accent: 'text-violet-400',
      onClick: onAttachImage,
      disabled: false,
      active: false,
    },
    {
      id: 'export_json',
      label: 'JSON',
      title: 'Export JSON schema',
      icon: Code2,
      accent: 'text-amber-400',
      onClick: onExportJson,
      disabled: false,
      active: false,
    },
    {
      id: 'export_csv',
      label: 'CSV',
      title: 'Export selected table CSV',
      icon: FileSpreadsheet,
      accent: 'text-cyan-400',
      onClick: onExportCsv,
      disabled: false,
      active: false,
    },
    {
      id: 'live_code',
      label: 'Live Code',
      title: 'Toggle Live SQL / Code Editor',
      icon: TerminalSquare,
      accent: 'text-sky-400',
      onClick: onToggleLiveSql,
      disabled: false,
      active: showLiveSql,
    },
    {
      id: 'live_link',
      label: 'Live Link',
      title: 'Link login/storefront page to table',
      icon: Link2,
      accent: 'text-emerald-400',
      onClick: onOpenLiveLink,
      disabled: false,
      active: false,
    },
    {
      id: 'mysql_server',
      label: 'MySQL',
      title: 'Open MySQL 8.4 Server Workbench',
      icon: Server,
      accent: 'text-sky-400',
      onClick: onOpenMysqlServer,
      disabled: false,
      active: false,
    },
    {
      id: 'space_tables',
      label: 'Auto Space',
      title: 'Arrange tables cleanly',
      icon: LayoutGrid,
      accent: 'text-emerald-400',
      onClick: onAutoSpaceTables,
      disabled: false,
      active: false,
    },
    {
      id: 'index_mgr',
      label: 'Indexes',
      title: 'Manage composite & unique indexes',
      icon: ListFilter,
      accent: 'text-cyan-400',
      onClick: onToggleIndexDrawer,
      disabled: false,
      active: showIndexDrawer,
    },
    {
      id: 'ai_connect',
      label: 'AI Link',
      title: 'AI Connections analyzer',
      icon: Network,
      accent: 'text-violet-400',
      onClick: onOpenAiConnections,
      disabled: false,
      active: false,
    },
    {
      id: 'analysis_ai',
      label: 'Scan AI',
      title: 'Analysis & Project AI',
      icon: Sparkles,
      accent: 'text-sky-400',
      onClick: onOpenAnalysisAi,
      disabled: false,
      active: false,
    },
    {
      id: 'minimap',
      label: 'Map',
      title: 'Toggle canvas minimap',
      icon: MapIcon,
      accent: 'text-sky-400',
      onClick: onToggleMiniMap,
      disabled: false,
      active: showMiniMap,
    },
    {
      id: 'fk_filter',
      label: 'FK Only',
      title: 'Show only FK-connected tables',
      icon: Filter,
      accent: 'text-cyan-400',
      onClick: onToggleFkConnectedOnly,
      disabled: false,
      active: fkConnectedOnly,
    },
    {
      id: 'show_modules',
      label: 'All Tables',
      title: 'Show/Hide optional Show All Tables & Modules bar',
      icon: Eye,
      accent: 'text-violet-400',
      onClick: onToggleModuleBar,
      disabled: false,
      active: showModuleBar,
    },
    {
      id: 'ui_adjuster',
      label: 'Adjust UI',
      title: 'Adjust panel widths, workbench height & UI scale',
      icon: SlidersHorizontal,
      accent: 'text-violet-400',
      onClick: onOpenUiAdjuster,
      disabled: false,
      active: false,
    },
    {
      id: 'clear_tables',
      label: 'Clear Tbls',
      title: 'Clear all tables in active workspace',
      icon: Trash2,
      accent: 'text-rose-400',
      onClick: onClearAllTables,
      disabled: tables.length === 0,
      active: false,
    },
  ];

  const drawerHeadingMap: Record<SidebarRailTab, string> = {
    components: 'Components',
    actions: 'Canva Tools & Logos',
    spaces: 'Workspaces',
    templates: 'Table Templates',
    tables: 'Tables Outline',
  };

  return (
    <aside
      aria-label="Database Components"
      data-testid="components-sidebar"
      data-sidebar-density={density}
      data-component-scale={componentScale}
      style={width ? { width } : undefined}
      className="w-[316px] shrink-0 h-full border-r border-slate-200 dark:border-[#1E223D] bg-white/95 dark:bg-[#0B0D18] backdrop-blur-md flex overflow-hidden"
    >
      {/* Far-left Canva-Style Vertical Icon Menu Rail */}
      <nav
        aria-label="Studio Component Rail"
        data-testid="canva-left-menu-rail"
        className="w-[58px] shrink-0 h-full border-r border-slate-200 dark:border-[#1E223D] bg-slate-100/90 dark:bg-[#080A14] py-2 px-1.5 flex flex-col items-center gap-1.5 overflow-y-auto no-scrollbar"
      >
        <button
          type="button"
          data-testid="rail-tab-components"
          onClick={() => setRailTab('components')}
          title="Components & Schema Elements"
          className={`w-11 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[9px] font-medium transition-all shrink-0 ${
            railTab === 'components'
              ? 'bg-gradient-to-br from-[#7C3AED] to-[#9333EA] text-white shadow-[0_0_16px_rgba(124,58,237,0.45)]'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-[#14182D]'
          }`}
        >
          <LayoutGrid className="w-4 h-4 shrink-0" />
          <span className="truncate max-w-[44px]">Build</span>
        </button>

        <button
          type="button"
          data-testid="rail-tab-actions"
          onClick={() => setRailTab('actions')}
          title="Icon Actions, Import, Export & Tools"
          className={`w-11 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[9px] font-medium transition-all shrink-0 ${
            railTab === 'actions'
              ? 'bg-gradient-to-br from-[#7C3AED] to-[#9333EA] text-white shadow-[0_0_16px_rgba(124,58,237,0.45)]'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-[#14182D]'
          }`}
        >
          <Wrench className="w-4 h-4 shrink-0" />
          <span className="truncate max-w-[44px]">Tools</span>
        </button>

        <button
          type="button"
          data-testid="rail-tab-spaces"
          onClick={() => setRailTab('spaces')}
          title={`Workspaces (${tabs.length})`}
          className={`w-11 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[9px] font-medium transition-all shrink-0 relative ${
            railTab === 'spaces'
              ? 'bg-gradient-to-br from-[#7C3AED] to-[#9333EA] text-white shadow-[0_0_16px_rgba(124,58,237,0.45)]'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-[#14182D]'
          }`}
        >
          <Layers className="w-4 h-4 shrink-0" />
          <span className="truncate max-w-[44px]">Spaces</span>
          {tabs.length > 0 && (
            <span className="absolute -top-0.5 right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-violet-500 text-white text-[8px] font-mono flex items-center justify-center">
              {tabs.length}
            </span>
          )}
        </button>

        <button
          type="button"
          data-testid="rail-tab-templates"
          onClick={() => setRailTab('templates')}
          title="Table Templates"
          className={`w-11 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[9px] font-medium transition-all shrink-0 ${
            railTab === 'templates'
              ? 'bg-gradient-to-br from-[#7C3AED] to-[#9333EA] text-white shadow-[0_0_16px_rgba(124,58,237,0.45)]'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-[#14182D]'
          }`}
        >
          <Sparkles className="w-4 h-4 shrink-0" />
          <span className="truncate max-w-[44px]">Preset</span>
        </button>

        <button
          type="button"
          data-testid="rail-tab-tables"
          onClick={() => setRailTab('tables')}
          title="Tables Outline"
          className={`w-11 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[9px] font-medium transition-all shrink-0 ${
            railTab === 'tables'
              ? 'bg-gradient-to-br from-[#7C3AED] to-[#9333EA] text-white shadow-[0_0_16px_rgba(124,58,237,0.45)]'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-[#14182D]'
          }`}
        >
          <Database className="w-4 h-4 shrink-0" />
          <span className="truncate max-w-[44px]">Tables</span>
        </button>

        {onOpenDataFlow && (
          <button
            type="button"
            onClick={onOpenDataFlow}
            title="Visual Data Flow Architecture"
            className="w-11 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[9px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-violet-300 hover:bg-slate-200/60 dark:hover:bg-[#14182D] transition-colors shrink-0"
          >
            <GitFork className="w-4 h-4 shrink-0" />
            <span className="truncate max-w-[44px]">Flow</span>
          </button>
        )}

        {onOpenLivePreview && (
          <button
            type="button"
            data-testid="rail-live-preview-btn"
            onClick={onOpenLivePreview}
            title="Live Split Preview (Database ↔ UI)"
            className="w-11 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[9px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-cyan-300 hover:bg-slate-200/60 dark:hover:bg-[#14182D] transition-colors shrink-0"
          >
            <Eye className="w-4 h-4 shrink-0" />
            <span className="truncate max-w-[44px]">Preview</span>
          </button>
        )}

        {onOpenProjectBrain && (
          <button
            type="button"
            onClick={onOpenProjectBrain}
            title="AI Project Brain & Security Auditor"
            className="w-11 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[9px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-violet-300 hover:bg-slate-200/60 dark:hover:bg-[#14182D] transition-colors shrink-0"
          >
            <Brain className="w-4 h-4 shrink-0" />
            <span className="truncate max-w-[44px]">Brain</span>
          </button>
        )}

        {/* Quick Logo-Only Rail Actions */}
        <div className="w-full pt-1.5 mt-1 border-t border-slate-200 dark:border-[#1E223D] flex flex-col items-center gap-1">
          <div className="grid grid-cols-2 gap-1 w-full px-0.5">
            {onUndo && (
              <button
                type="button"
                onClick={onUndo}
                disabled={!canUndo}
                aria-label="Undo"
                title="Undo (Ctrl+Z)"
                className="h-6 rounded-md border border-slate-200 dark:border-[#222845] bg-white/80 dark:bg-[#101426] text-slate-600 dark:text-slate-300 hover:border-violet-500 disabled:opacity-35 flex items-center justify-center"
              >
                <Undo2 className="w-3 h-3" />
              </button>
            )}
            {onRedo && (
              <button
                type="button"
                onClick={onRedo}
                disabled={!canRedo}
                aria-label="Redo"
                title="Redo (Ctrl+Shift+Z)"
                className="h-6 rounded-md border border-slate-200 dark:border-[#222845] bg-white/80 dark:bg-[#101426] text-slate-600 dark:text-slate-300 hover:border-violet-500 disabled:opacity-35 flex items-center justify-center"
              >
                <Redo2 className="w-3 h-3" />
              </button>
            )}
          </div>

          {onOpenNewTab && (
            <button
              type="button"
              onClick={onOpenNewTab}
              aria-label="New workspace tab"
              title="New Workspace Tab"
              className="w-9 h-7 rounded-lg border border-slate-200 dark:border-[#222845] bg-white/80 dark:bg-[#101426] text-violet-500 dark:text-violet-300 hover:border-violet-500 flex items-center justify-center"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          )}

          {onDownloadSql && (
            <button
              type="button"
              onClick={onDownloadSql}
              aria-label="Download SQL script"
              title={`Download ${dialect.toUpperCase()} SQL Script`}
              className="w-9 h-7 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500/20 flex items-center justify-center"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          )}

          {onImportFile && (
            <button
              type="button"
              onClick={onImportFile}
              aria-label="Import file"
              title="Import HTML, CSV, JSON or SQL File"
              className="w-9 h-7 rounded-lg border border-slate-200 dark:border-[#222845] bg-white/80 dark:bg-[#101426] text-sky-500 dark:text-sky-300 hover:border-sky-400 flex items-center justify-center"
            >
              <Upload className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="mt-auto pt-1.5 flex flex-col items-center gap-1 w-full">
          {onOpenUiAdjuster && (
            <button
              type="button"
              onClick={onOpenUiAdjuster}
              aria-label="Adjust UI components"
              title="Adjust UI Panels & Component Size"
              className="w-9 h-7 rounded-lg text-slate-500 dark:text-slate-400 hover:text-violet-400 hover:bg-slate-200/60 dark:hover:bg-[#14182D] flex items-center justify-center"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>
          )}
          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
              title={theme === 'dark' ? 'Light Theme' : 'Dark Theme'}
              className="w-9 h-7 rounded-lg text-slate-500 dark:text-slate-400 hover:text-violet-400 hover:bg-slate-200/60 dark:hover:bg-[#14182D] flex items-center justify-center"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          )}
          {onOpenProjects && (
            <button
              type="button"
              onClick={onOpenProjects}
              title="Saved Projects"
              aria-label="Saved Projects"
              className="w-11 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[9px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-violet-300 hover:bg-slate-200/60 dark:hover:bg-[#14182D] transition-colors"
            >
              <FolderOpen className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-[44px]">Projects</span>
            </button>
          )}
        </div>
      </nav>

      {/* Main Canva-Style Drawer */}
      <div className="flex-1 min-w-0 h-full overflow-y-auto flex flex-col">
        <div className="p-3 border-b border-slate-200 dark:border-[#1E223D] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
              {drawerHeadingMap[railTab]}
            </h2>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close components panel"
                title="Close components panel"
                className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-[#161B33] transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Search box */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="components-sidebar-search"
              name="componentsFilter"
              type="text"
              value={drawerFilter}
              onChange={(e) => setDrawerFilter(e.target.value)}
              placeholder="Search components..."
              aria-label="Filter components, templates and tables"
              className="w-full h-8 pl-8 pr-2.5 text-xs rounded-xl border border-slate-200 dark:border-[#242A4A] bg-slate-50 dark:bg-[#111528] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-violet-500"
            />
          </div>

          {/* Violet-bordered Segmented Switcher (Schema UI | Tools | Templates) */}
          <div className="grid grid-cols-3 p-0.5 rounded-xl border border-violet-500/45 bg-slate-100 dark:bg-[#0D1021]">
            <button
              type="button"
              onClick={() => setRailTab('components')}
              className={`py-1 rounded-[9px] text-[10.5px] font-semibold transition-all ${
                railTab === 'components'
                  ? 'bg-gradient-to-r from-[#7C3AED] to-[#8B5CF6] text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Schema UI
            </button>
            <button
              type="button"
              onClick={() => setRailTab('actions')}
              className={`py-1 rounded-[9px] text-[10.5px] font-semibold transition-all ${
                railTab === 'actions'
                  ? 'bg-gradient-to-r from-[#7C3AED] to-[#8B5CF6] text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Actions
            </button>
            <button
              type="button"
              onClick={() => setRailTab('templates')}
              className={`py-1 rounded-[9px] text-[10.5px] font-semibold transition-all ${
                railTab === 'templates'
                  ? 'bg-gradient-to-r from-[#7C3AED] to-[#8B5CF6] text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Templates
            </button>
          </div>
        </div>

        {/* Canva-style Actions & Icon Tools Tab */}
        {railTab === 'actions' && (
          <div className="p-3 space-y-3 border-b border-slate-200 dark:border-[#1E223D]">
            {onChangeDialect && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  SQL Engine
                </span>
                <select
                  aria-label="Left drawer SQL dialect"
                  value={dialect}
                  onChange={(e) => onChangeDialect(e.target.value as SqlDialect)}
                  className="h-7 px-2 text-[11px] font-mono rounded-lg border border-slate-200 dark:border-[#242A4A] bg-slate-50 dark:bg-[#111528] text-slate-800 dark:text-slate-200"
                >
                  <option value="sqlite">SQLite</option>
                  <option value="mysql">MySQL</option>
                  <option value="postgresql">PostgreSQL</option>
                </select>
              </div>
            )}

            <div className={`grid ${tileGridClass} gap-1.5`}>
              {canvaActionTiles
                .filter(
                  (item) =>
                    !normalizedFilter ||
                    item.label.toLowerCase().includes(normalizedFilter) ||
                    item.title.toLowerCase().includes(normalizedFilter)
                )
                .map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={item.disabled || !item.onClick}
                      onClick={item.onClick}
                      title={item.title}
                      aria-label={item.title}
                      className={`flex flex-col items-center justify-center gap-1 px-1 ${tileHeightClass} rounded-xl border ${tileTextClass} font-medium transition-all ${
                        item.disabled
                          ? 'border-slate-200/70 dark:border-[#1B2038] text-slate-400 dark:text-slate-600 bg-slate-50/50 dark:bg-[#0E1120]/50'
                          : item.active
                            ? 'border-violet-500/70 bg-violet-500/15 text-violet-700 dark:text-violet-200 shadow-[0_0_12px_rgba(124,58,237,0.2)]'
                            : 'border-slate-200 dark:border-[#232946] bg-slate-50/80 dark:bg-[#12162B] text-slate-700 dark:text-slate-200 hover:border-violet-500/70 hover:bg-white dark:hover:bg-[#171C36]'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${item.disabled ? 'opacity-40' : item.accent}`} />
                      <span className="text-center leading-[1.15] whitespace-normal break-words max-w-full">
                        {item.label}
                      </span>
                    </button>
                  );
                })}
            </div>

            {/* Ultimate Pro Studio Tools row inside Actions */}
            {(onOpenTimeMachine ||
              onOpenPerfLab ||
              onOpenMcpCenter ||
              onOpenAiAgent ||
              onOpenQrDownload ||
              onOpenHackerPentest ||
              onOpenAiSettings ||
              onOpenLivePreview) && (
              <div className="pt-2 border-t border-slate-200 dark:border-[#1E223D] grid grid-cols-3 gap-1.5">
                {onOpenTimeMachine && (
                  <button
                    type="button"
                    onClick={onOpenTimeMachine}
                    title="Database Time Machine & Schema Diff"
                    className="flex flex-col items-center justify-center gap-1 px-1 py-2 rounded-xl border border-violet-500/35 bg-violet-500/10 text-violet-700 dark:text-violet-300 hover:bg-violet-500/20 text-[10px] font-medium"
                  >
                    <History className="w-4 h-4 shrink-0" />
                    <span>History</span>
                  </button>
                )}
                {onOpenPerfLab && (
                  <button
                    type="button"
                    onClick={onOpenPerfLab}
                    title="Performance Lab & Auto Docs"
                    className="flex flex-col items-center justify-center gap-1 px-1 py-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 text-[10px] font-medium"
                  >
                    <Gauge className="w-4 h-4 shrink-0" />
                    <span>Perf Lab</span>
                  </button>
                )}
                {onOpenMcpCenter && (
                  <button
                    type="button"
                    onClick={onOpenMcpCenter}
                    title="MCP AI Control Center"
                    className="flex flex-col items-center justify-center gap-1 px-1 py-2 rounded-xl border border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 text-[10px] font-medium"
                  >
                    <Bot className="w-4 h-4 shrink-0" />
                    <span>MCP</span>
                  </button>
                )}
                {onOpenAiAgent && (
                  <button
                    type="button"
                    data-testid="sidebar-ai-agent-btn"
                    onClick={onOpenAiAgent}
                    title="AI Error Fixer & Security Auto-Repair Agent"
                    className="flex flex-col items-center justify-center gap-1 px-1 py-2 rounded-xl border border-fuchsia-500/35 bg-fuchsia-500/10 text-fuchsia-700 dark:text-fuchsia-300 hover:bg-fuchsia-500/20 text-[10px] font-medium"
                  >
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <span>AI Agent</span>
                  </button>
                )}
                {onOpenHackerPentest && (
                  <button
                    type="button"
                    data-testid="sidebar-pentest-btn"
                    onClick={onOpenHackerPentest}
                    title="AI Hacker Red-Team Security Pentester"
                    className="flex flex-col items-center justify-center gap-1 px-1 py-2 rounded-xl border border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 text-[10px] font-medium"
                  >
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>Pentest</span>
                  </button>
                )}
                {onOpenQrDownload && (
                  <button
                    type="button"
                    data-testid="sidebar-qr-btn"
                    onClick={onOpenQrDownload}
                    title="QR Code Mobile Database Download"
                    className="flex flex-col items-center justify-center gap-1 px-1 py-2 rounded-xl border border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 text-[10px] font-medium"
                  >
                    <QrCode className="w-4 h-4 shrink-0" />
                    <span>QR Sync</span>
                  </button>
                )}
                {onOpenLivePreview && (
                  <button
                    type="button"
                    data-testid="sidebar-live-preview-btn"
                    onClick={onOpenLivePreview}
                    title="Live Split Preview (Database ↔ App UI)"
                    className="flex flex-col items-center justify-center gap-1 px-1 py-2 rounded-xl border border-cyan-500/35 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/20 text-[10px] font-medium"
                  >
                    <Eye className="w-4 h-4 shrink-0" />
                    <span>Live UI</span>
                  </button>
                )}
                {onOpenAiSettings && (
                  <button
                    type="button"
                    data-testid="sidebar-ai-settings-btn"
                    onClick={onOpenAiSettings}
                    title="AI Engine & API Key Settings"
                    className="flex flex-col items-center justify-center gap-1 px-1 py-2 rounded-xl border border-indigo-500/35 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/20 text-[10px] font-medium"
                  >
                    <Cpu className="w-4 h-4 shrink-0" />
                    <span>AI Engine</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Workspace Spaces inside Left Sidebar */}
        {railTab === 'spaces' && (
          <div className="p-3 space-y-2.5 border-b border-slate-200 dark:border-[#1E223D]">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Active Spaces ({tabs.length})
              </span>
              <div className="flex items-center gap-1">
                {onOpenNewTab && (
                  <button
                    type="button"
                    onClick={onOpenNewTab}
                    aria-label="New workspace tab"
                    title="New Workspace Tab"
                    className="w-7 h-7 rounded-lg border border-violet-500/40 bg-violet-500/15 text-violet-600 dark:text-violet-300 hover:bg-violet-500/25 flex items-center justify-center"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                )}
                {onNewSession && (
                  <button
                    type="button"
                    onClick={onNewSession}
                    aria-label="New blank session"
                    title="New Session"
                    className="w-7 h-7 rounded-lg border border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500/25 flex items-center justify-center"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                  </button>
                )}
                {onClearAllTabs && (
                  <button
                    type="button"
                    onClick={onClearAllTabs}
                    aria-label="Clear all tabs"
                    title="Clear All Workspace Tabs"
                    className="w-7 h-7 rounded-lg border border-slate-200 dark:border-[#252B48] text-slate-500 dark:text-slate-400 hover:text-rose-400 hover:border-rose-500/50 flex items-center justify-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              {tabs.map((tab) => {
                const isActive = tab.id === activeTabId;
                return (
                  <div
                    key={tab.id}
                    className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-xs transition-colors ${
                      isActive
                        ? 'border-violet-500/60 bg-violet-500/15 text-slate-900 dark:text-white font-semibold'
                        : 'border-slate-200 dark:border-[#232946] bg-slate-50/70 dark:bg-[#12162B] text-slate-700 dark:text-slate-300 hover:border-violet-500/50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectTab?.(tab.id)}
                      className="flex-1 min-w-0 text-left flex items-center justify-between gap-2"
                    >
                      <span className="truncate">{tab.name}</span>
                      <span className="font-mono text-[10px] text-slate-400 shrink-0">
                        {tab.tables.length}t · {tab.dialect.toUpperCase()}
                      </span>
                    </button>
                    {onCloseTab && (
                      <button
                        type="button"
                        onClick={() => onCloseTab(tab.id)}
                        aria-label={`Close workspace ${tab.name}`}
                        className="p-0.5 rounded text-slate-400 hover:text-rose-400 shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {onToggleModuleBar && (
              <div className="pt-2 border-t border-slate-200 dark:border-[#1E223D] flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-600 dark:text-slate-300">
                  Show All Tables Bar
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onToggleModuleBar();
                    if (!showModuleBar) onShowAllTables?.();
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[10.5px] font-semibold transition-colors ${
                    showModuleBar
                      ? 'bg-violet-600 text-white'
                      : 'border border-slate-300 dark:border-[#252B48] text-slate-500 dark:text-slate-300'
                  }`}
                >
                  {showModuleBar ? 'Enabled' : 'Hidden'}
                </button>
              </div>
            )}
          </div>
        )}

        {railTab === 'components' && (
          <>
            <div className="p-3 border-b border-slate-200 dark:border-[#1E223D] space-y-3">
              {/* Primary Builder Action */}
              <button
                type="button"
                draggable
                onDragStart={(e) => handleDragStart(e, 'create_table')}
                onClick={onCreateTable}
                title="Click to create a table or drag onto canvas"
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-[#7C3AED] to-[#9333EA] hover:brightness-110 text-white shadow-[0_4px_18px_rgba(124,58,237,0.38)] transition-all whitespace-nowrap"
              >
                <PlusSquare className="w-4 h-4 shrink-0" />
                <span>Create Table</span>
              </button>

              {/* Tiled Structure Grid */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  <span>Structure</span>
                  <span className="font-mono tabular-nums">{structureItems.length}</span>
                </div>
                <div className={`grid ${tileGridClass} gap-1.5`}>
                  {structureItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={item.onClick}
                        title={item.disabled ? 'Select a column on the canvas first' : item.label}
                        className={`flex flex-col items-center justify-center gap-1 px-1 ${tileHeightClass} rounded-xl border ${tileTextClass} font-medium transition-all ${
                          item.disabled
                            ? 'border-slate-200/70 dark:border-[#1B2038] text-slate-400 dark:text-slate-600 bg-slate-50/50 dark:bg-[#0E1120]/50'
                            : item.active
                              ? 'border-violet-500/70 bg-violet-500/15 text-violet-700 dark:text-violet-200 shadow-[0_0_12px_rgba(124,58,237,0.2)]'
                              : 'border-slate-200 dark:border-[#232946] bg-slate-50/80 dark:bg-[#12162B] text-slate-700 dark:text-slate-200 hover:border-violet-500/70 hover:bg-white dark:hover:bg-[#171C36]'
                        }`}
                      >
                        <Icon className={`w-4 h-4 shrink-0 ${item.disabled ? 'opacity-40' : item.accent}`} />
                        <span className="text-center leading-[1.15] whitespace-normal break-words max-w-full">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Tiled Keys & Constraints Grid */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Keys & Constraints
                  </span>
                  {selectedColumn && (
                    <span className="text-[10px] font-mono text-violet-600 dark:text-violet-300 truncate max-w-[90px]">
                      {selectedColumn.name}
                    </span>
                  )}
                </div>
                <div className={`grid ${tileGridClass} gap-1.5`}>
                  {keyItems.map((item) => {
                    const Icon = item.icon;
                    const disabled = !selectedColumnId;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={item.onClick}
                        title={disabled ? 'Select a column on the canvas first' : `Toggle ${item.label}`}
                        className={`flex flex-col items-center justify-center gap-1 px-1 ${tileHeightClass} rounded-xl border ${tileTextClass} font-medium transition-all ${
                          disabled
                            ? 'border-slate-200/70 dark:border-[#1B2038] text-slate-400 dark:text-slate-600 bg-slate-50/50 dark:bg-[#0E1120]/50'
                            : item.active
                              ? item.activeBg
                              : 'border-slate-200 dark:border-[#232946] bg-slate-50/80 dark:bg-[#12162B] text-slate-700 dark:text-slate-200 hover:border-violet-500/70 hover:bg-white dark:hover:bg-[#171C36]'
                        }`}
                      >
                        <Icon className={`w-4 h-4 shrink-0 ${disabled ? 'opacity-40' : item.accent}`} />
                        <span className="text-center leading-[1.15] whitespace-normal break-words max-w-full">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Table Templates Quick Preview */}
            <div className="p-3 border-b border-slate-200 dark:border-[#1E223D]">
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Table Templates
                </h2>
                <Sparkles className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
              </div>
              <div className={templatesGridClass}>
                {filteredTemplates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    draggable
                    onDragStart={(e) => handleDragStart(e, 'template', tpl.id)}
                    onClick={() => onApplyTemplate(tpl)}
                    className="w-full p-2 rounded-xl border border-slate-200 dark:border-[#232946] bg-slate-50/70 dark:bg-[#12162B] hover:border-violet-500/70 hover:bg-white dark:hover:bg-[#171C36] text-left transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                        {tpl.name}
                      </span>
                      <span className="text-[10px] font-mono tabular-nums text-violet-400 shrink-0">
                        {tpl.table.columns.length}c
                      </span>
                    </div>
                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                      {tpl.description}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {railTab === 'templates' && (
          <div className="p-3 border-b border-slate-200 dark:border-[#1E223D] space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Table Templates ({filteredTemplates.length})
              </h2>
              <Sparkles className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
            </div>
            <div className={templatesGridClass}>
              {filteredTemplates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  draggable
                  onDragStart={(e) => handleDragStart(e, 'template', tpl.id)}
                  onClick={() => onApplyTemplate(tpl)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-[#232946] bg-slate-50/70 dark:bg-[#12162B] hover:border-violet-500/70 hover:bg-white dark:hover:bg-[#171C36] text-left transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {tpl.name}
                    </span>
                    <span className="text-[10px] font-mono tabular-nums text-violet-400 shrink-0">
                      {tpl.table.columns.length}c
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {tpl.description}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Tables Outline */}
        <div className="p-3 flex-1">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
            Tables ({filteredTables.length})
          </h2>
          <div className={tablesOutlineClass}>
            {filteredTables.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectTable(t.id)}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border text-xs transition-colors ${
                  selectedTableId === t.id
                    ? 'border-violet-500/60 bg-violet-500/15 text-violet-700 dark:text-violet-200 font-medium'
                    : 'border-transparent text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#14182D]'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <Database className="w-3.5 h-3.5 shrink-0" style={{ color: t.accentColor }} />
                  <span className="truncate">{t.name}</span>
                </span>
                <span className="font-mono tabular-nums text-[11px] text-slate-400">
                  {t.columns.length}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
}
