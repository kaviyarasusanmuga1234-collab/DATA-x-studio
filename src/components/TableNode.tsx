import React, { memo, useState } from 'react';
import { Handle, Node, NodeProps, NodeResizer, Position } from '@xyflow/react';
import { Columns3, Download, GripVertical, Image as ImageIcon, Link2, Plus, Rows3, Table2, Trash2 } from 'lucide-react';
import { CellValue, ColumnSchema, TableSchema } from '../types/schema';
import { resolveTableImageSrc } from '../engine/imageResolver';
import { SafeImage } from './SafeImage';

export interface TableNodeData extends Record<string, unknown> {
  table: TableSchema;
  isSelected: boolean;
  selectedColumnId: string | null;
  connectingFrom: { tableId: string; tableName: string; columnId: string; columnName: string } | null;
  isSearchActive: boolean;
  isSearchMatch: boolean;
  searchQuery?: string;
  flashingRowIds?: string[];
  onSelectTable: (tableId: string, additive?: boolean) => void;
  onSelectColumn: (tableId: string, columnId: string) => void;
  onAddColumn: (tableId: string) => void;
  onAddRow: (tableId: string) => void;
  onDeleteRow: (tableId: string, rowId: string) => void;
  onUpdateCell: (tableId: string, rowId: string, columnId: string, value: CellValue) => void;
  onRenameTable: (tableId: string, newName: string) => void;
  onRenameColumn: (tableId: string, columnId: string, newName: string) => void;
  onResizeTable: (tableId: string, width: number, height?: number) => void;
  onTableContextMenu: (e: React.MouseEvent, tableId: string) => void;
  onColumnContextMenu: (e: React.MouseEvent, tableId: string, columnId: string, rowId?: string) => void;
  onColumnLinkClick?: (tableId: string, columnId: string) => void;
  onOpenAddImage?: (tableId: string, columnId: string, rowId?: string) => void;
  onExportTable?: (tableId: string) => void;
}

export type TableFlowNode = Node<TableNodeData, 'tableNode'>;

function TableNodeComponent({ data, selected }: NodeProps<TableFlowNode>) {
  const {
    table,
    isSelected,
    selectedColumnId,
    connectingFrom,
    isSearchActive,
    isSearchMatch,
    searchQuery,
    flashingRowIds,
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
  } = data;

  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(table.name);
  const [isHovered, setIsHovered] = useState(false);

  const alignClass =
    table.textAlign === 'center'
      ? 'text-center'
      : table.textAlign === 'right'
        ? 'text-right'
        : 'text-left';

  const commitTitle = () => {
    const trimmed = titleDraft.trim();
    if (trimmed && trimmed !== table.name) {
      onRenameTable(table.id, trimmed);
    } else {
      setTitleDraft(table.name);
    }
    setEditingTitle(false);
  };

  const highlightRing =
    isSearchActive && isSearchMatch
      ? 'ring-2 ring-cyan-400 shadow-xl shadow-cyan-500/25'
      : isSelected || selected
        ? 'ring-2 ring-violet-500/75 shadow-[0_0_24px_rgba(124,58,237,0.22)]'
        : 'shadow-slate-950/35';

  const dimClass = isSearchActive && !isSearchMatch ? 'opacity-35' : 'opacity-100';

  return (
    <div
      data-testid={`table-node-${table.name}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onClick={(e) => {
        e.stopPropagation();
        onSelectTable(table.id, e.shiftKey || e.ctrlKey || e.metaKey);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onTableContextMenu(e, table.id);
      }}
      style={{
        borderColor: isSearchActive && isSearchMatch ? '#22d3ee' : isSelected || selected ? '#8b5cf6' : table.borderColor,
        width: '100%',
        height: table.height ? '100%' : 'auto',
        minWidth: 220,
        minHeight: 110,
      }}
      className={`relative flex flex-col rounded-xl border bg-white/95 dark:bg-[#0E1120]/95 backdrop-blur-md shadow-xl transition-all duration-200 hover:scale-[1.01] ${highlightRing} ${dimClass}`}
    >
      <NodeResizer
        minWidth={240}
        minHeight={110}
        maxWidth={1800}
        maxHeight={1200}
        isVisible={isSelected || selected || isHovered}
        lineClassName="!border-violet-400"
        handleClassName="!w-3 !h-3 !bg-violet-500 !border-2 !border-white dark:!border-[#070912] !rounded-sm"
        onResizeEnd={(_event, params) => {
          onResizeTable(table.id, Math.round(params.width), Math.round(params.height));
        }}
      />

      {/* Edge connection handles per column distributed along left & right edges */}
      {table.columns.map((col, idx) => {
        const topOffset = 54 + idx * 14;
        return (
          <React.Fragment key={`handles-${col.id}`}>
            <Handle
              type="target"
              position={Position.Left}
              id={`tgt-left-${col.id}`}
              style={{ top: topOffset }}
              className="!w-2.5 !h-2.5 !bg-sky-500 !border-2 !border-white dark:!border-slate-900 opacity-75 hover:opacity-100"
            />
            <Handle
              type="source"
              position={Position.Left}
              id={`src-left-${col.id}`}
              style={{ top: topOffset }}
              className="!w-2.5 !h-2.5 !bg-violet-500 !border-2 !border-white dark:!border-slate-900 opacity-0 hover:opacity-100"
            />
            <Handle
              type="target"
              position={Position.Right}
              id={`tgt-right-${col.id}`}
              style={{ top: topOffset }}
              className="!w-2.5 !h-2.5 !bg-sky-500 !border-2 !border-white dark:!border-slate-900 opacity-0 hover:opacity-100"
            />
            <Handle
              type="source"
              position={Position.Right}
              id={`src-right-${col.id}`}
              style={{ top: topOffset }}
              className="!w-2.5 !h-2.5 !bg-violet-500 !border-2 !border-white dark:!border-slate-900 opacity-75 hover:opacity-100"
            />
          </React.Fragment>
        );
      })}

      {/* Clean Table Header: grab to drag + explicit Add Column & Add Row buttons */}
      <div
        style={{
          borderBottomColor: `${table.borderColor}40`,
          background: `linear-gradient(135deg, ${table.accentColor}22, transparent 70%)`,
        }}
        title="Grab & drag to move table"
        className="flex items-center justify-between gap-2 px-3 py-2.5 border-b rounded-t-[11px] cursor-grab active:cursor-grabbing select-none shrink-0"
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <GripVertical
            className="w-3.5 h-3.5 text-slate-400 shrink-0"
            aria-hidden="true"
          />
          <Table2
            className="w-4 h-4 shrink-0"
            style={{ color: table.accentColor }}
            aria-hidden="true"
          />
          {typeof table.stepOrder === 'number' && (
            <span
              data-testid={`table-step-${table.name}`}
              className="text-[11px] font-mono tabular-nums text-sky-600 dark:text-sky-400 shrink-0"
            >
              Step {table.stepOrder} ·
            </span>
          )}
          {editingTitle ? (
            <input
              type="text"
              value={titleDraft}
              autoFocus
              aria-label={`Rename table ${table.name}`}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitTitle();
                if (e.key === 'Escape') {
                  setTitleDraft(table.name);
                  setEditingTitle(false);
                }
              }}
              className="nodrag w-full px-1.5 py-0.5 text-sm font-semibold rounded bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-sky-400 focus:outline-none"
            />
          ) : (
            <button
              type="button"
              onDoubleClick={(e) => {
                e.stopPropagation();
                setTitleDraft(table.name);
                setEditingTitle(true);
              }}
              title="Double-click to rename table"
              className={`text-sm font-semibold text-slate-900 dark:text-slate-100 truncate hover:text-sky-600 dark:hover:text-sky-300 focus:outline-none ${alignClass}`}
            >
              {table.name}
            </button>
          )}
          {table.pageRoute && (
            <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 truncate shrink-0">
              {table.pageRoute}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAddColumn(table.id);
            }}
            aria-label={`Add Column to ${table.name}`}
            className="nodrag flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80 text-slate-700 dark:text-slate-200 hover:border-sky-400 hover:text-sky-600 dark:hover:text-sky-300 transition-colors whitespace-nowrap"
          >
            <Columns3 className="w-3 h-3" />
            <span>Add Column</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAddRow(table.id);
            }}
            aria-label={`Add Row to ${table.name}`}
            className="nodrag flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition-colors whitespace-nowrap"
          >
            <Rows3 className="w-3 h-3" />
            <span>Add Row</span>
          </button>
          {onExportTable && (
            <button
              type="button"
              data-testid={`export-table-btn-${table.name}`}
              onClick={(e) => {
                e.stopPropagation();
                onExportTable(table.id);
              }}
              title={`Export ${table.name} (SQL & JSON)`}
              aria-label={`Export table ${table.name}`}
              className="nodrag flex items-center justify-center p-1.5 rounded-md border border-sky-500/40 bg-sky-500/10 text-sky-600 dark:text-sky-300 hover:bg-sky-500/20 transition-colors"
            >
              <Download className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Pure Clean Editable Table Grid (No VARCHAR / INT clutter) */}
      <div
        data-testid={`table-grid-wrap-${table.name}`}
        className={`nodrag flex-1 rounded-b-[11px] ${table.height ? 'overflow-auto' : 'overflow-visible'}`}
      >
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-slate-100/90 dark:bg-[#111529] border-b border-slate-200 dark:border-[#202542]">
              {table.columns.map((col: ColumnSchema) => {
                const isColSelected = isSelected && selectedColumnId === col.id;
                const isOrigin =
                  connectingFrom?.tableId === table.id && connectingFrom?.columnId === col.id;
                const isConnected = col.isForeignKey || col.isPrimaryKey;
                const q = searchQuery?.trim().toLowerCase() ?? '';
                const isColSearchMatch = Boolean(q && col.name.toLowerCase().includes(q));

                return (
                  <th
                    key={col.id}
                    data-testid={`column-header-${table.name}-${col.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (onColumnLinkClick && connectingFrom) {
                        onColumnLinkClick(table.id, col.id);
                      } else {
                        onSelectColumn(table.id, col.id);
                      }
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onColumnContextMenu(e, table.id, col.id);
                    }}
                    className={`p-0 border-r last:border-r-0 border-slate-200 dark:border-slate-800 min-w-[126px] transition-colors ${
                      isOrigin
                        ? 'bg-violet-500/25'
                        : isColSearchMatch
                          ? 'bg-cyan-500/25 ring-1 ring-inset ring-cyan-400'
                          : isColSelected
                            ? 'bg-sky-500/15'
                            : 'hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <div className="flex items-center gap-1 px-2 py-1.5">
                      {isConnected && (
                        <Link2
                          className={`w-3 h-3 shrink-0 ${
                            col.isForeignKey ? 'text-violet-400' : 'text-sky-400'
                          }`}
                          aria-hidden="true"
                        />
                      )}
                      {col.isImage && (
                        <ImageIcon
                          className="w-3 h-3 shrink-0 text-emerald-400"
                          aria-hidden="true"
                        />
                      )}
                      <input
                        id={`col-name-${table.id}-${col.id}`}
                        name={`colName_${table.id}_${col.id}`}
                        type="text"
                        value={col.name}
                        aria-label={`Column name ${col.name} in ${table.name}`}
                        onFocus={() => onSelectColumn(table.id, col.id)}
                        onChange={(e) => onRenameColumn(table.id, col.id, e.target.value)}
                        className={`w-full bg-transparent text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:text-sky-600 dark:focus:text-sky-300 ${alignClass}`}
                      />
                    </div>
                  </th>
                );
              })}
              <th className="w-7 bg-slate-100/90 dark:bg-slate-950/90" />
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
            {table.rows.length === 0 ? (
              <tr>
                <td
                  colSpan={table.columns.length + 1}
                  className="px-3 py-4 text-center text-xs text-slate-500 dark:text-slate-400"
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onAddRow(table.id);
                    }}
                    className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline font-medium"
                  >
                    <Plus className="w-3.5 h-3.5" /> Click Add Row to enter data
                  </button>
                </td>
              </tr>
            ) : (
              table.rows.map((row, rIdx) => {
                const isFlashing = Boolean(flashingRowIds?.includes(row.id));
                return (
                <tr
                  key={row.id}
                  data-row-flashing={isFlashing ? 'true' : undefined}
                  className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors ${
                    isFlashing ? 'jarvis-row-flash' : ''
                  }`}
                >
                  {table.columns.map((col) => {
                    const rawVal = row.values[col.id];
                    const strVal = rawVal === null || rawVal === undefined ? '' : String(rawVal);
                    const isImageCol =
                      Boolean(col.isImage) || /^(image|photo|img|pic|thumbnail)/i.test(col.name.trim());
                    const previewSrc = isImageCol
                      ? resolveTableImageSrc(strVal, table.imageAssets)
                      : undefined;

                    return (
                      <td
                        key={col.id}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onColumnContextMenu(e, table.id, col.id, row.id);
                        }}
                        className="p-0 border-r border-slate-200/80 dark:border-slate-800/80"
                      >
                        {previewSrc ? (
                          <div className="flex items-center gap-2 px-2 py-1 min-w-[140px]">
                            <SafeImage
                              src={previewSrc}
                              alt={strVal || col.name}
                              className="w-8 h-8 rounded object-cover border border-slate-300 dark:border-slate-700 shrink-0"
                              fallback={
                                <span className="w-8 h-8 rounded border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-400 inline-flex items-center justify-center shrink-0">
                                  <ImageIcon className="w-3.5 h-3.5" />
                                </span>
                              }
                            />
                            <input
                              id={`cell-${table.id}-${row.id}-${col.id}`}
                              name={`cell_${table.id}_${row.id}_${col.id}`}
                              type="text"
                              value={strVal}
                              aria-label={`${table.name} row ${rIdx + 1} ${col.name}`}
                              onFocus={() => onSelectColumn(table.id, col.id)}
                              onChange={(e) => onUpdateCell(table.id, row.id, col.id, e.target.value)}
                              className="w-full min-w-[60px] bg-transparent text-[11px] font-mono text-slate-700 dark:text-slate-200 focus:outline-none"
                            />
                            {onOpenAddImage && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenAddImage(table.id, col.id, row.id);
                                }}
                                title="Change image file/folder"
                                aria-label={`Change image for ${table.name} row ${rIdx + 1}`}
                                className="p-1 rounded text-slate-400 hover:text-emerald-400 shrink-0"
                              >
                                <ImageIcon className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="flex items-center">
                            <input
                              id={`cell-${table.id}-${row.id}-${col.id}`}
                              name={`cell_${table.id}_${row.id}_${col.id}`}
                              type="text"
                              value={strVal}
                              placeholder={isImageCol ? 'Image path...' : 'Type value...'}
                              aria-label={`${table.name} row ${rIdx + 1} ${col.name}`}
                              onFocus={() => onSelectColumn(table.id, col.id)}
                              onChange={(e) => {
                                const val = e.target.value;
                                const parsed: CellValue =
                                  val !== '' && /^-?\d+(\.\d+)?$/.test(val.trim())
                                    ? Number(val)
                                    : val;
                                onUpdateCell(table.id, row.id, col.id, parsed);
                              }}
                              className={`w-full min-w-[110px] px-2.5 py-1.5 bg-transparent text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400/50 focus:bg-sky-500/10 focus:outline-none ${alignClass}`}
                            />
                            {isImageCol && onOpenAddImage && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenAddImage(table.id, col.id, row.id);
                                }}
                                title="Pick image from file or folder"
                                aria-label={`Pick image for ${table.name} row ${rIdx + 1}`}
                                className="mr-1.5 p-1 rounded text-emerald-500 hover:bg-emerald-500/15 shrink-0"
                              >
                                <ImageIcon className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    );
                  })}
                  <td className="px-1 text-center">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteRow(table.id, row.id);
                      }}
                      aria-label={`Delete row ${rIdx + 1} from ${table.name}`}
                      className="text-slate-400 hover:text-rose-500 p-1"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </td>
                </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      {/* Subtle bottom-right corner resize grip cue */}
      <div
        className="pointer-events-none absolute bottom-1 right-1 w-2.5 h-2.5 border-r-2 border-b-2 border-slate-400/50 rounded-br-sm"
        aria-hidden="true"
      />
    </div>
  );
}

export const TableNode = memo(TableNodeComponent);
