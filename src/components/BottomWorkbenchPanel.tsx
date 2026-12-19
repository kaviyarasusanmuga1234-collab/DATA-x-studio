import React, { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Play,
  RefreshCw,
  Terminal,
} from 'lucide-react';
import { GripHorizontal } from 'lucide-react';
import { safeJsonFetch } from '../lib/backendStatus';
import type {
  DatabaseProject,
  LiveActivityEvent,
  SqlExecutionResult,
  ValidationIssue,
} from '../types/schema';

interface BottomWorkbenchPanelProps {
  project: DatabaseProject;
  validationIssues: ValidationIssue[];
  liveActivityLog: LiveActivityEvent[];
  onSelectIssue: (issue: ValidationIssue) => void;
  height?: number;
  onHeightChange?: (nextHeight: number) => void;
}

type BottomTab = 'console' | 'sql_logs' | 'errors' | 'sync_history';

export function BottomWorkbenchPanel({
  project,
  validationIssues,
  liveActivityLog,
  onSelectIssue,
  height = 196,
  onHeightChange,
}: BottomWorkbenchPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [localHeight, setLocalHeight] = useState(height);
  const [activeTab, setActiveTab] = useState<BottomTab>('console');
  const [quickSql, setQuickSql] = useState('SELECT name FROM sqlite_master WHERE type=\'table\';');
  const [running, setRunning] = useState(false);
  const [sqlHistory, setSqlHistory] = useState<
    { id: string; sql: string; timeMs: number; message: string; ok: boolean }[]
  >([]);
  const [lastResult, setLastResult] = useState<SqlExecutionResult | null>(null);

  const effectiveHeight = onHeightChange ? height : localHeight;

  const startResize = (startEvent: React.PointerEvent) => {
    startEvent.preventDefault();
    const startY = startEvent.clientY;
    const startH = effectiveHeight;
    let rafId = 0;

    const onMove = (moveEvent: PointerEvent) => {
      const dy = startY - moveEvent.clientY;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const clamped = Math.min(460, Math.max(130, Math.round(startH + dy)));
        if (onHeightChange) onHeightChange(clamped);
        else setLocalHeight(clamped);
      });
    };

    const onUp = () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const runQuickSql = async () => {
    if (!quickSql.trim()) return;
    setRunning(true);
    try {
      const res = await safeJsonFetch<SqlExecutionResult>('/api/sql/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project, query: quickSql }),
      });
      const data: SqlExecutionResult = res.data ?? {
        columns: [],
        rows: [],
        rowCount: 0,
        executionTimeMs: 0,
        error: res.error || 'SQL execution endpoint is unavailable on this host.',
      };
      setLastResult(data);
      setSqlHistory((prev) => [
        {
          id: `q_${Date.now()}`,
          sql: quickSql,
          timeMs: data.executionTimeMs ?? 0,
          message: data.error || data.message || `${data.rowCount} rows`,
          ok: !data.error,
        },
        ...prev.slice(0, 24),
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Execution error';
      setLastResult({ columns: [], rows: [], rowCount: 0, executionTimeMs: 0, error: msg });
    } finally {
      setRunning(false);
    }
  };

  return (
    <section
      data-testid="bottom-workbench-panel"
      className="border-t border-slate-200 dark:border-[#1E223D] bg-white dark:bg-[#0B0D18] shrink-0 z-20"
    >
      <div className="h-8 px-3 flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200 mr-2 shrink-0">
            <Terminal className="w-3.5 h-3.5 text-violet-400" />
            <span>Workbench</span>
          </span>
          {(
            [
              { id: 'console', label: 'Console' },
              { id: 'sql_logs', label: `SQL Logs (${sqlHistory.length})` },
              { id: 'errors', label: `Errors (${validationIssues.length})` },
              { id: 'sync_history', label: `Sync History (${liveActivityLog.length})` },
            ] as { id: BottomTab; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              data-testid={`bottom-tab-${tab.id}`}
              onClick={() => {
                setActiveTab(tab.id);
                setExpanded(true);
              }}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors ${
                expanded && activeTab === tab.id
                  ? 'bg-violet-600/20 text-violet-700 dark:text-violet-300 border border-violet-500/40'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          data-testid="bottom-workbench-toggle"
          aria-expanded={expanded}
          aria-label={expanded ? 'Collapse bottom workbench' : 'Expand bottom workbench'}
          onClick={() => setExpanded((v) => !v)}
          className="p-1 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
        >
          {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
        </button>
      </div>

      {expanded && (
        <>
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize bottom workbench panel"
            data-testid="bottom-workbench-resizer"
            title="Drag up or down to resize workbench height"
            onPointerDown={startResize}
            className="h-1.5 w-full cursor-row-resize flex items-center justify-center border-t border-slate-200 dark:border-[#1E223D] hover:bg-violet-500/25 active:bg-violet-500/40 transition-colors group"
          >
            <GripHorizontal className="w-4 h-2.5 text-slate-400/60 group-hover:text-violet-400" />
          </div>
          <div
            style={{ height: effectiveHeight }}
            className="p-3 overflow-y-auto bg-slate-50/60 dark:bg-[#070912] text-xs"
          >
          {activeTab === 'console' && (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  data-testid="bottom-sql-input"
                  value={quickSql}
                  onChange={(e) => setQuickSql(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void runQuickSql();
                  }}
                  placeholder="Run SQL query against active workspace..."
                  className="flex-1 px-3 py-1.5 font-mono text-xs rounded-lg border border-slate-300 dark:border-[#252B48] bg-white dark:bg-[#111528] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-violet-500"
                />
                <button
                  type="button"
                  data-testid="bottom-sql-run-btn"
                  disabled={running}
                  onClick={() => void runQuickSql()}
                  className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-[#7C3AED] to-[#8B5CF6] text-white font-semibold hover:brightness-110 inline-flex items-center gap-1.5 shadow-[0_0_16px_rgba(124,58,237,0.35)] disabled:opacity-50"
                >
                  <Play className="w-3 h-3" />
                  <span>{running ? 'Running...' : 'Run'}</span>
                </button>
              </div>
              {lastResult && (
                <div className="p-2 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 font-mono text-[11px]">
                  {lastResult.error ? (
                    <span className="text-rose-500">{lastResult.error}</span>
                  ) : (
                    <div className="space-y-1">
                      <div className="text-emerald-500">
                        {lastResult.message} ({lastResult.executionTimeMs} ms)
                      </div>
                      {lastResult.columns.length > 0 && (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className="border-b border-slate-200 dark:border-slate-800">
                                {lastResult.columns.map((c) => (
                                  <th key={c} className="pr-4 py-0.5 text-slate-400">
                                    {c}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {lastResult.rows.slice(0, 6).map((row, rIdx) => (
                                <tr key={rIdx}>
                                  {row.map((val, cIdx) => (
                                    <td key={cIdx} className="pr-4 py-0.5">
                                      {val === null ? 'NULL' : String(val)}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'sql_logs' && (
            <div className="space-y-1.5 font-mono text-[11px]">
              {sqlHistory.length === 0 ? (
                <p className="text-slate-400">No SQL queries executed in this session yet.</p>
              ) : (
                sqlHistory.map((item) => (
                  <div
                    key={item.id}
                    className="p-2 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3"
                  >
                    <span className="truncate">{item.sql}</span>
                    <span className={item.ok ? 'text-emerald-500 shrink-0' : 'text-rose-500 shrink-0'}>
                      {item.message} · {item.timeMs}ms
                    </span>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'errors' && (
            <div className="space-y-1.5">
              {validationIssues.length === 0 ? (
                <p className="text-emerald-500 font-medium">Zero schema validation errors or warnings.</p>
              ) : (
                validationIssues.map((issue) => (
                  <button
                    key={issue.id}
                    type="button"
                    onClick={() => onSelectIssue(issue)}
                    className="w-full text-left p-2 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-amber-400 flex items-center gap-2"
                  >
                    <AlertTriangle
                      className={`w-3.5 h-3.5 shrink-0 ${
                        issue.severity === 'error' ? 'text-rose-500' : 'text-amber-500'
                      }`}
                    />
                    <span className="truncate">{issue.message}</span>
                  </button>
                ))
              )}
            </div>
          )}

          {activeTab === 'sync_history' && (
            <div className="space-y-1.5">
              {liveActivityLog.length === 0 ? (
                <p className="text-slate-400">No live synchronization events recorded yet.</p>
              ) : (
                liveActivityLog.slice(0, 20).map((evt) => (
                  <div
                    key={evt.id}
                    className="p-2 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-2"
                  >
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <RefreshCw className="w-3 h-3 text-emerald-500 shrink-0" />
                      <span className="font-mono text-[10px] uppercase text-slate-400">{evt.kind}</span>
                      <span className="truncate">{evt.summary}</span>
                    </span>
                    <span className="font-mono text-[10px] text-slate-400 shrink-0">{evt.timestamp}</span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
        </>
      )}
    </section>
  );
}
