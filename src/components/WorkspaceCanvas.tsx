import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Connection,
  MarkerType,
  MiniMap,
  OnNodesChange,
  Panel,
  ReactFlow,
  useReactFlow,
  useViewport,
} from '@xyflow/react';
import {
  AlertCircle,
  CheckCircle2,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Minus,
  PanelLeftOpen,
  PanelRightOpen,
  PanelTopOpen,
  Plus,
  Sparkles,
  Trash2,
  Wand2,
  Wrench,
  X,
} from 'lucide-react';
import {
  CellValue,
  DatabaseProject,
  DetectedRelationship,
  RelationshipSchema,
  TableSchema,
} from '../types/schema';
import { TableFlowNode, TableNode, TableNodeData } from './TableNode';
import { RelationshipEdge, RelationshipFlowEdge } from './RelationshipEdge';
import {
  filterFkConnectedTablesAndRelationships,
  getRelationshipColorPalette,
} from '../engine/layoutUtils';

const nodeTypes = { tableNode: TableNode };
const edgeTypes = { relationshipEdge: RelationshipEdge };

export interface CanvasZoomCommand {
  type: 'in' | 'out' | 'fit' | 'reset';
  nonce: number;
}

interface WorkspaceCanvasProps {
  project: DatabaseProject;
  theme: 'dark' | 'light';
  selectedTableId: string | null;
  selectedTableIds: string[];
  selectedColumnId: string | null;
  selectedRelationshipId: string | null;
  connectingFrom: {
    tableId: string;
    tableName: string;
    columnId: string;
    columnName: string;
  } | null;
  searchQuery: string;
  fkConnectedOnly?: boolean;
  onDisableFkFilter?: () => void;
  onOpenErdLegend?: () => void;
  flashingRowIds?: string[];
  showMiniMap: boolean;
  onToggleMiniMap: () => void;
  zoomCommand: CanvasZoomCommand | null;
  onZoomStateChange: (zoomPercent: number, isFit: boolean) => void;
  detectedRelationships: DetectedRelationship[];
  onApplyDetectedRelationship: (det: DetectedRelationship) => void;
  bannerMessage: { type: 'error' | 'info'; text: string } | null;
  onDismissBanner: () => void;
  onSelectTable: (tableId: string | null, additive?: boolean) => void;
  onSelectColumn: (tableId: string, columnId: string) => void;
  onSelectRelationship: (relId: string | null) => void;
  onUpdateTablePosition: (tableId: string, pos: { x: number; y: number }) => void;
  onResizeTable: (tableId: string, width: number, height?: number) => void;
  onAddColumn: (tableId: string) => void;
  onAddRow: (tableId: string) => void;
  onDeleteRow: (tableId: string, rowId: string) => void;
  onUpdateCell: (tableId: string, rowId: string, columnId: string, value: CellValue) => void;
  onRenameTable: (tableId: string, newName: string) => void;
  onRenameColumn: (tableId: string, columnId: string, newName: string) => void;
  onTableContextMenu: (e: React.MouseEvent, tableId: string) => void;
  onColumnContextMenu: (e: React.MouseEvent, tableId: string, columnId: string, rowId?: string) => void;
  onColumnLinkClick: (tableId: string, columnId: string) => void;
  onOpenAddImage: (tableId: string, columnId: string, rowId?: string) => void;
  onExportTable?: (tableId: string) => void;
  onFixBannerError?: () => void;
  onOpenAiAgent?: () => void;
  onConnectColumns: (
    sourceTableId: string,
    sourceColumnId: string,
    targetTableId: string,
    targetColumnId: string
  ) => void;
  onDropComponent: (componentType: string, position: { x: number; y: number }, templateId?: string) => void;
  onCancelConnectMode: () => void;
  onNodeDragStopResolve: (tableId: string, position: { x: number; y: number }) => void;
  onDeleteSelectedTables: () => void;
  menuBarOpen: boolean;
  onShowMenuBar: () => void;
  leftSidebarOpen: boolean;
  onShowLeftSidebar: () => void;
  rightSidebarOpen: boolean;
  onShowRightSidebar: () => void;
  hideDesktopControls?: boolean;
}

export function WorkspaceCanvas({
  project,
  theme,
  selectedTableId,
  selectedTableIds,
  selectedColumnId,
  selectedRelationshipId,
  connectingFrom,
  searchQuery,
  fkConnectedOnly = false,
  onDisableFkFilter,
  onOpenErdLegend,
  flashingRowIds,
  showMiniMap,
  onToggleMiniMap,
  zoomCommand,
  onZoomStateChange,
  detectedRelationships,
  onApplyDetectedRelationship,
  bannerMessage,
  onDismissBanner,
  onSelectTable,
  onSelectColumn,
  onSelectRelationship,
  onUpdateTablePosition,
  onResizeTable,
  onAddColumn,
  onAddRow,
  onDeleteRow,
  onUpdateCell,
  onRenameTable,
  onRenameColumn,
  onTableContextMenu,
  onColumnContextMenu,
  onColumnLinkClick,
  onOpenAddImage,
  onExportTable,
  onFixBannerError,
  onOpenAiAgent,
  onConnectColumns,
  onDropComponent,
  onCancelConnectMode,
  onNodeDragStopResolve,
  onDeleteSelectedTables,
  menuBarOpen,
  onShowMenuBar,
  leftSidebarOpen,
  onShowLeftSidebar,
  rightSidebarOpen,
  onShowRightSidebar,
  hideDesktopControls = false,
}: WorkspaceCanvasProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const { screenToFlowPosition, fitView, zoomTo } = useReactFlow();
  const { zoom } = useViewport();
  const [isFitViewActive, setIsFitViewActive] = useState(true);
  const lastSearchCenteredRef = useRef<string>('');
  const measuredRef = useRef<Record<string, { width?: number; height?: number }>>({});
  const handlersRef = useRef({
    onSelectTable,
    onSelectColumn,
    onAddColumn,
    onAddRow,
    onDeleteRow,
    onUpdateCell,
    onRenameTable,
    onRenameColumn,
    onResizeTable,
    onTableContextMenu,
    onColumnContextMenu,
    onColumnLinkClick,
    onOpenAddImage,
    onExportTable,
  });
  handlersRef.current = {
    onSelectTable,
    onSelectColumn,
    onAddColumn,
    onAddRow,
    onDeleteRow,
    onUpdateCell,
    onRenameTable,
    onRenameColumn,
    onResizeTable,
    onTableContextMenu,
    onColumnContextMenu,
    onColumnLinkClick,
    onOpenAddImage,
    onExportTable,
  };

  const zoomPercent = Math.round(zoom * 100);

  useEffect(() => {
    onZoomStateChange(zoomPercent, isFitViewActive);
  }, [zoomPercent, isFitViewActive, onZoomStateChange]);

  const handleToggleFitToScreen = useCallback(() => {
    if (isFitViewActive) {
      zoomTo(1, { duration: 220 });
      setIsFitViewActive(false);
    } else {
      fitView({ padding: 0.2, duration: 220 });
      setIsFitViewActive(true);
    }
  }, [fitView, isFitViewActive, zoomTo]);

  // Execute Zoom +/-/Fit commands dispatched from the top menu bar
  useEffect(() => {
    if (!zoomCommand) return;
    if (zoomCommand.type === 'in') {
      setIsFitViewActive(false);
      const nextZoom = Math.min(2, Number((zoom + 0.15).toFixed(2)));
      zoomTo(nextZoom, { duration: 120 });
    } else if (zoomCommand.type === 'out') {
      setIsFitViewActive(false);
      const nextZoom = Math.max(0.25, Number((zoom - 0.15).toFixed(2)));
      zoomTo(nextZoom, { duration: 120 });
    } else if (zoomCommand.type === 'fit') {
      handleToggleFitToScreen();
    } else if (zoomCommand.type === 'reset') {
      setIsFitViewActive(false);
      zoomTo(1, { duration: 180 });
    }
    // Intentionally trigger only when zoomCommand.nonce changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoomCommand?.nonce]);

  const visibleSchema = useMemo(
    () =>
      filterFkConnectedTablesAndRelationships(
        project.tables,
        project.relationships,
        fkConnectedOnly
      ),
    [project.tables, project.relationships, fkConnectedOnly]
  );

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const isSearchActive = normalizedSearch.length > 0;

  const matchingTables = useMemo(() => {
    if (!isSearchActive) return visibleSchema.tables;
    return visibleSchema.tables.filter(
      (t) =>
        t.name.toLowerCase().includes(normalizedSearch) ||
        t.columns.some((c) => c.name.toLowerCase().includes(normalizedSearch))
    );
  }, [visibleSchema.tables, isSearchActive, normalizedSearch]);

  const matchingIds = useMemo(() => new Set(matchingTables.map((t) => t.id)), [matchingTables]);

  // Instantly highlight and center matching nodes when live search query changes
  useEffect(() => {
    if (!isSearchActive) {
      lastSearchCenteredRef.current = '';
      return;
    }
    if (matchingTables.length === 0) return;
    const key = `${normalizedSearch}:${matchingTables.map((t) => t.id).join(',')}`;
    if (lastSearchCenteredRef.current === key) return;
    lastSearchCenteredRef.current = key;

    setIsFitViewActive(false);
    fitView({
      nodes: matchingTables.map((t) => ({ id: t.id })),
      duration: 260,
      padding: 0.35,
      maxZoom: 1.2,
    });
  }, [isSearchActive, normalizedSearch, matchingTables, fitView]);

  const selectedIdSet = useMemo(() => {
    const s = new Set(selectedTableIds);
    if (selectedTableId) s.add(selectedTableId);
    return s;
  }, [selectedTableId, selectedTableIds]);

  const nodes: TableFlowNode[] = useMemo(
    () =>
      visibleSchema.tables.map((table: TableSchema) => {
        const nodeSelected = selectedIdSet.has(table.id);
        const measured = measuredRef.current[table.id];
        return {
          id: table.id,
          type: 'tableNode',
          position: table.position,
          ...(measured ? { measured } : {}),
          style: {
            width: Math.max(220, table.width),
            ...(table.height ? { height: Math.max(110, table.height) } : {}),
          },
          selected: nodeSelected,
          data: {
            table,
            isSelected: nodeSelected,
            selectedColumnId,
            connectingFrom,
            isSearchActive,
            isSearchMatch: matchingIds.has(table.id),
            searchQuery,
            flashingRowIds,
            onSelectTable: (id: string, additive?: boolean) => handlersRef.current.onSelectTable(id, additive),
            onSelectColumn: (tId: string, cId: string) => handlersRef.current.onSelectColumn(tId, cId),
            onAddColumn: (tId: string) => handlersRef.current.onAddColumn(tId),
            onAddRow: (tId: string) => handlersRef.current.onAddRow(tId),
            onDeleteRow: (tId: string, rId: string) => handlersRef.current.onDeleteRow(tId, rId),
            onUpdateCell: (tId: string, rId: string, cId: string, val: CellValue) =>
              handlersRef.current.onUpdateCell(tId, rId, cId, val),
            onRenameTable: (tId: string, name: string) => handlersRef.current.onRenameTable(tId, name),
            onRenameColumn: (tId: string, cId: string, name: string) =>
              handlersRef.current.onRenameColumn(tId, cId, name),
            onResizeTable: (tId: string, w: number, h?: number) =>
              handlersRef.current.onResizeTable(tId, w, h),
            onTableContextMenu: (e: React.MouseEvent, tId: string) =>
              handlersRef.current.onTableContextMenu(e, tId),
            onColumnContextMenu: (e: React.MouseEvent, tId: string, cId: string, rId?: string) =>
              handlersRef.current.onColumnContextMenu(e, tId, cId, rId),
            onColumnLinkClick: (tId: string, cId: string) =>
              handlersRef.current.onColumnLinkClick(tId, cId),
            onOpenAddImage: (tId: string, cId: string, rId?: string) =>
              handlersRef.current.onOpenAddImage(tId, cId, rId),
            onExportTable: handlersRef.current.onExportTable
              ? (tId: string) => handlersRef.current.onExportTable?.(tId)
              : undefined,
          },
        };
      }),
    [
      visibleSchema.tables,
      selectedIdSet,
      selectedColumnId,
      connectingFrom,
      isSearchActive,
      matchingIds,
      searchQuery,
      flashingRowIds,
    ]
  );

  const edges: RelationshipFlowEdge[] = useMemo(
    () =>
      visibleSchema.relationships.map((rel: RelationshipSchema) => {
        const srcT = visibleSchema.tables.find((t) => t.id === rel.sourceTableId);
        const tgtT = visibleSchema.tables.find((t) => t.id === rel.targetTableId);
        const srcOnRight = (srcT?.position.x ?? 0) > (tgtT?.position.x ?? 0) + 40;
        const palette = getRelationshipColorPalette(rel.type);
        const isRelSelected = selectedRelationshipId === rel.id;
        return {
          id: rel.id,
          type: 'relationshipEdge',
          source: rel.sourceTableId,
          sourceHandle: srcOnRight
            ? `src-left-${rel.sourceColumnId}`
            : `src-right-${rel.sourceColumnId}`,
          target: rel.targetTableId,
          targetHandle: srcOnRight
            ? `tgt-right-${rel.targetColumnId}`
            : `tgt-left-${rel.targetColumnId}`,
          selected: isRelSelected,
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: isRelSelected ? '#22d3ee' : palette.marker,
          },
          data: {
            relationship: rel,
            isSelected: isRelSelected,
            onSelectRelationship: (relId: string) => onSelectRelationship(relId),
          },
        };
      }),
    [visibleSchema.relationships, visibleSchema.tables, selectedRelationshipId, onSelectRelationship]
  );

  const handleNodesChange: OnNodesChange<TableFlowNode> = useCallback(
    (changes) => {
      const list = Array.isArray(changes) ? changes : [];
      for (const ch of list) {
        if (ch.type === 'dimensions' && ch.dimensions) {
          measuredRef.current[ch.id] = {
            width: ch.dimensions.width,
            height: ch.dimensions.height,
          };
        } else if (ch.type === 'position' && ch.position) {
          onUpdateTablePosition(ch.id, ch.position);
        }
      }
    },
    [onUpdateTablePosition]
  );

  const handleConnect = useCallback(
    (conn: Connection) => {
      if (!conn.source || !conn.target || !conn.sourceHandle || !conn.targetHandle) return;
      const sourceColId = conn.sourceHandle.replace(/^(src|tgt)-(left|right)-/, '');
      const targetColId = conn.targetHandle.replace(/^(src|tgt)-(left|right)-/, '');
      onConnectColumns(conn.source, sourceColId, conn.target, targetColId);
    },
    [onConnectColumns]
  );

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const componentType = e.dataTransfer.getData('application/jarvis-component');
    const templateId = e.dataTransfer.getData('application/jarvis-template');
    if (!componentType) return;
    const position = screenToFlowPosition({ x: e.clientX, y: e.clientY });
    onDropComponent(componentType, position, templateId || undefined);
  };

  const showContextualStrip =
    !menuBarOpen || selectedIdSet.size > 1 || detectedRelationships.length > 0;

  return (
    <div
      ref={wrapperRef}
      data-testid="workspace-canvas"
      className="relative flex-1 h-full flex flex-col bg-slate-100 dark:bg-[#070912] overflow-hidden"
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      {/* Contextual Canvas Strip (Only visible when menu bar collapsed, multi-selecting, or auto-link available) */}
      {showContextualStrip && (
        <div
          data-export-ignore="true"
          data-testid="canvas-context-strip"
          className="shrink-0 z-20 flex flex-wrap items-center justify-between gap-2 px-3 py-1 border-b border-slate-200 dark:border-slate-800/80 bg-white/95 dark:bg-[#0B1120]/95"
        >
          <div className="flex items-center gap-1.5 flex-wrap">
            {!menuBarOpen && (
              <>
                <button
                  type="button"
                  onClick={onShowMenuBar}
                  aria-label="Show menu bar"
                  className="inline-flex items-center gap-1 h-7 px-2 text-[11px] font-medium rounded-md border border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:border-sky-400 whitespace-nowrap"
                >
                  <PanelTopOpen className="w-3.5 h-3.5" />
                  <span>Menu</span>
                </button>
                {!leftSidebarOpen && (
                  <button
                    type="button"
                    onClick={onShowLeftSidebar}
                    aria-label="Open components panel"
                    className="inline-flex items-center gap-1 h-7 px-2 text-[11px] font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-sky-400 whitespace-nowrap"
                  >
                    <PanelLeftOpen className="w-3.5 h-3.5 text-sky-500" />
                    <span>Components</span>
                  </button>
                )}
                {!rightSidebarOpen && (
                  <button
                    type="button"
                    onClick={onShowRightSidebar}
                    aria-label="Open editing properties panel"
                    className="inline-flex items-center gap-1 h-7 px-2 text-[11px] font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-sky-400 whitespace-nowrap"
                  >
                    <PanelRightOpen className="w-3.5 h-3.5 text-violet-500" />
                    <span>Properties</span>
                  </button>
                )}
              </>
            )}

            {selectedIdSet.size > 1 && (
              <div
                data-testid="multi-select-indicator"
                className="inline-flex items-center gap-1.5 h-7 px-2 rounded-md border border-sky-500/40 bg-sky-500/10 text-[11px]"
              >
                <span className="font-mono tabular-nums text-sky-700 dark:text-sky-300 font-medium">
                  {selectedIdSet.size} selected
                </span>
                <button
                  type="button"
                  data-testid="delete-selected-tables-btn"
                  onClick={onDeleteSelectedTables}
                  aria-label="Delete selected tables"
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-300 hover:bg-rose-500/25 font-medium whitespace-nowrap"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Delete</span>
                </button>
              </div>
            )}

            {detectedRelationships.length > 0 && (
              <button
                type="button"
                onClick={() => onApplyDetectedRelationship(detectedRelationships[0])}
                className="inline-flex items-center gap-1 h-7 px-2 text-[11px] font-medium rounded-md border border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-200 hover:bg-violet-500/20 transition-colors whitespace-nowrap shrink-0"
              >
                <Wand2 className="w-3 h-3" />
                <span>
                  Link {detectedRelationships[0].sourceTableName}.{detectedRelationships[0].sourceColumnName} →{' '}
                  {detectedRelationships[0].targetTableName}
                </span>
              </button>
            )}
          </div>

          {!menuBarOpen && (
            <button
              type="button"
              onClick={onToggleMiniMap}
              className="inline-flex items-center gap-1 h-7 px-2 text-[11px] font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-sky-400 whitespace-nowrap"
            >
              <MapIcon className="w-3.5 h-3.5 text-sky-500" />
              <span>{showMiniMap ? 'Hide Map' : 'Mapping'}</span>
            </button>
          )}
        </div>
      )}

      {/* Main Canvas Stage */}
      <div className="relative flex-1 min-h-0 bg-[radial-gradient(circle_at_top,_rgba(124,58,237,0.06),_transparent_58%)] dark:bg-[radial-gradient(circle_at_top,_rgba(124,58,237,0.1),_transparent_58%)]">
        {/* Interactive Mode / Validation Banner */}
        {(connectingFrom || bannerMessage) && (
          <div
            data-export-ignore="true"
            className="absolute top-3 left-1/2 -translate-x-1/2 z-30 max-w-xl w-[92%] pointer-events-auto"
          >
            {connectingFrom && (
              <div className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-lg border border-violet-500/50 bg-slate-900/95 text-violet-200 text-xs shadow-lg backdrop-blur-md">
                <span>
                  Connecting from <strong>{connectingFrom.tableName}.{connectingFrom.columnName}</strong> — Right-click a target column/cell and click <strong>Connect Here</strong> (or click it).
                </span>
                <button
                  type="button"
                  onClick={onCancelConnectMode}
                  className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 shrink-0"
                >
                  Cancel
                </button>
              </div>
            )}

            {bannerMessage && (
              <div
                role="status"
                data-testid="workspace-banner"
                className={`mt-1 flex items-center justify-between gap-3 px-3.5 py-2 rounded-lg border text-xs shadow-lg backdrop-blur-md ${
                  bannerMessage.type === 'error'
                    ? 'border-rose-500/50 bg-rose-950/90 text-rose-200'
                    : 'border-sky-500/50 bg-slate-900/95 text-sky-200'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {bannerMessage.type === 'error' ? (
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0" />
                  )}
                  <span className="truncate">{bannerMessage.text}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {bannerMessage.type === 'error' && onFixBannerError && (
                    <button
                      type="button"
                      data-testid="banner-inline-fix-btn"
                      onClick={onFixBannerError}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold transition-colors"
                    >
                      <Wrench className="w-3 h-3" />
                      Fix Now
                    </button>
                  )}
                  {bannerMessage.type === 'error' && onOpenAiAgent && (
                    <button
                      type="button"
                      data-testid="banner-ai-agent-btn"
                      onClick={onOpenAiAgent}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-semibold transition-colors"
                    >
                      <Sparkles className="w-3 h-3" />
                      AI Agent
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onDismissBanner}
                    aria-label="Dismiss notification"
                    className="text-slate-300 hover:text-white shrink-0 p-0.5"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={handleNodesChange}
          onNodeDragStop={(_e, node) => {
            onNodeDragStopResolve(node.id, node.position);
          }}
          onConnect={handleConnect}
          onEdgeClick={(_e, edge) => {
            onSelectRelationship(edge.id);
          }}
          onPaneClick={() => {
            onSelectTable(null);
            onSelectRelationship(null);
            if (connectingFrom) onCancelConnectMode();
          }}
          fitView
          fitViewOptions={{ padding: 0.2 }}
          minZoom={0.25}
          maxZoom={2}
          proOptions={{ hideAttribution: true }}
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={22}
            size={1.25}
            color={theme === 'dark' ? '#232845' : '#cbd5e1'}
          />

          {/* Floating Bottom-Left Zoom Capsule (matching Jarvis Code Studio [ Map | - | 22% | + | Fit ]) */}
          {!hideDesktopControls && (
          <Panel
            position="bottom-left"
            data-export-ignore="true"
            className="!m-2 sm:!m-3 flex items-center gap-0.5 sm:gap-1 px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-xl border border-slate-200 dark:border-[#252B48] bg-white/95 dark:bg-[#101324]/95 shadow-xl backdrop-blur-md"
          >
            <button
              type="button"
              onClick={onToggleMiniMap}
              title={showMiniMap ? 'Hide canvas minimap' : 'Show canvas minimap'}
              aria-label="Toggle canvas minimap"
              className={`p-1 sm:p-1.5 rounded-lg transition-colors ${
                showMiniMap
                  ? 'bg-violet-500/20 text-violet-600 dark:text-violet-300'
                  : 'text-slate-500 dark:text-slate-300 hover:text-violet-400 hover:bg-slate-100 dark:hover:bg-[#191E38]'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
            </button>
            <div className="h-3.5 w-px bg-slate-200 dark:bg-[#252B48]" aria-hidden="true" />
            <button
              type="button"
              aria-label="Zoom Out"
              title="Zoom Out"
              onClick={() => {
                setIsFitViewActive(false);
                const nextZoom = Math.max(0.25, Number((zoom - 0.15).toFixed(2)));
                zoomTo(nextZoom, { duration: 120 });
              }}
              className="p-1 sm:p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:text-violet-400 hover:bg-slate-100 dark:hover:bg-[#191E38] transition-colors"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono text-[10.5px] sm:text-[11px] tabular-nums w-8 sm:w-10 text-center text-slate-700 dark:text-slate-200">
              {zoomPercent}%
            </span>
            <button
              type="button"
              aria-label="Zoom In"
              title="Zoom In"
              onClick={() => {
                setIsFitViewActive(false);
                const nextZoom = Math.min(2, Number((zoom + 0.15).toFixed(2)));
                zoomTo(nextZoom, { duration: 120 });
              }}
              className="p-1 sm:p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:text-violet-400 hover:bg-slate-100 dark:hover:bg-[#191E38] transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleToggleFitToScreen}
              title={isFitViewActive ? 'Reset zoom to 100%' : 'Fit all tables to screen'}
              aria-label="Toggle fit to screen"
              data-testid="fit-to-screen-toggle"
              className={`p-1 sm:p-1.5 rounded-lg transition-colors ${
                isFitViewActive
                  ? 'bg-violet-500/20 text-violet-600 dark:text-violet-300'
                  : 'text-slate-600 dark:text-slate-300 hover:text-violet-400 hover:bg-slate-100 dark:hover:bg-[#191E38]'
              }`}
            >
              {isFitViewActive ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          </Panel>
          )}

          {/* Toggleable Minimap Overlay + Floating Bottom-Right ERD Legend Capsule */}
          {!hideDesktopControls && (
          <Panel
            position="bottom-right"
            data-export-ignore="true"
            className="!m-2 sm:!m-3 flex flex-col items-end gap-2"
          >
            {showMiniMap && (
              <div
                data-testid="minimap-panel"
                className="flex flex-col items-end gap-1.5"
              >
                <div
                  data-testid="minimap-zoom-controls"
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-slate-300 dark:border-[#252B48] bg-white/95 dark:bg-[#101324]/95 shadow-lg backdrop-blur-md"
                >
                  <button
                    type="button"
                    aria-label="Zoom out minimap"
                    onClick={() => {
                      setIsFitViewActive(false);
                      const nextZoom = Math.max(0.25, Number((zoom - 0.15).toFixed(2)));
                      zoomTo(nextZoom, { duration: 100 });
                    }}
                    className="p-1 rounded text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#191E38] hover:text-violet-400"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <input
                    type="range"
                    min={25}
                    max={200}
                    step={5}
                    value={Math.min(200, Math.max(25, zoomPercent))}
                    aria-label="Minimap zoom level"
                    data-testid="minimap-zoom-slider"
                    onChange={(e) => {
                      setIsFitViewActive(false);
                      zoomTo(Number(e.target.value) / 100, { duration: 60 });
                    }}
                    className="w-20 h-1.5 accent-cyan-400 cursor-pointer"
                  />
                  <span
                    data-testid="minimap-zoom-readout"
                    className="font-mono text-[11px] tabular-nums w-10 text-center text-slate-700 dark:text-slate-200"
                  >
                    {zoomPercent}%
                  </span>
                  <button
                    type="button"
                    aria-label="Zoom in minimap"
                    onClick={() => {
                      setIsFitViewActive(false);
                      const nextZoom = Math.min(2, Number((zoom + 0.15).toFixed(2)));
                      zoomTo(nextZoom, { duration: 100 });
                    }}
                    className="p-1 rounded text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#191E38] hover:text-violet-400"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                  <div className="h-3.5 w-px bg-slate-200 dark:bg-[#252B48]" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={handleToggleFitToScreen}
                    aria-label="Fit schema to viewport"
                    className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                      isFitViewActive
                        ? 'bg-violet-500/20 text-violet-600 dark:text-violet-300'
                        : 'text-slate-600 dark:text-slate-300 hover:text-violet-400'
                    }`}
                  >
                    {isFitViewActive ? 'Fitted' : 'Fit'}
                  </button>
                </div>

                <MiniMap
                  pannable
                  zoomable
                  nodeColor={(node) => {
                    const tbl = (node.data as TableNodeData | undefined)?.table;
                    return tbl?.accentColor ?? '#8b5cf6';
                  }}
                  maskColor={theme === 'dark' ? 'rgba(7, 9, 18, 0.78)' : 'rgba(241, 245, 249, 0.75)'}
                  className="!static !m-0 !bg-white/95 dark:!bg-[#101324]/95"
                />
              </div>
            )}

            <div className="flex items-center gap-2">
              {project.isTotalProjectLinked && (
                <span
                  data-testid="canvas-total-link-badge"
                  className="hidden sm:flex px-2.5 py-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 backdrop-blur-md shadow-lg items-center gap-1.5 text-[10.5px] font-medium whitespace-nowrap"
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Total Project Linked</span>
                </span>
              )}
              <button
                type="button"
                onClick={onOpenErdLegend}
                data-testid="relationship-color-legend"
                title="Open interactive ERD relationship & symbol legend"
                className="px-2.5 sm:px-3 py-1.5 rounded-xl border border-slate-200 dark:border-[#252B48] bg-white/95 dark:bg-[#101324]/95 hover:border-violet-500 backdrop-blur-md shadow-xl flex items-center gap-2 sm:gap-2.5 text-[10.5px] sm:text-[11px] font-medium text-slate-600 dark:text-slate-300 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span className="hidden sm:inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span>1:1</span>
                </span>
                <span className="hidden sm:inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-sky-500" />
                  <span>1:N</span>
                </span>
                <span className="hidden sm:inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                  <span>M:N</span>
                </span>
                <span className="text-[10.5px] font-semibold text-violet-600 dark:text-violet-300 sm:border-l sm:border-slate-200 sm:dark:border-[#252B48] sm:pl-2">
                  ERD Legend
                </span>
              </button>
            </div>
          </Panel>
          )}
        </ReactFlow>

        {project.tables.length === 0 ? (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="text-center max-w-sm p-6 rounded-xl border border-slate-300 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md pointer-events-auto shadow-sm">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Empty Workspace
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5">
                Click Create Table, Import a file/folder, or click Live Link to build & connect your database.
              </p>
            </div>
          </div>
        ) : (
          fkConnectedOnly &&
          visibleSchema.tables.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="text-center max-w-sm p-5 rounded-xl border border-amber-400/50 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md pointer-events-auto shadow-md space-y-2.5">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  No Foreign-Key Connected Tables
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  None of the current tables are connected with a foreign-key relationship yet.
                </p>
                {onDisableFkFilter && (
                  <button
                    type="button"
                    onClick={onDisableFkFilter}
                    className="px-3 py-1.5 text-xs font-medium rounded-md bg-sky-600 text-white hover:bg-sky-500"
                  >
                    Show All Tables
                  </button>
                )}
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
}
