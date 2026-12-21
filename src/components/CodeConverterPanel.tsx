import React, { useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  Play,
  RefreshCw,
} from 'lucide-react';
import { convertProjectToFormat } from '../engine/codeConverter';
import {
  generateAlterSql,
  generateCreateTablesSql,
  generateDropSql,
  generateFullSql,
  generateInsertSql,
  generateSelectJoinSql,
  generateUpdateDeleteSql,
} from '../engine/sqlGenerator';
import { safeJsonFetch } from '../lib/backendStatus';
import {
  CodeFormat,
  DatabaseProject,
  SqlDialect,
  SqlExecutionResult,
} from '../types/schema';

interface CodeConverterPanelProps {
  project: DatabaseProject;
  selectedTableId: string | null;
  tailoredQueries?: string;
  onChangeDialect: (dialect: SqlDialect) => void;
  mobileMode?: boolean;
}

type SqlSubView = 'full' | 'create' | 'insert' | 'select_join' | 'alter' | 'update_delete' | 'drop';

const FORMAT_OPTIONS: { id: CodeFormat; label: string }[] = [
  { id: 'sql', label: 'SQL' },
  { id: 'mariadb', label: 'MariaDB' },
  { id: 'sqlserver', label: 'SQL Server' },
  { id: 'mongodb', label: 'MongoDB' },
  { id: 'prisma', label: 'Prisma' },
  { id: 'django', label: 'Django ORM' },
  { id: 'python', label: 'SQLAlchemy' },
  { id: 'excel', label: 'Excel' },
  { id: 'html', label: 'HTML' },
  { id: 'javascript', label: 'JavaScript' },
  { id: 'pandas', label: 'Pandas' },
  { id: 'sklearn', label: 'Scikit-learn' },
  { id: 'json', label: 'JSON' },
  { id: 'csv', label: 'CSV' },
];

export function CodeConverterPanel({
  project,
  selectedTableId,
  tailoredQueries,
  onChangeDialect,
  mobileMode = false,
}: CodeConverterPanelProps) {
  const [format, setFormat] = useState<CodeFormat>('sql');
  const [sqlSubView, setSqlSubView] = useState<SqlSubView>('full');
  const [scopeSelectedOnly, setScopeSelectedOnly] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [copied, setCopied] = useState(false);
  const [convertSeed, setConvertSeed] = useState(0);
  const [mobilePane, setMobilePane] = useState<'code' | 'runner'>('code');

  const selectedTable = useMemo(
    () => project.tables.find((t) => t.id === selectedTableId) ?? null,
    [project.tables, selectedTableId]
  );

  const defaultQuery = useMemo(() => {
    if (tailoredQueries && tailoredQueries.trim()) return tailoredQueries;
    const joins = generateSelectJoinSql(project);
    return joins || 'SELECT 1;';
  }, [project, tailoredQueries]);

  const [queryText, setQueryText] = useState<string>('');
  const [running, setRunning] = useState(false);
  const [queryResult, setQueryResult] = useState<SqlExecutionResult | null>(null);

  const effectiveQuery = queryText.trim() ? queryText : defaultQuery;

  const converted = useMemo(() => {
    void convertSeed;
    if (format === 'sql' && sqlSubView !== 'full' && !scopeSelectedOnly) {
      let sql = '';
      if (sqlSubView === 'create') sql = generateCreateTablesSql(project, true);
      else if (sqlSubView === 'insert') sql = generateInsertSql(project);
      else if (sqlSubView === 'select_join') sql = generateSelectJoinSql(project);
      else if (sqlSubView === 'alter') sql = generateAlterSql(project);
      else if (sqlSubView === 'update_delete') sql = generateUpdateDeleteSql(project);
      else if (sqlSubView === 'drop') sql = generateDropSql(project);
      else sql = generateFullSql(project);
      return {
        code: sql || '-- No statements generated for current schema.',
        extension: 'sql',
        mimeType: 'text/sql',
        label: `SQL (${project.dialect.toUpperCase()})`,
      };
    }
    return convertProjectToFormat(project, format, selectedTableId ?? undefined, scopeSelectedOnly);
  }, [project, format, sqlSubView, selectedTableId, scopeSelectedOnly, convertSeed]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(converted.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleDownload = () => {
    const blob = new Blob([converted.code], { type: converted.mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const base = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    a.download = `${base}.${converted.extension}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRunQuery = async () => {
    setRunning(true);
    setQueryResult(null);
    try {
      const res = await safeJsonFetch<SqlExecutionResult>('/api/sql/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project,
          query: effectiveQuery,
        }),
      });
      if (!res.ok || !res.data) {
        setQueryResult({
          columns: [],
          rows: [],
          rowCount: 0,
          executionTimeMs: 0,
          error: res.error || 'SQL execution endpoint is unavailable on this host.',
        });
      } else {
        setQueryResult(res.data);
      }
    } catch (err) {
      setQueryResult({
        columns: [],
        rows: [],
        rowCount: 0,
        executionTimeMs: 0,
        error: err instanceof Error ? err.message : 'Failed to execute query.',
      });
    } finally {
      setRunning(false);
    }
  };

  return (
    <div
      data-testid="code-converter-panel"
      className="h-full flex flex-col bg-white dark:bg-[#090E1A] text-slate-900 dark:text-slate-100"
    >
      {/* Controls Bar */}
      <div
        className={`flex flex-col gap-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 ${
          mobileMode ? 'px-3 py-2.5' : 'px-4 py-3 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between'
        }`}
      >
        <div className={mobileMode ? 'space-y-2 min-w-0' : 'flex flex-wrap items-center gap-2'}>
          <div className={mobileMode ? 'flex items-center justify-between gap-2' : 'flex items-center gap-1.5 mr-2'}>
            <div className="flex items-center gap-1.5">
              <Code2 className="w-4 h-4 text-sky-500 shrink-0" />
              <span className="text-xs font-semibold">Target Format</span>
            </div>
            {selectedTable && mobileMode && (
              <button
                type="button"
                data-testid="converter-scope-toggle"
                onClick={() => setScopeSelectedOnly((v) => !v)}
                className={`px-2 py-1 text-[10.5px] font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  scopeSelectedOnly
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {scopeSelectedOnly ? selectedTable.name : 'All Tables'}
              </button>
            )}
          </div>
          <div
            className={`flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900 border border-slate-300/60 dark:border-slate-800 ${
              mobileMode ? 'overflow-x-auto no-scrollbar' : 'flex-wrap'
            }`}
          >
            {FORMAT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setFormat(opt.id);
                  if (opt.id === 'html') setShowPreview(true);
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  format === opt.id
                    ? 'bg-white dark:bg-sky-500/20 text-sky-700 dark:text-sky-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {format === 'sql' && (
            <div className={mobileMode ? 'grid grid-cols-2 gap-1.5' : 'flex items-center gap-2 ml-1'}>
              <select
                aria-label="SQL Dialect"
                value={project.dialect}
                onChange={(e) => onChangeDialect(e.target.value as SqlDialect)}
                className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 min-w-0"
              >
                <option value="sqlite">SQLite</option>
                <option value="mysql">MySQL</option>
                <option value="postgresql">PostgreSQL</option>
              </select>

              <select
                aria-label="SQL Statement Group"
                value={sqlSubView}
                onChange={(e) => setSqlSubView(e.target.value as SqlSubView)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 min-w-0"
              >
                <option value="full">All Statements</option>
                <option value="create">CREATE TABLE & INDEX</option>
                <option value="insert">INSERT INTO</option>
                <option value="select_join">SELECT & JOIN</option>
                <option value="alter">ALTER TABLE</option>
                <option value="update_delete">UPDATE & DELETE</option>
                <option value="drop">DROP TABLE</option>
              </select>
            </div>
          )}

          {selectedTable && !mobileMode && (
            <button
              type="button"
              data-testid="converter-scope-toggle"
              onClick={() => setScopeSelectedOnly((v) => !v)}
              className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                scopeSelectedOnly
                  ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-sky-400'
              }`}
            >
              {scopeSelectedOnly ? `Scope: Table (${selectedTable.name})` : 'Scope: All Tables'}
            </button>
          )}
        </div>

        <div className={mobileMode ? 'grid grid-cols-2 gap-1.5' : 'flex items-center gap-2'}>
          {!mobileMode && (
            <>
              <button
                type="button"
                onClick={() => setConvertSeed((s) => s + 1)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:border-sky-400 transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Convert Code
              </button>
              <button
                type="button"
                onClick={() => setShowPreview((p) => !p)}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  showPreview
                    ? 'border-violet-500 bg-violet-500/15 text-violet-700 dark:text-violet-300'
                    : 'border-slate-300 dark:border-slate-700 hover:border-violet-400'
                }`}
              >
                <Eye className="w-3.5 h-3.5" /> Live Preview
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 hover:border-sky-400 transition-colors whitespace-nowrap"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy Code'}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-sky-600 text-white hover:bg-sky-500 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> Download
          </button>
        </div>

        {/* Mobile Segmented Switcher: Code vs Query Runner */}
        {mobileMode && (
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-white/[0.06]">
            <button
              type="button"
              onClick={() => setMobilePane('code')}
              className={`h-8 rounded-lg text-xs font-semibold transition-colors ${
                mobilePane === 'code'
                  ? 'bg-white dark:bg-[#192038] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Generated Code
            </button>
            <button
              type="button"
              onClick={() => {
                setMobilePane('runner');
                if (format === 'html') setShowPreview(true);
              }}
              className={`h-8 rounded-lg text-xs font-semibold transition-colors ${
                mobilePane === 'runner'
                  ? 'bg-white dark:bg-[#192038] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {format === 'html' ? 'Live Preview' : 'SQL Runner'}
            </button>
          </div>
        )}
      </div>

      {/* Main Split: Generated Code + Live Preview / Live SQL Query Runner */}
      <div
        className={`flex-1 min-h-0 ${
          mobileMode
            ? 'flex flex-col'
            : 'grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800'
        }`}
      >
        {/* Left: Generated Code Output */}
        <div className={mobileMode && mobilePane !== 'code' ? 'hidden' : 'flex-1 flex flex-col min-h-0'}>
          <div className="flex items-center justify-between px-4 py-2 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate">{converted.label}</span>
            <span className="font-mono tabular-nums shrink-0 ml-2">
              {converted.code.split('\n').length} lines
            </span>
          </div>
          <pre
            data-testid="generated-code-output"
            className="flex-1 p-3.5 overflow-auto text-[11.5px] font-mono leading-relaxed text-slate-800 dark:text-sky-100 bg-slate-50 dark:bg-[#060911]"
          >
            <code>{converted.code}</code>
          </pre>
        </div>

        {/* Right: Live Preview or Live SQLite Query Runner */}
        <div className={mobileMode && mobilePane !== 'runner' ? 'hidden' : 'flex-1 flex flex-col min-h-0'}>
          {showPreview && format === 'html' ? (
            <div className="flex flex-col h-full">
              <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-violet-600 dark:text-violet-300">
                Live HTML Preview
              </div>
              <iframe
                title="HTML Live Preview"
                sandbox=""
                srcDoc={converted.code}
                className="flex-1 w-full bg-[#0b1120] border-0"
              />
            </div>
          ) : (
            <div className="flex flex-col h-full min-h-0">
              <div className="flex items-center justify-between px-4 py-2 border-b border-slate-200 dark:border-slate-800">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Live SQLite Query Runner
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setQueryText(defaultQuery)}
                    className="text-xs text-slate-500 hover:text-sky-400"
                  >
                    Load Schema JOIN
                  </button>
                  <button
                    type="button"
                    onClick={handleRunQuery}
                    disabled={running}
                    className="flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-50 transition-colors"
                  >
                    <Play className="w-3 h-3" />
                    {running ? 'Running...' : 'Run Query'}
                  </button>
                </div>
              </div>

              <div className="p-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/60">
                <textarea
                  rows={4}
                  aria-label="SQL Query Editor"
                  value={effectiveQuery}
                  onChange={(e) => setQueryText(e.target.value)}
                  className="w-full p-2.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-400 resize-y"
                />
              </div>

              <div className="flex-1 overflow-auto p-3">
                {!queryResult ? (
                  <div className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
                    Click Run Query to execute against a live SQLite instance built from your visual schema and sample rows.
                  </div>
                ) : queryResult.error ? (
                  <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300 font-mono">
                    {queryResult.error}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>{queryResult.message}</span>
                      <span className="font-mono tabular-nums">{queryResult.executionTimeMs} ms</span>
                    </div>
                    {queryResult.columns.length > 0 && (
                      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                        <table
                          data-testid="sql-result-table"
                          className="w-full text-xs font-mono tabular-nums border-collapse"
                        >
                          <thead>
                            <tr className="bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300">
                              {queryResult.columns.map((col, idx) => (
                                <th
                                  key={`${col}-${idx}`}
                                  className="px-3 py-2 text-left font-semibold border-b border-slate-200 dark:border-slate-800"
                                >
                                  {col}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                            {queryResult.rows.map((row, rIdx) => (
                              <tr key={rIdx} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                                {row.map((cell, cIdx) => (
                                  <td
                                    key={cIdx}
                                    className="px-3 py-1.5 text-slate-800 dark:text-slate-200"
                                  >
                                    {cell === null ? (
                                      <span className="text-slate-400 italic">NULL</span>
                                    ) : (
                                      String(cell)
                                    )}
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
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
