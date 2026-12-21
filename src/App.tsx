import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { toPng } from 'html-to-image';
import {
  AlertTriangle,
  Bot,
  Brain,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Cpu,
  Database,
  Download,
  Eye,
  FilePlus2,
  FileText,
  Filter,
  FolderOpen,
  Gauge,
  GitBranch,
  GripVertical,
  History,
  Image,
  Keyboard,
  Layers,
  LayoutGrid,
  Link2,
  ListFilter,
  Map as MapIcon,
  Mic,
  Moon,
  MoreVertical,
  Network,
  PanelLeft,
  PanelLeftClose,
  PanelRight,
  PanelRightClose,
  PanelTopClose,
  Plus,
  QrCode,
  Radio,
  Redo2,
  RotateCcw,
  Save,
  Search,
  Server,
  Settings,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Sun,
  TerminalSquare,
  Trash2,
  Undo2,
  Upload,
  User as UserIcon,
  Wrench,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AiErrorFixerModal } from './components/AiErrorFixerModal';
import { AiModelSettingsModal, type AiEngineSettings } from './components/AiModelSettingsModal';
import { BottomWorkbenchPanel } from './components/BottomWorkbenchPanel';
import { CodeConverterPanel } from './components/CodeConverterPanel';
import { ComponentsSidebar, type SidebarRailTab } from './components/ComponentsSidebar';
import { ContextMenu, ContextMenuState } from './components/ContextMenu';
import { DataFlowCanvas } from './components/DataFlowCanvas';
import { ErdLegendModal } from './components/ErdLegendModal';
import { HackerSecurityTeamModal } from './components/HackerSecurityTeamModal';
import { IndexManagerDrawer } from './components/IndexManagerDrawer';
import { InstallAppModal } from './components/InstallAppModal';
import { LiveLinkModal } from './components/LiveLinkModal';
import { LivePreviewSplitView } from './components/LivePreviewSplitView';
import { LiveVoiceDrawer, type LiveVoiceStatus } from './components/LiveVoiceDrawer';
import { McpControlModal } from './components/McpControlModal';
import { MobileStudioShell } from './components/MobileStudioShell';
import {
  AddImageModal,
  AiConnectionsModal,
  AiSchemaModal,
  FolderSummaryModal,
  ForeignKeyModal,
  ProjectsExportModal,
} from './components/Modals';
import { MysqlServerModal } from './components/MysqlServerModal';
import { PerformanceAnalyticsModal } from './components/PerformanceAnalyticsModal';
import {
  ProjectIntelligenceModal,
  type RepairRollbackEntry,
} from './components/ProjectIntelligenceModal';
import { PropertiesSidebar } from './components/PropertiesSidebar';
import { QrDownloadModal } from './components/QrDownloadModal';
import { QuickTextChatPopup } from './components/QuickTextChatPopup';
import { SafeImage } from './components/SafeImage';
import { TimeMachineDiffModal } from './components/TimeMachineDiffModal';
import { UserProfileModal, type UserProfileData } from './components/UserProfileModal';
import { CanvasZoomCommand, WorkspaceCanvas } from './components/WorkspaceCanvas';
import { usePwaInstall } from './hooks/usePwaInstall';
import { normalizeAssetPath, sanitizeAvatarUrl } from './engine/imageResolver';
import { checkBackendAvailable, checkGeminiHttpAvailable, safeJsonFetch } from './lib/backendStatus';
import { buildConnectedProjectZipBlob, triggerZipBlobDownload } from './engine/projectZipExporter';
import { hardenDatabaseProject, runUnifiedFixAndHarden } from './engine/securityPentester';
import {
  executeQuickVoicePhrase,
  executeVoiceToolAction,
  VOICE_LANGUAGES,
  VOICE_QUICK_COMMANDS,
  type VoiceLanguageCode,
  type VoicePreviewAnchorInfo,
  type VoicePreviewContext,
  type VoiceToolExecutionResult,
} from './engine/voiceActions';
import {
  convertProjectToFormat,
  generateCsvExport,
  generateHtmlPreview,
  generateJsonExport,
} from './engine/codeConverter';
import {
  analyzeCsvFile,
  analyzeHtmlFile,
  analyzeJsonArrayOrSchema,
  analyzeSqlFile,
  inferColumnDataType,
} from './engine/fileAnalyzer';
import {
  analyzeProjectFolder,
  FolderFileInput,
  mergeImportedTablesWithProject,
} from './engine/folderAnalyzer';
import { LIVE_CODE_SYNC_SUPPORTED_FORMATS, syncSchemaFromLiveCode } from './engine/liveCodeSync';
import { linkEntireProjectToDatabase } from './engine/liveLink';
import {
  createDefaultUniversityProject,
  createEcommerceStarterProject,
  instantiateTemplate,
  TABLE_COLOR_PRESETS,
  TABLE_TEMPLATES,
} from './engine/schemaPresets';
import { applyLivePreviewValuesToTable, extractPreviewPages } from './engine/livePreviewBuilder';
import {
  applyAiConnectionsPlan,
  areTypesCompatible,
  computeSchemaHealth,
  DEFAULT_VALIDATION_RULES,
  detectRelationships,
  validateNewRelationship,
  validateSchema,
} from './engine/schemaValidator';
import {
  arrangeTablesStepByStep,
  calculateOptimalTableWidth,
  clampAdjustableUiPreferences,
  getDefaultUiPreferences,
  getTableDimensions,
  resolveTableOverlaps,
  type UiComponentScale,
} from './engine/layoutUtils';
import { exportSchemaDiagramToPdf } from './engine/pdfExporter';
import {
  exportDocumentationPdf,
  generateHtmlDocumentation,
  generateMarkdownDocumentation,
} from './engine/docGenerator';
import {
  applyIndexRecommendation,
  type IndexRecommendation,
} from './engine/performanceAnalyzer';
import {
  applyAuditFindingRepair,
  filterTablesByModule,
  PROJECT_MODULES,
  type AnalyzedSourceFile,
  type AuditFinding,
  type ProjectModuleId,
} from './engine/projectAuditor';
import {
  createSchemaSnapshot,
  generateSyntheticRowsForTable,
  restoreSchemaFromSnapshot,
  type SchemaSnapshot,
} from './engine/schemaTimeMachine';
import { generateFullSql, getSqlDownloadFilename } from './engine/sqlGenerator';
import {
  AiConnectionsPlan,
  CellValue,
  CodeFormat,
  COLUMN_DATA_TYPES,
  ColumnDataType,
  ColumnSchema,
  DatabaseProject,
  DetectedRelationship,
  FolderImportStats,
  IndexMethod,
  LiveActivityEvent,
  MysqlObjectsConfig,
  PreviewWireConnection,
  ReferentialAction,
  RelationshipSchema,
  RelationshipType,
  SqlDialect,
  TableIndexSchema,
  TableSchema,
  TableTemplate,
  ValidationIssue,
  ValidationRuleConfig,
} from './types/schema';

const LS_PROJECTS_KEY = 'jarvis_projects_v1';
const LS_ACTIVE_ID_KEY = 'jarvis_active_project_v1';
const LS_OPEN_TABS_KEY = 'jarvis_open_tabs_v1';
const LS_THEME_KEY = 'jarvis_theme_v1';

function loadInitialProjects(): DatabaseProject[] {
  try {
    const raw = localStorage.getItem(LS_PROJECTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return [createDefaultUniversityProject(), createEcommerceStarterProject()];
}

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem(LS_THEME_KEY);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // ignore
    }
    return 'dark';
  });

  const [projects, setProjects] = useState<DatabaseProject[]>(loadInitialProjects);
  const [activeProjectId, setActiveProjectId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(LS_ACTIVE_ID_KEY);
      if (saved) return saved;
    } catch {
      // ignore
    }
    return 'proj_university';
  });

  const [openTabIds, setOpenTabIds] = useState<string[]>(() => {
    try {
      const savedTabs = localStorage.getItem(LS_OPEN_TABS_KEY);
      if (savedTabs) {
        const parsed = JSON.parse(savedTabs);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return [activeProjectId];
  });

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? projects[0],
    [projects, activeProjectId]
  );

  const visibleTabs = useMemo(() => {
    const map = new Map(projects.map((p) => [p.id, p]));
    const resolved = openTabIds.map((id) => map.get(id)).filter((p): p is DatabaseProject => Boolean(p));
    if (resolved.length === 0 && activeProject) return [activeProject];
    if (activeProject && !resolved.some((p) => p.id === activeProject.id)) {
      return [...resolved, activeProject];
    }
    return resolved;
  }, [openTabIds, projects, activeProject]);

  const [historyPast, setHistoryPast] = useState<DatabaseProject[]>([]);
  const [historyFuture, setHistoryFuture] = useState<DatabaseProject[]>([]);

  const [activeView, setActiveView] = useState<'designer' | 'dataflow' | 'converter' | 'livepreview'>('designer');
  const [activeModule, setActiveModule] = useState<ProjectModuleId>('ALL');
  const [analyzedFiles, setAnalyzedFiles] = useState<AnalyzedSourceFile[]>([]);
  const [projectIntelOpen, setProjectIntelOpen] = useState(false);
  const [projectIntelTab, setProjectIntelTab] = useState<'brain' | 'audit' | 'modules'>('brain');
  const [appliedFindingIds, setAppliedFindingIds] = useState<Set<string>>(() => new Set());
  const [repairedHistory, setRepairedHistory] = useState<RepairRollbackEntry[]>([]);
  const [timeMachineOpen, setTimeMachineOpen] = useState(false);
  const [perfModalOpen, setPerfModalOpen] = useState(false);
  const [mcpModalOpen, setMcpModalOpen] = useState(false);
  const [snapshotsByProject, setSnapshotsByProject] = useState<Record<string, SchemaSnapshot[]>>(() => {
    try {
      const raw = localStorage.getItem('jarvis_snapshots_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed as Record<string, SchemaSnapshot[]>;
      }
    } catch {
      // ignore storage errors
    }
    return {};
  });
  const [showLiveSqlDrawer, setShowLiveSqlDrawer] = useState(false);
  const [showIndexDrawer, setShowIndexDrawer] = useState(false);
  const [tailoredQueries, setTailoredQueries] = useState<string>('');
  const [mobileLeftOpen, setMobileLeftOpen] = useState(false);
  const [mobileRightOpen, setMobileRightOpen] = useState(false);
  const [leftSidebarOpen, setLeftSidebarOpen] = useState(true);
  const [rightSidebarOpen, setRightSidebarOpen] = useState(true);
  const [menuBarOpen, setMenuBarOpen] = useState(true);
  const [leftSidebarWidth, setLeftSidebarWidth] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('jarvis_ui_prefs_v1');
      if (saved) return clampAdjustableUiPreferences(JSON.parse(saved)).leftSidebarWidth;
    } catch {
      // ignore
    }
    return getDefaultUiPreferences().leftSidebarWidth;
  });
  const [rightSidebarWidth, setRightSidebarWidth] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('jarvis_ui_prefs_v1');
      if (saved) return clampAdjustableUiPreferences(JSON.parse(saved)).rightSidebarWidth;
    } catch {
      // ignore
    }
    return getDefaultUiPreferences().rightSidebarWidth;
  });
  const [workbenchHeight, setWorkbenchHeight] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('jarvis_ui_prefs_v1');
      if (saved) return clampAdjustableUiPreferences(JSON.parse(saved)).workbenchHeight;
    } catch {
      // ignore
    }
    return getDefaultUiPreferences().workbenchHeight;
  });
  const [componentScale, setComponentScale] = useState<UiComponentScale>(() => {
    try {
      const saved = localStorage.getItem('jarvis_ui_prefs_v1');
      if (saved) return clampAdjustableUiPreferences(JSON.parse(saved)).componentScale;
    } catch {
      // ignore
    }
    return getDefaultUiPreferences().componentScale;
  });
  const [showModuleBar, setShowModuleBar] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('jarvis_ui_prefs_v1');
      if (saved) return clampAdjustableUiPreferences(JSON.parse(saved)).showModuleBar;
    } catch {
      // ignore
    }
    return getDefaultUiPreferences().showModuleBar;
  });
  const [uiAdjusterOpen, setUiAdjusterOpen] = useState(false);
  const [leftRailTab, setLeftRailTab] = useState<SidebarRailTab>('components');
  const [draggedTabId, setDraggedTabId] = useState<string | null>(null);
  const [filesMenuOpen, setFilesMenuOpen] = useState(false);
  const [toolsExpanded, setToolsExpanded] = useState(false);
  const [fkConnectedOnly, setFkConnectedOnly] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [flashingRowIds, setFlashingRowIds] = useState<string[]>([]);
  const flashingRowIdsSet = useMemo(() => new Set(flashingRowIds), [flashingRowIds]);
  const [previewAnchorsRegistry, setPreviewAnchorsRegistry] = useState<VoicePreviewAnchorInfo[]>([]);
  const [externalLiveTestRequest, setExternalLiveTestRequest] = useState<{
    nonce: number;
    values: Record<string, string>;
    pageRoute?: string;
    submit?: boolean;
  } | null>(null);
  const [externalConnectWireRequest, setExternalConnectWireRequest] = useState<{
    nonce: number;
    tableId: string;
    columnId?: string;
    tableName: string;
    columnName?: string;
    uiTarget: string;
    pageRoute?: string;
    color?: string;
  } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(
        'jarvis_ui_prefs_v1',
        JSON.stringify({
          leftSidebarWidth,
          rightSidebarWidth,
          workbenchHeight,
          componentScale,
          showModuleBar,
        })
      );
    } catch {
      // ignore
    }
  }, [leftSidebarWidth, rightSidebarWidth, workbenchHeight, componentScale, showModuleBar]);

  const handleResetUiLayout = useCallback(() => {
    const defaults = getDefaultUiPreferences();
    setLeftSidebarWidth(defaults.leftSidebarWidth);
    setRightSidebarWidth(defaults.rightSidebarWidth);
    setWorkbenchHeight(defaults.workbenchHeight);
    setComponentScale(defaults.componentScale);
    setLeftSidebarOpen(true);
    setRightSidebarOpen(true);
  }, []);

  const triggerRowFlash = useCallback((rowIds: string[]) => {
    if (rowIds.length === 0) return;
    setFlashingRowIds((prev) => Array.from(new Set([...prev, ...rowIds])));
    setTimeout(() => {
      setFlashingRowIds((prev) => prev.filter((id) => !rowIds.includes(id)));
    }, 2200);
  }, []);

  const startPanelResize = useCallback(
    (side: 'left' | 'right', startEvent: React.PointerEvent) => {
      startEvent.preventDefault();
      const startX = startEvent.clientX;
      const startWidth = side === 'left' ? leftSidebarWidth : rightSidebarWidth;
      let rafId = 0;

      const onMove = (moveEvent: PointerEvent) => {
        const dx = moveEvent.clientX - startX;
        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => {
          if (side === 'left') {
            setLeftSidebarWidth(Math.min(500, Math.max(220, startWidth + dx)));
          } else {
            setRightSidebarWidth(Math.min(560, Math.max(240, startWidth - dx)));
          }
        });
      };

      const onUp = () => {
        if (rafId) cancelAnimationFrame(rafId);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [leftSidebarWidth, rightSidebarWidth]
  );

  const handleReorderTabs = useCallback(
    (sourceId: string, targetId: string) => {
      if (!sourceId || !targetId || sourceId === targetId) return;
      setOpenTabIds((prev) => {
        const next = [...prev];
        const fromIdx = next.indexOf(sourceId);
        const toIdx = next.indexOf(targetId);
        if (fromIdx === -1 || toIdx === -1) return prev;
        const [moved] = next.splice(fromIdx, 1);
        next.splice(toIdx, 0, moved);
        return next;
      });
    },
    []
  );

  const [selectedTableIds, setSelectedTableIds] = useState<string[]>(() =>
    activeProject?.tables[0]?.id ? [activeProject.tables[0].id] : []
  );
  const selectedTableId = selectedTableIds[0] ?? null;
  const setSelectedTableId = useCallback((id: string | null) => {
    setSelectedTableIds(id ? [id] : []);
  }, []);
  const [selectedColumnId, setSelectedColumnId] = useState<string | null>(
    activeProject?.tables[0]?.columns[0]?.id ?? null
  );
  const [selectedRelationshipId, setSelectedRelationshipId] = useState<string | null>(null);

  const [connectingFrom, setConnectingFrom] = useState<{
    tableId: string;
    tableName: string;
    columnId: string;
    columnName: string;
  } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [bannerMessage, setBannerMessage] = useState<{
    type: 'error' | 'info';
    text: string;
  } | null>(null);

  const [contextMenu, setContextMenu] = useState<ContextMenuState>(null);
  const [fkModalTarget, setFkModalTarget] = useState<{
    tableId: string;
    columnId: string;
  } | null>(null);
  const [addImageModalTarget, setAddImageModalTarget] = useState<{
    tableId: string;
    columnId: string;
    rowId?: string;
  } | null>(null);
  const [folderSummaryStats, setFolderSummaryStats] = useState<FolderImportStats | null>(null);
  const [projectsModalOpen, setProjectsModalOpen] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiConnectionsModalOpen, setAiConnectionsModalOpen] = useState(false);
  const [liveLinkModalOpen, setLiveLinkModalOpen] = useState(false);
  const [liveLinkModalInitialMode, setLiveLinkModalInitialMode] = useState<'page-link' | 'total-project'>('page-link');
  const [erdLegendModalOpen, setErdLegendModalOpen] = useState(false);
  const [mysqlModalOpen, setMysqlModalOpen] = useState(false);
  const [liveVoiceActive, setLiveVoiceActive] = useState(false);
  const [liveVoicePopupOpen, setLiveVoicePopupOpen] = useState(false);
  const [liveVoiceStatus, setLiveVoiceStatus] = useState<LiveVoiceStatus>('idle');

  // User Profile, AI Agent Error Fixer, Security Pentester, QR Sync, AI Engine & Movable Mic
  const [userProfile, setUserProfile] = useState<UserProfileData>(() => {
    try {
      const raw = localStorage.getItem('jarvis_user_profile_v1');
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
    return {
      name: 'Workspace Architect',
      role: 'Principal Database & AI Architect',
      bio: 'Building mission-critical enterprise systems with Jarvis Code Studio.',
    };
  });
  const [userProfileModalOpen, setUserProfileModalOpen] = useState(false);
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const [hackerModalOpen, setHackerModalOpen] = useState(false);
  const [aiAgentModalOpen, setAiAgentModalOpen] = useState(false);
  const [aiAgentRunning, setAiAgentRunning] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [isCompactViewport, setIsCompactViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [uiModeOverride, setUiModeOverride] = useState<'auto' | 'mobile' | 'desktop'>('auto');
  const pwaInstall = usePwaInstall();

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsCompactViewport(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const params = new URLSearchParams(window.location.search);
      const view = params.get('view');
      if (view === 'designer' || view === 'dataflow' || view === 'converter' || view === 'livepreview') {
        setActiveView(view);
      }
    } catch {
      // ignore invalid query params
    }
  }, []);

  const useMobileUi = uiModeOverride === 'mobile' || (uiModeOverride === 'auto' && isCompactViewport);
  const isMobilePreviewFrame = uiModeOverride === 'mobile' && !isCompactViewport;

  const [aiSettingsModalOpen, setAiSettingsModalOpen] = useState(false);
  const [aiSettingsInitialTab, setAiSettingsInitialTab] = useState<'account' | 'ai' | 'voice'>('ai');
  const [quickTextChatOpen, setQuickTextChatOpen] = useState(false);
  const [aiEngineSettings, setAiEngineSettings] = useState<AiEngineSettings>(() => {
    try {
      const raw = localStorage.getItem('jarvis_ai_settings_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AiEngineSettings> & { mode?: string };
        const validMode =
          parsed.mode === 'ollama' || parsed.mode === 'gemini' || parsed.mode === 'local_voice'
            ? parsed.mode
            : 'local_voice';
        return {
          mode: validMode,
          llamafileUrl: parsed.llamafileUrl || 'http://localhost:8080',
          vibeVoiceUrl: parsed.vibeVoiceUrl || 'http://localhost:8188',
          mcpServerUrl: parsed.mcpServerUrl || 'http://localhost:5050',
          voiceModel: parsed.voiceModel || 'Zephyr (Clear)',
          ollamaUrl: parsed.ollamaUrl || 'http://127.0.0.1:11434',
          ollamaModel: parsed.ollamaModel || 'llama3.2',
          ollamaSource: parsed.ollamaSource,
          localVoiceURI: parsed.localVoiceURI || '',
          localVoiceRate: typeof parsed.localVoiceRate === 'number' ? parsed.localVoiceRate : 1,
          autoSpeakReplies: parsed.autoSpeakReplies ?? true,
        };
      }
    } catch {
      // ignore
    }
    return {
      mode: 'local_voice',
      llamafileUrl: 'http://localhost:8080',
      vibeVoiceUrl: 'http://localhost:8188',
      mcpServerUrl: 'http://localhost:5050',
      voiceModel: 'Zephyr (Clear)',
      ollamaUrl: 'http://127.0.0.1:11434',
      ollamaModel: 'llama3.2',
      localVoiceURI: '',
      localVoiceRate: 1,
      autoSpeakReplies: true,
    };
  });
  const [serverGeminiReady, setServerGeminiReady] = useState(false);

  // Auto-detect server-configured Gemini once per session:
  // Whenever online and server reports GEMINI_API_KEY is ready, default to Gemini Live
  // unless the user explicitly selected Offline/Ollama via jarvis_ai_mode_explicit_v2.
  useEffect(() => {
    let cancelled = false;
    void checkGeminiHttpAvailable(false).then((info) => {
      if (cancelled) return;
      setServerGeminiReady(info.reachable && info.geminiConfigured);
      const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
      if (isOnline && info.reachable && info.geminiConfigured) {
        let hasExplicitMode = false;
        try {
          hasExplicitMode = localStorage.getItem('jarvis_ai_mode_explicit_v2') === '1';
        } catch {
          hasExplicitMode = false;
        }
        if (!hasExplicitMode) {
          setAiEngineSettings((prev) =>
            prev.mode === 'gemini' ? prev : { ...prev, mode: 'gemini' }
          );
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const [voiceMicPos, setVoiceMicPos] = useState<{ x: number; y: number } | null>(() => {
    try {
      const raw = localStorage.getItem('jarvis_mic_pos_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.x === 'number' && typeof parsed?.y === 'number') return parsed;
      }
    } catch {
      // ignore
    }
    return null;
  });
  const [voiceMicTheme, setVoiceMicTheme] = useState<'violet' | 'emerald' | 'cyan' | 'rose' | 'amber'>(() => {
    try {
      const saved = localStorage.getItem('jarvis_mic_theme_v1');
      if (
        saved === 'violet' ||
        saved === 'emerald' ||
        saved === 'cyan' ||
        saved === 'rose' ||
        saved === 'amber'
      ) {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'violet';
  });
  const [voiceLanguage, setVoiceLanguage] = useState<VoiceLanguageCode>(() => {
    try {
      const saved = localStorage.getItem('jarvis_voice_lang_v1') as VoiceLanguageCode | null;
      if (saved) return saved;
    } catch {
      // ignore
    }
    return 'auto';
  });
  const [voiceContextMenu, setVoiceContextMenu] = useState<{ x: number; y: number } | null>(null);

  const [liveActivityLog, setLiveActivityLog] = useState<LiveActivityEvent[]>([]);
  const [showMiniMap, setShowMiniMap] = useState(false);
  const [canvasZoomPercent, setCanvasZoomPercent] = useState(100);
  const [canvasFitActive, setCanvasFitActive] = useState(true);
  const [zoomCommand, setZoomCommand] = useState<CanvasZoomCommand | null>(null);
  const [validationFocusNonce, setValidationFocusNonce] = useState(0);
  const [liveProgramFormat, setLiveProgramFormat] = useState<CodeFormat>('sql');
  const [liveProgramTableScope, setLiveProgramTableScope] = useState(false);
  const [liveProgramCopied, setLiveProgramCopied] = useState(false);
  const [liveEditorText, setLiveEditorText] = useState('');
  const [liveCodeSyncNotice, setLiveCodeSyncNotice] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState(false);

  const canvasExportRef = useRef<HTMLDivElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const filesMenuRef = useRef<HTMLDivElement>(null);
  const profileDropdownRef = useRef<HTMLDivElement>(null);
  const voiceDragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);
  const voiceDraggedRecentlyRef = useRef(false);
  const liveEditorFocusedRef = useRef(false);
  const manuallyResizedTableIdsRef = useRef<Set<string>>(new Set());
  const activeProjectRef = useRef(activeProject);
  activeProjectRef.current = activeProject;

  const recordLiveActivity = useCallback(
    (kind: LiveActivityEvent['kind'], summary: string, tableName?: string) => {
      const event: LiveActivityEvent = {
        id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        kind,
        tableName,
        summary,
      };
      setLiveActivityLog((prev) => [event, ...prev.slice(0, 49)]);
    },
    []
  );

  useEffect(() => {
    if (!filesMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (filesMenuRef.current && !filesMenuRef.current.contains(e.target as Node)) {
        setFilesMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFilesMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [filesMenuOpen]);

  // Sync theme to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(LS_THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // Fetch persisted projects from Express backend on first mount if localStorage had none
  useEffect(() => {
    const hasLocal = Boolean(localStorage.getItem(LS_PROJECTS_KEY));
    if (hasLocal) return;
    void checkBackendAvailable().then((hasBackend) => {
      if (!hasBackend) return;
      void safeJsonFetch<{ projects?: DatabaseProject[] }>('/api/projects').then((res) => {
        const projectsList = res.data?.projects;
        if (res.ok && Array.isArray(projectsList) && projectsList.length > 0) {
          const first = projectsList[0];
          setProjects(projectsList);
          setActiveProjectId(first.id);
          setOpenTabIds((prev) => (prev.includes(first.id) ? prev : [first.id]));
          setSelectedTableIds(first.tables?.[0]?.id ? [first.tables[0].id] : []);
          setSelectedColumnId(first.tables?.[0]?.columns?.[0]?.id ?? null);
        }
      });
    });
  }, []);

  // Auto-save to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(LS_PROJECTS_KEY, JSON.stringify(projects));
      localStorage.setItem(LS_ACTIVE_ID_KEY, activeProject.id);
      localStorage.setItem(LS_OPEN_TABS_KEY, JSON.stringify(openTabIds));
    } catch {
      // ignore
    }
  }, [projects, activeProject.id, openTabIds]);

  // Persist user profile, AI settings & movable Voice Mic preferences
  useEffect(() => {
    try {
      localStorage.setItem('jarvis_user_profile_v1', JSON.stringify(userProfile));
    } catch {
      // ignore
    }
  }, [userProfile]);

  useEffect(() => {
    try {
      localStorage.setItem('jarvis_ai_settings_v1', JSON.stringify(aiEngineSettings));
    } catch {
      // ignore
    }
  }, [aiEngineSettings]);

  useEffect(() => {
    try {
      if (voiceMicPos) localStorage.setItem('jarvis_mic_pos_v1', JSON.stringify(voiceMicPos));
      else localStorage.removeItem('jarvis_mic_pos_v1');
    } catch {
      // ignore
    }
  }, [voiceMicPos]);

  useEffect(() => {
    try {
      localStorage.setItem('jarvis_mic_theme_v1', voiceMicTheme);
    } catch {
      // ignore
    }
  }, [voiceMicTheme]);

  useEffect(() => {
    try {
      localStorage.setItem('jarvis_voice_lang_v1', voiceLanguage);
    } catch {
      // ignore
    }
  }, [voiceLanguage]);

  // Close profile dropdown, voice context menu & active modals on outside click / Escape
  useEffect(() => {
    const anyModalOpen =
      userProfileModalOpen ||
      hackerModalOpen ||
      aiAgentModalOpen ||
      qrModalOpen ||
      aiSettingsModalOpen ||
      projectIntelOpen ||
      timeMachineOpen ||
      perfModalOpen ||
      mcpModalOpen ||
      projectsModalOpen ||
      aiModalOpen ||
      aiConnectionsModalOpen ||
      liveLinkModalOpen ||
      erdLegendModalOpen ||
      mysqlModalOpen ||
      uiAdjusterOpen;

    if (!profileDropdownOpen && !voiceContextMenu && !anyModalOpen) return;

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (profileDropdownOpen && profileDropdownRef.current && !profileDropdownRef.current.contains(target)) {
        setProfileDropdownOpen(false);
      }
      if (voiceContextMenu) {
        const menuEl = document.querySelector('[data-testid="voice-mic-context-menu"]');
        if (menuEl && !menuEl.contains(target)) {
          setVoiceContextMenu(null);
        }
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setProfileDropdownOpen(false);
        setVoiceContextMenu(null);
        setUserProfileModalOpen(false);
        setHackerModalOpen(false);
        setAiAgentModalOpen(false);
        setQrModalOpen(false);
        setAiSettingsModalOpen(false);
        setQuickTextChatOpen(false);
        setProjectIntelOpen(false);
        setTimeMachineOpen(false);
        setPerfModalOpen(false);
        setMcpModalOpen(false);
        setProjectsModalOpen(false);
        setAiModalOpen(false);
        setAiConnectionsModalOpen(false);
        setLiveLinkModalOpen(false);
        setErdLegendModalOpen(false);
        setMysqlModalOpen(false);
        setUiAdjusterOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    profileDropdownOpen,
    voiceContextMenu,
    userProfileModalOpen,
    hackerModalOpen,
    aiAgentModalOpen,
    qrModalOpen,
    aiSettingsModalOpen,
    projectIntelOpen,
    timeMachineOpen,
    perfModalOpen,
    mcpModalOpen,
    projectsModalOpen,
    aiModalOpen,
    aiConnectionsModalOpen,
    liveLinkModalOpen,
    erdLegendModalOpen,
    mysqlModalOpen,
    uiAdjusterOpen,
  ]);

  // Debounced auto-save to Express backend (skipped on static hosts like Vercel where localStorage persists state)
  useEffect(() => {
    const timer = setTimeout(() => {
      void checkBackendAvailable().then((hasBackend) => {
        if (!hasBackend) return;
        fetch('/api/projects', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ project: activeProject }),
        }).catch(() => {
          // silent background sync
        });
      });
    }, 900);
    return () => clearTimeout(timer);
  }, [activeProject]);

  const showBanner = useCallback((type: 'error' | 'info', text: string) => {
    setBannerMessage({ type, text });
  }, []);

  // Poll backend for external live-link orders/rows whenever Total Project Link is active
  useEffect(() => {
    if (!activeProject.isTotalProjectLinked) return;
    let cancelled = false;
    const interval = setInterval(async () => {
      try {
        const hasBackend = await checkBackendAvailable();
        if (!hasBackend || cancelled) return;
        const res = await safeJsonFetch<{ projects?: DatabaseProject[] }>('/api/projects');
        if (!res.ok || !res.data || cancelled) return;
        const serverProj = res.data.projects?.find(
          (p) => p.id === activeProject.id
        );
        if (!serverProj || cancelled) return;

        const existingRowIds = new Set(
          activeProject.tables.flatMap((t) => t.rows.map((r) => r.id))
        );
        const addedRowIds: string[] = [];
        for (const st of serverProj.tables) {
          for (const sr of st.rows) {
            if (!existingRowIds.has(sr.id)) {
              addedRowIds.push(sr.id);
            }
          }
        }
        if (addedRowIds.length > 0) {
          setProjects((prev) =>
            prev.map((p) => (p.id === serverProj.id ? serverProj : p))
          );
          triggerRowFlash(addedRowIds);
          recordLiveActivity(
            'order',
            `Synced ${addedRowIds.length} new live record(s) from linked endpoint.`
          );
          showBanner(
            'info',
            `Synced ${addedRowIds.length} new live submission(s) into "${serverProj.name}".`
          );
        }
      } catch {
        // ignore transient polling error
      }
    }, 3000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [activeProject.id, activeProject.isTotalProjectLinked, activeProject.tables, recordLiveActivity, showBanner, triggerRowFlash]);

  const commitProjectChange = useCallback(
    (updater: (prev: DatabaseProject) => DatabaseProject, recordHistory = true) => {
      setProjects((prevList) => {
        const current = prevList.find((p) => p.id === activeProject.id) ?? prevList[0];
        if (!current) return prevList;
        const next = {
          ...updater(current),
          updatedAt: new Date().toISOString(),
        };
        if (recordHistory) {
          setHistoryPast((past) => [...past.slice(-29), current]);
          setHistoryFuture([]);
        }
        return prevList.map((p) => (p.id === current.id ? next : p));
      });
    },
    [activeProject.id]
  );

  const handleUndo = useCallback(() => {
    if (historyPast.length === 0) return;
    const previous = historyPast[historyPast.length - 1];
    setHistoryPast((p) => p.slice(0, -1));
    setHistoryFuture((f) => [activeProject, ...f]);
    setProjects((list) => list.map((p) => (p.id === activeProject.id ? previous : p)));
  }, [historyPast, activeProject]);

  const handleRedo = useCallback(() => {
    if (historyFuture.length === 0) return;
    const next = historyFuture[0];
    setHistoryFuture((f) => f.slice(1));
    setHistoryPast((p) => [...p, activeProject]);
    setProjects((list) => list.map((p) => (p.id === activeProject.id ? next : p)));
  }, [historyFuture, activeProject]);

  const handleDeleteSelectedTables = useCallback(() => {
    if (selectedTableIds.length === 0) return;
    const toDelete = new Set(selectedTableIds);
    const count = toDelete.size;
    commitProjectChange((p) => ({
      ...p,
      tables: p.tables.filter((t) => !toDelete.has(t.id)),
      relationships: p.relationships.filter(
        (r) => !toDelete.has(r.sourceTableId) && !toDelete.has(r.targetTableId)
      ),
      indexes: (p.indexes ?? []).filter((idx) => !toDelete.has(idx.tableId)),
    }));
    setSelectedTableIds([]);
    setSelectedColumnId(null);
    showBanner('info', `Deleted ${count} selected table${count === 1 ? '' : 's'}.`);
  }, [selectedTableIds, commitProjectChange, showBanner]);

  const handleClearAllTables = useCallback(() => {
    if (activeProject.tables.length === 0) return;
    const count = activeProject.tables.length;
    commitProjectChange((p) => ({
      ...p,
      tables: [],
      relationships: [],
      indexes: [],
    }));
    setSelectedTableIds([]);
    setSelectedColumnId(null);
    setSelectedRelationshipId(null);
    showBanner(
      'info',
      `Cleared all ${count} table${count === 1 ? '' : 's'} from this workspace. Press Ctrl+Z to undo.`
    );
  }, [activeProject.tables.length, commitProjectChange, showBanner]);

  const handleOpenNewTab = useCallback(() => {
    const existingCount = projects.length + 1;
    const blankProject: DatabaseProject = {
      id: `proj_tab_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: `Workspace ${existingCount}`,
      dialect: activeProject.dialect,
      tables: [],
      relationships: [],
      indexes: [],
      updatedAt: new Date().toISOString(),
    };
    setProjects((prev) => [blankProject, ...prev]);
    setOpenTabIds((prev) => [...prev, blankProject.id]);
    setActiveProjectId(blankProject.id);
    setSelectedTableIds([]);
    setSelectedColumnId(null);
    setSelectedRelationshipId(null);
    setConnectingFrom(null);
    setActiveView('designer');
    showBanner('info', `Opened new tab "${blankProject.name}".`);
  }, [projects.length, activeProject.dialect, showBanner]);

  const handleCloseTab = useCallback(
    (tabId: string) => {
      const remaining = visibleTabs.filter((t) => t.id !== tabId).map((t) => t.id);
      if (remaining.length === 0) {
        const fresh: DatabaseProject = {
          id: `proj_tab_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          name: `Workspace ${projects.length + 1}`,
          dialect: activeProject.dialect,
          tables: [],
          relationships: [],
          indexes: [],
          updatedAt: new Date().toISOString(),
        };
        setProjects((prev) => [fresh, ...prev]);
        setOpenTabIds([fresh.id]);
        setActiveProjectId(fresh.id);
        setSelectedTableIds([]);
        setSelectedColumnId(null);
        setSelectedRelationshipId(null);
        return;
      }
      setOpenTabIds(remaining);
      if (activeProject.id === tabId) {
        const nextProj = projects.find((p) => p.id === remaining[0]);
        setActiveProjectId(remaining[0]);
        setSelectedTableIds(nextProj?.tables[0]?.id ? [nextProj.tables[0].id] : []);
        setSelectedColumnId(nextProj?.tables[0]?.columns[0]?.id ?? null);
        setSelectedRelationshipId(null);
      }
    },
    [visibleTabs, projects, activeProject.id, activeProject.dialect]
  );

  const handleClearAllTabs = useCallback(() => {
    const fresh: DatabaseProject = {
      id: `proj_tab_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: `Clean Workspace ${projects.length + 1}`,
      dialect: activeProject.dialect,
      tables: [],
      relationships: [],
      indexes: [],
      updatedAt: new Date().toISOString(),
    };
    setProjects((prev) => [fresh, ...prev]);
    setOpenTabIds([fresh.id]);
    setActiveProjectId(fresh.id);
    setSelectedTableIds([]);
    setSelectedColumnId(null);
    setSelectedRelationshipId(null);
    setConnectingFrom(null);
    setSearchQuery('');
    setActiveView('designer');
    showBanner('info', 'Cleared open tabs into a clean workspace. Saved projects remain in Projects.');
  }, [projects.length, activeProject.dialect, showBanner]);

  const handleNewSession = useCallback(() => {
    // Persist current project explicitly before opening a brand-new session workspace
    const savedSnapshot: DatabaseProject = {
      ...activeProject,
      updatedAt: new Date().toISOString(),
    };
    fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: savedSnapshot }),
    }).catch(() => {
      // localStorage auto-save handles persistence offline
    });

    const sessionNum = projects.length + 1;
    const newSessionProj: DatabaseProject = {
      id: `proj_session_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: `Session ${sessionNum}`,
      dialect: activeProject.dialect,
      tables: [],
      relationships: [],
      indexes: [],
      updatedAt: new Date().toISOString(),
    };

    setProjects((prev) => [
      newSessionProj,
      ...prev.map((p) => (p.id === savedSnapshot.id ? savedSnapshot : p)),
    ]);
    setOpenTabIds((prev) => [...prev.filter((id) => id !== newSessionProj.id), newSessionProj.id]);
    setActiveProjectId(newSessionProj.id);
    setHistoryPast([]);
    setHistoryFuture([]);
    setSelectedTableIds([]);
    setSelectedColumnId(null);
    setSelectedRelationshipId(null);
    setConnectingFrom(null);
    setSearchQuery('');
    setTailoredQueries('');
    setShowLiveSqlDrawer(false);
    setShowIndexDrawer(false);
    setActiveView('designer');
    showBanner(
      'info',
      `Saved "${savedSnapshot.name}" and started a fresh clean page ("${newSessionProj.name}").`
    );
  }, [activeProject, projects.length, showBanner]);

  // Keyboard shortcuts: Undo / Redo, Ctrl+A Select All Tables, Delete / Alt+Delete / Ctrl+Alt+Delete
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)
      ) {
        return;
      }

      const keyLower = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && keyLower === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && keyLower === 'y') {
        e.preventDefault();
        handleRedo();
      } else if ((e.metaKey || e.ctrlKey) && keyLower === 'a') {
        e.preventDefault();
        const allIds = activeProject.tables.map((t) => t.id);
        setSelectedTableIds(allIds);
        setSelectedRelationshipId(null);
        if (allIds.length > 0) {
          showBanner(
            'info',
            `Selected all ${allIds.length} table${allIds.length === 1 ? '' : 's'}. Press Delete or Alt+Delete to remove.`
          );
        }
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedTableIds.length > 0) {
          e.preventDefault();
          handleDeleteSelectedTables();
        } else if (selectedRelationshipId) {
          e.preventDefault();
          commitProjectChange((p) => ({
            ...p,
            relationships: p.relationships.filter((r) => r.id !== selectedRelationshipId),
          }));
          setSelectedRelationshipId(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleUndo,
    handleRedo,
    activeProject.tables,
    selectedTableIds,
    selectedRelationshipId,
    handleDeleteSelectedTables,
    commitProjectChange,
    showBanner,
  ]);

  // Derived selections
  const selectedTable = useMemo(
    () => activeProject.tables.find((t) => t.id === selectedTableId) ?? null,
    [activeProject.tables, selectedTableId]
  );

  const selectedColumn = useMemo(
    () => selectedTable?.columns.find((c) => c.id === selectedColumnId) ?? null,
    [selectedTable, selectedColumnId]
  );

  const selectedRelationship = useMemo(
    () => activeProject.relationships.find((r) => r.id === selectedRelationshipId) ?? null,
    [activeProject.relationships, selectedRelationshipId]
  );

  const validationIssues = useMemo(
    () =>
      validateSchema(
        activeProject.tables,
        activeProject.relationships,
        activeProject.indexes ?? [],
        activeProject.validationRules ?? DEFAULT_VALIDATION_RULES
      ),
    [
      activeProject.tables,
      activeProject.relationships,
      activeProject.indexes,
      activeProject.validationRules,
    ]
  );

  const schemaHealth = useMemo(
    () => computeSchemaHealth(activeProject.tables, validationIssues),
    [activeProject.tables, validationIssues]
  );

  const searchMatchCount = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return 0;
    return activeProject.tables.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.columns.some((c) => c.name.toLowerCase().includes(q))
    ).length;
  }, [activeProject.tables, searchQuery]);

  const dispatchZoomCommand = useCallback((type: CanvasZoomCommand['type']) => {
    setZoomCommand({ type, nonce: Date.now() + Math.random() });
  }, []);

  const handleOpenValidationPanel = useCallback(() => {
    setActiveView('designer');
    setRightSidebarOpen(true);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setMobileRightOpen(true);
    }
    setValidationFocusNonce((n) => n + 1);
  }, []);

  const detectedRelationships = useMemo(
    () => detectRelationships(activeProject.tables, activeProject.relationships),
    [activeProject.tables, activeProject.relationships]
  );

  const ensureTableOptimalWidth = useCallback(
    (tableId: string | null) => {
      if (!tableId || manuallyResizedTableIdsRef.current.has(tableId)) return;
      const target = activeProject.tables.find((t) => t.id === tableId);
      if (!target) return;
      const optimal = calculateOptimalTableWidth(target);
      if (target.width < optimal) {
        commitProjectChange(
          (p) => ({
            ...p,
            tables: resolveTableOverlaps(
              p.tables.map((t) =>
                t.id === tableId ? { ...t, width: Math.max(t.width, optimal) } : t
              ),
              tableId,
              56
            ),
          }),
          false
        );
      }
    },
    [activeProject.tables, commitProjectChange]
  );

  const getNextSpawnPosition = useCallback(() => {
    if (activeProject.tables.length === 0) return { x: 80, y: 120 };
    const maxRight = Math.max(
      ...activeProject.tables.map(
        (t) => t.position.x + Math.max(t.width || 340, t.columns.length * 130 + 40)
      )
    );
    if (maxRight < 1100) {
      return { x: maxRight + 80, y: 120 };
    }
    const maxBottom = Math.max(
      ...activeProject.tables.map((t) => t.position.y + 110 + Math.max(2, t.rows.length) * 34 + 90)
    );
    return { x: 80, y: maxBottom };
  }, [activeProject.tables]);

  // Table & Column Actions
  const handleCreateTableAt = useCallback(
    (position?: { x: number; y: number }) => {
      const count = activeProject.tables.length;
      const existingNames = new Set(activeProject.tables.map((t) => t.name.toLowerCase()));
      let idx = count + 1;
      let name = `Table_${idx}`;
      while (existingNames.has(name.toLowerCase())) {
        idx += 1;
        name = `Table_${idx}`;
      }

      const preset = TABLE_COLOR_PRESETS[count % TABLE_COLOR_PRESETS.length];
      const newTableId = `tbl_${Date.now()}`;
      const col1Id = `col_${Date.now()}_1`;
      const col2Id = `col_${Date.now()}_2`;

      const draftTable: TableSchema = {
        id: newTableId,
        name,
        position: position ?? getNextSpawnPosition(),
        width: 340,
        bgColor: preset.bgColor,
        borderColor: preset.borderColor,
        accentColor: preset.accentColor,
        textAlign: 'left',
        showRowsOnCanvas: true,
        columns: [
          {
            id: col1Id,
            name: 'Name',
            dataType: 'VARCHAR(255)',
            isPrimaryKey: true,
            isForeignKey: false,
            isUnique: true,
            isNotNull: true,
            isAutoIncrement: false,
            isIndexed: true,
          },
          {
            id: col2Id,
            name: 'Details',
            dataType: 'VARCHAR(255)',
            isPrimaryKey: false,
            isForeignKey: false,
            isUnique: false,
            isNotNull: false,
            isAutoIncrement: false,
            isIndexed: false,
          },
        ],
        rows: [
          {
            id: `row_${Date.now()}_1`,
            values: { [col1Id]: '', [col2Id]: '' },
          },
        ],
      };

      const newTable: TableSchema = {
        ...draftTable,
        width: calculateOptimalTableWidth(draftTable),
      };

      commitProjectChange((p) => ({
        ...p,
        tables: [...p.tables, newTable],
      }));
      setSelectedTableId(newTableId);
      setSelectedColumnId(col1Id);
      setSelectedRelationshipId(null);
    },
    [activeProject.tables, commitProjectChange, getNextSpawnPosition]
  );

  const handleApplyTemplate = useCallback(
    (tpl: TableTemplate, position?: { x: number; y: number }) => {
      const pos = position ?? getNextSpawnPosition();
      const newTable = instantiateTemplate(
        tpl,
        pos,
        activeProject.tables.map((t) => t.name)
      );
      newTable.showRowsOnCanvas = true;
      commitProjectChange((p) => ({
        ...p,
        tables: [...p.tables, newTable],
      }));
      setSelectedTableId(newTable.id);
      setSelectedColumnId(newTable.columns[0]?.id ?? null);
    },
    [activeProject.tables, commitProjectChange, getNextSpawnPosition]
  );

  const handleCreateNamedTableInPreview = useCallback(
    (rawName: string, presetKind: 'blank' | 'login' | 'products' = 'blank') => {
      const existingNames = new Set(activeProjectRef.current.tables.map((t) => t.name.toLowerCase()));
      let baseName = rawName.trim() || (presetKind === 'login' ? 'Users' : presetKind === 'products' ? 'Products' : `Table_${activeProjectRef.current.tables.length + 1}`);
      let finalName = baseName;
      let suffix = 2;
      while (existingNames.has(finalName.toLowerCase())) {
        finalName = `${baseName}_${suffix++}`;
      }

      if (presetKind === 'products') {
        const prodTpl = TABLE_TEMPLATES.find((t) => t.id === 'tpl_products');
        if (prodTpl) {
          const built = instantiateTemplate(
            prodTpl,
            getNextSpawnPosition(),
            activeProjectRef.current.tables.map((t) => t.name)
          );
          built.name = finalName;
          built.showRowsOnCanvas = true;
          commitProjectChange((p) => ({ ...p, tables: [...p.tables, built] }));
          setSelectedTableId(built.id);
          return;
        }
      }

      const preset = TABLE_COLOR_PRESETS[activeProjectRef.current.tables.length % TABLE_COLOR_PRESETS.length];
      const newTableId = `tbl_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      const mkId = (i: number) => `col_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 4)}`;

      const columns: ColumnSchema[] =
        presetKind === 'login'
          ? [
              {
                id: mkId(1),
                name: 'id',
                dataType: 'INT',
                isPrimaryKey: true,
                isForeignKey: false,
                isUnique: true,
                isNotNull: true,
                isAutoIncrement: true,
                isIndexed: true,
              },
              {
                id: mkId(2),
                name: 'email',
                dataType: 'VARCHAR(255)',
                isPrimaryKey: false,
                isForeignKey: false,
                isUnique: true,
                isNotNull: true,
                isAutoIncrement: false,
                isIndexed: true,
              },
              {
                id: mkId(3),
                name: 'password',
                dataType: 'VARCHAR(255)',
                isPrimaryKey: false,
                isForeignKey: false,
                isUnique: false,
                isNotNull: true,
                isAutoIncrement: false,
                isIndexed: false,
              },
            ]
          : [
              {
                id: mkId(1),
                name: 'id',
                dataType: 'INT',
                isPrimaryKey: true,
                isForeignKey: false,
                isUnique: true,
                isNotNull: true,
                isAutoIncrement: true,
                isIndexed: true,
              },
              {
                id: mkId(2),
                name: 'value',
                dataType: 'VARCHAR(255)',
                isPrimaryKey: false,
                isForeignKey: false,
                isUnique: false,
                isNotNull: false,
                isAutoIncrement: false,
                isIndexed: false,
              },
            ];

      const draftTable: TableSchema = {
        id: newTableId,
        name: finalName,
        position: getNextSpawnPosition(),
        width: 340,
        bgColor: preset.bgColor,
        borderColor: preset.borderColor,
        accentColor: preset.accentColor,
        textAlign: 'left',
        showRowsOnCanvas: true,
        columns,
        rows: [],
      };
      const newTable: TableSchema = {
        ...draftTable,
        width: calculateOptimalTableWidth(draftTable),
      };
      commitProjectChange((p) => ({
        ...p,
        tables: [...p.tables, newTable],
      }));
      setSelectedTableId(newTableId);
      setSelectedColumnId(columns[0]?.id ?? null);
    },
    [commitProjectChange, getNextSpawnPosition]
  );

  const handleAddNamedColumn = useCallback(
    (tableId: string, rawColName: string, dataType: ColumnDataType = 'VARCHAR(255)') => {
      const target = activeProjectRef.current.tables.find((t) => t.id === tableId);
      if (!target) return;
      const cleanName = rawColName.trim() || `Column_${target.columns.length + 1}`;
      const existing = new Set(target.columns.map((c) => c.name.toLowerCase()));
      let colName = cleanName;
      let suffix = 2;
      while (existing.has(colName.toLowerCase())) {
        colName = `${cleanName}_${suffix++}`;
      }
      const newColId = `col_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      const newCol: ColumnSchema = {
        id: newColId,
        name: colName,
        dataType,
        isPrimaryKey: false,
        isForeignKey: false,
        isUnique: false,
        isNotNull: false,
        isAutoIncrement: false,
        isIndexed: false,
      };
      commitProjectChange((p) => ({
        ...p,
        tables: p.tables.map((t) => {
          if (t.id !== tableId) return t;
          const nextCols = [...t.columns, newCol];
          const optimal = calculateOptimalTableWidth({ ...t, columns: nextCols });
          return {
            ...t,
            width: Math.max(t.width, optimal),
            columns: nextCols,
          };
        }),
      }));
      setSelectedTableId(tableId);
      setSelectedColumnId(newColId);
    },
    [commitProjectChange]
  );

  const handleAddColumn = useCallback(
    (tableId: string) => {
      const target = activeProject.tables.find((t) => t.id === tableId);
      if (!target) {
        showBanner('info', 'Select a table first to add a column.');
        return;
      }
      const existing = new Set(target.columns.map((c) => c.name.toLowerCase()));
      let idx = target.columns.length + 1;
      let colName = `Column_${idx}`;
      while (existing.has(colName.toLowerCase())) {
        idx += 1;
        colName = `Column_${idx}`;
      }
      const newColId = `col_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      const newCol: ColumnSchema = {
        id: newColId,
        name: colName,
        dataType: 'VARCHAR(255)',
        isPrimaryKey: false,
        isForeignKey: false,
        isUnique: false,
        isNotNull: false,
        isAutoIncrement: false,
        isIndexed: false,
      };
      commitProjectChange((p) => ({
        ...p,
        tables: p.tables.map((t) => {
          if (t.id !== tableId) return t;
          const nextCols = [...t.columns, newCol];
          const optimal = calculateOptimalTableWidth({ ...t, columns: nextCols });
          return {
            ...t,
            width: Math.max(t.width, optimal),
            columns: nextCols,
          };
        }),
      }));
      setSelectedTableId(tableId);
      setSelectedColumnId(newColId);
    },
    [activeProject.tables, commitProjectChange, showBanner]
  );

  const handleAddRow = useCallback(
    (tableId: string) => {
      const target = activeProject.tables.find((t) => t.id === tableId);
      if (!target) {
        showBanner('info', 'Select a table first to add a row.');
        return;
      }
      const values: Record<string, CellValue> = {};
      for (const col of target.columns) {
        if (col.isPrimaryKey && col.isAutoIncrement) {
          const maxNum = target.rows.reduce((max, r) => {
            const n = Number(r.values[col.id]);
            return Number.isFinite(n) && n > max ? n : max;
          }, 0);
          values[col.id] = maxNum + 1;
        } else {
          values[col.id] = '';
        }
      }

      const newRowId = `row_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      commitProjectChange((p) => ({
        ...p,
        tables: p.tables.map((t) => {
          if (t.id !== tableId) return t;
          const nextRows = [...t.rows, { id: newRowId, values }];
          const optimal = calculateOptimalTableWidth({ ...t, rows: nextRows });
          return {
            ...t,
            width: Math.max(t.width, optimal),
            showRowsOnCanvas: true,
            rows: nextRows,
          };
        }),
      }));
      triggerRowFlash([newRowId]);
    },
    [activeProject.tables, commitProjectChange, showBanner, triggerRowFlash]
  );

  const handleUpdateCell = useCallback(
    (tableId: string, rowId: string, colId: string, value: CellValue) => {
      commitProjectChange(
        (p) => ({
          ...p,
          tables: p.tables.map((t) => {
            if (t.id !== tableId) return t;
            const nextRows = t.rows.map((r) =>
              r.id === rowId ? { ...r, values: { ...r.values, [colId]: value } } : r
            );
            const nextCols = t.columns.map((c) => {
              if (c.id !== colId) return c;
              const colVals = nextRows.map((r) => r.values[colId] ?? null);
              return { ...c, dataType: inferColumnDataType(c.name, colVals) };
            });
            return { ...t, columns: nextCols, rows: nextRows };
          }),
        }),
        false
      );
    },
    [commitProjectChange]
  );

  const handleDeleteRow = useCallback(
    (tableId: string, rowId: string) => {
      commitProjectChange((p) => ({
        ...p,
        tables: p.tables.map((t) =>
          t.id === tableId ? { ...t, rows: t.rows.filter((r) => r.id !== rowId) } : t
        ),
      }));
    },
    [commitProjectChange]
  );

  const handleUpdateTable = useCallback(
    (tableId: string, patch: Partial<TableSchema>) => {
      commitProjectChange((p) => {
        const updated = p.tables.map((t) => (t.id === tableId ? { ...t, ...patch } : t));
        const sizedChanged = patch.width !== undefined || patch.height !== undefined;
        return {
          ...p,
          tables: sizedChanged ? resolveTableOverlaps(updated, tableId, 56) : updated,
        };
      });
    },
    [commitProjectChange]
  );

  const handleUpdateTablePosition = useCallback(
    (tableId: string, pos: { x: number; y: number }) => {
      commitProjectChange(
        (p) => ({
          ...p,
          tables: p.tables.map((t) => (t.id === tableId ? { ...t, position: pos } : t)),
        }),
        false
      );
    },
    [commitProjectChange]
  );

  const handleNodeDragStopResolve = useCallback(
    (tableId: string, pos: { x: number; y: number }) => {
      commitProjectChange((p) => {
        const withMoved = p.tables.map((t) => (t.id === tableId ? { ...t, position: pos } : t));
        return {
          ...p,
          tables: resolveTableOverlaps(withMoved, tableId, 56),
        };
      });
    },
    [commitProjectChange]
  );

  const handleAutoSpaceTables = useCallback(() => {
    commitProjectChange((p) => ({
      ...p,
      tables: arrangeTablesStepByStep(p.tables, p.relationships, 64),
    }));
    showBanner('info', 'Arranged tables step-by-step with clean spacing between them.');
  }, [commitProjectChange, showBanner]);

  const handleDeleteTable = useCallback(
    (tableId: string) => {
      commitProjectChange((p) => ({
        ...p,
        tables: p.tables.filter((t) => t.id !== tableId),
        relationships: p.relationships.filter(
          (r) => r.sourceTableId !== tableId && r.targetTableId !== tableId
        ),
        indexes: (p.indexes ?? []).filter((idx) => idx.tableId !== tableId),
      }));
      setSelectedTableIds((prev) => prev.filter((id) => id !== tableId));
      if (selectedTableId === tableId) {
        setSelectedColumnId(null);
      }
    },
    [commitProjectChange, selectedTableId]
  );

  const handleDuplicateTable = useCallback(
    (tableId: string) => {
      const orig = activeProject.tables.find((t) => t.id === tableId);
      if (!orig) return;
      const colMap = new Map<string, string>();
      const newTableId = `tbl_${Date.now()}`;
      const newCols = orig.columns.map((c, idx) => {
        const nid = `col_${Date.now()}_${idx}`;
        colMap.set(c.id, nid);
        return { ...c, id: nid, isForeignKey: false, references: undefined };
      });
      const newRows = orig.rows.map((r, idx) => {
        const values: Record<string, CellValue> = {};
        for (const [k, v] of Object.entries(r.values)) {
          const nk = colMap.get(k);
          if (nk) values[nk] = v;
        }
        return { id: `row_${Date.now()}_${idx}`, values };
      });
      const copy: TableSchema = {
        ...orig,
        id: newTableId,
        name: `${orig.name}_Copy`,
        position: { x: orig.position.x + 45, y: orig.position.y + 45 },
        columns: newCols,
        rows: newRows,
      };
      commitProjectChange((p) => ({ ...p, tables: [...p.tables, copy] }));
      setSelectedTableId(newTableId);
    },
    [activeProject.tables, commitProjectChange]
  );

  const handleUpdateColumn = useCallback(
    (tableId: string, colId: string, patch: Partial<ColumnSchema>) => {
      commitProjectChange((p) => ({
        ...p,
        tables: p.tables.map((t) =>
          t.id === tableId
            ? {
                ...t,
                columns: t.columns.map((c) => (c.id === colId ? { ...c, ...patch } : c)),
              }
            : t
        ),
      }));
    },
    [commitProjectChange]
  );

  const handleDeleteColumn = useCallback(
    (tableId: string, colId: string) => {
      commitProjectChange((p) => ({
        ...p,
        tables: p.tables.map((t) =>
          t.id === tableId
            ? { ...t, columns: t.columns.filter((c) => c.id !== colId) }
            : t
        ),
        relationships: p.relationships.filter(
          (r) =>
            !(
              (r.sourceTableId === tableId && r.sourceColumnId === colId) ||
              (r.targetTableId === tableId && r.targetColumnId === colId)
            )
        ),
      }));
      if (selectedColumnId === colId) setSelectedColumnId(null);
    },
    [commitProjectChange, selectedColumnId]
  );

  const handleCreateRelationship = useCallback(
    (
      sourceTableId: string,
      sourceColumnId: string,
      targetTableId: string,
      targetColumnId: string,
      type: RelationshipType = 'one-to-many',
      onDelete: ReferentialAction = 'RESTRICT',
      autoAlignKeys = false
    ) => {
      let workingTables = activeProject.tables;

      // When connecting via right-click "Connect Data" -> "Connect Here", smoothly promote target column & align types if needed
      if (autoAlignKeys) {
        const srcT = workingTables.find((t) => t.id === sourceTableId);
        const tgtT = workingTables.find((t) => t.id === targetTableId);
        const srcC = srcT?.columns.find((c) => c.id === sourceColumnId);
        const tgtC = tgtT?.columns.find((c) => c.id === targetColumnId);
        if (srcT && tgtT && srcC && tgtC) {
          const alignedType = areTypesCompatible(srcC.dataType, tgtC.dataType)
            ? srcC.dataType
            : tgtC.dataType;
          workingTables = workingTables.map((t) => {
            if (t.id === targetTableId) {
              const hasPk = t.columns.some((c) => c.isPrimaryKey);
              return {
                ...t,
                columns: t.columns.map((c) =>
                  c.id === targetColumnId
                    ? {
                        ...c,
                        isPrimaryKey: !hasPk ? true : c.isPrimaryKey,
                        isUnique: true,
                      }
                    : c
                ),
              };
            }
            if (t.id === sourceTableId) {
              return {
                ...t,
                columns: t.columns.map((c) =>
                  c.id === sourceColumnId ? { ...c, dataType: alignedType } : c
                ),
              };
            }
            return t;
          });
        }
      }

      const check = validateNewRelationship(
        workingTables,
        activeProject.relationships,
        sourceTableId,
        sourceColumnId,
        targetTableId,
        targetColumnId
      );
      if (!check.valid) {
        showBanner('error', check.reason || 'Invalid connection.');
        return;
      }

      const newRel: RelationshipSchema = {
        id: `rel_${Date.now()}`,
        sourceTableId,
        sourceColumnId,
        targetTableId,
        targetColumnId,
        type,
        onDelete,
        onUpdate: 'CASCADE',
      };

      commitProjectChange((p) => {
        const baseTables = autoAlignKeys ? workingTables : p.tables;
        return {
          ...p,
          tables: baseTables.map((t) =>
            t.id === sourceTableId
              ? {
                  ...t,
                  columns: t.columns.map((c) =>
                    c.id === sourceColumnId
                      ? {
                          ...c,
                          isForeignKey: true,
                          references: { tableId: targetTableId, columnId: targetColumnId },
                        }
                      : c
                  ),
                }
              : t
          ),
          relationships: [...p.relationships, newRel],
        };
      });

      const srcT = workingTables.find((t) => t.id === sourceTableId);
      const tgtT = workingTables.find((t) => t.id === targetTableId);
      const srcC = srcT?.columns.find((c) => c.id === sourceColumnId);
      const tgtC = tgtT?.columns.find((c) => c.id === targetColumnId);
      showBanner(
        'info',
        `Connected ${srcT?.name}.${srcC?.name} → ${tgtT?.name}.${tgtC?.name}`
      );
      setConnectingFrom(null);
      setSelectedRelationshipId(newRel.id);
    },
    [activeProject.tables, activeProject.relationships, commitProjectChange, showBanner]
  );

  const handleStartConnectData = useCallback(
    (tableId: string, colId: string) => {
      const tbl = activeProject.tables.find((t) => t.id === tableId);
      const col = tbl?.columns.find((c) => c.id === colId);
      if (!tbl || !col) return;
      setConnectingFrom({
        tableId: tbl.id,
        tableName: tbl.name,
        columnId: col.id,
        columnName: col.name,
      });
    },
    [activeProject.tables]
  );

  const handleConnectHere = useCallback(
    (targetTableId: string, targetColId: string) => {
      if (!connectingFrom) return;
      handleCreateRelationship(
        connectingFrom.tableId,
        connectingFrom.columnId,
        targetTableId,
        targetColId,
        'one-to-many',
        'RESTRICT',
        true
      );
    },
    [connectingFrom, handleCreateRelationship]
  );

  const handleApplyDetected = useCallback(
    (det: DetectedRelationship) => {
      handleCreateRelationship(
        det.sourceTableId,
        det.sourceColumnId,
        det.targetTableId,
        det.targetColumnId,
        det.suggestedType
      );
    },
    [handleCreateRelationship]
  );

  const handleColumnLinkClick = useCallback(
    (tableId: string, columnId: string) => {
      if (!connectingFrom) return;
      if (connectingFrom.tableId === tableId && connectingFrom.columnId === columnId) {
        setConnectingFrom(null);
        return;
      }
      handleConnectHere(tableId, columnId);
    },
    [connectingFrom, handleConnectHere]
  );

  const handleToggleSelectedColumnFlag = useCallback(
    (flag: 'isPrimaryKey' | 'isUnique' | 'isNotNull' | 'isIndexed') => {
      if (!selectedTable || !selectedColumn) {
        showBanner('info', 'Select a column on the canvas first.');
        return;
      }
      handleUpdateColumn(selectedTable.id, selectedColumn.id, {
        [flag]: !selectedColumn[flag],
        ...(flag === 'isPrimaryKey' && !selectedColumn.isPrimaryKey ? { isNotNull: true } : {}),
      });
    },
    [selectedTable, selectedColumn, handleUpdateColumn, showBanner]
  );

  // Index Management & Validation Rules Handlers
  const handleAddIndex = useCallback(
    (indexInput: Omit<TableIndexSchema, 'id'>) => {
      const created: TableIndexSchema = {
        ...indexInput,
        id: `idx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      };
      commitProjectChange((p) => ({
        ...p,
        indexes: [...(p.indexes ?? []), created],
      }));
      showBanner(
        'info',
        `Created ${created.isUnique ? 'unique ' : ''}index "${created.name}".`
      );
    },
    [commitProjectChange, showBanner]
  );

  const handleToggleIndexUnique = useCallback(
    (indexId: string) => {
      commitProjectChange((p) => ({
        ...p,
        indexes: (p.indexes ?? []).map((idx) =>
          idx.id === indexId ? { ...idx, isUnique: !idx.isUnique } : idx
        ),
      }));
    },
    [commitProjectChange]
  );

  const handleChangeIndexType = useCallback(
    (indexId: string, indexType: IndexMethod) => {
      commitProjectChange((p) => ({
        ...p,
        indexes: (p.indexes ?? []).map((idx) =>
          idx.id === indexId ? { ...idx, indexType } : idx
        ),
      }));
    },
    [commitProjectChange]
  );

  const handleDeleteIndex = useCallback(
    (indexId: string) => {
      commitProjectChange((p) => ({
        ...p,
        indexes: (p.indexes ?? []).filter((idx) => idx.id !== indexId),
      }));
    },
    [commitProjectChange]
  );

  const handleUpdateValidationRules = useCallback(
    (rules: ValidationRuleConfig[]) => {
      commitProjectChange((p) => ({
        ...p,
        validationRules: rules,
      }));
    },
    [commitProjectChange]
  );

  const handleFixValidationIssue = useCallback(
    (issue: ValidationIssue) => {
      const fix = issue.fixAction;
      if (!fix) return;
      if (fix.type === 'add_index' && fix.tableId && fix.columnId) {
        const tbl = activeProject.tables.find((t) => t.id === fix.tableId);
        const col = tbl?.columns.find((c) => c.id === fix.columnId);
        if (tbl && col) {
          handleAddIndex({
            tableId: tbl.id,
            name: `idx_${tbl.name.toLowerCase()}_${col.name.toLowerCase()}`,
            columnIds: [col.id],
            isUnique: false,
          });
        }
      } else if (fix.type === 'connect_fk' && fix.tableId && fix.columnId) {
        setFkModalTarget({ tableId: fix.tableId, columnId: fix.columnId });
      } else if (fix.type === 'create_pk' && fix.tableId && fix.columnId) {
        handleUpdateColumn(fix.tableId, fix.columnId, {
          isPrimaryKey: true,
          isNotNull: true,
          isUnique: true,
        });
      } else if (fix.type === 'add_column' && fix.tableId) {
        const colName = fix.columnName || 'new_column';
        const newColId = `col_fix_${Date.now()}`;
        commitProjectChange((p) => ({
          ...p,
          tables: p.tables.map((t) =>
            t.id === fix.tableId
              ? {
                  ...t,
                  columns: [
                    ...t.columns,
                    {
                      id: newColId,
                      name: colName,
                      dataType: 'VARCHAR(255)',
                      isPrimaryKey: false,
                      isForeignKey: false,
                      isUnique: false,
                      isNotNull: false,
                      isAutoIncrement: false,
                      isIndexed: false,
                    },
                  ],
                }
              : t
          ),
        }));
      }
    },
    [activeProject.tables, commitProjectChange, handleAddIndex, handleUpdateColumn]
  );

  // Image Cell Handler (stores path in SQL cell + DataURL thumbnail in imageAssets + populates folder_location col if present)
  const handleConfirmAddImage = useCallback(
    (tableId: string, columnId: string, rowId: string | 'new', locationPath: string, dataUrl?: string) => {
      const createdImgRowId =
        rowId === 'new' ? `row_img_${Date.now()}_${Math.random().toString(36).slice(2, 5)}` : null;
      commitProjectChange((p) => ({
        ...p,
        tables: p.tables.map((t) => {
          if (t.id !== tableId) return t;
          const locCol = t.columns.find((c) =>
            c.id !== columnId &&
            /location|folder|path|dir/i.test(c.name)
          );
          const nextCols = t.columns.map((c) =>
            c.id === columnId ? { ...c, isImage: true } : c
          );
          const cleanLoc = normalizeAssetPath(locationPath) || locationPath.trim();
          const nextAssets = dataUrl
            ? { ...(t.imageAssets ?? {}), [locationPath]: dataUrl, [cleanLoc]: dataUrl }
            : t.imageAssets;

          let nextRows = t.rows;
          if (createdImgRowId || !t.rows.some((r) => r.id === rowId)) {
            const values: Record<string, CellValue> = {};
            for (const col of nextCols) {
              if (col.id === columnId) values[col.id] = locationPath;
              else if (locCol && col.id === locCol.id) values[col.id] = locationPath;
              else if (col.isPrimaryKey && col.isAutoIncrement) {
                const maxNum = t.rows.reduce((max, r) => {
                  const n = Number(r.values[col.id]);
                  return Number.isFinite(n) && n > max ? n : max;
                }, 0);
                values[col.id] = maxNum + 1;
              } else {
                values[col.id] = '';
              }
            }
            nextRows = [...t.rows, { id: createdImgRowId || `row_img_${Date.now()}`, values }];
          } else {
            nextRows = t.rows.map((r) => {
              if (r.id !== rowId) return r;
              return {
                ...r,
                values: {
                  ...r.values,
                  [columnId]: locationPath,
                  ...(locCol ? { [locCol.id]: locationPath } : {}),
                },
              };
            });
          }

          return {
            ...t,
            showRowsOnCanvas: true,
            columns: nextCols,
            rows: nextRows,
            imageAssets: nextAssets,
          };
        }),
      }));
      if (createdImgRowId) triggerRowFlash([createdImgRowId]);
      showBanner('info', `Added image "${locationPath}" to table.`);
    },
    [commitProjectChange, showBanner, triggerRowFlash]
  );

  const handleOpenQuickImageModal = useCallback(() => {
    setFilesMenuOpen(false);
    const targetTbl = selectedTable ?? activeProject.tables[0];
    if (targetTbl) {
      const existingImgCol = targetTbl.columns.find(
        (c) => Boolean(c.isImage) || /^(image|photo|img|pic|thumbnail)/i.test(c.name.trim())
      );
      if (existingImgCol) {
        setAddImageModalTarget({ tableId: targetTbl.id, columnId: existingImgCol.id });
        return;
      }
      const newColId = `col_img_${Date.now()}`;
      const imgCol: ColumnSchema = {
        id: newColId,
        name: 'image_url',
        dataType: 'VARCHAR(255)',
        isPrimaryKey: false,
        isForeignKey: false,
        isUnique: false,
        isNotNull: false,
        isAutoIncrement: false,
        isIndexed: false,
        isImage: true,
      };
      commitProjectChange((p) => ({
        ...p,
        tables: p.tables.map((t) =>
          t.id === targetTbl.id
            ? {
                ...t,
                width: Math.max(t.width, calculateOptimalTableWidth({ ...t, columns: [...t.columns, imgCol] })),
                columns: [...t.columns, imgCol],
              }
            : t
        ),
      }));
      setAddImageModalTarget({ tableId: targetTbl.id, columnId: newColId });
      return;
    }

    const pos = getNextSpawnPosition();
    const newTblId = `tbl_img_${Date.now()}`;
    const pkId = `col_pk_${Date.now()}`;
    const imgId = `col_img_${Date.now() + 1}`;
    const preset = TABLE_COLOR_PRESETS[0];
    const created: TableSchema = {
      id: newTblId,
      name: 'Images_Catalog',
      position: pos,
      width: 420,
      bgColor: preset.bgColor,
      borderColor: preset.borderColor,
      accentColor: preset.accentColor,
      textAlign: 'left',
      showRowsOnCanvas: true,
      columns: [
        {
          id: pkId,
          name: 'image_id',
          dataType: 'INT',
          isPrimaryKey: true,
          isForeignKey: false,
          isUnique: true,
          isNotNull: true,
          isAutoIncrement: true,
          isIndexed: true,
        },
        {
          id: imgId,
          name: 'image_url',
          dataType: 'VARCHAR(255)',
          isPrimaryKey: false,
          isForeignKey: false,
          isUnique: false,
          isNotNull: false,
          isAutoIncrement: false,
          isIndexed: false,
          isImage: true,
        },
      ],
      rows: [],
    };
    commitProjectChange((p) => ({ ...p, tables: [...p.tables, created] }));
    setSelectedTableId(newTblId);
    setSelectedColumnId(imgId);
    setAddImageModalTarget({ tableId: newTblId, columnId: imgId });
  }, [selectedTable, activeProject.tables, commitProjectChange, getNextSpawnPosition, setSelectedTableId]);

  // Recursive Project Folder Import
  const handleImportFolder = useCallback(
    async (fileList: FileList) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;

      const ignored = /(?:^|\/)(?:node_modules|\.git|dist|build|\.next|\.venv|venv|__pycache__|coverage|\.cache)(?:\/|$)/i;
      const codePriorityRe = /\.(tsx?|jsx?|mjs|cjs|css|scss|html?|json)$/i;
      const relevant = files
        .filter((f) => {
          const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
          return !ignored.test(rel);
        })
        .sort((a, b) => {
          const aCode = codePriorityRe.test(a.name) ? 0 : 1;
          const bCode = codePriorityRe.test(b.name) ? 0 : 1;
          return aCode - bCode;
        });

      const readAsText = (f: File) =>
        new Promise<string>((resolve) => {
          const r = new FileReader();
          r.onload = () => resolve(typeof r.result === 'string' ? r.result : '');
          r.onerror = () => resolve('');
          r.readAsText(f);
        });

      const readAsDataUrl = (f: File) =>
        new Promise<string>((resolve) => {
          const r = new FileReader();
          r.onload = () => resolve(typeof r.result === 'string' ? r.result : '');
          r.onerror = () => resolve('');
          r.readAsDataURL(f);
        });

      const imgExtRe = /\.(png|jpe?g|webp|gif|svg|bmp|avif|ico)$/i;
      const textExtRe = /\.(html?|css|scss|csv|sql|json|tsx?|jsx?|mjs|cjs|py|vue|svelte|php|txt)$/i;

      const inputs: FolderFileInput[] = await Promise.all(
        relevant.slice(0, 400).map(async (f) => {
          const rawRelPath =
            (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
          const relPath = rawRelPath.replace(/\\/g, '/').replace(/^\.\//, '');
          if (imgExtRe.test(f.name)) {
            const dataUrl = f.size <= 1_500_000 ? await readAsDataUrl(f) : undefined;
            const svgText = /\.svg$/i.test(f.name) && f.size <= 250_000 ? await readAsText(f) : undefined;
            return { path: relPath, name: f.name, content: svgText, imageDataUrl: dataUrl, size: f.size };
          }
          if (textExtRe.test(f.name) && f.size <= 500_000) {
            const content = await readAsText(f);
            return { path: relPath, name: f.name, content, size: f.size };
          }
          return { path: relPath, name: f.name, size: f.size };
        })
      );

      const sourceFiles: AnalyzedSourceFile[] = inputs
        .filter((item) => (typeof item.content === 'string' && item.content.length > 0) || Boolean(item.imageDataUrl))
        .map((item) => ({
          path: item.path,
          content: item.content ?? '',
          size: item.size ?? item.content?.length ?? 0,
          imageDataUrl: item.imageDataUrl,
        }));
      if (sourceFiles.length > 0) {
        setAnalyzedFiles(sourceFiles);
      }

      const res = analyzeProjectFolder(inputs, activeProject.tables.length);
      const hasPreviewUiFiles = sourceFiles.some((sf) => /\.(html?|tsx|jsx)$/i.test(sf.path));
      if (res.tables.length === 0) {
        if (hasPreviewUiFiles) {
          recordLiveActivity('import', `Loaded folder "${res.stats.rootFolderName}" into Live React/HTML Preview`);
          if (activeView !== 'livepreview') {
            setFolderSummaryStats(res.stats);
            setActiveView('livepreview');
          }
          showBanner('info', `Loaded folder "${res.stats.rootFolderName}" (${sourceFiles.length} files) into Live Preview.`);
          return;
        }
        showBanner('error', 'No analyzable pages, data files, or images found in folder.');
        return;
      }

      let provisionedProject: DatabaseProject | null = null;
      commitProjectChange((p) => {
        const mergedTables = mergeImportedTablesWithProject(p.tables, res.tables);
        const existingRelKeys = new Set(
          p.relationships.map(
            (r) => `${r.sourceTableId}:${r.sourceColumnId}->${r.targetTableId}:${r.targetColumnId}`
          )
        );
        const newRels = res.relationships.filter(
          (r) =>
            !existingRelKeys.has(
              `${r.sourceTableId}:${r.sourceColumnId}->${r.targetTableId}:${r.targetColumnId}`
            )
        );
        const nextProject: DatabaseProject = {
          ...p,
          tables: arrangeTablesStepByStep(mergedTables, [...p.relationships, ...newRels], 64),
          relationships: [...p.relationships, ...newRels],
        };
        provisionedProject = nextProject;
        return nextProject;
      });

      if (provisionedProject) {
        fetch('/api/projects', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ project: provisionedProject }),
        }).catch(() => {});
      }

      recordLiveActivity(
        'import',
        `Imported folder "${res.stats.rootFolderName}" (${res.tables.length} consolidated tables created & provisioned)`
      );
      setSelectedTableId(res.tables[0].id);
      setSelectedColumnId(res.tables[0].columns[0]?.id ?? null);
      if (res.tailoredQueries) {
        setTailoredQueries(res.tailoredQueries);
        if (activeView !== 'livepreview') {
          setShowLiveSqlDrawer(true);
        }
      }
      if (activeView !== 'livepreview') {
        setFolderSummaryStats(res.stats);
      }
      showBanner('info', `${res.summary} Database saved & ready to Link.`);
    },
    [activeProject.tables.length, activeView, commitProjectChange, recordLiveActivity, setSelectedTableId, showBanner]
  );

  const handleLinkTotalProject = useCallback(async () => {
    const linked = linkEntireProjectToDatabase(activeProject);
    commitProjectChange(() => linked.project);
    try {
      await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project: linked.project }),
      });
    } catch {
      // fallback preserves local linked state
    }
    recordLiveActivity(
      'link',
      `Linked entire project "${linked.project.name}" across ${linked.linkedTablesCount} live endpoints.`
    );
    setSelectedTableId(linked.ordersTableId);
    dispatchZoomCommand('fit');
    setLiveLinkModalInitialMode('total-project');
    setLiveLinkModalOpen(true);
    showBanner(
      'info',
      `Linked total project "${linked.project.name}" to app database (${linked.linkedTablesCount} endpoints active).`
    );
  }, [activeProject, commitProjectChange, dispatchZoomCommand, recordLiveActivity, showBanner]);

  // Exports
  const downloadTextFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadFullSql = useCallback(() => {
    const sql = generateFullSql(activeProject);
    const filename = getSqlDownloadFilename(activeProject.name, activeProject.dialect);
    downloadTextFile(sql, filename, 'text/sql');
    showBanner('info', `Downloaded ${activeProject.dialect.toUpperCase()} SQL script (${filename}).`);
  }, [activeProject, showBanner]);

  const handleExportDiagramPdf = useCallback(async () => {
    const flowEl = canvasExportRef.current?.querySelector('.react-flow') as HTMLElement | null;
    if (!flowEl) {
      showBanner('error', 'Switch to Visual Designer to export the schema PDF diagram.');
      return;
    }
    setExportingPdf(true);
    try {
      const filename = await exportSchemaDiagramToPdf(flowEl, activeProject, theme);
      showBanner('info', `Exported PDF diagram (${filename}).`);
    } catch {
      showBanner('error', 'Could not export PDF diagram. Please try again.');
    } finally {
      setExportingPdf(false);
    }
  }, [activeProject, theme, showBanner]);

  const handleExportDiagramPng = async () => {
    const viewportEl = canvasExportRef.current?.querySelector('.react-flow__viewport') as HTMLElement | null;
    const flowEl = canvasExportRef.current?.querySelector('.react-flow') as HTMLElement | null;
    const targetEl = viewportEl ?? flowEl;
    if (!targetEl) return;

    try {
      const padding = 64;
      let imageWidth = targetEl.clientWidth || 1280;
      let imageHeight = targetEl.clientHeight || 720;
      let customStyle: Partial<CSSStyleDeclaration> | undefined;

      if (viewportEl && activeProject.tables.length > 0) {
        const bounds = activeProject.tables.reduce(
          (acc, t) => {
            const dim = getTableDimensions(t);
            return {
              minX: Math.min(acc.minX, t.position.x),
              minY: Math.min(acc.minY, t.position.y),
              maxX: Math.max(acc.maxX, t.position.x + dim.width),
              maxY: Math.max(acc.maxY, t.position.y + dim.height),
            };
          },
          { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
        );
        imageWidth = Math.max(960, Math.ceil(bounds.maxX - bounds.minX + padding * 2));
        imageHeight = Math.max(540, Math.ceil(bounds.maxY - bounds.minY + padding * 2));
        const translateX = -bounds.minX + padding;
        const translateY = -bounds.minY + padding;
        customStyle = {
          width: `${imageWidth}px`,
          height: `${imageHeight}px`,
          transform: `translate(${translateX}px, ${translateY}px) scale(1)`,
        };
      }

      const dataUrl = await toPng(targetEl, {
        backgroundColor: theme === 'dark' ? '#060911' : '#f1f5f9',
        pixelRatio: 3,
        fontEmbedCSS: '',
        width: imageWidth,
        height: imageHeight,
        style: customStyle,
        filter: (node) => {
          if (!(node instanceof HTMLElement)) return true;
          if (node.dataset?.exportIgnore === 'true') return false;
          if (
            node.classList.contains('react-flow__controls') ||
            node.classList.contains('react-flow__minimap') ||
            node.classList.contains('react-flow__panel')
          ) {
            return false;
          }
          return true;
        },
      });
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${activeProject.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_diagram.png`;
      a.click();
      showBanner('info', 'High-resolution database diagram exported as PNG.');
    } catch {
      showBanner('error', 'Unable to export diagram image.');
    }
  };

  const handleSaveManual = async () => {
    try {
      await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project: activeProject }),
      });
    } catch {
      // localStorage already updated
    }
    setSaveFeedback(true);
    setTimeout(() => setSaveFeedback(false), 1600);
  };

  const handleExportSingleTable = useCallback(
    (tableOrId: string | TableSchema) => {
      const targetTable =
        typeof tableOrId === 'string'
          ? activeProject.tables.find((t) => t.id === tableOrId)
          : tableOrId;
      if (!targetTable) return;
      const singleProj: DatabaseProject = {
        ...activeProject,
        tables: [targetTable],
        relationships: [],
        indexes: (activeProject.indexes ?? []).filter((idx) => idx.tableId === targetTable.id),
      };
      const sql = generateFullSql(singleProj);
      const slug = targetTable.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'table';
      downloadTextFile(sql, `${slug}_${activeProject.dialect}.sql`, 'text/sql');
      showBanner('info', `Exported "${targetTable.name}" (${activeProject.dialect.toUpperCase()} SQL).`);
    },
    [activeProject, showBanner]
  );

  const handleSyncLiveRowFromPreview = useCallback(
    (
      tableId: string,
      rowDataMap: Record<string, string>,
      options?: {
        mode?: 'draft' | 'commit';
        existingRowId?: string;
        columnOverrides?: Record<string, string>;
        autoCreateMissingColumns?: boolean;
        strictWiredOnly?: boolean;
      }
    ): string => {
      const targetTable = activeProjectRef.current.tables.find((t) => t.id === tableId);
      if (!targetTable) return '';

      const isDraft = options?.mode === 'draft';
      const fallbackRowId = `row_preview_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      let resolvedRowId = options?.existingRowId || fallbackRowId;
      let updatedProject: DatabaseProject | null = null;

      commitProjectChange(
        (p) => {
          const nextProject: DatabaseProject = {
            ...p,
            tables: p.tables.map((t) => {
              if (t.id !== tableId) return t;
              const applied = applyLivePreviewValuesToTable(t, rowDataMap, {
                existingRowId: options?.existingRowId,
                fallbackRowId: resolvedRowId,
                columnOverrides: options?.columnOverrides,
                autoCreateMissingColumns: options?.autoCreateMissingColumns !== false,
                strictWiredOnly: options?.strictWiredOnly,
              });
              resolvedRowId = applied.rowId;
              return applied.nextTable;
            }),
          };
          updatedProject = nextProject;
          return nextProject;
        },
        !isDraft
      );

      if (!isDraft) {
        triggerRowFlash([resolvedRowId]);
        recordLiveActivity('order', `Live preview saved record into "${targetTable.name}"`, targetTable.name);
        showBanner('info', `Saved live record into "${targetTable.name}" from split preview.`);
        if (updatedProject) {
          fetch('/api/projects', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ project: updatedProject }),
          }).catch(() => {});
        }
      }
      return resolvedRowId;
    },
    [commitProjectChange, recordLiveActivity, showBanner, triggerRowFlash]
  );

  const handleInsertLiveRowFromPreview = useCallback(
    (tableId: string, rowDataMap: Record<string, string>) => {
      return handleSyncLiveRowFromPreview(tableId, rowDataMap, { mode: 'commit' });
    },
    [handleSyncLiveRowFromPreview]
  );

  const handleAddPreviewWire = useCallback(
    (wire: Omit<PreviewWireConnection, 'id' | 'createdAt'>) => {
      const targetTbl = activeProjectRef.current.tables.find((t) => t.id === wire.tableId);
      const targetCol = wire.columnId ? targetTbl?.columns.find((c) => c.id === wire.columnId) : undefined;
      const newWire: PreviewWireConnection = {
        ...wire,
        id: `pw_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        createdAt: new Date().toISOString(),
      };
      commitProjectChange((p) => {
        const filtered = (p.previewWires ?? []).filter(
          (existing) =>
            !(
              existing.pageRoute.toLowerCase() === wire.pageRoute.toLowerCase() &&
              existing.anchorId === wire.anchorId &&
              existing.tableId === wire.tableId &&
              (existing.columnId ?? '') === (wire.columnId ?? '')
            )
        );
        return {
          ...p,
          previewWires: [...filtered, newWire],
        };
      });
      if (targetTbl) {
        const colLabel = targetCol ? `.${targetCol.name}` : '';
        showBanner('info', `Connected "${wire.anchorLabel}" → "${targetTbl.name}${colLabel}"`);
      }
    },
    [commitProjectChange, showBanner]
  );

  const handleDeletePreviewWire = useCallback(
    (wireId: string) => {
      commitProjectChange((p) => ({
        ...p,
        previewWires: (p.previewWires ?? []).filter((w) => w.id !== wireId),
      }));
      showBanner('info', 'Disconnected preview wire.');
    },
    [commitProjectChange, showBanner]
  );

  const handleDeleteImportedFile = useCallback(
    (filePath: string) => {
      const cleanTarget = filePath.trim();
      if (!cleanTarget) return;
      setAnalyzedFiles((prev) => prev.filter((sf) => sf.path !== cleanTarget));
      recordLiveActivity('import', `Deleted imported file "${cleanTarget}"`);
      showBanner('info', `Deleted imported file "${cleanTarget.split('/').pop() ?? cleanTarget}".`);
    },
    [recordLiveActivity, showBanner]
  );

  const handleClearImportedFiles = useCallback(() => {
    setAnalyzedFiles([]);
    setFolderSummaryStats(null);
    recordLiveActivity('import', 'Cleared all imported files from Live Preview');
    showBanner('info', 'Cleared all imported files.');
  }, [recordLiveActivity, showBanner]);

  const handleFixAndSecure = useCallback(() => {
    const report = runUnifiedFixAndHarden(activeProjectRef.current, analyzedFiles);
    activeProjectRef.current = report.project;
    commitProjectChange(() => report.project);
    recordLiveActivity('ai', report.summary);
    showBanner('info', report.summary);
    return {
      fixedCount: report.fixedCount,
      securityScore: report.securityScore,
      vectorsPatched: report.vectorsPatched,
      vectorsChecked: report.vectorsChecked,
      summary: report.summary,
    };
  }, [analyzedFiles, commitProjectChange, recordLiveActivity, showBanner]);

  const handleExportProjectZip = useCallback(async () => {
    const zipResult = await buildConnectedProjectZipBlob(activeProjectRef.current, analyzedFiles);
    triggerZipBlobDownload(zipResult.blob, zipResult.filename);
    recordLiveActivity('code_sync', `Exported connected full-stack .zip (${zipResult.fileCount} files)`);
    showBanner('info', `Exported "${zipResult.filename}" (${zipResult.fileCount} connected files).`);
  }, [analyzedFiles, recordLiveActivity, showBanner]);

  const voicePreviewContext = useMemo<VoicePreviewContext>(() => {
    const extracted = extractPreviewPages(activeProject, analyzedFiles);
    return {
      importedFiles: analyzedFiles.map((f) => f.path),
      pages: extracted.map((pg) => ({ route: pg.route, title: pg.title })),
      anchors: previewAnchorsRegistry,
    };
  }, [activeProject, analyzedFiles, previewAnchorsRegistry]);

  const handleQuickFixProcessError = useCallback(() => {
    const fixableIssues = validationIssues.filter((i) => i.fixAction);
    let nextProj = activeProjectRef.current;
    for (const issue of fixableIssues) {
      const fix = issue.fixAction;
      if (!fix) continue;
      if (fix.type === 'create_pk' && fix.tableId && fix.columnId) {
        nextProj = {
          ...nextProj,
          tables: nextProj.tables.map((t) =>
            t.id === fix.tableId
              ? {
                  ...t,
                  columns: t.columns.map((c) =>
                    c.id === fix.columnId
                      ? { ...c, isPrimaryKey: true, isNotNull: true, isUnique: true }
                      : c
                  ),
                }
              : t
          ),
        };
      } else if (fix.type === 'add_index' && fix.tableId && fix.columnId) {
        const colId = fix.columnId;
        const tbl = nextProj.tables.find((t) => t.id === fix.tableId);
        const col = tbl?.columns.find((c) => c.id === colId);
        if (tbl && col) {
          const idxName = `idx_${tbl.name.toLowerCase()}_${col.name.toLowerCase()}`;
          const existingIdx = (nextProj.indexes ?? []).some(
            (idx) => idx.tableId === tbl.id && idx.columnIds.includes(col.id)
          );
          if (!existingIdx) {
            nextProj = {
              ...nextProj,
              tables: nextProj.tables.map((t) =>
                t.id === tbl.id
                  ? {
                      ...t,
                      columns: t.columns.map((c) =>
                        c.id === col.id ? { ...c, isIndexed: true } : c
                      ),
                    }
                  : t
              ),
              indexes: [
                ...(nextProj.indexes ?? []),
                {
                  id: `idx_fix_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                  tableId: tbl.id,
                  name: idxName,
                  columnIds: [col.id],
                  isUnique: false,
                  indexType: 'BTREE',
                },
              ],
            };
          }
        }
      }
    }
    const { hardenedProject: hardened, fixedCount } = hardenDatabaseProject(nextProj);
    commitProjectChange(() => hardened);
    const totalCount = fixableIssues.length + fixedCount;
    recordLiveActivity('code_sync', `Quick-fixed ${totalCount} schema error(s) & hardened active tables`);
    showBanner(
      'info',
      totalCount > 0
        ? `Auto-fixed ${totalCount} schema & security issue(s) across your database.`
        : 'All process errors cleared and active tables verified.'
    );
  }, [commitProjectChange, recordLiveActivity, showBanner, validationIssues]);

  const handleImportFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const text = reader.result;
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      const offset = activeProject.tables.length;

      try {
        if (ext === 'css' || ext === 'scss') {
          setAnalyzedFiles((prev) => [
            { path: file.name, content: text, size: file.size },
            ...prev.filter((p) => p.path !== file.name).slice(0, 399),
          ]);
          showBanner('info', `Loaded stylesheet "${file.name}" into Live Preview.`);
        } else if (ext === 'html' || ext === 'htm' || ext === 'tsx' || ext === 'jsx' || ext === 'js' || ext === 'ts' || /<html|<form|<table/i.test(text)) {
          setAnalyzedFiles((prev) => [
            { path: file.name, content: text, size: file.size },
            ...prev.filter((p) => p.path !== file.name).slice(0, 399),
          ]);
          const res = analyzeHtmlFile(text, file.name, offset);
          commitProjectChange((p) => ({
            ...p,
            tables: [...p.tables, ...res.tables],
            relationships: [...p.relationships, ...res.relationships],
          }));
          if (res.tables[0]) {
            setSelectedTableId(res.tables[0].id);
            setSelectedColumnId(res.tables[0].columns[0]?.id ?? null);
          }
          setTailoredQueries(res.tailoredQueries);
          if (activeView !== 'livepreview') {
            setShowLiveSqlDrawer(true);
          }
          showBanner('info', res.summary);
        } else if (ext === 'csv') {
          const res = analyzeCsvFile(text, file.name, offset);
          if (res.tables.length === 0) {
            showBanner('error', res.summary);
            return;
          }
          commitProjectChange((p) => ({
            ...p,
            tables: [...p.tables, ...res.tables],
          }));
          setSelectedTableId(res.tables[0].id);
          setSelectedColumnId(res.tables[0].columns[0]?.id ?? null);
          setTailoredQueries(res.tailoredQueries);
          showBanner('info', res.summary);
        } else if (ext === 'sql') {
          const res = analyzeSqlFile(text);
          if (res.tables.length === 0) {
            showBanner('error', 'No CREATE TABLE statements found in SQL file.');
            return;
          }
          commitProjectChange((p) => ({
            ...p,
            tables: [...p.tables, ...res.tables],
          }));
          setSelectedTableId(res.tables[0].id);
          setTailoredQueries(res.tailoredQueries);
          setShowLiveSqlDrawer(true);
          showBanner('info', res.summary);
        } else if (ext === 'json') {
          const res = analyzeJsonArrayOrSchema(text, file.name);
          if ('fullProject' in res) {
            setProjects((prev) => [res.fullProject, ...prev]);
            setOpenTabIds((prev) => [...prev, res.fullProject.id]);
            setActiveProjectId(res.fullProject.id);
            setSelectedTableId(res.fullProject.tables[0]?.id ?? null);
            showBanner('info', `Imported project "${res.fullProject.name}".`);
          } else {
            commitProjectChange((p) => ({
              ...p,
              tables: [...p.tables, ...res.tables],
            }));
            if (res.tables[0]) setSelectedTableId(res.tables[0].id);
            setTailoredQueries(res.tailoredQueries);
            showBanner('info', res.summary);
          }
        } else {
          // Treat unknown text/code as project HTML/code snippet
          const res = analyzeHtmlFile(text, file.name, offset);
          commitProjectChange((p) => ({
            ...p,
            tables: [...p.tables, ...res.tables],
          }));
          setTailoredQueries(res.tailoredQueries);
          setShowLiveSqlDrawer(true);
          showBanner('info', res.summary);
        }
      } catch {
        showBanner('error', `Could not parse "${file.name}". Check file format.`);
      }
    };
    reader.readAsText(file);
  };

  const handleInstantHtmlAnalyzed = (htmlText: string, fileName: string) => {
    const res = analyzeHtmlFile(htmlText, fileName, activeProject.tables.length);
    const spawnBase = getNextSpawnPosition();
    const positionedTables = res.tables.map((t, i) => ({
      ...t,
      position: { x: spawnBase.x + i * 480, y: spawnBase.y },
    }));
    commitProjectChange((p) => ({
      ...p,
      tables: [...p.tables, ...positionedTables],
      relationships: [...p.relationships, ...res.relationships],
    }));
    if (positionedTables[0]) {
      setSelectedTableId(positionedTables[0].id);
      setSelectedColumnId(positionedTables[0].columns[0]?.id ?? null);
    }
    setTailoredQueries(res.tailoredQueries);
    setShowLiveSqlDrawer(true);
    showBanner('info', res.summary);
  };

  const handleAiGenerated = (raw: unknown) => {
    const data = raw as {
      projectName?: string;
      tailoredSqlQueries?: string;
      tables?: Array<{
        name: string;
        columns: Array<{
          name: string;
          dataType: string;
          isPrimaryKey?: boolean;
          isForeignKey?: boolean;
          isUnique?: boolean;
          isNotNull?: boolean;
          isAutoIncrement?: boolean;
        }>;
        sampleRowsJson?: string[];
      }>;
      relationships?: Array<{
        sourceTable: string;
        sourceColumn: string;
        targetTable: string;
        targetColumn: string;
        type?: string;
      }>;
    };

    if (!data?.tables || !Array.isArray(data.tables) || data.tables.length === 0) {
      showBanner('error', 'AI did not return valid tables.');
      return;
    }

    const tables: TableSchema[] = data.tables.map((t, idx) => {
      const preset = TABLE_COLOR_PRESETS[idx % TABLE_COLOR_PRESETS.length];
      const cols: ColumnSchema[] = (t.columns || []).map((c, cIdx) => ({
        id: `ai_col_${Date.now()}_${idx}_${cIdx}`,
        name: c.name,
        dataType: (COLUMN_DATA_TYPES.includes(c.dataType as ColumnDataType)
          ? c.dataType
          : 'VARCHAR(255)') as ColumnDataType,
        isPrimaryKey: Boolean(c.isPrimaryKey),
        isForeignKey: Boolean(c.isForeignKey),
        isUnique: Boolean(c.isUnique),
        isNotNull: Boolean(c.isNotNull),
        isAutoIncrement: Boolean(c.isAutoIncrement),
        isIndexed: Boolean(c.isPrimaryKey || c.isForeignKey),
      }));
      const colMap = new Map(cols.map((c) => [c.name.toLowerCase(), c.id]));
      const rows = (t.sampleRowsJson || []).map((jsonStr, rIdx) => {
        const values: Record<string, CellValue> = {};
        try {
          const parsedRow = JSON.parse(jsonStr);
          for (const [k, v] of Object.entries(parsedRow)) {
            const cid = colMap.get(k.toLowerCase());
            if (cid) values[cid] = (v as CellValue) ?? null;
          }
        } catch {
          // skip malformed row
        }
        return { id: `ai_row_${Date.now()}_${idx}_${rIdx}`, values };
      });

      const baseTable: TableSchema = {
        id: `ai_tbl_${Date.now()}_${idx}`,
        name: t.name,
        position: { x: 80 + (idx % 3) * 440, y: 110 + Math.floor(idx / 3) * 320 },
        width: 360,
        bgColor: preset.bgColor,
        borderColor: preset.borderColor,
        accentColor: preset.accentColor,
        textAlign: 'left',
        showRowsOnCanvas: true,
        columns: cols,
        rows,
      };
      return {
        ...baseTable,
        width: calculateOptimalTableWidth(baseTable),
      };
    });

    const rels: RelationshipSchema[] = [];
    for (const r of data.relationships || []) {
      const srcT = tables.find((t) => t.name.toLowerCase() === r.sourceTable.toLowerCase());
      const tgtT = tables.find((t) => t.name.toLowerCase() === r.targetTable.toLowerCase());
      const srcC = srcT?.columns.find((c) => c.name.toLowerCase() === r.sourceColumn.toLowerCase());
      const tgtC = tgtT?.columns.find((c) => c.name.toLowerCase() === r.targetColumn.toLowerCase());
      if (srcT && tgtT && srcC && tgtC) {
        srcC.isForeignKey = true;
        srcC.references = { tableId: tgtT.id, columnId: tgtC.id };
        rels.push({
          id: `ai_rel_${Date.now()}_${rels.length}`,
          sourceTableId: srcT.id,
          sourceColumnId: srcC.id,
          targetTableId: tgtT.id,
          targetColumnId: tgtC.id,
          type:
            r.type === 'one-to-one' || r.type === 'many-to-many'
              ? r.type
              : 'one-to-many',
          onDelete: 'RESTRICT',
          onUpdate: 'CASCADE',
        });
      }
    }

    const arrangedTables = arrangeTablesStepByStep(tables, rels, 64);

    const newProj: DatabaseProject = {
      id: `proj_ai_${Date.now()}`,
      name: data.projectName || 'AI Analyzed Schema',
      dialect: activeProject.dialect,
      tables: arrangedTables,
      relationships: rels,
      updatedAt: new Date().toISOString(),
    };

    setProjects((prev) => [newProj, ...prev]);
    setOpenTabIds((prev) => [...prev, newProj.id]);
    setActiveProjectId(newProj.id);
    setSelectedTableId(arrangedTables[0]?.id ?? null);
    setSelectedColumnId(arrangedTables[0]?.columns[0]?.id ?? null);
    if (data.tailoredSqlQueries) {
      setTailoredQueries(data.tailoredSqlQueries);
      setShowLiveSqlDrawer(true);
    }
    showBanner('info', `Analyzed project "${newProj.name}" with ${arrangedTables.length} tables.`);
  };

  const liveProgramOutput = useMemo(() => {
    const converted = convertProjectToFormat(
      activeProject,
      liveProgramFormat,
      selectedTableId ?? undefined,
      liveProgramTableScope
    );
    if (liveProgramFormat === 'sql' && !liveProgramTableScope && tailoredQueries.trim()) {
      return {
        ...converted,
        code: `${tailoredQueries}\n\n-- Schema DDL\n${converted.code}`,
      };
    }
    return converted;
  }, [activeProject, liveProgramFormat, selectedTableId, liveProgramTableScope, tailoredQueries]);

  useEffect(() => {
    if (!liveEditorFocusedRef.current) {
      setLiveEditorText(liveProgramOutput.code);
      setLiveCodeSyncNotice(null);
    }
  }, [liveProgramOutput.code, liveProgramFormat, liveProgramTableScope, selectedTableId]);

  const isLiveEditorEditable = LIVE_CODE_SYNC_SUPPORTED_FORMATS.includes(liveProgramFormat);

  const handleLiveEditorChange = useCallback(
    (nextCode: string) => {
      setLiveEditorText(nextCode);
      if (!isLiveEditorEditable) return;
      const syncResult = syncSchemaFromLiveCode(
        activeProject,
        nextCode,
        liveProgramFormat,
        selectedTableId ?? undefined,
        liveProgramTableScope
      );
      if (syncResult.ok) {
        if (syncResult.changedTablesCount > 0) {
          commitProjectChange(() => syncResult.project, false);
          recordLiveActivity(
            'code_sync',
            `Live code edit synced ${syncResult.changedTablesCount} table(s) (${liveProgramFormat.toUpperCase()})`
          );
          setLiveCodeSyncNotice(`Synced ${syncResult.changedTablesCount} table(s) live to canvas`);
        } else {
          setLiveCodeSyncNotice('Schema in sync');
        }
      } else {
        setLiveCodeSyncNotice(syncResult.error || 'Editing code...');
      }
    },
    [
      activeProject,
      commitProjectChange,
      isLiveEditorEditable,
      liveProgramFormat,
      liveProgramTableScope,
      recordLiveActivity,
      selectedTableId,
    ]
  );

  const activeProjectSnapshots = useMemo(() => {
    const existing = snapshotsByProject[activeProject.id] ?? [];
    if (existing.length > 0) return existing;
    return [createSchemaSnapshot(activeProject, [], 'Initial Baseline')];
  }, [snapshotsByProject, activeProject]);

  useEffect(() => {
    try {
      localStorage.setItem('jarvis_snapshots_v1', JSON.stringify(snapshotsByProject));
    } catch {
      // ignore storage errors
    }
  }, [snapshotsByProject]);

  useEffect(() => {
    void checkBackendAvailable().then((hasBackend) => {
      if (!hasBackend) return;
      void safeJsonFetch<{ snapshots?: SchemaSnapshot[] }>(
        `/api/snapshots/${encodeURIComponent(activeProject.id)}`
      ).then((res) => {
        if (res.ok && Array.isArray(res.data?.snapshots) && res.data.snapshots.length > 0) {
          setSnapshotsByProject((prev) => ({
            ...prev,
            [activeProject.id]: res.data!.snapshots!,
          }));
        }
      });
    });
  }, [activeProject.id]);

  const filteredProjectForCanvas = useMemo(() => {
    if (activeModule === 'ALL') return activeProject;
    const filteredTables = filterTablesByModule(activeProject.tables, activeModule);
    const idSet = new Set(filteredTables.map((t) => t.id));
    return {
      ...activeProject,
      tables: filteredTables,
      relationships: activeProject.relationships.filter(
        (r) => idSet.has(r.sourceTableId) && idSet.has(r.targetTableId)
      ),
    };
  }, [activeProject, activeModule]);

  const handleSaveSnapshot = useCallback(
    (label: string) => {
      const currentList = snapshotsByProject[activeProject.id] ?? activeProjectSnapshots;
      const snap = createSchemaSnapshot(activeProject, currentList, label);
      const nextList = [snap, ...currentList].slice(0, 30);
      setSnapshotsByProject((prev) => ({ ...prev, [activeProject.id]: nextList }));
      void checkBackendAvailable().then((hasBackend) => {
        if (!hasBackend) return;
        fetch(`/api/snapshots/${encodeURIComponent(activeProject.id)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ snapshot: snap }),
        }).catch(() => {});
      });
      recordLiveActivity('code_sync', `Saved schema snapshot v${snap.versionNumber}: ${snap.label}`);
      showBanner('info', `Saved snapshot v${snap.versionNumber} ("${snap.label}").`);
    },
    [activeProject, activeProjectSnapshots, snapshotsByProject, recordLiveActivity, showBanner]
  );

  const handleRestoreSnapshot = useCallback(
    (snap: SchemaSnapshot) => {
      const currentList = snapshotsByProject[activeProject.id] ?? activeProjectSnapshots;
      const { restoredProject, backupSnapshot } = restoreSchemaFromSnapshot(activeProject, snap);
      setSnapshotsByProject((prev) => ({
        ...prev,
        [activeProject.id]: [backupSnapshot, ...currentList].slice(0, 30),
      }));
      commitProjectChange(() => restoredProject);
      recordLiveActivity('code_sync', `Restored schema to v${snap.versionNumber} (${snap.label})`);
      showBanner('info', `Restored v${snap.versionNumber} (auto-backup created).`);
    },
    [activeProject, activeProjectSnapshots, snapshotsByProject, commitProjectChange, recordLiveActivity, showBanner]
  );

  const handleApplyFindingRepair = useCallback(
    (finding: AuditFinding) => {
      const prevCopy = JSON.parse(JSON.stringify(activeProject)) as DatabaseProject;
      const result = applyAuditFindingRepair(activeProject, finding);
      if (!result.ok) {
        showBanner('error', result.message);
        return;
      }
      commitProjectChange(() => result.project);
      setAppliedFindingIds((prev) => new Set(prev).add(finding.id));
      setRepairedHistory((prev) => [
        {
          findingId: finding.id,
          title: finding.title,
          appliedAt: new Date().toISOString(),
          previousProject: prevCopy,
        },
        ...prev,
      ]);
      recordLiveActivity('code_sync', result.message);
      showBanner('info', result.message);
    },
    [activeProject, commitProjectChange, recordLiveActivity, showBanner]
  );

  const handleRollbackRepair = useCallback(
    (findingId: string) => {
      const entry = repairedHistory.find((r) => r.findingId === findingId);
      if (entry) {
        commitProjectChange(() => entry.previousProject);
      }
      setAppliedFindingIds((prev) => {
        const next = new Set(prev);
        next.delete(findingId);
        return next;
      });
      setRepairedHistory((prev) => prev.filter((r) => r.findingId !== findingId));
      showBanner('info', 'Rolled back security repair.');
    },
    [repairedHistory, commitProjectChange, showBanner]
  );

  const handleGenerateSyntheticRows = useCallback(
    (tableId: string, count: number) => {
      const result = generateSyntheticRowsForTable(activeProject, tableId, count);
      if (result.addedCount === 0) return;
      commitProjectChange(() => result.project);
      setSelectedTableId(tableId);
      triggerRowFlash(result.addedRowIds);
      const tblName = activeProject.tables.find((t) => t.id === tableId)?.name ?? 'table';
      recordLiveActivity('order', `Generated ${result.addedCount} synthetic test rows in "${tblName}"`, tblName);
      showBanner('info', `Generated ${result.addedCount} non-PII synthetic row(s) in "${tblName}".`);
    },
    [activeProject, commitProjectChange, setSelectedTableId, triggerRowFlash, recordLiveActivity, showBanner]
  );

  const handleApplyIndexRec = useCallback(
    (rec: IndexRecommendation) => {
      const nextProj = applyIndexRecommendation(activeProject, rec);
      commitProjectChange(() => nextProj);
      recordLiveActivity('code_sync', `Created performance index on ${rec.tableName}.${rec.columnName}`);
      showBanner('info', `Applied index on ${rec.tableName}.${rec.columnName}.`);
    },
    [activeProject, commitProjectChange, recordLiveActivity, showBanner]
  );

  const handleDownloadDocs = useCallback(
    (format: 'md' | 'html' | 'pdf') => {
      const proj = activeProjectRef.current;
      const slug = proj.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'database';
      if (format === 'md') {
        downloadTextFile(generateMarkdownDocumentation(proj), `${slug}_docs.md`, 'text/markdown');
      } else if (format === 'html') {
        downloadTextFile(generateHtmlDocumentation(proj), `${slug}_docs.html`, 'text/html');
      } else {
        exportDocumentationPdf(proj);
      }
      showBanner('info', `Exported project documentation (${format.toUpperCase()}).`);
    },
    [showBanner]
  );

  const applyVoiceExecutionResult = useCallback(
    (res: VoiceToolExecutionResult) => {
      if (res.project) {
        activeProjectRef.current = res.project;
        commitProjectChange(() => res.project!);
      }
      for (const effect of res.uiEffects ?? []) {
        if (effect.type === 'select_table') {
          setSelectedTableId(effect.tableId);
          if (effect.columnId !== undefined) setSelectedColumnId(effect.columnId);
        } else if (effect.type === 'open_panel') {
          switch (effect.panel) {
            case 'components':
              setActiveView('designer');
              setLeftSidebarOpen(true);
              break;
            case 'properties':
              setActiveView('designer');
              setRightSidebarOpen(true);
              break;
            case 'index':
              setActiveView('designer');
              setShowIndexDrawer(true);
              break;
            case 'ai_connections':
              setAiConnectionsModalOpen(true);
              break;
            case 'analysis_ai':
              setAiModalOpen(true);
              break;
            case 'live_link':
              setLiveLinkModalInitialMode('page-link');
              setLiveLinkModalOpen(true);
              break;
            case 'mysql_server':
              setMysqlModalOpen(true);
              break;
            case 'erd_legend':
              setErdLegendModalOpen(true);
              break;
            case 'live_code':
              setActiveView('designer');
              setShowLiveSqlDrawer(true);
              break;
            case 'converter':
              setActiveView('converter');
              break;
            case 'designer':
              setActiveView('designer');
              break;
            case 'data_flow':
              setActiveView('dataflow');
              break;
            case 'project_brain':
              setProjectIntelTab('brain');
              setProjectIntelOpen(true);
              break;
            case 'security_audit':
              setProjectIntelTab('audit');
              setProjectIntelOpen(true);
              break;
            case 'time_machine':
              setTimeMachineOpen(true);
              break;
            case 'perf_lab':
              setPerfModalOpen(true);
              break;
            case 'mcp_center':
              setMcpModalOpen(true);
              break;
            case 'live_preview':
              setActiveView('livepreview');
              break;
            case 'ai_agent':
              setAiAgentModalOpen(true);
              break;
            case 'qr_download':
              setQrModalOpen(true);
              break;
            case 'hacker_pentest':
              setHackerModalOpen(true);
              break;
            case 'ai_settings':
              setAiSettingsModalOpen(true);
              break;
            case 'projects':
              setProjectsModalOpen(true);
              break;
            case 'minimap':
              setActiveView('designer');
              setShowMiniMap((v) => !v);
              break;
            case 'new_tab':
              handleOpenNewTab();
              break;
            case 'new_session':
              handleNewSession();
              break;
            case 'undo':
              handleUndo();
              break;
            case 'redo':
              handleRedo();
              break;
          }
        } else if (effect.type === 'arrange') {
          if (effect.action === 'fit_view') dispatchZoomCommand('fit');
          else if (effect.action === 'zoom_in') dispatchZoomCommand('in');
          else if (effect.action === 'zoom_out') dispatchZoomCommand('out');
          else if (effect.action === 'toggle_fk_filter') setFkConnectedOnly((v) => !v);
          else if (effect.action === 'select_all_tables') {
            setSelectedTableIds(activeProjectRef.current.tables.map((t) => t.id));
          }
        } else if (effect.type === 'theme') {
          if (effect.theme === 'toggle') setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
          else setTheme(effect.theme);
        } else if (effect.type === 'voice_language') {
          setVoiceLanguage(effect.language);
        } else if (effect.type === 'export') {
          if (effect.format === 'sql') handleDownloadFullSql();
          else if (effect.format === 'pdf') void handleExportDiagramPdf();
          else if (effect.format === 'png') void handleExportDiagramPng();
          else if (effect.format === 'docs_md') handleDownloadDocs('md');
          else if (effect.format === 'docs_html') handleDownloadDocs('html');
          else if (effect.format === 'docs_pdf') handleDownloadDocs('pdf');
          else if (effect.format === 'json') {
            downloadTextFile(
              generateJsonExport(activeProjectRef.current),
              `${activeProjectRef.current.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.json`,
              'application/json'
            );
          } else if (effect.format === 'csv') {
            downloadTextFile(
              generateCsvExport(activeProjectRef.current, selectedTableId ?? undefined),
              `${activeProjectRef.current.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.csv`,
              'text/csv'
            );
          }
        } else if (effect.type === 'link_total_project') {
          setSelectedTableId(effect.ordersTableId);
          dispatchZoomCommand('fit');
          setLiveLinkModalInitialMode('total-project');
          setLiveLinkModalOpen(true);
        } else if (effect.type === 'connect_ui_wire') {
          setActiveView('livepreview');
          setExternalConnectWireRequest({
            nonce: Date.now(),
            tableId: effect.tableId,
            columnId: effect.columnId,
            tableName: effect.tableName,
            columnName: effect.columnName,
            uiTarget: effect.uiTarget,
            pageRoute: effect.pageRoute,
            color: effect.color,
          });
        } else if (effect.type === 'disconnect_ui_wire') {
          setActiveView('livepreview');
        } else if (effect.type === 'test_live_preview') {
          setActiveView('livepreview');
          setExternalLiveTestRequest({
            nonce: Date.now(),
            values: effect.values,
            pageRoute: effect.pageRoute,
            submit: effect.submit,
          });
        } else if (effect.type === 'fix_and_harden') {
          handleFixAndSecure();
        } else if (effect.type === 'export_zip') {
          void handleExportProjectZip();
        } else if (effect.type === 'delete_imported_file') {
          if (effect.clearAll) {
            handleClearImportedFiles();
          } else if (effect.filePath) {
            handleDeleteImportedFile(effect.filePath);
          }
        }
      }
      if (res.addedRowIds && res.addedRowIds.length > 0) {
        triggerRowFlash(res.addedRowIds);
      }
      recordLiveActivity('voice', res.resultMessage);
      showBanner(res.ok ? 'info' : 'error', res.resultMessage);
      return { ok: res.ok, resultMessage: res.resultMessage };
    },
    [
      commitProjectChange,
      dispatchZoomCommand,
      handleClearImportedFiles,
      handleDeleteImportedFile,
      handleDownloadDocs,
      handleDownloadFullSql,
      handleExportDiagramPdf,
      handleExportDiagramPng,
      handleExportProjectZip,
      handleFixAndSecure,
      handleNewSession,
      handleOpenNewTab,
      handleRedo,
      handleUndo,
      recordLiveActivity,
      selectedTableId,
      setSelectedTableId,
      showBanner,
      triggerRowFlash,
    ]
  );

  const handleExecuteVoiceTool = useCallback(
    (toolName: string, args: Record<string, unknown>) => {
      const res = executeVoiceToolAction(activeProjectRef.current, toolName, args);
      return applyVoiceExecutionResult(res);
    },
    [applyVoiceExecutionResult]
  );

  const handleRunQuickVoicePhrase = useCallback(
    (commandId: string) => {
      const res = executeQuickVoicePhrase(activeProjectRef.current, commandId);
      applyVoiceExecutionResult(res);
    },
    [applyVoiceExecutionResult]
  );

  const workspaceCanvasNode = (
              <ReactFlowProvider>
                <WorkspaceCanvas
                  project={filteredProjectForCanvas}
                  theme={theme}
                  selectedTableId={selectedTableId}
                  selectedTableIds={selectedTableIds}
                  selectedColumnId={selectedColumnId}
                  selectedRelationshipId={selectedRelationshipId}
                  connectingFrom={connectingFrom}
                  searchQuery={searchQuery}
                  fkConnectedOnly={fkConnectedOnly}
                  onDisableFkFilter={() => setFkConnectedOnly(false)}
                  onOpenErdLegend={() => setErdLegendModalOpen(true)}
                  flashingRowIds={flashingRowIds}
                  showMiniMap={showMiniMap}
                  onToggleMiniMap={() => setShowMiniMap((v) => !v)}
                  zoomCommand={zoomCommand}
                  onZoomStateChange={(pct, isFit) => {
                    setCanvasZoomPercent(pct);
                    setCanvasFitActive(isFit);
                  }}
                  detectedRelationships={detectedRelationships}
                  onApplyDetectedRelationship={handleApplyDetected}
                  bannerMessage={bannerMessage}
                  onDismissBanner={() => setBannerMessage(null)}
                  onSelectTable={(id, additive) => {
                    ensureTableOptimalWidth(id);
                    if (!id) {
                      setSelectedTableIds([]);
                      setSelectedColumnId(null);
                      setSelectedRelationshipId(null);
                      return;
                    }
                    setSelectedRelationshipId(null);
                    if (additive) {
                      setSelectedTableIds((prev) =>
                        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
                      );
                    } else {
                      setSelectedTableIds([id]);
                    }
                    const t = activeProject.tables.find((x) => x.id === id);
                    if (t && !t.columns.some((c) => c.id === selectedColumnId)) {
                      setSelectedColumnId(t.columns[0]?.id ?? null);
                    }
                  }}
                  onSelectColumn={(tId, cId) => {
                    ensureTableOptimalWidth(tId);
                    setSelectedTableId(tId);
                    setSelectedColumnId(cId);
                    setSelectedRelationshipId(null);
                  }}
                  onSelectRelationship={(rId) => {
                    setSelectedRelationshipId(rId);
                    if (rId) {
                      setSelectedTableId(null);
                      setSelectedColumnId(null);
                    }
                  }}
                  onUpdateTablePosition={handleUpdateTablePosition}
                  onResizeTable={(tId, width, height) => {
                    manuallyResizedTableIdsRef.current.add(tId);
                    handleUpdateTable(tId, { width, height });
                  }}
                  onAddColumn={handleAddColumn}
                  onAddRow={handleAddRow}
                  onDeleteRow={handleDeleteRow}
                  onUpdateCell={handleUpdateCell}
                  onRenameTable={(tId, name) => handleUpdateTable(tId, { name })}
                  onRenameColumn={(tId, cId, name) =>
                    handleUpdateColumn(tId, cId, { name })
                  }
                  onTableContextMenu={(e, tableId) => {
                    ensureTableOptimalWidth(tableId);
                    setSelectedTableId(tableId);
                    setContextMenu({ kind: 'table', x: e.clientX, y: e.clientY, tableId });
                  }}
                  onColumnContextMenu={(e, tableId, columnId, rowId) => {
                    ensureTableOptimalWidth(tableId);
                    setSelectedTableId(tableId);
                    setSelectedColumnId(columnId);
                    setContextMenu({
                      kind: 'column',
                      x: e.clientX,
                      y: e.clientY,
                      tableId,
                      columnId,
                      rowId,
                    });
                  }}
                  onColumnLinkClick={handleColumnLinkClick}
                  onOpenAddImage={(tableId, columnId, rowId) => {
                    setSelectedTableId(tableId);
                    setSelectedColumnId(columnId);
                    setAddImageModalTarget({ tableId, columnId, rowId });
                  }}
                  onExportTable={handleExportSingleTable}
                  onFixBannerError={handleQuickFixProcessError}
                  onOpenAiAgent={() => setAiAgentModalOpen(true)}
                  onConnectColumns={(sT, sC, tT, tC) =>
                    handleCreateRelationship(sT, sC, tT, tC, 'one-to-many', 'RESTRICT', true)
                  }
                  onDropComponent={(compType, position, templateId) => {
                    if (compType === 'create_table') {
                      handleCreateTableAt(position);
                    } else if (compType === 'template' && templateId) {
                      import('./engine/schemaPresets').then(({ TABLE_TEMPLATES }) => {
                        const tpl = TABLE_TEMPLATES.find((t) => t.id === templateId);
                        if (tpl) handleApplyTemplate(tpl, position);
                      });
                    }
                  }}
                  onCancelConnectMode={() => setConnectingFrom(null)}
                  onNodeDragStopResolve={handleNodeDragStopResolve}
                  onDeleteSelectedTables={handleDeleteSelectedTables}
                  menuBarOpen={menuBarOpen}
                  onShowMenuBar={() => setMenuBarOpen(true)}
                  leftSidebarOpen={leftSidebarOpen}
                  onShowLeftSidebar={() => setLeftSidebarOpen(true)}
                  rightSidebarOpen={rightSidebarOpen}
                  onShowRightSidebar={() => setRightSidebarOpen(true)}
                  hideDesktopControls={useMobileUi}
                />
              </ReactFlowProvider>
  );

  const dataFlowNode = (
          <DataFlowCanvas
            project={activeProject}
            theme={theme}
            onOpenTableInDesigner={(tId) => {
              setSelectedTableId(tId);
              setActiveModule('ALL');
              setActiveView('designer');
            }}
          />
  );

  const livePreviewNode = (
          <LivePreviewSplitView
            project={activeProject}
            analyzedFiles={analyzedFiles}
            flashingRowIds={flashingRowIdsSet}
            onSelectTable={(tId) => setSelectedTableId(tId)}
            onInsertLiveRow={handleInsertLiveRowFromPreview}
            onSyncLiveRow={handleSyncLiveRowFromPreview}
            onAddNamedTable={handleCreateNamedTableInPreview}
            onUpdateTable={handleUpdateTable}
            onDeleteTable={handleDeleteTable}
            onAddNamedColumn={handleAddNamedColumn}
            onUpdateColumn={handleUpdateColumn}
            onDeleteColumn={handleDeleteColumn}
            onAddRow={handleAddRow}
            onUpdateCell={handleUpdateCell}
            onDeleteRow={handleDeleteRow}
            onAddPreviewWire={handleAddPreviewWire}
            onDeletePreviewWire={handleDeletePreviewWire}
            onImportFiles={(files) => {
              void handleImportFolder(files);
            }}
            onImportSingleFile={(file) => {
              handleImportFile(file);
            }}
            onDeleteImportedFile={handleDeleteImportedFile}
            onClearImportedFiles={handleClearImportedFiles}
            onFixAndSecure={handleFixAndSecure}
            onExportProjectZip={handleExportProjectZip}
            onAnchorsRegistryChange={setPreviewAnchorsRegistry}
            externalLiveTestRequest={externalLiveTestRequest}
            externalConnectWireRequest={externalConnectWireRequest}
            onOpenLiveLinkModal={() => {
              setLiveLinkModalInitialMode('page-link');
              setLiveLinkModalOpen(true);
            }}
          />
  );

  const codeConverterNode = (
          <CodeConverterPanel
            project={activeProject}
            selectedTableId={selectedTableId}
            tailoredQueries={tailoredQueries}
            onChangeDialect={(dialect) => commitProjectChange((p) => ({ ...p, dialect }))}
            mobileMode={useMobileUi}
          />
  );

  const mobileShellContent = (
    <MobileStudioShell
      projects={projects}
      activeProject={activeProject}
      selectedTableId={selectedTableId}
      theme={theme}
      saveFeedback={saveFeedback}
      schemaHealth={schemaHealth}
      validationIssues={validationIssues}
      isInstalled={pwaInstall.isInstalled}
      canPromptInstall={pwaInstall.canPromptInstall}
      liveVoiceActive={liveVoiceActive}
      isPreviewFrame={isMobilePreviewFrame}
      activeView={activeView}
      canvasZoomPercent={canvasZoomPercent}
      canvasSlot={workspaceCanvasNode}
      dataflowSlot={dataFlowNode}
      codeSlot={codeConverterNode}
      previewSlot={livePreviewNode}
      onSyncActiveView={(v) => setActiveView(v)}
      onSelectProject={(projectId) => {
        setActiveProjectId(projectId);
        const found = projects.find((p) => p.id === projectId);
        setSelectedTableIds(found?.tables[0]?.id ? [found.tables[0].id] : []);
        setSelectedColumnId(found?.tables[0]?.columns[0]?.id ?? null);
        setSelectedRelationshipId(null);
      }}
      onCreateNewProject={handleOpenNewTab}
      onChangeDialect={(dialect) => commitProjectChange((p) => ({ ...p, dialect }))}
      onSelectTable={(tId) => setSelectedTableId(tId)}
      onAddTable={() => handleCreateTableAt()}
      onUpdateTable={(tId, patch) => {
        if (patch.width !== undefined || patch.height !== undefined) {
          manuallyResizedTableIdsRef.current.add(tId);
        }
        handleUpdateTable(tId, patch);
      }}
      onDeleteTable={handleDeleteTable}
      onAddColumn={handleAddColumn}
      onUpdateColumn={handleUpdateColumn}
      onDeleteColumn={handleDeleteColumn}
      onAddRow={handleAddRow}
      onUpdateCell={handleUpdateCell}
      onDeleteRow={handleDeleteRow}
      onDeleteRelationship={(relId) => {
        commitProjectChange((p) => ({
          ...p,
          relationships: p.relationships.filter((r) => r.id !== relId),
        }));
        setSelectedRelationshipId(null);
      }}
      onOpenForeignKeyModal={(tId, cId) => setFkModalTarget({ tableId: tId, columnId: cId })}
      onZoomCommand={(type) => dispatchZoomCommand(type)}
      onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
      onSave={() => { void handleSaveManual(); }}
      onDownloadSql={handleDownloadFullSql}
      onExportPdf={() => { void handleExportDiagramPdf(); }}
      onExportZip={() => { void handleExportProjectZip(); }}
      onExportTable={handleExportSingleTable}
      onImportFileClick={() => fileInputRef.current?.click()}
      onOpenInstallModal={() => setInstallModalOpen(true)}
      onOpenQrDownload={() => setQrModalOpen(true)}
      onOpenAiSchema={() => setAiModalOpen(true)}
      onOpenAiErrorFixer={() => setAiAgentModalOpen(true)}
      onOpenProjectBrain={() => {
        setProjectIntelTab('brain');
        setProjectIntelOpen(true);
      }}
      onOpenPentester={() => setHackerModalOpen(true)}
      onOpenTimeMachine={() => setTimeMachineOpen(true)}
      onOpenPerfLab={() => setPerfModalOpen(true)}
      onOpenMcpCenter={() => setMcpModalOpen(true)}
      onOpenIndexDrawer={() => setShowIndexDrawer(true)}
      onOpenAiSettings={() => {
        setAiSettingsInitialTab('ai');
        setAiSettingsModalOpen(true);
      }}
      onOpenProfile={() => setUserProfileModalOpen(true)}
      onOpenTextChat={() => setQuickTextChatOpen(true)}
      onToggleVoice={() => {
        if (liveVoiceActive) {
          setLiveVoiceActive(false);
          setLiveVoicePopupOpen(false);
        } else {
          setLiveVoiceActive(true);
          setLiveVoicePopupOpen(true);
        }
      }}
      onSwitchToDesktop={() => setUiModeOverride('desktop')}
      onOpenValidation={handleOpenValidationPanel}
    />
  );

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-50 dark:bg-[#070912] text-slate-900 dark:text-slate-100">
      {useMobileUi ? (
        isMobilePreviewFrame ? (
          <div
            data-testid="mobile-preview-stage"
            className="app-h-screen w-screen flex flex-col items-center justify-center bg-slate-200 dark:bg-[#04060d] p-4 gap-3 overflow-hidden"
          >
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/95 dark:bg-[#0E1220]/95 border border-slate-300 dark:border-white/10 shadow-lg text-xs">
              <Smartphone className="w-3.5 h-3.5 text-violet-500" />
              <span className="font-semibold">Mobile App Preview</span>
              <span className="text-slate-400">· 390×844</span>
              <button
                type="button"
                onClick={() => setInstallModalOpen(true)}
                className="ml-1 px-2.5 py-1 rounded-full bg-violet-600 text-white font-semibold hover:bg-violet-500 transition-colors"
              >
                Install on Phone
              </button>
              <button
                type="button"
                onClick={() => setUiModeOverride('desktop')}
                className="px-2.5 py-1 rounded-full border border-slate-300 dark:border-white/15 font-medium hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
              >
                Exit Preview
              </button>
            </div>
            <div className="relative w-[390px] max-w-full flex-1 max-h-[844px] rounded-[42px] border-[10px] border-slate-900 dark:border-[#1a2035] bg-black shadow-2xl overflow-hidden">
              {mobileShellContent}
            </div>
          </div>
        ) : (
          mobileShellContent
        )
      ) : (
        <>
      {/* Pinned Top-Right User Profile & Movable Voice Communication Control */}
      <div
        data-testid="pinned-topright-controls"
        className="fixed top-1.5 right-3 z-[60] flex items-center gap-2"
        onKeyDown={(e) => {
          if (e.key === 'Escape' && e.currentTarget.contains(document.activeElement)) {
            (document.activeElement as HTMLElement | null)?.blur();
            setProfileDropdownOpen(false);
          }
        }}
      >
        {liveVoiceActive && !liveVoicePopupOpen && (
          <button
            type="button"
            data-testid="topbar-mic-popup-btn"
            aria-label="Open Voice AI popup"
            title="Show Voice AI transcript popup (keeps voice running)"
            onClick={() => setLiveVoicePopupOpen(true)}
            className="h-8 w-8 flex items-center justify-center rounded-full border border-emerald-500/60 bg-white/95 dark:bg-[#111528]/95 text-emerald-600 dark:text-emerald-300 shadow-lg hover:bg-emerald-500/20 transition-colors shrink-0"
          >
            <Radio className="w-3.5 h-3.5 animate-pulse" />
          </button>
        )}

        {/* Movable Voice Mic Control */}
        <div
          style={
            voiceMicPos
              ? { position: 'fixed', left: voiceMicPos.x, top: voiceMicPos.y, zIndex: 65 }
              : undefined
          }
          className="relative group/voice"
        >
          <button
            type="button"
            data-testid="topbar-mic-live-btn"
            aria-pressed={liveVoiceActive}
            aria-describedby="voice-quick-commands-tooltip"
            aria-label={liveVoiceActive ? 'Turn off Gemini Live Voice Assistant' : 'Turn on Gemini Live Voice Assistant'}
            title={
              liveVoiceActive
                ? 'Voice AI active — click to turn OFF · Drag to move · Right-click for theme & language'
                : 'Turn ON Live Voice Assistant · Drag to move · Right-click for theme & language'
            }
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              const rect = e.currentTarget.getBoundingClientRect();
              voiceDragRef.current = {
                startX: e.clientX,
                startY: e.clientY,
                origX: voiceMicPos ? voiceMicPos.x : rect.left,
                origY: voiceMicPos ? voiceMicPos.y : rect.top,
                moved: false,
              };
              const onMove = (ev: PointerEvent) => {
                if (!voiceDragRef.current) return;
                const dx = ev.clientX - voiceDragRef.current.startX;
                const dy = ev.clientY - voiceDragRef.current.startY;
                if (!voiceDragRef.current.moved && Math.hypot(dx, dy) > 5) {
                  voiceDragRef.current.moved = true;
                }
                if (voiceDragRef.current.moved) {
                  const nx = Math.max(8, Math.min(window.innerWidth - 48, voiceDragRef.current.origX + dx));
                  const ny = Math.max(8, Math.min(window.innerHeight - 48, voiceDragRef.current.origY + dy));
                  setVoiceMicPos({ x: nx, y: ny });
                }
              };
              const onUp = () => {
                if (voiceDragRef.current?.moved) {
                  voiceDraggedRecentlyRef.current = true;
                  setTimeout(() => {
                    voiceDraggedRecentlyRef.current = false;
                  }, 120);
                }
                voiceDragRef.current = null;
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
              };
              window.addEventListener('pointermove', onMove);
              window.addEventListener('pointerup', onUp);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              const menuW = 240;
              const menuH = 290;
              setVoiceContextMenu({
                x: Math.max(8, Math.min(window.innerWidth - menuW - 8, e.clientX)),
                y: Math.max(8, Math.min(window.innerHeight - menuH - 8, e.clientY)),
              });
            }}
            onClick={() => {
              if (voiceDraggedRecentlyRef.current) return;
              if (liveVoiceActive) {
                setLiveVoiceActive(false);
                setLiveVoicePopupOpen(false);
              } else {
                setLiveVoiceActive(true);
                setLiveVoicePopupOpen(true);
              }
            }}
            className={`relative w-9 h-9 rounded-full border flex items-center justify-center transition-all shrink-0 cursor-grab active:cursor-grabbing ${
              liveVoiceActive
                ? liveVoiceStatus === 'error'
                  ? 'border-rose-400 bg-rose-600 text-white shadow-[0_0_20px_rgba(244,63,94,0.6)] hover:bg-rose-500'
                  : liveVoiceStatus === 'connecting'
                    ? 'border-amber-400 bg-amber-600 text-white shadow-[0_0_20px_rgba(245,158,11,0.6)] hover:bg-amber-500'
                    : 'border-emerald-400 bg-emerald-600 text-white shadow-[0_0_22px_rgba(16,185,129,0.65)] hover:bg-rose-600 hover:border-rose-400'
                : voiceMicTheme === 'emerald'
                  ? 'border-emerald-400/70 bg-gradient-to-br from-emerald-500 via-teal-500 to-cyan-600 text-white shadow-[0_0_20px_rgba(16,185,129,0.5)] hover:scale-105'
                  : voiceMicTheme === 'cyan'
                    ? 'border-cyan-400/70 bg-gradient-to-br from-cyan-500 via-sky-500 to-blue-600 text-white shadow-[0_0_20px_rgba(6,182,212,0.5)] hover:scale-105'
                    : voiceMicTheme === 'rose'
                      ? 'border-rose-400/70 bg-gradient-to-br from-rose-500 via-pink-500 to-fuchsia-600 text-white shadow-[0_0_20px_rgba(244,63,94,0.5)] hover:scale-105'
                      : voiceMicTheme === 'amber'
                        ? 'border-amber-400/70 bg-gradient-to-br from-amber-500 via-orange-500 to-rose-500 text-white shadow-[0_0_20px_rgba(245,158,11,0.5)] hover:scale-105'
                        : 'border-violet-400/70 bg-gradient-to-br from-[#7C3AED] via-[#8B5CF6] to-[#C026D3] text-white shadow-[0_0_20px_rgba(124,58,237,0.55)] hover:scale-105 hover:brightness-110'
            }`}
          >
            {(liveVoiceActive || aiAgentRunning) && (
              <span
                aria-hidden="true"
                data-testid="voice-mic-orbit-ring"
                className="pointer-events-none absolute -inset-1.5 jarvis-mic-orbit"
              >
                <span className="absolute top-0 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-cyan-300 jarvis-orbit-dot" />
                <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-fuchsia-300 jarvis-orbit-dot" />
                <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-emerald-300 jarvis-orbit-dot" />
              </span>
            )}
            {liveVoiceActive && (
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute -inset-1 rounded-full blur-[6px] jarvis-voice-halo ${
                  liveVoiceStatus === 'error'
                    ? 'bg-rose-500/65'
                    : liveVoiceStatus === 'connecting'
                      ? 'bg-amber-400/65'
                      : 'bg-gradient-to-r from-emerald-400/75 via-cyan-400/70 to-emerald-400/75'
                }`}
              />
            )}
            <Mic className="w-4 h-4 relative z-10" />
            {liveVoiceActive && (
              <span
                data-testid="voice-waveform-indicator"
                aria-hidden="true"
                className="absolute -bottom-1 left-1/2 -translate-x-1/2 z-20 inline-flex items-end gap-[1.5px] h-2.5 px-1 rounded-full bg-slate-950/90 border border-emerald-400/60"
              >
                <span className="w-[1.5px] h-1 rounded-full bg-white jarvis-voice-wave-bar jarvis-wave-1" />
                <span className="w-[1.5px] h-2 rounded-full bg-emerald-200 jarvis-voice-wave-bar jarvis-wave-2" />
                <span className="w-[1.5px] h-1.5 rounded-full bg-white jarvis-voice-wave-bar jarvis-wave-3" />
                <span className="w-[1.5px] h-2 rounded-full bg-cyan-200 jarvis-voice-wave-bar jarvis-wave-4" />
              </span>
            )}
          </button>

          {/* Floating Quick-Commands Tooltip */}
          <div
            id="voice-quick-commands-tooltip"
            data-testid="voice-quick-commands-tooltip"
            role="tooltip"
            aria-label="Quick voice command suggestions"
            className="fixed left-2 right-2 top-[54px] sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-72 z-[70] rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-xl p-2.5 opacity-0 pointer-events-none -translate-y-1 group-hover/voice:opacity-100 group-hover/voice:pointer-events-auto group-hover/voice:translate-y-0 group-has-[:focus-visible]/voice:opacity-100 group-has-[:focus-visible]/voice:pointer-events-auto group-has-[:focus-visible]/voice:translate-y-0 transition-all duration-150 before:content-[''] before:absolute before:-top-3 before:inset-x-0 before:h-3"
          >
            <span
              aria-hidden="true"
              className="hidden sm:block absolute -top-1.5 right-3.5 w-3 h-3 rotate-45 bg-white dark:bg-slate-900 border-l border-t border-slate-200 dark:border-slate-700"
            />
            <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-slate-200/80 dark:border-slate-800">
              <span className="text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                Quick Voice Commands
              </span>
              <span className="text-[10px] text-slate-500 dark:text-slate-400">
                {VOICE_LANGUAGES.find((l) => l.code === voiceLanguage)?.label ?? 'Tamil · English'}
              </span>
            </div>
            <div className="space-y-1">
              {VOICE_QUICK_COMMANDS.map((cmd) => (
                <button
                  key={cmd.id}
                  type="button"
                  data-testid={`voice-quick-cmd-${cmd.id}`}
                  onClick={() => handleRunQuickVoicePhrase(cmd.id)}
                  className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-sky-500/10 focus-visible:bg-sky-500/10 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400 transition-colors group/cmd"
                >
                  <div className="text-[11px] font-mono font-medium text-sky-700 dark:text-sky-300 group-hover/cmd:text-sky-600 dark:group-hover/cmd:text-sky-200 truncate">
                    &ldquo;{cmd.phrase}&rdquo;
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {cmd.hint}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Pinned Settings Button (Account Login, Ollama, Gemini & Offline Voice) */}
        <button
          type="button"
          data-testid="topbar-settings-btn"
          aria-label="Open Studio Settings"
          title="Settings (Account Login, Ollama Brain, Gemini & Offline Local Voice)"
          onClick={() => {
            setAiSettingsInitialTab('ai');
            setAiSettingsModalOpen(true);
          }}
          className="relative w-9 h-9 rounded-full border border-slate-300 dark:border-[#2E355C] bg-white dark:bg-[#14182D] text-slate-700 dark:text-slate-200 hover:border-cyan-400 hover:text-cyan-400 flex items-center justify-center transition-all shrink-0"
        >
          <Settings className="w-4 h-4" />
        </button>

        {/* User Profile Avatar & Dropdown right next to Settings & Voice Mic */}
        <div ref={profileDropdownRef} className="relative">
          <button
            type="button"
            data-testid="user-profile-avatar-btn"
            aria-expanded={profileDropdownOpen}
            aria-label="Open User Profile Menu"
            title={`${userProfile.name} (${userProfile.role})`}
            onClick={() => setProfileDropdownOpen((v) => !v)}
            className="relative w-9 h-9 rounded-full border border-slate-300 dark:border-[#2E355C] bg-white dark:bg-[#14182D] text-slate-700 dark:text-slate-200 hover:border-violet-400 flex items-center justify-center overflow-hidden transition-all shrink-0"
          >
            <SafeImage
              src={sanitizeAvatarUrl(userProfile.avatarUrl)}
              alt={userProfile.name}
              className="w-full h-full object-cover"
              fallback={<UserIcon className="w-4 h-4" />}
            />
          </button>

          {profileDropdownOpen && (
            <div
              data-testid="user-profile-dropdown"
              className="absolute right-0 top-full mt-2 w-72 z-[75] rounded-2xl border border-slate-200 dark:border-[#2A3055] bg-white dark:bg-[#0F1222] shadow-2xl p-4 space-y-3"
            >
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-full border border-violet-500/40 bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white flex items-center justify-center overflow-hidden shrink-0">
                  <SafeImage
                    src={sanitizeAvatarUrl(userProfile.avatarUrl)}
                    alt={userProfile.name}
                    className="w-full h-full object-cover"
                    fallback={<UserIcon className="w-5 h-5" />}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {userProfile.name || 'Workspace Architect'}
                  </div>
                  <div className="text-[11px] font-medium text-violet-600 dark:text-violet-300 truncate">
                    {userProfile.role || 'Principal Database & AI Architect'}
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    Local Architect Session
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-[#090B15] border border-slate-200 dark:border-[#1E223D] rounded-xl p-2.5 leading-relaxed">
                {userProfile.bio}
              </p>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  data-testid="open-settings-login-btn"
                  onClick={() => {
                    setProfileDropdownOpen(false);
                    setAiSettingsInitialTab('account');
                    setAiSettingsModalOpen(true);
                  }}
                  className="flex-1 py-2 px-3 rounded-xl border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 text-xs font-semibold transition-all"
                >
                  Login / Account
                </button>
                <button
                  type="button"
                  data-testid="open-edit-profile-btn"
                  onClick={() => {
                    setProfileDropdownOpen(false);
                    setUserProfileModalOpen(true);
                  }}
                  className="flex-1 py-2 px-3 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:brightness-110 text-white text-xs font-semibold transition-all"
                >
                  Edit Profile
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right-Click Voice Mic Context Menu (Theme, Language, AI Engine & Reset Position) */}
      {voiceContextMenu && (
        <div
          data-testid="voice-mic-context-menu"
          role="menu"
          style={{ left: voiceContextMenu.x, top: voiceContextMenu.y }}
          className="fixed z-[85] w-60 rounded-2xl border border-slate-200 dark:border-[#2A3055] bg-white/95 dark:bg-[#0F1222]/95 backdrop-blur-xl shadow-2xl p-3 space-y-3"
        >
          <div className="flex items-center justify-between pb-1.5 border-b border-slate-200 dark:border-[#1E223D]">
            <span className="text-[11px] font-bold text-slate-900 dark:text-white">
              Voice Mic Studio Menu
            </span>
            <button
              type="button"
              onClick={() => setVoiceContextMenu(null)}
              className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Mic Accent Theme
            </div>
            <div className="flex items-center gap-2">
              {(
                [
                  { id: 'violet', bg: 'bg-violet-600' },
                  { id: 'emerald', bg: 'bg-emerald-500' },
                  { id: 'cyan', bg: 'bg-cyan-500' },
                  { id: 'rose', bg: 'bg-rose-500' },
                  { id: 'amber', bg: 'bg-amber-500' },
                ] as const
              ).map((swatch) => (
                <button
                  key={swatch.id}
                  type="button"
                  data-testid={`voice-theme-swatch-${swatch.id}`}
                  aria-label={`Set mic theme to ${swatch.id}`}
                  onClick={() => setVoiceMicTheme(swatch.id)}
                  className={`w-6 h-6 rounded-full ${swatch.bg} transition-transform ${
                    voiceMicTheme === swatch.id
                      ? 'scale-110 ring-2 ring-white dark:ring-slate-200 shadow-md'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="voice-context-lang-select"
              className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
            >
              Voice Language
            </label>
            <select
              id="voice-context-lang-select"
              data-testid="voice-mic-lang-select"
              value={voiceLanguage}
              onChange={(e) => {
                const nextLang = e.target.value as VoiceLanguageCode;
                setVoiceLanguage(nextLang);
                const info = VOICE_LANGUAGES.find((l) => l.code === nextLang);
                showBanner('info', `Voice AI language switched to ${info?.label || nextLang}.`);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-[#2A3055] bg-slate-50 dark:bg-[#090B15] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-violet-500"
            >
              {VOICE_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label} ({lang.nativeLabel})
                </option>
              ))}
            </select>
          </div>

          <div className="pt-1 border-t border-slate-200 dark:border-[#1E223D] space-y-1">
            <button
              type="button"
              data-testid="voice-ctx-keyboard-chat-btn"
              onClick={() => {
                setVoiceContextMenu(null);
                setQuickTextChatOpen(true);
              }}
              className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-semibold text-cyan-700 dark:text-cyan-300 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 flex items-center gap-2"
            >
              <Keyboard className="w-3.5 h-3.5 text-cyan-500" />
              Keyboard · Text Chat Popup
            </button>
            <button
              type="button"
              data-testid="voice-ctx-ai-settings-btn"
              onClick={() => {
                setVoiceContextMenu(null);
                setAiSettingsInitialTab('ai');
                setAiSettingsModalOpen(true);
              }}
              className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-violet-500/15 flex items-center gap-2"
            >
              <Cpu className="w-3.5 h-3.5 text-violet-400" />
              AI Engine &amp; Offline Voice
            </button>
            {voiceMicPos && (
              <button
                type="button"
                data-testid="voice-ctx-reset-pos-btn"
                onClick={() => {
                  setVoiceMicPos(null);
                  setVoiceContextMenu(null);
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-sky-500/15 flex items-center gap-2"
              >
                <RotateCcw className="w-3.5 h-3.5 text-sky-400" />
                Reset Mic Position
              </button>
            )}
          </div>
        </div>
      )}

      {menuBarOpen && (
        <>
          {/* Minimal Icon-First Studio Header (reserved right padding matches pinned Mic/Settings/Profile controls) */}
          <header
            data-testid="topbar-header"
            className={`min-h-12 sm:h-12 py-1 sm:py-0 pl-2.5 sm:pl-4 ${
              voiceMicPos
                ? liveVoiceActive && !liveVoicePopupOpen
                  ? 'pr-[148px]'
                  : 'pr-[108px]'
                : liveVoiceActive && !liveVoicePopupOpen
                  ? 'pr-[192px]'
                  : 'pr-[152px]'
            } border-b border-slate-200 dark:border-[#1E223D] bg-white/95 dark:bg-[#0B0D18]/95 backdrop-blur-md flex flex-wrap sm:flex-nowrap items-center justify-between gap-1.5 sm:gap-2 shrink-0 z-30 overflow-hidden`}
          >
            <div className="flex items-center gap-2 shrink-0 min-w-0">
              {activeView === 'designer' && (
                <button
                  type="button"
                  onClick={() => setLeftSidebarOpen((v) => !v)}
                  aria-label="Toggle components sidebar"
                  title="Toggle left Canva studio sidebar"
                  className="hidden lg:inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-300 dark:border-[#252B48] bg-white dark:bg-[#111528] text-slate-600 dark:text-slate-300 hover:border-violet-500 hover:text-violet-400 transition-colors shrink-0"
                >
                  {leftSidebarOpen ? (
                    <PanelLeftClose className="w-3.5 h-3.5" />
                  ) : (
                    <PanelLeft className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
              <a
                href="#top"
                onClick={(e) => {
                  e.preventDefault();
                  setActiveView('designer');
                }}
                className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 group"
              >
                <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#7C3AED] via-[#8B5CF6] to-[#C026D3] shadow-[0_0_16px_rgba(124,58,237,0.45)] inline-flex items-center justify-center text-white shrink-0">
                  <Sparkles className="w-3.5 h-3.5" />
                </span>
                <span className="text-sm sm:text-base font-bold tracking-tight text-slate-900 dark:text-white group-hover:text-violet-400 transition-colors">
                  SchemaPulse
                </span>
              </a>
              <span className="hidden xl:inline text-slate-300 dark:text-slate-600">/</span>
              <span className="hidden xl:inline text-xs font-medium text-slate-600 dark:text-slate-400 truncate max-w-[140px]">
                {activeProject.name}
              </span>
            </div>

            {/* Center: Compact Search + Centered Icon Capsule */}
            <div className="order-last basis-full sm:order-none sm:basis-auto flex items-center gap-1.5 sm:gap-2 min-w-0 shrink">
              {activeView === 'designer' && (
                <div className="relative flex items-center flex-1 sm:flex-none min-w-0">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="top-toolbar-search-input"
                    name="schemaSearch"
                    type="text"
                    data-testid="top-toolbar-search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search..."
                    aria-label="Search tables and columns"
                    className="h-7 pl-7 pr-8 text-xs rounded-lg border border-slate-300 dark:border-[#252B48] bg-slate-50 dark:bg-[#111528] text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-violet-500 w-full sm:w-28 lg:w-40 xl:w-48"
                  />
                  {searchQuery.trim() && (
                    <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                      <span
                        data-testid="top-search-match-count"
                        className="font-mono text-[10px] tabular-nums text-violet-500 dark:text-violet-300"
                      >
                        {searchMatchCount}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Clear table search"
                        className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Centered Icon-Only View & Intelligence Capsule */}
              <nav
                aria-label="Primary Studio Views"
                data-testid="primary-nav-box"
                className="hidden md:flex items-center gap-1 px-1.5 py-0.5 rounded-xl border border-slate-200 dark:border-[#242A4A] bg-slate-100/90 dark:bg-[#101324]"
              >
                <button
                  type="button"
                  data-testid="nav-designer-btn"
                  onClick={() => setActiveView('designer')}
                  aria-label="Visual Designer"
                  title="Visual Schema Designer"
                  className={`w-7 h-7 rounded-lg flex items-center justify-center transition-all ${
                    activeView === 'designer'
                      ? 'bg-gradient-to-r from-[#7C3AED] to-[#8B5CF6] text-white shadow-[0_0_12px_rgba(124,58,237,0.45)]'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/60 dark:hover:bg-[#171C36]'
                  }`}
                >
                  <Database className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  data-testid="nav-dataflow-btn"
                  onClick={() => setActiveView('dataflow')}
                  aria-label="Data Flow"
                  title="Interactive Data Flow View"
                  className={`w-7 h-7 rounded-lg flex items-center justify-center transition-all ${
                    activeView === 'dataflow'
                      ? 'bg-gradient-to-r from-[#7C3AED] to-[#8B5CF6] text-white shadow-[0_0_12px_rgba(124,58,237,0.45)]'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/60 dark:hover:bg-[#171C36]'
                  }`}
                >
                  <GitBranch className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  data-testid="nav-converter-btn"
                  onClick={() => setActiveView('converter')}
                  aria-label="Code and SQL Converter"
                  title="Code & SQL Converter"
                  className={`w-7 h-7 rounded-lg flex items-center justify-center transition-all ${
                    activeView === 'converter'
                      ? 'bg-gradient-to-r from-[#7C3AED] to-[#8B5CF6] text-white shadow-[0_0_12px_rgba(124,58,237,0.45)]'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/60 dark:hover:bg-[#171C36]'
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  data-testid="nav-livepreview-btn"
                  onClick={() => setActiveView('livepreview')}
                  aria-label="Live Split Preview"
                  title="Live Split Preview (Database ↔ App UI)"
                  className={`w-7 h-7 rounded-lg flex items-center justify-center transition-all ${
                    activeView === 'livepreview'
                      ? 'bg-gradient-to-r from-cyan-500 to-violet-600 text-white shadow-[0_0_12px_rgba(6,182,212,0.45)]'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-cyan-300 hover:bg-white/60 dark:hover:bg-[#171C36]'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                </button>
                <span className="w-px h-4 bg-slate-300 dark:bg-[#252B48] mx-0.5" aria-hidden="true" />
                <button
                  type="button"
                  data-testid="tools-project-brain-btn"
                  onClick={() => {
                    setProjectIntelTab('brain');
                    setProjectIntelOpen(true);
                  }}
                  aria-label="AI Project Brain"
                  title="AI Project Brain, Impact Analysis & Security Auditor"
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-sky-600 dark:text-sky-400 hover:bg-sky-500/15 transition-colors"
                >
                  <Brain className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  data-testid="tools-time-machine-btn"
                  onClick={() => setTimeMachineOpen(true)}
                  aria-label="Schema Time Machine"
                  title="Database Time Machine & Schema Diff"
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-violet-600 dark:text-violet-400 hover:bg-violet-500/15 transition-colors"
                >
                  <History className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  data-testid="tools-perf-lab-btn"
                  onClick={() => setPerfModalOpen(true)}
                  aria-label="Performance Lab"
                  title="Performance Lab & Auto Docs"
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/15 transition-colors"
                >
                  <Gauge className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  data-testid="tools-mcp-center-btn"
                  onClick={() => setMcpModalOpen(true)}
                  aria-label="MCP AI Control Center"
                  title="MCP AI Control Center"
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-amber-600 dark:text-amber-400 hover:bg-amber-500/15 transition-colors"
                >
                  <Bot className="w-3.5 h-3.5" />
                </button>
              </nav>
            </div>

            {/* Right: Minimal Icon-First Actions (scrollable inside reserved header bounds so icons never collide with pinned Mic/Settings/Profile) */}
            <div
              data-testid="topbar-right-actions"
              className="flex items-center gap-1 sm:gap-1.5 min-w-0 shrink overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              <button
                type="button"
                data-testid="validation-health-badge"
                onClick={handleOpenValidationPanel}
                title={`Schema Health: ${schemaHealth.score}% (${schemaHealth.warningCount} warn, ${schemaHealth.errorCount} err)`}
                aria-label={`Schema validation health ${schemaHealth.score} percent, ${schemaHealth.warningCount} warnings, ${schemaHealth.errorCount} errors`}
                className={`h-7 px-2 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                  schemaHealth.status === 'critical'
                    ? 'border-rose-500/50 bg-rose-500/10 text-rose-600 dark:text-rose-300 hover:bg-rose-500/20'
                    : schemaHealth.status === 'warning'
                      ? 'border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20'
                      : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                }`}
              >
                {schemaHealth.status === 'healthy' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                ) : schemaHealth.status === 'warning' ? (
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="font-mono tabular-nums font-semibold">
                  {schemaHealth.score}%
                </span>
              </button>

              {validationIssues.some((i) => i.severity === 'error') && (
                <button
                  type="button"
                  data-testid="topbar-fix-error-btn"
                  onClick={handleQuickFixProcessError}
                  title="Auto-fix active process & schema errors"
                  className="h-7 px-2 rounded-lg border border-emerald-500/60 bg-emerald-600/90 hover:bg-emerald-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 shadow-sm"
                >
                  <Wrench className="w-3 h-3" />
                  <span className="hidden sm:inline">Fix Error</span>
                </button>
              )}

              <button
                type="button"
                data-testid="topbar-ai-agent-btn"
                onClick={() => setAiAgentModalOpen(true)}
                aria-label="Open AI Error Fixer Agent"
                title="AI Agent: Step-by-step error, bug & security auto-fixer"
                className={`h-7 w-7 flex items-center justify-center rounded-lg border transition-colors shrink-0 ${
                  aiAgentRunning
                    ? 'border-fuchsia-400 bg-fuchsia-600 text-white animate-pulse'
                    : 'border-fuchsia-500/50 bg-fuchsia-500/12 text-fuchsia-700 dark:text-fuchsia-300 hover:bg-fuchsia-500/20'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                data-testid="topbar-pentest-btn"
                onClick={() => setHackerModalOpen(true)}
                aria-label="Open AI Hacker Security Pentester"
                title="AI Hacker Red-Team Security Pentester"
                className="h-7 w-7 flex items-center justify-center rounded-lg border border-rose-500/50 bg-rose-500/12 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 transition-colors shrink-0"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                data-testid="topbar-qr-btn"
                onClick={() => setQrModalOpen(true)}
                aria-label="QR Code Mobile Download"
                title="QR Code Mobile Database Download"
                className="h-7 w-7 flex items-center justify-center rounded-lg border border-sky-500/50 bg-sky-500/12 text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 transition-colors shrink-0"
              >
                <QrCode className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                data-testid="topbar-mobile-app-btn"
                onClick={() => setInstallModalOpen(true)}
                aria-label="Mobile App UI and Install on Phone"
                title="Mobile App UI & Install on Phone (PWA)"
                className="h-7 w-7 flex items-center justify-center rounded-lg border border-violet-500/50 bg-violet-500/12 text-violet-700 dark:text-violet-300 hover:bg-violet-500/20 transition-colors shrink-0"
              >
                <Smartphone className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                data-testid="topbar-ai-settings-btn"
                onClick={() => setAiSettingsModalOpen(true)}
                aria-label="AI Engine Settings"
                title="AI Engine & Voice Model Settings"
                className="hidden xl:inline-flex h-7 w-7 items-center justify-center rounded-lg border border-indigo-500/50 bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/20 transition-colors shrink-0"
              >
                <Cpu className="w-3.5 h-3.5" />
              </button>

              {activeView === 'designer' && (
                <button
                  type="button"
                  data-testid="topbar-fk-filter-btn"
                  aria-pressed={fkConnectedOnly}
                  aria-label="Filter FK connected tables"
                  onClick={() => setFkConnectedOnly((v) => !v)}
                  title="Show only tables connected via foreign keys"
                  className={`hidden sm:inline-flex h-7 w-7 items-center justify-center rounded-lg border transition-colors shrink-0 ${
                    fkConnectedOnly
                      ? 'border-cyan-500 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                      : 'border-slate-300 dark:border-[#252B48] bg-white dark:bg-[#111528] text-slate-600 dark:text-slate-300 hover:border-cyan-400'
                  }`}
                >
                  <Filter className="w-3.5 h-3.5 text-cyan-500" />
                </button>
              )}

              {activeView === 'designer' && (
                <button
                  type="button"
                  data-testid="topbar-export-pdf-btn"
                  disabled={exportingPdf}
                  onClick={handleExportDiagramPdf}
                  title="Export active schema diagram as PDF document"
                  aria-label="Export diagram as PDF"
                  className="hidden sm:inline-flex h-7 w-7 items-center justify-center rounded-lg border border-violet-500/50 bg-violet-500/10 text-violet-700 dark:text-violet-300 hover:bg-violet-500/20 disabled:opacity-50 transition-colors shrink-0"
                >
                  <FileText className="w-3.5 h-3.5" />
                </button>
              )}

              <button
                type="button"
                data-testid="header-download-sql-btn"
                onClick={handleDownloadFullSql}
                aria-label={`Download ${activeProject.dialect.toUpperCase()} SQL schema script`}
                title={`Download full ${activeProject.dialect.toUpperCase()} SQL schema script`}
                className="h-7 w-7 flex items-center justify-center rounded-lg border border-emerald-500/50 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition-colors shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
              </button>

              {activeView === 'designer' && activeProject.tables.length > 0 && (
                <button
                  type="button"
                  data-testid="topbar-project-link-btn"
                  onClick={handleLinkTotalProject}
                  aria-label={activeProject.isTotalProjectLinked ? 'Project Linked to Live Database' : 'Link Project to Live Database'}
                  title="Link entire imported project to app database for live e-commerce & user updates"
                  className={`h-7 w-7 flex items-center justify-center rounded-lg border transition-colors shrink-0 ${
                    activeProject.isTotalProjectLinked
                      ? 'border-emerald-500 bg-emerald-600 text-white hover:bg-emerald-500'
                      : 'border-emerald-500/60 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                </button>
              )}

              <button
                type="button"
                onClick={handleSaveManual}
                aria-label={saveFeedback ? 'Project saved' : 'Save project'}
                title={saveFeedback ? 'Saved!' : 'Save project (Ctrl+S)'}
                className="h-7 w-7 flex items-center justify-center rounded-lg bg-gradient-to-r from-[#7C3AED] to-[#9333EA] text-white hover:brightness-110 shadow-[0_0_14px_rgba(124,58,237,0.35)] transition-all shrink-0"
              >
                {saveFeedback ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
              </button>
              {activeView === 'designer' && (
                <button
                  type="button"
                  onClick={() => setRightSidebarOpen((v) => !v)}
                  aria-label="Toggle properties sidebar"
                  title="Toggle right inspector sidebar"
                  className="hidden lg:inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-300 dark:border-[#252B48] bg-white dark:bg-[#111528] text-slate-600 dark:text-slate-300 hover:border-violet-500 hover:text-violet-400 transition-colors shrink-0"
                >
                  {rightSidebarOpen ? (
                    <PanelRightClose className="w-3.5 h-3.5" />
                  ) : (
                    <PanelRight className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setMenuBarOpen(false)}
                aria-label="Close menu bar"
                title="Collapse header bar for full canvas"
                className="h-7 w-7 flex items-center justify-center rounded-lg border border-slate-300 dark:border-[#252B48] bg-white dark:bg-[#111528] text-slate-600 dark:text-slate-300 hover:border-violet-500 hover:text-violet-400 transition-colors shrink-0"
              >
                <PanelTopClose className="w-3.5 h-3.5" />
              </button>
            </div>
          </header>

          {/* Compact Toolbox Dock (holds Workspace Sections + Logo Action Grid; keeps canvas open by default) */}
          <div
            data-testid="tools-toolbar"
            className="px-3 sm:px-4 py-1 border-b border-slate-200 dark:border-[#1E223D] bg-slate-100/75 dark:bg-[#090B15] flex flex-col gap-1.5 shrink-0 z-20"
          >
            {/* Slim Control Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                {activeView === 'designer' && (
                  <button
                    type="button"
                    onClick={() => setMobileLeftOpen((v) => !v)}
                    aria-label="Toggle mobile components panel"
                    className="lg:hidden h-[26px] w-[26px] flex items-center justify-center rounded-lg border border-slate-300 dark:border-[#252B48] bg-white dark:bg-[#111528] text-slate-600 dark:text-slate-300 shrink-0"
                  >
                    <PanelLeft className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  data-testid="tools-logo-toggle"
                  aria-expanded={toolsExpanded}
                  onClick={() => setToolsExpanded((v) => !v)}
                  title={toolsExpanded ? 'Hide toolbox & workspaces' : 'Open toolbox & workspace sections'}
                  className={`h-[26px] px-2.5 text-[11px] font-semibold rounded-lg border inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    toolsExpanded
                      ? 'border-violet-500/60 bg-violet-500/15 text-violet-700 dark:text-violet-200'
                      : 'border-slate-300 dark:border-[#252B48] bg-white dark:bg-[#111528] text-slate-700 dark:text-slate-200 hover:border-violet-400'
                  }`}
                >
                  <Wrench className="w-3 h-3 text-violet-400 shrink-0" />
                  <span>Toolbox</span>
                  <span className="font-mono text-[10px] text-slate-400">({visibleTabs.length})</span>
                </button>

                <button
                  type="button"
                  data-testid="toggle-show-all-tables-opt"
                  aria-pressed={showModuleBar}
                  onClick={() => {
                    setShowModuleBar((v) => !v);
                    if (showModuleBar) setActiveModule('ALL');
                  }}
                  title={showModuleBar ? 'Hide Show All Tables module bar' : 'Enable Show All Tables / Modules filter bar'}
                  aria-label="Toggle Show All Tables bar"
                  className={`h-[26px] px-2 rounded-lg border text-[10.5px] font-medium inline-flex items-center gap-1 transition-colors shrink-0 ${
                    showModuleBar
                      ? 'border-violet-500/60 bg-violet-500/15 text-violet-700 dark:text-violet-200'
                      : 'border-slate-300 dark:border-[#252B48] bg-white dark:bg-[#111528] text-slate-600 dark:text-slate-300 hover:border-violet-400'
                  }`}
                >
                  <Eye className="w-3 h-3 shrink-0" />
                  <span className="hidden sm:inline">Show All Tables</span>
                </button>

                <button
                  type="button"
                  data-testid="ui-adjuster-btn"
                  aria-expanded={uiAdjusterOpen}
                  onClick={() => setUiAdjusterOpen((v) => !v)}
                  title="Adjust UI component widths, workbench height & scale"
                  aria-label="Adjust UI layout"
                  className={`h-[26px] w-[26px] rounded-lg border flex items-center justify-center transition-colors shrink-0 ${
                    uiAdjusterOpen
                      ? 'border-violet-500/60 bg-violet-500/15 text-violet-700 dark:text-violet-200'
                      : 'border-slate-300 dark:border-[#252B48] bg-white dark:bg-[#111528] text-slate-600 dark:text-slate-300 hover:border-violet-400'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                </button>
              </div>

              {activeView === 'designer' && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    data-testid="topbar-zoom-readout"
                    className="text-[10.5px] font-mono tabular-nums text-slate-500 dark:text-slate-400"
                  >
                    {canvasZoomPercent}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobileRightOpen((v) => !v)}
                    aria-label="Toggle properties panel"
                    className="lg:hidden h-[26px] w-[26px] flex items-center justify-center rounded-lg border border-slate-300 dark:border-[#252B48] bg-white dark:bg-[#111528] text-slate-600 dark:text-slate-300"
                  >
                    <PanelRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* Hidden File & Folder Inputs */}
            <input
              id="studio-import-folder-input"
              name="importProjectFolder"
              ref={folderInputRef}
              type="file"
              multiple
              {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
              aria-label="Select project folder files"
              className="hidden"
              onChange={(e) => {
                const files = e.target.files;
                if (files && files.length > 0) {
                  handleImportFolder(files);
                  e.target.value = '';
                }
              }}
            />
            <input
              id="studio-import-file-input"
              name="importProjectFile"
              ref={fileInputRef}
              type="file"
              accept=".html,.htm,.tsx,.jsx,.css,.js,.ts,.csv,.json,.sql,.txt"
              aria-label="Select HTML, React, CSS, CSV, JSON, or SQL file"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  handleImportFile(file);
                  e.target.value = '';
                }
              }}
            />

            {/* Collapsible Toolbox Drawer (Workspaces + Icon Logo Action Bar) */}
            {toolsExpanded && (
              <div
                data-testid="tools-drawer-content"
                className="flex flex-col gap-1.5 max-h-[168px] overflow-y-auto sm:max-h-none sm:overflow-visible pb-0.5"
              >
                {/* Row 1: Workspace Sections inside Toolbox */}
                <div
                  data-testid="workspace-tabs-strip"
                  className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 p-1 rounded-xl border border-slate-200 dark:border-[#242A4A] bg-white/95 dark:bg-[#101324] sm:overflow-x-auto no-scrollbar"
                >
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-1.5 shrink-0">
                    Spaces
                  </span>
                  {visibleTabs.map((tab) => {
                    const isActiveTab = tab.id === activeProject.id;
                    return (
                      <div
                        key={tab.id}
                        draggable
                        onDragStart={() => setDraggedTabId(tab.id)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (draggedTabId) handleReorderTabs(draggedTabId, tab.id);
                          setDraggedTabId(null);
                        }}
                        onDragEnd={() => setDraggedTabId(null)}
                        data-testid={`project-tab-${tab.id}`}
                        className={`flex items-center gap-1 h-7 px-2 rounded-lg border text-xs transition-colors shrink-0 select-none ${
                          isActiveTab
                            ? 'border-[#8B5CF6] bg-violet-500/15 text-slate-900 dark:text-white font-semibold'
                            : 'border-slate-200 dark:border-[#1E223D] text-slate-600 dark:text-slate-400 hover:border-violet-400/60 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActiveProjectId(tab.id);
                            setSelectedTableIds(tab.tables[0]?.id ? [tab.tables[0].id] : []);
                            setSelectedColumnId(tab.tables[0]?.columns[0]?.id ?? null);
                            setSelectedRelationshipId(null);
                          }}
                          className="inline-flex items-center gap-1 max-w-[130px] text-left cursor-grab active:cursor-grabbing"
                        >
                          <GripVertical className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                          <span className="truncate">{tab.name}</span>
                          <span className="font-mono text-[10px] text-slate-400 shrink-0">
                            {tab.tables.length}t
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCloseTab(tab.id);
                          }}
                          aria-label={`Close tab ${tab.name}`}
                          className="p-0.5 rounded text-slate-400 hover:text-rose-500 hover:bg-slate-200/60 dark:hover:bg-slate-800 shrink-0"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}

                  <div className="flex items-center gap-1 ml-auto shrink-0">
                    <button
                      type="button"
                      data-testid="new-tab-btn"
                      onClick={handleOpenNewTab}
                      aria-label="Open new project tab"
                      title="New Workspace Tab"
                      className="w-7 h-7 rounded-lg border border-slate-300 dark:border-[#232946] bg-white dark:bg-[#12162B] text-slate-700 dark:text-slate-200 hover:border-violet-400 inline-flex items-center justify-center shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      data-testid="new-session-btn"
                      onClick={handleNewSession}
                      title="New Blank Session"
                      aria-label="Start new session"
                      className="w-7 h-7 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 inline-flex items-center justify-center shrink-0"
                    >
                      <FilePlus2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      data-testid="clear-all-tabs-btn"
                      onClick={handleClearAllTabs}
                      title="Clear All Open Tabs"
                      aria-label="Clear all tabs"
                      className="w-7 h-7 rounded-lg border border-slate-300 dark:border-[#232946] bg-white dark:bg-[#12162B] text-slate-700 dark:text-slate-200 hover:border-rose-400 hover:text-rose-500 inline-flex items-center justify-center shrink-0"
                    >
                      <Layers className="w-3.5 h-3.5" />
                    </button>
                    <select
                      aria-label="Database engine dialect"
                      data-testid="tools-dialect-select"
                      value={activeProject.dialect}
                      onChange={(e) =>
                        commitProjectChange((p) => ({ ...p, dialect: e.target.value as SqlDialect }))
                      }
                      className="h-7 px-1.5 text-[10.5px] font-mono rounded-lg border border-slate-300 dark:border-[#232946] bg-white dark:bg-[#12162B] text-slate-800 dark:text-slate-200 shrink-0"
                    >
                      <option value="sqlite">SQLite</option>
                      <option value="mysql">MySQL</option>
                      <option value="postgresql">PostgreSQL</option>
                    </select>
                  </div>
                </div>

                {/* Row 2: Logo-First Compact Action Icons */}
                <div
                  data-testid="workspace-tools-box"
                  className="flex flex-wrap sm:flex-nowrap items-center gap-1 p-1 rounded-xl border border-slate-200 dark:border-[#242A4A] bg-white/95 dark:bg-[#101324] sm:overflow-x-auto no-scrollbar"
                >
                  {/* Files Menu Icon */}
                  <div ref={filesMenuRef} className="relative shrink-0" data-testid="files-menu-container">
                    <button
                      type="button"
                      data-testid="files-menu-btn"
                      aria-haspopup="menu"
                      aria-expanded={filesMenuOpen}
                      aria-label="Files and Import Menu"
                      title="Files, Import & Export Menu"
                      onClick={() => setFilesMenuOpen((v) => !v)}
                      className={`h-7 px-2 rounded-lg border inline-flex items-center gap-1 text-[10.5px] font-medium transition-colors shrink-0 ${
                        filesMenuOpen
                          ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-200'
                          : 'border-slate-300 dark:border-[#232946] bg-white dark:bg-[#12162B] text-slate-700 dark:text-slate-200 hover:border-sky-400'
                      }`}
                    >
                      <MoreVertical className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                      <span>Files</span>
                    </button>

                    {filesMenuOpen && (
                      <div
                        role="menu"
                        data-testid="files-menu-dropdown"
                        aria-label="Files and Import Menu"
                        className="absolute left-0 top-full mt-1 w-56 max-w-[calc(100vw-24px)] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1 z-50"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setFilesMenuOpen(false);
                            fileInputRef.current?.click();
                          }}
                          className="w-full px-3 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                        >
                          <Upload className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                          <span>Import File (HTML, CSV, SQL)</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setFilesMenuOpen(false);
                            folderInputRef.current?.click();
                          }}
                          className="w-full px-3 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                        >
                          <FolderOpen className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <span>Import Project Folder</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={handleOpenQuickImageModal}
                          className="w-full px-3 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                        >
                          <Image className="w-3.5 h-3.5 text-violet-500 shrink-0" />
                          <span>Insert / Attach Image</span>
                        </button>
                        <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setFilesMenuOpen(false);
                            handleDownloadFullSql();
                          }}
                          className="w-full px-3 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                        >
                          <Download className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <span>Download SQL ({activeProject.dialect.toUpperCase()})</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setFilesMenuOpen(false);
                            handleExportDiagramPdf();
                          }}
                          className="w-full px-3 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                        >
                          <FileText className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                          <span>Export Diagram (PDF)</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setFilesMenuOpen(false);
                            handleExportDiagramPng();
                          }}
                          className="w-full px-3 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                        >
                          <Image className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                          <span>Export Diagram (PNG)</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setFilesMenuOpen(false);
                            downloadTextFile(
                              generateJsonExport(activeProject),
                              `${activeProject.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.json`,
                              'application/json'
                            );
                          }}
                          className="w-full px-3 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                        >
                          <Code2 className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          <span>Export JSON Schema</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setFilesMenuOpen(false);
                            downloadTextFile(
                              generateCsvExport(activeProject, selectedTableId ?? undefined),
                              `${activeProject.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.csv`,
                              'text/csv'
                            );
                          }}
                          className="w-full px-3 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                        >
                          <FilePlus2 className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
                          <span>Export Table CSV</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={historyPast.length === 0}
                    aria-label="Undo"
                    title="Undo (Ctrl+Z)"
                    className="w-7 h-7 rounded-lg border border-slate-300 dark:border-[#232946] bg-white dark:bg-[#12162B] text-slate-700 dark:text-slate-200 hover:border-sky-400 disabled:opacity-40 inline-flex items-center justify-center shrink-0"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleRedo}
                    disabled={historyFuture.length === 0}
                    aria-label="Redo"
                    title="Redo (Ctrl+Shift+Z)"
                    className="w-7 h-7 rounded-lg border border-slate-300 dark:border-[#232946] bg-white dark:bg-[#12162B] text-slate-700 dark:text-slate-200 hover:border-sky-400 disabled:opacity-40 inline-flex items-center justify-center shrink-0"
                  >
                    <Redo2 className="w-3.5 h-3.5" />
                  </button>

                  {activeView === 'designer' && (
                    <>
                      <button
                        type="button"
                        data-testid="tools-zoom-in-btn"
                        aria-label="Zoom in canvas"
                        title="Zoom In"
                        onClick={() => dispatchZoomCommand('in')}
                        className="w-7 h-7 rounded-lg border border-slate-300 dark:border-[#232946] bg-white dark:bg-[#12162B] text-slate-700 dark:text-slate-200 hover:border-sky-400 inline-flex items-center justify-center shrink-0"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        data-testid="tools-zoom-out-btn"
                        aria-label="Zoom out canvas"
                        title="Zoom Out"
                        onClick={() => dispatchZoomCommand('out')}
                        className="w-7 h-7 rounded-lg border border-slate-300 dark:border-[#232946] bg-white dark:bg-[#12162B] text-slate-700 dark:text-slate-200 hover:border-sky-400 inline-flex items-center justify-center shrink-0"
                      >
                        <ZoomOut className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        data-testid="toggle-minimap-btn"
                        aria-pressed={showMiniMap}
                        aria-label="Toggle canvas mapping minimap"
                        title="Toggle Minimap"
                        onClick={() => setShowMiniMap((v) => !v)}
                        className={`w-7 h-7 rounded-lg border inline-flex items-center justify-center shrink-0 ${
                          showMiniMap
                            ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-200'
                            : 'border-slate-300 dark:border-[#232946] bg-white dark:bg-[#12162B] text-slate-700 dark:text-slate-200 hover:border-sky-400'
                        }`}
                      >
                        <MapIcon className="w-3.5 h-3.5 text-sky-500" />
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    data-testid="topbar-download-sql-btn"
                    onClick={handleDownloadFullSql}
                    aria-label="Download full SQL schema script"
                    title={`Download full ${activeProject.dialect.toUpperCase()} SQL schema script`}
                    className="w-7 h-7 rounded-lg border border-emerald-500/50 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 inline-flex items-center justify-center shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>

                  {activeView === 'designer' && (
                    <>
                      <button
                        type="button"
                        onClick={handleAutoSpaceTables}
                        aria-label="Space overlapping tables"
                        title="Auto-Space Tables"
                        className="w-7 h-7 rounded-lg border border-slate-300 dark:border-[#232946] bg-white dark:bg-[#12162B] text-emerald-500 hover:border-emerald-400 inline-flex items-center justify-center shrink-0"
                      >
                        <LayoutGrid className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowIndexDrawer((v) => !v)}
                        aria-label="Open index management drawer"
                        title="Index Manager"
                        className={`w-7 h-7 rounded-lg border inline-flex items-center justify-center shrink-0 ${
                          showIndexDrawer
                            ? 'border-cyan-500 bg-cyan-500/15 text-cyan-500'
                            : 'border-slate-300 dark:border-[#232946] bg-white dark:bg-[#12162B] text-cyan-500 hover:border-cyan-400'
                        }`}
                      >
                        <ListFilter className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setAiConnectionsModalOpen(true)}
                        aria-label="Run AI Connections analyzer"
                        title="AI Auto-Connections"
                        className="w-7 h-7 rounded-lg border border-slate-300 dark:border-[#232946] bg-white dark:bg-[#12162B] text-violet-500 hover:border-violet-400 inline-flex items-center justify-center shrink-0"
                      >
                        <Network className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setAiModalOpen(true)}
                        aria-label="Open Analysis and Project AI"
                        title="Analysis & Schema AI"
                        className="w-7 h-7 rounded-lg border border-sky-500/40 bg-sky-500/10 text-sky-600 dark:text-sky-300 hover:bg-sky-500/20 inline-flex items-center justify-center shrink-0"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        data-testid="open-live-link-btn"
                        onClick={() => {
                          setLiveLinkModalInitialMode('page-link');
                          setLiveLinkModalOpen(true);
                        }}
                        aria-label="Live Link"
                        title="Live Link Project Pages to Tables"
                        className="w-7 h-7 rounded-lg border border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500/25 inline-flex items-center justify-center shrink-0"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        data-testid="tools-mysql-server-btn"
                        onClick={() => setMysqlModalOpen(true)}
                        aria-label="MySQL 8.4 Server Workbench"
                        title="MySQL 8.4 Server Workbench"
                        className="w-7 h-7 rounded-lg border border-sky-500/40 bg-sky-500/12 text-sky-600 dark:text-sky-300 hover:bg-sky-500/25 inline-flex items-center justify-center shrink-0"
                      >
                        <Server className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowLiveSqlDrawer((v) => !v)}
                        aria-label="Toggle Live SQL / Code Drawer"
                        title="Live Code / SQL Drawer"
                        className={`w-7 h-7 rounded-lg border inline-flex items-center justify-center shrink-0 ${
                          showLiveSqlDrawer
                            ? 'border-sky-500 bg-sky-500/15 text-sky-600 dark:text-sky-300'
                            : 'border-slate-300 dark:border-[#232946] bg-white dark:bg-[#12162B] text-slate-700 dark:text-slate-200 hover:border-sky-400'
                        }`}
                      >
                        <TerminalSquare className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        data-testid="clear-all-tables-btn"
                        disabled={activeProject.tables.length === 0}
                        onClick={handleClearAllTables}
                        title="Clear all tables from active workspace"
                        aria-label="Clear all tables"
                        className="w-7 h-7 rounded-lg border border-slate-300 dark:border-[#232946] bg-white dark:bg-[#12162B] text-rose-400 hover:border-rose-400 disabled:opacity-40 inline-flex items-center justify-center shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => setProjectsModalOpen(true)}
                    aria-label="Manage Projects"
                    title="Projects & Export Modal"
                    className="w-7 h-7 rounded-lg border border-slate-300 dark:border-[#232946] bg-white dark:bg-[#12162B] text-slate-700 dark:text-slate-200 hover:border-violet-400 inline-flex items-center justify-center shrink-0"
                  >
                    <Database className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                    aria-label={theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
                    title={theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
                    className="w-7 h-7 rounded-lg border border-slate-300 dark:border-[#232946] bg-white dark:bg-[#12162B] text-slate-700 dark:text-slate-200 hover:border-violet-400 inline-flex items-center justify-center shrink-0"
                  >
                    {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-violet-500" />}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Optional Show All Tables / Modules Filter Bar (only visible when enabled by user) */}
          {activeView === 'designer' && showModuleBar && (
            <div
              data-testid="module-filter-strip"
              className="px-3 sm:px-4 py-1.5 border-b border-slate-200 dark:border-[#1E223D] bg-slate-50/95 dark:bg-[#080A14] flex items-center justify-between gap-2 overflow-x-auto no-scrollbar shrink-0"
            >
              <div className="flex items-center gap-1 p-0.5 rounded-xl border border-slate-200 dark:border-[#242A4A] bg-white/80 dark:bg-[#101324]">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-2 shrink-0">
                  Tables Filter
                </span>
                {PROJECT_MODULES.map((mod) => {
                  const isActiveMod = activeModule === mod.id;
                  const count = filterTablesByModule(activeProject.tables, mod.id).length;
                  return (
                    <button
                      key={mod.id}
                      type="button"
                      data-testid={`module-tab-${mod.id}`}
                      aria-pressed={isActiveMod}
                      onClick={() => setActiveModule(mod.id)}
                      title={mod.description}
                      className={`h-6 px-2.5 rounded-lg text-[10.5px] font-medium inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
                        isActiveMod
                          ? 'bg-gradient-to-r from-[#7C3AED] to-[#8B5CF6] text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-[#171C36]'
                      }`}
                    >
                      <span>{mod.id === 'ALL' ? 'Show All Tables' : mod.label.toUpperCase()}</span>
                      <span
                        className={`font-mono text-[10px] tabular-nums ${
                          isActiveMod ? 'text-violet-100' : 'text-slate-400'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {activeModule !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setActiveModule('ALL')}
                    className="text-[10.5px] text-violet-500 dark:text-violet-300 hover:underline whitespace-nowrap shrink-0"
                  >
                    Show All ({activeProject.tables.length})
                  </button>
                )}
                <button
                  type="button"
                  data-testid="dismiss-module-filter-strip"
                  aria-label="Remove Show All Tables bar"
                  title="Remove Show All Tables bar"
                  onClick={() => {
                    setShowModuleBar(false);
                    setActiveModule('ALL');
                  }}
                  className="w-6 h-6 rounded-lg border border-slate-300 dark:border-[#252B48] text-slate-400 hover:text-rose-500 hover:border-rose-400 inline-flex items-center justify-center"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Main Content Area */}
      {activeView === 'designer' ? (
        <div className="flex-1 flex min-h-0 relative overflow-hidden">
          {/* Desktop Left Components Panel + Adjustable Splitter */}
          {leftSidebarOpen && (
            <div className="hidden lg:flex h-full shrink-0">
              <ComponentsSidebar
                tables={activeProject.tables}
                selectedTableId={selectedTableId}
                selectedColumnId={selectedColumnId}
                selectedColumn={selectedColumn}
                width={leftSidebarWidth}
                componentScale={componentScale}
                activeRailTab={leftRailTab}
                onRailTabChange={setLeftRailTab}
                dialect={activeProject.dialect}
                onChangeDialect={(dialect) => commitProjectChange((p) => ({ ...p, dialect }))}
                canUndo={historyPast.length > 0}
                canRedo={historyFuture.length > 0}
                onUndo={handleUndo}
                onRedo={handleRedo}
                onImportFile={() => fileInputRef.current?.click()}
                onImportFolder={() => folderInputRef.current?.click()}
                onAttachImage={handleOpenQuickImageModal}
                onDownloadSql={handleDownloadFullSql}
                onExportPdf={handleExportDiagramPdf}
                onExportPng={handleExportDiagramPng}
                onExportJson={() =>
                  downloadTextFile(
                    generateJsonExport(activeProject),
                    `${activeProject.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.json`,
                    'application/json'
                  )
                }
                onExportCsv={() =>
                  downloadTextFile(
                    generateCsvExport(activeProject, selectedTableId ?? undefined),
                    `${activeProject.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.csv`,
                    'text/csv'
                  )
                }
                tabs={visibleTabs}
                activeTabId={activeProject.id}
                onSelectTab={(tabId) => {
                  const target = projects.find((p) => p.id === tabId);
                  setActiveProjectId(tabId);
                  setSelectedTableIds(target?.tables[0]?.id ? [target.tables[0].id] : []);
                  setSelectedColumnId(target?.tables[0]?.columns[0]?.id ?? null);
                  setSelectedRelationshipId(null);
                }}
                onCloseTab={handleCloseTab}
                onOpenNewTab={handleOpenNewTab}
                onNewSession={handleNewSession}
                onClearAllTabs={handleClearAllTabs}
                showMiniMap={showMiniMap}
                onToggleMiniMap={() => setShowMiniMap((v) => !v)}
                showLiveSql={showLiveSqlDrawer}
                onToggleLiveSql={() => setShowLiveSqlDrawer((v) => !v)}
                showIndexDrawer={showIndexDrawer}
                onToggleIndexDrawer={() => setShowIndexDrawer((v) => !v)}
                onAutoSpaceTables={handleAutoSpaceTables}
                onClearAllTables={handleClearAllTables}
                onOpenAiConnections={() => setAiConnectionsModalOpen(true)}
                onOpenAnalysisAi={() => setAiModalOpen(true)}
                onOpenLiveLink={() => {
                  setLiveLinkModalInitialMode('page-link');
                  setLiveLinkModalOpen(true);
                }}
                onOpenMysqlServer={() => setMysqlModalOpen(true)}
                onOpenTimeMachine={() => setTimeMachineOpen(true)}
                onOpenPerfLab={() => setPerfModalOpen(true)}
                onOpenMcpCenter={() => setMcpModalOpen(true)}
                onOpenAiAgent={() => setAiAgentModalOpen(true)}
                onOpenQrDownload={() => setQrModalOpen(true)}
                onOpenHackerPentest={() => setHackerModalOpen(true)}
                onOpenAiSettings={() => setAiSettingsModalOpen(true)}
                onOpenLivePreview={() => setActiveView('livepreview')}
                fkConnectedOnly={fkConnectedOnly}
                onToggleFkConnectedOnly={() => setFkConnectedOnly((v) => !v)}
                showModuleBar={showModuleBar}
                onToggleModuleBar={() => {
                  setShowModuleBar((v) => !v);
                  if (showModuleBar) setActiveModule('ALL');
                }}
                onShowAllTables={() => {
                  setActiveModule('ALL');
                  setFkConnectedOnly(false);
                }}
                theme={theme}
                onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                onOpenUiAdjuster={() => setUiAdjusterOpen(true)}
                onClose={() => setLeftSidebarOpen(false)}
                onOpenProjects={() => setProjectsModalOpen(true)}
                onOpenProjectBrain={() => {
                  setProjectIntelTab('brain');
                  setProjectIntelOpen(true);
                }}
                onOpenDataFlow={() => setActiveView('dataflow')}
                onCreateTable={() => handleCreateTableAt()}
                onAddColumn={() =>
                  handleAddColumn(selectedTableId ?? activeProject.tables[0]?.id ?? '')
                }
                onAddRow={() => handleAddRow(selectedTableId ?? activeProject.tables[0]?.id ?? '')}
                onStartRelationshipMode={() => {
                  if (selectedTable && selectedColumn) {
                    handleStartConnectData(selectedTable.id, selectedColumn.id);
                  } else {
                    showBanner(
                      'info',
                      'Right-click any column or data cell and click Connect Data, then right-click the target column and click Connect Here.'
                    );
                  }
                }}
                onTogglePrimaryKey={() => handleToggleSelectedColumnFlag('isPrimaryKey')}
                onOpenForeignKeyModal={() => {
                  if (selectedTable && selectedColumn) {
                    setFkModalTarget({ tableId: selectedTable.id, columnId: selectedColumn.id });
                  } else {
                    showBanner('info', 'Select a column to connect.');
                  }
                }}
                onToggleUnique={() => handleToggleSelectedColumnFlag('isUnique')}
                onToggleIndex={() => handleToggleSelectedColumnFlag('isIndexed')}
                onToggleNotNull={() => handleToggleSelectedColumnFlag('isNotNull')}
                onSelectTable={(id) => {
                  ensureTableOptimalWidth(id);
                  setSelectedTableId(id);
                  const tbl = activeProject.tables.find((t) => t.id === id);
                  setSelectedColumnId(tbl?.columns[0]?.id ?? null);
                  setSelectedRelationshipId(null);
                }}
                onApplyTemplate={(tpl) => handleApplyTemplate(tpl)}
              />
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize components panel"
                onPointerDown={(e) => startPanelResize('left', e)}
                className="w-1.5 h-full cursor-col-resize hover:bg-sky-500/40 active:bg-sky-500/60 transition-colors shrink-0"
              />
            </div>
          )}

          {/* Mobile Slide-Over Left Drawer */}
          {mobileLeftOpen && (
            <div className="lg:hidden fixed inset-0 z-40 flex bg-slate-950/60">
              <div className="h-full max-w-[92vw]">
                <ComponentsSidebar
                  tables={activeProject.tables}
                  selectedTableId={selectedTableId}
                  selectedColumnId={selectedColumnId}
                  selectedColumn={selectedColumn}
                  componentScale={componentScale}
                  activeRailTab={leftRailTab}
                  onRailTabChange={setLeftRailTab}
                  dialect={activeProject.dialect}
                  onChangeDialect={(dialect) => commitProjectChange((p) => ({ ...p, dialect }))}
                  canUndo={historyPast.length > 0}
                  canRedo={historyFuture.length > 0}
                  onUndo={handleUndo}
                  onRedo={handleRedo}
                  onImportFile={() => {
                    setMobileLeftOpen(false);
                    fileInputRef.current?.click();
                  }}
                  onImportFolder={() => {
                    setMobileLeftOpen(false);
                    folderInputRef.current?.click();
                  }}
                  onAttachImage={() => {
                    setMobileLeftOpen(false);
                    handleOpenQuickImageModal();
                  }}
                  onDownloadSql={handleDownloadFullSql}
                  onExportPdf={handleExportDiagramPdf}
                  onExportPng={handleExportDiagramPng}
                  onExportJson={() =>
                    downloadTextFile(
                      generateJsonExport(activeProject),
                      `${activeProject.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.json`,
                      'application/json'
                    )
                  }
                  onExportCsv={() =>
                    downloadTextFile(
                      generateCsvExport(activeProject, selectedTableId ?? undefined),
                      `${activeProject.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.csv`,
                      'text/csv'
                    )
                  }
                  tabs={visibleTabs}
                  activeTabId={activeProject.id}
                  onSelectTab={(tabId) => {
                    const target = projects.find((p) => p.id === tabId);
                    setActiveProjectId(tabId);
                    setSelectedTableIds(target?.tables[0]?.id ? [target.tables[0].id] : []);
                    setSelectedColumnId(target?.tables[0]?.columns[0]?.id ?? null);
                    setSelectedRelationshipId(null);
                    setMobileLeftOpen(false);
                  }}
                  onCloseTab={handleCloseTab}
                  onOpenNewTab={() => {
                    handleOpenNewTab();
                    setMobileLeftOpen(false);
                  }}
                  onNewSession={() => {
                    handleNewSession();
                    setMobileLeftOpen(false);
                  }}
                  onClearAllTabs={handleClearAllTabs}
                  showMiniMap={showMiniMap}
                  onToggleMiniMap={() => setShowMiniMap((v) => !v)}
                  showLiveSql={showLiveSqlDrawer}
                  onToggleLiveSql={() => {
                    setShowLiveSqlDrawer((v) => !v);
                    setMobileLeftOpen(false);
                  }}
                  showIndexDrawer={showIndexDrawer}
                  onToggleIndexDrawer={() => {
                    setShowIndexDrawer((v) => !v);
                    setMobileLeftOpen(false);
                  }}
                  onAutoSpaceTables={handleAutoSpaceTables}
                  onClearAllTables={handleClearAllTables}
                  onOpenAiConnections={() => {
                    setMobileLeftOpen(false);
                    setAiConnectionsModalOpen(true);
                  }}
                  onOpenAnalysisAi={() => {
                    setMobileLeftOpen(false);
                    setAiModalOpen(true);
                  }}
                  onOpenLiveLink={() => {
                    setMobileLeftOpen(false);
                    setLiveLinkModalInitialMode('page-link');
                    setLiveLinkModalOpen(true);
                  }}
                  onOpenMysqlServer={() => {
                    setMobileLeftOpen(false);
                    setMysqlModalOpen(true);
                  }}
                  onOpenTimeMachine={() => {
                    setMobileLeftOpen(false);
                    setTimeMachineOpen(true);
                  }}
                  onOpenPerfLab={() => {
                    setMobileLeftOpen(false);
                    setPerfModalOpen(true);
                  }}
                  onOpenMcpCenter={() => {
                    setMobileLeftOpen(false);
                    setMcpModalOpen(true);
                  }}
                  onOpenAiAgent={() => {
                    setMobileLeftOpen(false);
                    setAiAgentModalOpen(true);
                  }}
                  onOpenQrDownload={() => {
                    setMobileLeftOpen(false);
                    setQrModalOpen(true);
                  }}
                  onOpenHackerPentest={() => {
                    setMobileLeftOpen(false);
                    setHackerModalOpen(true);
                  }}
                  onOpenAiSettings={() => {
                    setMobileLeftOpen(false);
                    setAiSettingsModalOpen(true);
                  }}
                  onOpenLivePreview={() => {
                    setMobileLeftOpen(false);
                    setActiveView('livepreview');
                  }}
                  fkConnectedOnly={fkConnectedOnly}
                  onToggleFkConnectedOnly={() => setFkConnectedOnly((v) => !v)}
                  showModuleBar={showModuleBar}
                  onToggleModuleBar={() => {
                    setShowModuleBar((v) => !v);
                    if (showModuleBar) setActiveModule('ALL');
                  }}
                  onShowAllTables={() => {
                    setActiveModule('ALL');
                    setFkConnectedOnly(false);
                  }}
                  theme={theme}
                  onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                  onOpenUiAdjuster={() => {
                    setMobileLeftOpen(false);
                    setUiAdjusterOpen(true);
                  }}
                  onClose={() => setMobileLeftOpen(false)}
                  onOpenProjects={() => {
                    setMobileLeftOpen(false);
                    setProjectsModalOpen(true);
                  }}
                  onOpenProjectBrain={() => {
                    setMobileLeftOpen(false);
                    setProjectIntelTab('brain');
                    setProjectIntelOpen(true);
                  }}
                  onOpenDataFlow={() => {
                    setMobileLeftOpen(false);
                    setActiveView('dataflow');
                  }}
                  onCreateTable={() => {
                    handleCreateTableAt();
                    setMobileLeftOpen(false);
                  }}
                  onAddColumn={() => {
                    handleAddColumn(selectedTableId ?? activeProject.tables[0]?.id ?? '');
                    setMobileLeftOpen(false);
                  }}
                  onAddRow={() => {
                    handleAddRow(selectedTableId ?? activeProject.tables[0]?.id ?? '');
                    setMobileLeftOpen(false);
                  }}
                  onStartRelationshipMode={() => {
                    if (selectedTable && selectedColumn) {
                      handleStartConnectData(selectedTable.id, selectedColumn.id);
                    }
                    setMobileLeftOpen(false);
                  }}
                  onTogglePrimaryKey={() => handleToggleSelectedColumnFlag('isPrimaryKey')}
                  onOpenForeignKeyModal={() => {
                    if (selectedTable && selectedColumn) {
                      setFkModalTarget({
                        tableId: selectedTable.id,
                        columnId: selectedColumn.id,
                      });
                      setMobileLeftOpen(false);
                    }
                  }}
                  onToggleUnique={() => handleToggleSelectedColumnFlag('isUnique')}
                  onToggleIndex={() => handleToggleSelectedColumnFlag('isIndexed')}
                  onToggleNotNull={() => handleToggleSelectedColumnFlag('isNotNull')}
                  onSelectTable={(id) => {
                    ensureTableOptimalWidth(id);
                    setSelectedTableId(id);
                    setMobileLeftOpen(false);
                  }}
                  onApplyTemplate={(tpl) => {
                    handleApplyTemplate(tpl);
                    setMobileLeftOpen(false);
                  }}
                />
              </div>
              <button
                type="button"
                aria-label="Close components drawer"
                className="flex-1"
                onClick={() => setMobileLeftOpen(false)}
              />
            </div>
          )}

          {/* Center Workspace + Optional Live SQL Dock */}
          <div className="flex-1 flex flex-col min-w-0 min-h-0">
            <div ref={canvasExportRef} className="flex-1 min-h-0 flex">
              {workspaceCanvasNode}
            </div>

            <IndexManagerDrawer
              isOpen={showIndexDrawer}
              project={activeProject}
              initialTableId={selectedTableId}
              onClose={() => setShowIndexDrawer(false)}
              onAddIndex={handleAddIndex}
              onToggleIndexUnique={handleToggleIndexUnique}
              onChangeIndexType={handleChangeIndexType}
              onDeleteIndex={handleDeleteIndex}
            />

            {showLiveSqlDrawer && (
              <div
                data-testid="live-program-drawer"
                className="h-64 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090E1A] flex flex-col shrink-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-1.5 border-b border-slate-200 dark:border-slate-800 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <TerminalSquare className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    <span className="font-semibold text-sky-600 dark:text-sky-400 truncate">
                      {liveProgramTableScope && selectedTable
                        ? `Live Program · ${selectedTable.name} (${liveProgramOutput.label})`
                        : `Live Program · All Tables (${liveProgramOutput.label})`}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {selectedTable && (
                      <button
                        type="button"
                        data-testid="live-program-scope-toggle"
                        onClick={() => setLiveProgramTableScope((v) => !v)}
                        className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap ${
                          liveProgramTableScope
                            ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                            : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-sky-400'
                        }`}
                      >
                        {liveProgramTableScope ? `Table: ${selectedTable.name}` : 'All Tables'}
                      </button>
                    )}

                    <select
                      aria-label="Live program language"
                      value={liveProgramFormat}
                      onChange={(e) => setLiveProgramFormat(e.target.value as CodeFormat)}
                      className="px-2 py-1 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                    >
                      <option value="sql">SQL ({activeProject.dialect.toUpperCase()})</option>
                      <option value="excel">Excel (.csv)</option>
                      <option value="python">Python (SQLAlchemy)</option>
                      <option value="pandas">Python (Pandas)</option>
                      <option value="javascript">JavaScript / TypeScript</option>
                      <option value="sklearn">Scikit-learn (Python)</option>
                      <option value="json">JSON</option>
                      <option value="html">HTML5 Table</option>
                      <option value="csv">CSV</option>
                    </select>

                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(liveProgramOutput.code);
                          setLiveProgramCopied(true);
                          setTimeout(() => setLiveProgramCopied(false), 1500);
                        } catch {
                          // ignore
                        }
                      }}
                      className="flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:border-sky-400 text-[11px] whitespace-nowrap"
                    >
                      {liveProgramCopied ? (
                        <Check className="w-3 h-3 text-emerald-500" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>{liveProgramCopied ? 'Copied' : 'Copy'}</span>
                    </button>

                    {tailoredQueries && (
                      <button
                        type="button"
                        onClick={() => setTailoredQueries('')}
                        className="text-slate-400 hover:text-slate-200 whitespace-nowrap"
                      >
                        Clear Tailored
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveView('converter')}
                      className="text-violet-600 dark:text-violet-300 hover:underline whitespace-nowrap"
                    >
                      Full Converter
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowLiveSqlDrawer(false)}
                      className="text-slate-400 hover:text-slate-200 whitespace-nowrap"
                    >
                      Close
                    </button>
                  </div>
                </div>
                <div className="px-4 py-1 border-b border-slate-200/70 dark:border-slate-800/70 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-between text-[10.5px]">
                  <span className="font-mono text-slate-500 dark:text-slate-400">
                    {isLiveEditorEditable
                      ? 'Bi-directional Live Sync: Edit table or column names directly below to update the visual canvas immediately.'
                      : `Preview mode (${liveProgramOutput.label}) — switch to SQL, Python, JavaScript/TS, or JSON to edit schema live.`}
                  </span>
                  {liveCodeSyncNotice && (
                    <span
                      data-testid="live-code-sync-status"
                      className="font-mono font-semibold text-emerald-600 dark:text-emerald-400"
                    >
                      {liveCodeSyncNotice}
                    </span>
                  )}
                </div>
                <div data-testid="live-program-code" className="flex-1 min-h-0 flex">
                  <textarea
                    data-testid="live-program-editor"
                    aria-label="Editable live schema program"
                    spellCheck={false}
                    readOnly={!isLiveEditorEditable}
                    value={liveEditorText}
                    onFocus={() => {
                      liveEditorFocusedRef.current = true;
                    }}
                    onBlur={() => {
                      liveEditorFocusedRef.current = false;
                      setLiveEditorText(liveProgramOutput.code);
                    }}
                    onChange={(e) => handleLiveEditorChange(e.target.value)}
                    className="w-full h-full p-3 resize-none bg-transparent text-xs font-mono text-slate-800 dark:text-sky-100 focus:outline-none overflow-auto"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Desktop Right Properties Panel + Adjustable Splitter */}
          {rightSidebarOpen && (
            <div className="hidden lg:flex h-full shrink-0">
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize properties panel"
                onPointerDown={(e) => startPanelResize('right', e)}
                className="w-1.5 h-full cursor-col-resize hover:bg-sky-500/40 active:bg-sky-500/60 transition-colors shrink-0"
              />
              <PropertiesSidebar
                project={activeProject}
                selectedTable={selectedTable}
                selectedColumn={selectedColumn}
                selectedRelationship={selectedRelationship}
                validationIssues={validationIssues}
                flashingRowIds={flashingRowIds}
                validationFocusNonce={validationFocusNonce}
                width={rightSidebarWidth}
                onClose={() => setRightSidebarOpen(false)}
                onUpdateTable={(tId, patch) => {
                  if (patch.width !== undefined || patch.height !== undefined) {
                    manuallyResizedTableIdsRef.current.add(tId);
                  }
                  handleUpdateTable(tId, patch);
                }}
                onDeleteTable={handleDeleteTable}
                onAddColumn={handleAddColumn}
                onUpdateColumn={handleUpdateColumn}
                onDeleteColumn={handleDeleteColumn}
                onOpenForeignKeyModal={(tId, cId) =>
                  setFkModalTarget({ tableId: tId, columnId: cId })
                }
                onAddRow={handleAddRow}
                onUpdateCell={handleUpdateCell}
                onDeleteRow={handleDeleteRow}
                onUpdateRelationship={(relId, patch) =>
                  commitProjectChange((p) => ({
                    ...p,
                    relationships: p.relationships.map((r) =>
                      r.id === relId ? { ...r, ...patch } : r
                    ),
                  }))
                }
                onDeleteRelationship={(relId) => {
                  commitProjectChange((p) => ({
                    ...p,
                    relationships: p.relationships.filter((r) => r.id !== relId),
                  }));
                  setSelectedRelationshipId(null);
                }}
                onSelectTable={(tId) => setSelectedTableId(tId)}
                onUpdateValidationRules={handleUpdateValidationRules}
                onFixValidationIssue={handleFixValidationIssue}
                onOpenIndexDrawer={() => setShowIndexDrawer(true)}
                onOpenCodeConverter={() => setActiveView('converter')}
                onExportTable={handleExportSingleTable}
              />
            </div>
          )}

          {/* Mobile Slide-Over Right Drawer */}
          {mobileRightOpen && (
            <div className="lg:hidden fixed inset-0 z-40 flex justify-end bg-slate-950/60">
              <button
                type="button"
                aria-label="Close properties drawer"
                className="flex-1"
                onClick={() => setMobileRightOpen(false)}
              />
              <div className="h-full">
                <PropertiesSidebar
                  project={activeProject}
                  selectedTable={selectedTable}
                  selectedColumn={selectedColumn}
                  selectedRelationship={selectedRelationship}
                  validationIssues={validationIssues}
                  flashingRowIds={flashingRowIds}
                  validationFocusNonce={validationFocusNonce}
                  onClose={() => setMobileRightOpen(false)}
                  onUpdateTable={(tId, patch) => {
                    if (patch.width !== undefined || patch.height !== undefined) {
                      manuallyResizedTableIdsRef.current.add(tId);
                    }
                    handleUpdateTable(tId, patch);
                  }}
                  onDeleteTable={handleDeleteTable}
                  onAddColumn={handleAddColumn}
                  onUpdateColumn={handleUpdateColumn}
                  onDeleteColumn={handleDeleteColumn}
                  onOpenForeignKeyModal={(tId, cId) => {
                    setFkModalTarget({ tableId: tId, columnId: cId });
                    setMobileRightOpen(false);
                  }}
                  onAddRow={handleAddRow}
                  onUpdateCell={handleUpdateCell}
                  onDeleteRow={handleDeleteRow}
                  onUpdateRelationship={(relId, patch) =>
                    commitProjectChange((p) => ({
                      ...p,
                      relationships: p.relationships.map((r) =>
                        r.id === relId ? { ...r, ...patch } : r
                      ),
                    }))
                  }
                  onDeleteRelationship={(relId) => {
                    commitProjectChange((p) => ({
                      ...p,
                      relationships: p.relationships.filter((r) => r.id !== relId),
                    }));
                    setSelectedRelationshipId(null);
                  }}
                  onSelectTable={(tId) => setSelectedTableId(tId)}
                  onUpdateValidationRules={handleUpdateValidationRules}
                  onFixValidationIssue={handleFixValidationIssue}
                  onOpenIndexDrawer={() => {
                    setShowIndexDrawer(true);
                    setMobileRightOpen(false);
                  }}
                  onOpenCodeConverter={() => {
                    setMobileRightOpen(false);
                    setActiveView('converter');
                  }}
                  onExportTable={handleExportSingleTable}
                />
              </div>
            </div>
          )}
        </div>
      ) : activeView === 'dataflow' ? (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {dataFlowNode}
        </div>
      ) : activeView === 'livepreview' ? (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {livePreviewNode}
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-hidden">
          {codeConverterNode}
        </div>
      )}

      <BottomWorkbenchPanel
        project={activeProject}
        validationIssues={validationIssues}
        liveActivityLog={liveActivityLog}
        height={workbenchHeight}
        onHeightChange={setWorkbenchHeight}
        onSelectIssue={(issue) => {
          if (issue.tableId) setSelectedTableId(issue.tableId);
          handleOpenValidationPanel();
        }}
      />
        </>
      )}

      {/* Interactive UI Component Adjuster Popover */}
      {uiAdjusterOpen && (
        <div
          data-testid="ui-adjuster-panel"
          role="dialog"
          aria-label="Adjust UI Components"
          className="fixed top-24 left-4 right-4 sm:left-auto sm:right-6 z-50 sm:w-80 rounded-2xl border border-slate-200 dark:border-[#2A3055] bg-white/95 dark:bg-[#0F1222]/95 backdrop-blur-xl shadow-2xl p-4 space-y-3.5"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-[#1E223D]">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-violet-500" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                Adjust UI Layout
              </h3>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                data-testid="ui-adjuster-reset-btn"
                onClick={handleResetUiLayout}
                title="Reset default layout sizes"
                className="px-2 py-1 rounded-lg border border-slate-200 dark:border-[#252B48] text-[10.5px] font-medium text-slate-600 dark:text-slate-300 hover:border-violet-400 inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
              <button
                type="button"
                aria-label="Close UI adjuster"
                onClick={() => setUiAdjusterOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            <label className="block space-y-1">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-700 dark:text-slate-300">
                <span>Left Canva Rail Width</span>
                <span className="font-mono text-violet-500">{leftSidebarWidth}px</span>
              </div>
              <input
                type="range"
                min={220}
                max={500}
                value={leftSidebarWidth}
                onChange={(e) => setLeftSidebarWidth(Number(e.target.value))}
                className="w-full accent-violet-600"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-700 dark:text-slate-300">
                <span>Right Inspector Width</span>
                <span className="font-mono text-violet-500">{rightSidebarWidth}px</span>
              </div>
              <input
                type="range"
                min={240}
                max={560}
                value={rightSidebarWidth}
                onChange={(e) => setRightSidebarWidth(Number(e.target.value))}
                className="w-full accent-violet-600"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-700 dark:text-slate-300">
                <span>Bottom Workbench Height</span>
                <span className="font-mono text-violet-500">{workbenchHeight}px</span>
              </div>
              <input
                type="range"
                min={130}
                max={460}
                value={workbenchHeight}
                onChange={(e) => setWorkbenchHeight(Number(e.target.value))}
                className="w-full accent-violet-600"
              />
            </label>

            <div className="space-y-1">
              <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block">
                Component Tile Size
              </span>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl border border-slate-200 dark:border-[#232946] bg-slate-100/70 dark:bg-[#0B0E1B]">
                {(['compact', 'standard', 'large'] as UiComponentScale[]).map((scale) => (
                  <button
                    key={scale}
                    type="button"
                    data-testid={`ui-scale-${scale}`}
                    onClick={() => setComponentScale(scale)}
                    className={`py-1.5 rounded-lg text-[10.5px] font-semibold capitalize transition-all ${
                      componentScale === scale
                        ? 'bg-gradient-to-r from-[#7C3AED] to-[#8B5CF6] text-white shadow-sm'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {scale}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center justify-between gap-2 pt-1 cursor-pointer">
              <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                Show All Tables Filter Bar
              </span>
              <input
                type="checkbox"
                checked={showModuleBar}
                onChange={(e) => {
                  setShowModuleBar(e.target.checked);
                  if (!e.target.checked) setActiveModule('ALL');
                }}
                className="w-4 h-4 accent-violet-600 rounded"
              />
            </label>
          </div>
        </div>
      )}

      {/* Right-Click Context Menu */}
      <ContextMenu
        menu={contextMenu}
        table={
          contextMenu
            ? activeProject.tables.find((t) => t.id === contextMenu.tableId)
            : undefined
        }
        column={
          contextMenu?.kind === 'column'
            ? activeProject.tables
                .find((t) => t.id === contextMenu.tableId)
                ?.columns.find((c) => c.id === contextMenu.columnId)
            : undefined
        }
        connectingFrom={connectingFrom}
        onClose={() => setContextMenu(null)}
        onAddRow={handleAddRow}
        onAddColumn={handleAddColumn}
        onRenameTablePrompt={(tableId) => {
          setSelectedTableId(tableId);
          setMobileRightOpen(true);
          setTimeout(() => document.getElementById('prop-table-name')?.focus(), 50);
        }}
        onDuplicateTable={handleDuplicateTable}
        onDeleteTable={handleDeleteTable}
        onChangeTableColor={(tableId, accentColor, borderColor, bgColor) =>
          handleUpdateTable(tableId, { accentColor, borderColor, bgColor })
        }
        onOpenTableProperties={(tableId) => {
          setSelectedTableId(tableId);
          setMobileRightOpen(true);
        }}
        onOpenLiveProgram={(tableId) => {
          ensureTableOptimalWidth(tableId);
          setSelectedTableId(tableId);
          setLiveProgramTableScope(true);
          setShowLiveSqlDrawer(true);
        }}
        onStartConnectData={handleStartConnectData}
        onConnectHere={handleConnectHere}
        onCancelConnectData={() => setConnectingFrom(null)}
        onRenameColumnPrompt={(tableId, colId) => {
          setSelectedTableId(tableId);
          setSelectedColumnId(colId);
          setMobileRightOpen(true);
          setTimeout(() => document.getElementById('prop-col-name')?.focus(), 50);
        }}
        onDeleteColumn={handleDeleteColumn}
        onOpenAddImage={(tableId, colId, rowId) =>
          setAddImageModalTarget({ tableId, columnId: colId, rowId })
        }
      />

      {/* Modals */}
      <ForeignKeyModal
        isOpen={Boolean(fkModalTarget)}
        tables={activeProject.tables}
        existingRels={activeProject.relationships}
        sourceTableId={fkModalTarget?.tableId ?? ''}
        sourceColumnId={fkModalTarget?.columnId ?? ''}
        onClose={() => setFkModalTarget(null)}
        onConfirm={(targetTableId, targetColumnId, type, onDelete) => {
          if (fkModalTarget) {
            handleCreateRelationship(
              fkModalTarget.tableId,
              fkModalTarget.columnId,
              targetTableId,
              targetColumnId,
              type,
              onDelete,
              true
            );
          }
        }}
      />

      <ProjectsExportModal
        isOpen={projectsModalOpen}
        projects={projects}
        activeProjectId={activeProject.id}
        onClose={() => setProjectsModalOpen(false)}
        onSwitchProject={(id) => {
          setOpenTabIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
          setActiveProjectId(id);
          const target = projects.find((p) => p.id === id);
          setSelectedTableId(target?.tables[0]?.id ?? null);
          setSelectedColumnId(target?.tables[0]?.columns[0]?.id ?? null);
          setSelectedRelationshipId(null);
        }}
        onCreateProject={(name, starter) => {
          const base =
            starter === 'university'
              ? createDefaultUniversityProject()
              : starter === 'ecommerce'
                ? createEcommerceStarterProject()
                : {
                    id: '',
                    name,
                    dialect: activeProject.dialect,
                    tables: [],
                    relationships: [],
                    updatedAt: new Date().toISOString(),
                  };
          const created: DatabaseProject = {
            ...base,
            id: `proj_${Date.now()}`,
            name,
            updatedAt: new Date().toISOString(),
          };
          setProjects((prev) => [created, ...prev]);
          setOpenTabIds((prev) => [...prev, created.id]);
          setActiveProjectId(created.id);
          setSelectedTableId(created.tables[0]?.id ?? null);
          setSelectedColumnId(created.tables[0]?.columns[0]?.id ?? null);
        }}
        onDeleteProject={(id) => {
          setOpenTabIds((prev) => prev.filter((tid) => tid !== id));
          setProjects((prev) => {
            const next = prev.filter((p) => p.id !== id);
            if (activeProjectId === id && next[0]) {
              setActiveProjectId(next[0].id);
            }
            return next;
          });
          fetch(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
        }}
        onExportSql={() =>
          downloadTextFile(
            generateFullSql(activeProject),
            `${activeProject.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.sql`,
            'text/sql'
          )
        }
        onExportJson={() =>
          downloadTextFile(
            generateJsonExport(activeProject),
            `${activeProject.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.json`,
            'application/json'
          )
        }
        onExportCsv={() =>
          downloadTextFile(
            generateCsvExport(activeProject, selectedTableId ?? undefined),
            `${activeProject.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.csv`,
            'text/csv'
          )
        }
        onExportHtml={() =>
          downloadTextFile(
            generateHtmlPreview(activeProject),
            `${activeProject.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.html`,
            'text/html'
          )
        }
        onExportDiagramPng={handleExportDiagramPng}
        onImportFile={handleImportFile}
      />

      <AiSchemaModal
        isOpen={aiModalOpen}
        project={activeProject}
        liveActivityLog={liveActivityLog}
        onClose={() => setAiModalOpen(false)}
        onGenerated={handleAiGenerated}
        onInstantHtmlAnalyzed={handleInstantHtmlAnalyzed}
      />

      <AiConnectionsModal
        isOpen={aiConnectionsModalOpen}
        project={activeProject}
        onClose={() => setAiConnectionsModalOpen(false)}
        onApplyPlan={(plan: AiConnectionsPlan) => {
          const result = applyAiConnectionsPlan(activeProject, plan);
          commitProjectChange(() => result.project);
          showBanner(
            'info',
            `Applied AI Connections: +${result.stats.pksAdded} PKs, +${result.stats.uniquesAdded} Unique keys, +${result.stats.relationshipsAdded} connections.`
          );
        }}
      />

      <AddImageModal
        key={
          addImageModalTarget
            ? `${addImageModalTarget.tableId}_${addImageModalTarget.columnId}_${addImageModalTarget.rowId ?? 'hdr'}`
            : 'closed'
        }
        isOpen={Boolean(addImageModalTarget)}
        table={
          addImageModalTarget
            ? activeProject.tables.find((t) => t.id === addImageModalTarget.tableId)
            : undefined
        }
        column={
          addImageModalTarget
            ? activeProject.tables
                .find((t) => t.id === addImageModalTarget.tableId)
                ?.columns.find((c) => c.id === addImageModalTarget.columnId)
            : undefined
        }
        initialRowId={addImageModalTarget?.rowId}
        onClose={() => setAddImageModalTarget(null)}
        onConfirm={(rowId, locationPath, dataUrl) => {
          if (addImageModalTarget) {
            handleConfirmAddImage(
              addImageModalTarget.tableId,
              addImageModalTarget.columnId,
              rowId,
              locationPath,
              dataUrl
            );
          }
        }}
      />

      <FolderSummaryModal
        stats={folderSummaryStats}
        onClose={() => setFolderSummaryStats(null)}
        onLinkTotalProject={handleLinkTotalProject}
      />

      <LiveLinkModal
        isOpen={liveLinkModalOpen}
        project={activeProject}
        selectedTableId={selectedTableId}
        initialMode={liveLinkModalInitialMode}
        onClose={() => setLiveLinkModalOpen(false)}
        onApplyLinkProject={(nextProj, tblId, message) => {
          commitProjectChange(() => nextProj);
          setSelectedTableId(tblId);
          const tbl = nextProj.tables.find((t) => t.id === tblId);
          setSelectedColumnId(tbl?.columns[0]?.id ?? null);
          recordLiveActivity('link', message, tbl?.name);
          showBanner('info', message);
        }}
        onLiveRowInserted={(tableId, row, message) => {
          const targetTbl = activeProject.tables.find((t) => t.id === tableId);
          commitProjectChange((p) => ({
            ...p,
            tables: p.tables.map((t) =>
              t.id === tableId
                ? {
                    ...t,
                    showRowsOnCanvas: true,
                    rows: [...t.rows, row],
                  }
                : t
            ),
          }));
          setSelectedTableId(tableId);
          triggerRowFlash([row.id]);
          recordLiveActivity('order', message, targetTbl?.name);
          showBanner('info', message);
        }}
      />

      <ErdLegendModal
        isOpen={erdLegendModalOpen}
        project={activeProject}
        fkConnectedOnly={fkConnectedOnly}
        onToggleFkConnectedOnly={() => setFkConnectedOnly((v) => !v)}
        onClose={() => setErdLegendModalOpen(false)}
      />

      <MysqlServerModal
        isOpen={mysqlModalOpen}
        project={activeProject}
        liveActivityLog={liveActivityLog}
        onClose={() => setMysqlModalOpen(false)}
        onUpdateMysqlObjects={(next: MysqlObjectsConfig, summary: string) => {
          commitProjectChange((p) => ({ ...p, mysqlObjects: next }));
          recordLiveActivity('server_query', summary);
          showBanner('info', summary);
        }}
        onSwitchToMysqlDialect={() => {
          commitProjectChange((p) => ({ ...p, dialect: 'mysql' }));
          recordLiveActivity('server_query', 'Switched active database engine dialect to MySQL 8.4');
          showBanner('info', 'Switched active SQL dialect to MySQL.');
        }}
        onRecordQueryEvent={(sqlText: string, message: string) => {
          recordLiveActivity('server_query', `${sqlText.split('\n')[0]} -> ${message}`);
        }}
      />

      <LiveVoiceDrawer
        isVoiceActive={liveVoiceActive}
        isPopupOpen={liveVoicePopupOpen}
        project={activeProject}
        aiSettings={aiEngineSettings}
        serverGeminiReady={serverGeminiReady}
        previewContext={voicePreviewContext}
        voiceLanguage={voiceLanguage}
        onVoiceLanguageChange={setVoiceLanguage}
        onSwitchAiMode={(nextMode) => {
          try {
            localStorage.setItem('jarvis_ai_mode_explicit_v2', '1');
            localStorage.setItem('jarvis_ai_mode_explicit_v1', '1');
          } catch {
            // ignore
          }
          setAiEngineSettings((prev) => ({ ...prev, mode: nextMode }));
        }}
        onClosePopup={() => setLiveVoicePopupOpen(false)}
        onStatusChange={setLiveVoiceStatus}
        onExecuteVoiceTool={handleExecuteVoiceTool}
      />

      <QuickTextChatPopup
        isOpen={quickTextChatOpen}
        project={activeProject}
        aiSettings={aiEngineSettings}
        voiceLanguage={voiceLanguage}
        previewContext={voicePreviewContext}
        onClose={() => setQuickTextChatOpen(false)}
        onOpenSettings={() => {
          setQuickTextChatOpen(false);
          setAiSettingsInitialTab('ai');
          setAiSettingsModalOpen(true);
        }}
        onExecuteTool={handleExecuteVoiceTool}
      />

      <ProjectIntelligenceModal
        isOpen={projectIntelOpen}
        initialTab={projectIntelTab}
        project={activeProject}
        analyzedFiles={analyzedFiles}
        folderStats={folderSummaryStats}
        appliedFindingIds={appliedFindingIds}
        repairedHistory={repairedHistory}
        onApplyFindingRepair={handleApplyFindingRepair}
        onRollbackRepair={handleRollbackRepair}
        onSelectModule={(mod) => {
          setActiveModule(mod);
          setActiveView('designer');
        }}
        onClose={() => setProjectIntelOpen(false)}
      />

      <TimeMachineDiffModal
        isOpen={timeMachineOpen}
        project={activeProject}
        selectedTableId={selectedTableId}
        snapshots={activeProjectSnapshots}
        onSaveSnapshot={handleSaveSnapshot}
        onRestoreSnapshot={handleRestoreSnapshot}
        onGenerateRows={handleGenerateSyntheticRows}
        onClose={() => setTimeMachineOpen(false)}
      />

      <PerformanceAnalyticsModal
        isOpen={perfModalOpen}
        project={activeProject}
        analyzedFiles={analyzedFiles}
        folderStats={folderSummaryStats}
        liveActivityLog={liveActivityLog}
        appliedFindingIds={appliedFindingIds}
        onApplyIndexRec={handleApplyIndexRec}
        onDownloadDocs={handleDownloadDocs}
        onClose={() => setPerfModalOpen(false)}
      />

      <McpControlModal
        isOpen={mcpModalOpen}
        project={activeProject}
        onRecordActivity={(summary) => recordLiveActivity('code_sync', summary)}
        onProjectUpdated={(nextProj, summary) => {
          commitProjectChange(() => nextProj);
          recordLiveActivity('code_sync', summary);
          showBanner('info', summary);
        }}
        onClose={() => setMcpModalOpen(false)}
      />

      <UserProfileModal
        isOpen={userProfileModalOpen}
        profile={userProfile}
        onClose={() => setUserProfileModalOpen(false)}
        onSave={(updated) => {
          setUserProfile(updated);
          showBanner('info', `Updated profile for "${updated.name}".`);
        }}
      />

      <HackerSecurityTeamModal
        isOpen={hackerModalOpen}
        project={activeProject}
        onClose={() => setHackerModalOpen(false)}
        onHardenDatabase={(patchedProject) => {
          commitProjectChange(() => patchedProject);
          recordLiveActivity('code_sync', 'AI Hacker Team hardened active tables & fixed SQLi vectors');
          showBanner('info', 'Security Pentester hardened schema & resolved SQL injection vectors.');
        }}
      />

      <AiModelSettingsModal
        isOpen={aiSettingsModalOpen}
        initialTab={aiSettingsInitialTab}
        settings={aiEngineSettings}
        userProfile={userProfile}
        onUpdateUserProfile={(updated) => {
          setUserProfile(updated);
          showBanner('info', `Signed in as "${updated.name}".`);
        }}
        onClose={() => setAiSettingsModalOpen(false)}
        onSave={(next) => {
          try {
            localStorage.setItem('jarvis_ai_mode_explicit_v2', '1');
            localStorage.setItem('jarvis_ai_mode_explicit_v1', '1');
          } catch {
            // ignore
          }
          setAiEngineSettings(next);
          const label =
            next.mode === 'ollama'
              ? `Ollama (${next.ollamaModel || 'local'})`
              : next.mode === 'gemini'
                ? 'Gemini Live'
                : 'Offline Local Voice (No API Key)';
          showBanner('info', `Saved settings · Active brain: ${label}.`);
        }}
      />

      <AiErrorFixerModal
        isOpen={aiAgentModalOpen}
        project={activeProject}
        analyzedFiles={analyzedFiles}
        validationIssues={validationIssues}
        activeErrorBanner={bannerMessage?.type === 'error' ? bannerMessage.text : null}
        onRunningChange={setAiAgentRunning}
        onApplyFixedProject={(nextProject, summary) => {
          commitProjectChange(() => nextProject);
          recordLiveActivity('code_sync', summary);
          showBanner('info', summary);
        }}
        onClose={() => setAiAgentModalOpen(false)}
      />

      <QrDownloadModal
        isOpen={qrModalOpen}
        project={activeProject}
        onClose={() => setQrModalOpen(false)}
      />

      <InstallAppModal
        isOpen={installModalOpen}
        onClose={() => setInstallModalOpen(false)}
        canPromptInstall={pwaInstall.canPromptInstall}
        isInstalled={pwaInstall.isInstalled}
        platform={pwaInstall.platform}
        onPromptInstall={pwaInstall.promptInstall}
        onOpenMobilePreview={() => setUiModeOverride('mobile')}
        onOpenQrDownload={() => setQrModalOpen(true)}
      />

      {useMobileUi && (
        <input
          id="mobile-studio-import-file-input"
          name="mobileImportProjectFile"
          ref={fileInputRef}
          type="file"
          accept=".html,.htm,.tsx,.jsx,.css,.js,.ts,.csv,.json,.sql,.txt"
          aria-label="Import schema or code file"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              handleImportFile(file);
              e.target.value = '';
            }
          }}
        />
      )}
    </div>
  );
}
