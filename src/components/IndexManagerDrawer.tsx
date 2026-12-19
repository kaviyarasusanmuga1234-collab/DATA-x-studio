import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ListFilter,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { quoteIdentifier } from '../engine/sqlGenerator';
import {
  DatabaseProject,
  IndexMethod,
  TableIndexSchema,
  TableSchema,
} from '../types/schema';

interface IndexManagerDrawerProps {
  isOpen: boolean;
  project: DatabaseProject;
  initialTableId?: string | null;
  onClose: () => void;
  onAddIndex: (index: Omit<TableIndexSchema, 'id'>) => void;
  onToggleIndexUnique: (indexId: string) => void;
  onChangeIndexType?: (indexId: string, indexType: IndexMethod) => void;
  onDeleteIndex: (indexId: string) => void;
}

export function IndexManagerDrawer({
  isOpen,
  project,
  initialTableId,
  onClose,
  onAddIndex,
  onToggleIndexUnique,
  onChangeIndexType,
  onDeleteIndex,
}: IndexManagerDrawerProps) {
  const [filterTableId, setFilterTableId] = useState<string>('all');
  const [draftTableId, setDraftTableId] = useState<string>(
    initialTableId || project.tables[0]?.id || ''
  );
  const [selectedColIds, setSelectedColIds] = useState<string[]>([]);
  const [isUnique, setIsUnique] = useState(false);
  const [indexType, setIndexType] = useState<IndexMethod>('BTREE');
  const [customName, setCustomName] = useState('');

  useEffect(() => {
    if (isOpen && initialTableId) {
      setDraftTableId(initialTableId);
    }
  }, [isOpen, initialTableId]);

  const activeDraftTable: TableSchema | undefined = useMemo(
    () => project.tables.find((t) => t.id === draftTableId) ?? project.tables[0],
    [project.tables, draftTableId]
  );

  const indexes = project.indexes ?? [];
  const filteredIndexes = useMemo(
    () =>
      filterTableId === 'all'
        ? indexes
        : indexes.filter((idx) => idx.tableId === filterTableId),
    [indexes, filterTableId]
  );

  const effectiveColIds = useMemo(() => {
    if (!activeDraftTable) return [];
    const validSet = new Set(activeDraftTable.columns.map((c) => c.id));
    return selectedColIds.filter((id) => validSet.has(id));
  }, [activeDraftTable, selectedColIds]);

  const suggestedName = useMemo(() => {
    if (!activeDraftTable || effectiveColIds.length === 0) return '';
    const colNames = effectiveColIds
      .map((id) => activeDraftTable.columns.find((c) => c.id === id)?.name ?? '')
      .filter(Boolean)
      .map((n) => n.toLowerCase().replace(/[^a-z0-9_]+/g, '_'));
    const prefix = isUnique ? 'uq' : 'idx';
    return `${prefix}_${activeDraftTable.name.toLowerCase().replace(/[^a-z0-9_]+/g, '_')}_${colNames.join('_')}`;
  }, [activeDraftTable, effectiveColIds, isUnique]);

  const previewSql = useMemo(() => {
    if (!activeDraftTable || effectiveColIds.length === 0) return '';
    const cols = effectiveColIds
      .map((id) => activeDraftTable.columns.find((c) => c.id === id))
      .filter((c): c is NonNullable<typeof c> => Boolean(c));
    if (cols.length === 0) return '';
    const name = customName.trim() || suggestedName;
    const uniqueKw = isUnique ? 'UNIQUE ' : '';
    const qName = quoteIdentifier(name, project.dialect);
    const qTable = quoteIdentifier(activeDraftTable.name, project.dialect);
    const colList = cols.map((c) => quoteIdentifier(c.name, project.dialect)).join(', ');

    if (project.dialect === 'postgresql') {
      const pgMethod = isUnique && indexType === 'HASH' ? 'BTREE' : indexType;
      return `CREATE ${uniqueKw}INDEX IF NOT EXISTS ${qName} ON ${qTable} USING ${pgMethod} (${colList});`;
    }
    if (project.dialect === 'mysql') {
      return `CREATE ${uniqueKw}INDEX IF NOT EXISTS ${qName} ON ${qTable} (${colList}) USING ${indexType};`;
    }
    return `CREATE ${uniqueKw}INDEX IF NOT EXISTS ${qName} ON ${qTable} (${colList}); -- Method: ${indexType}`;
  }, [
    activeDraftTable,
    effectiveColIds,
    customName,
    suggestedName,
    isUnique,
    indexType,
    project.dialect,
  ]);

  if (!isOpen) return null;

  const toggleColInOrder = (colId: string) => {
    setSelectedColIds((prev) =>
      prev.includes(colId) ? prev.filter((id) => id !== colId) : [...prev, colId]
    );
  };

  const moveColOrder = (colId: string, dir: -1 | 1) => {
    setSelectedColIds((prev) => {
      const idx = prev.indexOf(colId);
      if (idx < 0) return prev;
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const handleCreate = () => {
    if (!activeDraftTable || effectiveColIds.length === 0) return;
    onAddIndex({
      tableId: activeDraftTable.id,
      name: customName.trim() || suggestedName,
      columnIds: effectiveColIds,
      isUnique,
      indexType,
    });
    setSelectedColIds([]);
    setCustomName('');
    setIsUnique(false);
    setIndexType('BTREE');
  };

  return (
    <section
      aria-label="Index Management Drawer"
      data-testid="index-manager-drawer"
      className="h-80 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090E1A] flex flex-col shrink-0 z-20"
    >
      <div className="flex items-center justify-between px-4 py-2 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <ListFilter className="w-4 h-4 text-cyan-500" />
          <h3 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
            Index Management Drawer
          </h3>
          <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {indexes.length} composite / unique index{indexes.length === 1 ? '' : 'es'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Filter indexes by table"
            value={filterTableId}
            onChange={(e) => setFilterTableId(e.target.value)}
            className="px-2 py-1 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
          >
            <option value="all">All Tables</option>
            {project.tables.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close index management drawer"
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/70"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
        {/* Left: Create Composite / Unique Index */}
        <div className="lg:col-span-5 p-3.5 overflow-y-auto space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Create Composite or Unique Index
            </span>

            <div className="flex items-center gap-3">
              <div
                role="group"
                aria-label="Index algorithm"
                className="inline-flex rounded-md border border-slate-300 dark:border-slate-700 overflow-hidden bg-slate-100 dark:bg-slate-900"
              >
                <button
                  type="button"
                  data-testid="index-method-btree"
                  onClick={() => setIndexType('BTREE')}
                  className={`px-2 py-0.5 text-[11px] font-mono font-medium transition-colors whitespace-nowrap ${
                    indexType === 'BTREE'
                      ? 'bg-cyan-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  B-Tree
                </button>
                <button
                  type="button"
                  data-testid="index-method-hash"
                  onClick={() => setIndexType('HASH')}
                  className={`px-2 py-0.5 text-[11px] font-mono font-medium transition-colors whitespace-nowrap border-l border-slate-300 dark:border-slate-700 ${
                    indexType === 'HASH'
                      ? 'bg-violet-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Hash
                </button>
              </div>

              <label className="flex items-center gap-1.5 text-xs cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={isUnique}
                  onChange={(e) => setIsUnique(e.target.checked)}
                  className="rounded border-slate-400 text-emerald-500"
                />
                <span className="font-medium text-emerald-600 dark:text-emerald-400">
                  Unique
                </span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="idx-table-select"
                className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1"
              >
                Target Table
              </label>
              <select
                id="idx-table-select"
                value={activeDraftTable?.id ?? ''}
                onChange={(e) => {
                  setDraftTableId(e.target.value);
                  setSelectedColIds([]);
                }}
                className="w-full px-2 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                {project.tables.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="idx-name-input"
                className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1"
              >
                Index Name
              </label>
              <input
                id="idx-name-input"
                type="text"
                value={customName}
                placeholder={suggestedName || 'idx_table_cols'}
                onChange={(e) => setCustomName(e.target.value)}
                className="w-full px-2 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
          </div>

          {activeDraftTable && (
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                Pick Columns in Order (select 2+ for composite {indexType === 'HASH' ? 'Hash' : 'B-Tree'} index):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeDraftTable.columns.map((col) => {
                  const orderIdx = effectiveColIds.indexOf(col.id);
                  const active = orderIdx >= 0;
                  return (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => toggleColInOrder(col.id)}
                      className={`px-2 py-1 rounded-md text-xs border transition-colors ${
                        active
                          ? 'border-cyan-500 bg-cyan-500/15 text-cyan-700 dark:text-cyan-200 font-medium'
                          : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-cyan-400'
                      }`}
                    >
                      {active ? `${orderIdx + 1}. ` : ''}
                      {col.name}
                    </button>
                  );
                })}
              </div>

              {effectiveColIds.length > 1 && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-500">Order:</span>
                  {effectiveColIds.map((cid, i) => {
                    const col = activeDraftTable.columns.find((c) => c.id === cid);
                    if (!col) return null;
                    return (
                      <div
                        key={cid}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-mono"
                      >
                        <span>{col.name}</span>
                        <button
                          type="button"
                          aria-label={`Move ${col.name} left`}
                          disabled={i === 0}
                          onClick={() => moveColOrder(cid, -1)}
                          className="text-slate-400 hover:text-sky-400 disabled:opacity-30"
                        >
                          <ArrowUp className="w-3 h-3 -rotate-90" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Move ${col.name} right`}
                          disabled={i === effectiveColIds.length - 1}
                          onClick={() => moveColOrder(cid, 1)}
                          className="text-slate-400 hover:text-sky-400 disabled:opacity-30"
                        >
                          <ArrowDown className="w-3 h-3 -rotate-90" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {previewSql && (
            <div
              data-testid="index-sql-preview"
              className="p-2 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] font-mono text-sky-700 dark:text-sky-300 truncate"
              title={previewSql}
            >
              {previewSql}
            </div>
          )}

          <button
            type="button"
            disabled={effectiveColIds.length === 0}
            onClick={handleCreate}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-cyan-600 text-white hover:bg-cyan-500 disabled:opacity-40 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>
              {effectiveColIds.length > 1
                ? isUnique
                  ? `Add Composite Unique (${indexType})`
                  : `Add Composite ${indexType === 'HASH' ? 'Hash' : 'B-Tree'} Index`
                : isUnique
                  ? `Add Unique (${indexType})`
                  : `Add ${indexType === 'HASH' ? 'Hash' : 'B-Tree'} Index`}
            </span>
          </button>
        </div>

        {/* Right: Configured Indexes Across Tables */}
        <div className="lg:col-span-7 p-3.5 overflow-y-auto space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Configured Composite & Unique Indexes
            </span>
            <span className="text-[11px] text-slate-500">
              Syncs live with SQL DDL & validation
            </span>
          </div>

          {filteredIndexes.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-300 dark:border-slate-800 rounded-lg">
              No composite or unique indexes configured yet. Select a table and columns on the left to create one.
            </div>
          ) : (
            <div className="space-y-2">
              {filteredIndexes.map((idx) => {
                const tbl = project.tables.find((t) => t.id === idx.tableId);
                const colNames = idx.columnIds
                  .map((cid) => tbl?.columns.find((c) => c.id === cid)?.name)
                  .filter(Boolean);
                const method: IndexMethod = idx.indexType === 'HASH' ? 'HASH' : 'BTREE';
                return (
                  <div
                    key={idx.id}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {idx.name}
                        </span>
                        <span className="px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-[10px] font-mono text-slate-700 dark:text-slate-300">
                          {method}
                        </span>
                        {idx.isUnique && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-emerald-500/40 text-[10px] font-mono font-semibold text-emerald-600 dark:text-emerald-300">
                            <ShieldCheck className="w-3 h-3" /> UNIQUE
                          </span>
                        )}
                        {colNames.length > 1 && (
                          <span className="px-1.5 py-0.5 rounded border border-cyan-500/40 text-[10px] font-mono text-cyan-600 dark:text-cyan-300">
                            COMPOSITE ({colNames.length})
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5 truncate">
                        ON {tbl?.name ?? 'Unknown'} ({colNames.join(', ')})
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {onChangeIndexType && (
                        <button
                          type="button"
                          onClick={() =>
                            onChangeIndexType(idx.id, method === 'BTREE' ? 'HASH' : 'BTREE')
                          }
                          aria-label={`Switch index ${idx.name} method`}
                          className="px-2 py-1 text-[11px] font-mono rounded border border-slate-300 dark:border-slate-700 hover:border-violet-400 text-slate-700 dark:text-slate-300 whitespace-nowrap"
                        >
                          Use {method === 'BTREE' ? 'HASH' : 'BTREE'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onToggleIndexUnique(idx.id)}
                        className="px-2 py-1 text-[11px] rounded border border-slate-300 dark:border-slate-700 hover:border-emerald-400 text-slate-700 dark:text-slate-300 whitespace-nowrap"
                      >
                        {idx.isUnique ? 'Make Non-Unique' : 'Make Unique'}
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete index ${idx.name}`}
                        onClick={() => onDeleteIndex(idx.id)}
                        className="p-1 text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

