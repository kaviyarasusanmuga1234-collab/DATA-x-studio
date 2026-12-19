import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Copy,
  DatabaseZap,
  GitCompare,
  History,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  checkRestoreCompatibility,
  diffSchemaVersions,
  type SchemaSnapshot,
} from '../engine/schemaTimeMachine';
import type { DatabaseProject } from '../types/schema';

interface TimeMachineDiffModalProps {
  isOpen: boolean;
  project: DatabaseProject;
  selectedTableId: string | null;
  snapshots: SchemaSnapshot[];
  onSaveSnapshot: (label: string) => void;
  onRestoreSnapshot: (snapshot: SchemaSnapshot) => void;
  onGenerateRows: (tableId: string, count: number) => void;
  onClose: () => void;
}

export function TimeMachineDiffModal({
  isOpen,
  project,
  selectedTableId,
  snapshots,
  onSaveSnapshot,
  onRestoreSnapshot,
  onGenerateRows,
  onClose,
}: TimeMachineDiffModalProps) {
  const [tab, setTab] = useState<'timeline' | 'diff' | 'generator'>('timeline');
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [baseSnapshotId, setBaseSnapshotId] = useState<string>(snapshots[0]?.id ?? '');
  const [copiedSql, setCopiedSql] = useState(false);
  const [genTableId, setGenTableId] = useState<string>(selectedTableId || project.tables[0]?.id || '');
  const [genCount, setGenCount] = useState<number>(5);

  useEffect(() => {
    if (!snapshots.some((s) => s.id === baseSnapshotId)) {
      setBaseSnapshotId(snapshots[0]?.id ?? '');
    }
  }, [snapshots, baseSnapshotId]);

  useEffect(() => {
    if (selectedTableId && project.tables.some((t) => t.id === selectedTableId)) {
      setGenTableId(selectedTableId);
    } else if (!project.tables.some((t) => t.id === genTableId)) {
      setGenTableId(project.tables[0]?.id ?? '');
    }
  }, [selectedTableId, project.tables, genTableId]);

  const baseSnapshot = useMemo(
    () => snapshots.find((s) => s.id === baseSnapshotId) ?? snapshots[0] ?? null,
    [snapshots, baseSnapshotId]
  );

  const diffResult = useMemo(() => {
    if (!baseSnapshot) return null;
    return diffSchemaVersions(baseSnapshot.project, project);
  }, [baseSnapshot, project]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="time-machine-title"
        data-testid="time-machine-modal"
        className="w-full max-w-4xl max-h-[90vh] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <History className="w-5 h-5 text-sky-500 shrink-0" />
            <div>
              <h2
                id="time-machine-title"
                className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Database Time Machine, Schema Diff & Smart Data Generator
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {snapshots.length} saved snapshot(s) · Zero-data-loss restore & SQL migration generator
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Time Machine modal"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 bg-slate-50/70 dark:bg-slate-950/50">
          <button
            type="button"
            data-testid="tm-tab-timeline"
            onClick={() => setTab('timeline')}
            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors ${
              tab === 'timeline'
                ? 'border-sky-500 text-sky-600 dark:text-sky-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Time Machine ({snapshots.length})
          </button>
          <button
            type="button"
            data-testid="tm-tab-diff"
            onClick={() => setTab('diff')}
            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors ${
              tab === 'diff'
                ? 'border-violet-500 text-violet-600 dark:text-violet-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Schema Diff & Migration SQL
          </button>
          <button
            type="button"
            data-testid="tm-tab-generator"
            onClick={() => setTab('generator')}
            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors ${
              tab === 'generator'
                ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Smart Data Generator
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {tab === 'timeline' && (
            <>
              <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
                <input
                  type="text"
                  data-testid="snapshot-label-input"
                  value={snapshotLabel}
                  onChange={(e) => setSnapshotLabel(e.target.value)}
                  placeholder="Checkpoint label (e.g. Before Checkout Schema Update)..."
                  className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <button
                  type="button"
                  data-testid="save-snapshot-btn"
                  onClick={() => {
                    onSaveSnapshot(snapshotLabel);
                    setSnapshotLabel('');
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-sky-600 text-white font-semibold hover:bg-sky-500 inline-flex items-center gap-1.5"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Save Snapshot</span>
                </button>
              </div>

              {snapshots.length === 0 ? (
                <p className="text-slate-400">No snapshots recorded yet. Save your first checkpoint above.</p>
              ) : (
                <div className="space-y-2.5">
                  {snapshots.map((snap) => {
                    const compat = checkRestoreCompatibility(project, snap);
                    return (
                      <div
                        key={snap.id}
                        data-testid={`snapshot-card-v${snap.versionNumber}`}
                        className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/70 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              v{snap.versionNumber} · {snap.label}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              {snap.summary} · {new Date(snap.createdAt).toLocaleString()}
                            </div>
                          </div>
                          <button
                            type="button"
                            data-testid={`restore-snapshot-v${snap.versionNumber}`}
                            onClick={() => onRestoreSnapshot(snap)}
                            className="px-3 py-1.5 rounded-lg border border-sky-500/50 bg-sky-500/10 text-sky-600 dark:text-sky-300 font-semibold hover:bg-sky-500/20 inline-flex items-center gap-1.5"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Restore Version</span>
                          </button>
                        </div>
                        {!compat.compatible && (
                          <div className="text-[11px] text-amber-600 dark:text-amber-300 inline-flex items-start gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>{compat.warnings[0]} (Auto-backup created before restore)</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {tab === 'diff' && (
            <div className="space-y-4">
              {!baseSnapshot || !diffResult ? (
                <p className="text-slate-400">Save at least one snapshot in Time Machine to compare versions.</p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
                    <div className="flex items-center gap-2">
                      <GitCompare className="w-4 h-4 text-violet-500" />
                      <span className="font-semibold">Base Snapshot:</span>
                      <select
                        aria-label="Select base snapshot for diff"
                        value={baseSnapshot.id}
                        onChange={(e) => setBaseSnapshotId(e.target.value)}
                        className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
                      >
                        {snapshots.map((s) => (
                          <option key={s.id} value={s.id}>
                            v{s.versionNumber} · {s.label}
                          </option>
                        ))}
                      </select>
                      <span className="text-slate-500">→ Current Workspace</span>
                    </div>
                    <span className="font-mono font-semibold text-sky-500 tabular-nums">
                      {diffResult.totalChanges} change(s)
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5">
                      <div className="text-[11px] font-semibold text-emerald-500">
                        Added Tables ({diffResult.addedTables.length})
                      </div>
                      <div className="font-mono text-[11px] mt-1">
                        {diffResult.addedTables.join(', ') || 'None'}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg border border-rose-500/30 bg-rose-500/5">
                      <div className="text-[11px] font-semibold text-rose-500">
                        Removed Tables ({diffResult.removedTables.length})
                      </div>
                      <div className="font-mono text-[11px] mt-1">
                        {diffResult.removedTables.join(', ') || 'None'}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg border border-amber-500/30 bg-amber-500/5">
                      <div className="text-[11px] font-semibold text-amber-500">
                        Column Changes ({diffResult.modifiedColumns.length})
                      </div>
                      <div className="font-mono text-[11px] mt-1">
                        {diffResult.modifiedColumns.length === 0
                          ? 'None'
                          : diffResult.modifiedColumns
                              .slice(0, 3)
                              .map((m) => `${m.tableName}.${m.columnName} (${m.change})`)
                              .join(', ')}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        Generated SQL Migration Script
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(diffResult.migrationSql);
                            setCopiedSql(true);
                            setTimeout(() => setCopiedSql(false), 1500);
                          } catch {
                            // ignore
                          }
                        }}
                        className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1 hover:border-sky-400"
                      >
                        {copiedSql ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedSql ? 'Copied' : 'Copy Migration SQL'}</span>
                      </button>
                    </div>
                    <pre
                      data-testid="migration-sql-preview"
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 text-sky-200 font-mono text-[11px] overflow-x-auto max-h-56"
                    >
                      {diffResult.migrationSql}
                    </pre>
                  </div>
                </>
              )}
            </div>
          )}

          {tab === 'generator' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5 space-y-2">
                <div className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-300">
                  <Sparkles className="w-4 h-4" />
                  <span>Smart Synthetic Test Data Generator (Non-PII)</span>
                </div>
                <p className="text-slate-600 dark:text-slate-300">
                  Generates type-safe test rows using synthetic <span className="font-mono">@example.test</span> emails, valid Foreign Key references, and sequential Primary Keys. Never uses real personal data.
                </p>
              </div>

              {project.tables.length === 0 ? (
                <p className="text-slate-400">Create at least one table to generate synthetic test rows.</p>
              ) : (
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-wrap items-end gap-3">
                  <label className="flex-1 min-w-[180px] space-y-1">
                    <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Target Table
                    </span>
                    <select
                      data-testid="generator-table-select"
                      value={genTableId}
                      onChange={(e) => setGenTableId(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                    >
                      {project.tables.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.rows.length} rows)
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="w-32 space-y-1">
                    <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Record Count
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      data-testid="generator-count-input"
                      value={genCount}
                      onChange={(e) => setGenCount(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
                    />
                  </label>

                  <button
                    type="button"
                    data-testid="generate-synthetic-rows-btn"
                    onClick={() => {
                      if (genTableId) onGenerateRows(genTableId, genCount);
                    }}
                    className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-500 inline-flex items-center gap-1.5"
                  >
                    <DatabaseZap className="w-4 h-4" />
                    <span>Generate {genCount} Synthetic Rows</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end bg-slate-50 dark:bg-slate-950/70">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-semibold hover:bg-sky-500"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
