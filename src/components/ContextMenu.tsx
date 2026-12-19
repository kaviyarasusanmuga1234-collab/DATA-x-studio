import React, { useEffect, useRef } from 'react';
import {
  CheckCircle2,
  Columns3,
  Copy,
  Edit3,
  Image as ImageIcon,
  Link2,
  Palette,
  Rows3,
  Settings2,
  TerminalSquare,
  Trash2,
} from 'lucide-react';
import { TABLE_COLOR_PRESETS } from '../engine/schemaPresets';
import { ColumnSchema, TableSchema } from '../types/schema';

export type ContextMenuState =
  | { kind: 'table'; x: number; y: number; tableId: string }
  | { kind: 'column'; x: number; y: number; tableId: string; columnId: string; rowId?: string }
  | null;

interface ContextMenuProps {
  menu: ContextMenuState;
  table: TableSchema | undefined;
  column: ColumnSchema | undefined;
  connectingFrom: {
    tableId: string;
    tableName: string;
    columnId: string;
    columnName: string;
  } | null;
  onClose: () => void;
  onAddRow: (tableId: string) => void;
  onAddColumn: (tableId: string) => void;
  onRenameTablePrompt: (tableId: string) => void;
  onDuplicateTable: (tableId: string) => void;
  onDeleteTable: (tableId: string) => void;
  onChangeTableColor: (tableId: string, accent: string, border: string, bg: string) => void;
  onOpenTableProperties: (tableId: string) => void;
  onOpenLiveProgram: (tableId: string) => void;
  onStartConnectData: (tableId: string, colId: string) => void;
  onConnectHere: (tableId: string, colId: string) => void;
  onCancelConnectData: () => void;
  onRenameColumnPrompt: (tableId: string, colId: string) => void;
  onDeleteColumn: (tableId: string, colId: string) => void;
  onOpenAddImage: (tableId: string, colId: string, rowId?: string) => void;
}

export function ContextMenu({
  menu,
  table,
  column,
  connectingFrom,
  onClose,
  onAddRow,
  onAddColumn,
  onRenameTablePrompt,
  onDuplicateTable,
  onDeleteTable,
  onChangeTableColor,
  onOpenTableProperties,
  onOpenLiveProgram,
  onStartConnectData,
  onConnectHere,
  onCancelConnectData,
  onRenameColumnPrompt,
  onDeleteColumn,
  onOpenAddImage,
}: ContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const handleOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [menu, onClose]);

  if (!menu || !table) return null;

  const clampedLeft = Math.min(menu.x, window.innerWidth - 260);
  const clampedTop = Math.min(menu.y, window.innerHeight - 360);

  const isSameAsOrigin =
    connectingFrom &&
    menu.kind === 'column' &&
    connectingFrom.tableId === table.id &&
    connectingFrom.columnId === menu.columnId;

  const canConnectHere = Boolean(connectingFrom && menu.kind === 'column' && !isSameAsOrigin);

  return (
    <div
      ref={ref}
      role="menu"
      style={{ left: Math.max(8, clampedLeft), top: Math.max(8, clampedTop) }}
      className="fixed z-50 w-64 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-2xl py-1.5 text-xs text-slate-800 dark:text-slate-100"
    >
      {menu.kind === 'table' && (
        <>
          <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-400 border-b border-slate-200 dark:border-slate-800 mb-1 truncate">
            Table: {table.name}
          </div>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onAddRow(table.id);
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-1.5 hover:bg-sky-500/15 text-left"
          >
            <Rows3 className="w-3.5 h-3.5 text-emerald-500" /> Add Row
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onAddColumn(table.id);
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-1.5 hover:bg-sky-500/15 text-left"
          >
            <Columns3 className="w-3.5 h-3.5 text-sky-500" /> Add Column
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onRenameTablePrompt(table.id);
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-1.5 hover:bg-sky-500/15 text-left"
          >
            <Edit3 className="w-3.5 h-3.5 text-slate-400" /> Rename Table
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onDuplicateTable(table.id);
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-1.5 hover:bg-sky-500/15 text-left"
          >
            <Copy className="w-3.5 h-3.5 text-slate-400" /> Duplicate Table
          </button>

          <div className="px-3 py-1.5 border-y border-slate-200 dark:border-slate-800 my-1">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-1.5">
              <Palette className="w-3 h-3" /> Change Color
            </div>
            <div className="flex items-center gap-1.5">
              {TABLE_COLOR_PRESETS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  aria-label={`Color ${p.name}`}
                  onClick={() => {
                    onChangeTableColor(table.id, p.accentColor, p.borderColor, p.bgColor);
                    onClose();
                  }}
                  style={{ backgroundColor: p.accentColor }}
                  className="w-4 h-4 rounded hover:scale-110 transition-transform"
                />
              ))}
            </div>
          </div>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onOpenLiveProgram(table.id);
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-1.5 hover:bg-sky-500/15 text-sky-600 dark:text-sky-300 font-medium text-left"
          >
            <TerminalSquare className="w-3.5 h-3.5 text-sky-500" /> Live Program / SQL
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onOpenTableProperties(table.id);
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-1.5 hover:bg-sky-500/15 text-left"
          >
            <Settings2 className="w-3.5 h-3.5 text-slate-400" /> Table Properties
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onDeleteTable(table.id);
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-1.5 hover:bg-rose-500/15 text-rose-500 text-left"
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete Table
          </button>
        </>
      )}

      {menu.kind === 'column' && column && (
        <>
          <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-400 border-b border-slate-200 dark:border-slate-800 mb-1 truncate">
            {table.name} · {column.name}
          </div>

          {canConnectHere && connectingFrom && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onConnectHere(table.id, column.id);
                onClose();
              }}
              className="w-full flex items-center gap-2 px-3 py-2 bg-violet-500/15 hover:bg-violet-500/25 text-violet-700 dark:text-violet-200 font-semibold text-left border-b border-violet-500/20"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-violet-400 shrink-0" />
              <span className="truncate">
                Connect Here (from {connectingFrom.tableName}.{connectingFrom.columnName})
              </span>
            </button>
          )}

          {isSameAsOrigin ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onCancelConnectData();
                onClose();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-1.5 hover:bg-slate-500/15 text-amber-500 text-left"
            >
              <Link2 className="w-3.5 h-3.5" /> Cancel Connecting Data
            </button>
          ) : (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onStartConnectData(table.id, column.id);
                onClose();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-1.5 hover:bg-sky-500/15 text-sky-600 dark:text-sky-300 font-medium text-left"
            >
              <Link2 className="w-3.5 h-3.5" /> Connect Data
            </button>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onOpenAddImage(table.id, column.id, menu.rowId);
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-1.5 hover:bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 font-medium text-left"
          >
            <ImageIcon className="w-3.5 h-3.5" /> Add Image (File & Location)
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onAddColumn(table.id);
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-1.5 hover:bg-sky-500/15 text-left"
          >
            <Columns3 className="w-3.5 h-3.5 text-sky-500" /> Add Column
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onAddRow(table.id);
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-1.5 hover:bg-sky-500/15 text-left"
          >
            <Rows3 className="w-3.5 h-3.5 text-emerald-500" /> Add Row
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onRenameColumnPrompt(table.id, column.id);
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-1.5 hover:bg-sky-500/15 text-left"
          >
            <Edit3 className="w-3.5 h-3.5 text-slate-400" /> Rename Column
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onDeleteColumn(table.id, column.id);
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-1.5 hover:bg-rose-500/15 text-rose-500 text-left"
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete Column
          </button>
        </>
      )}
    </div>
  );
}

