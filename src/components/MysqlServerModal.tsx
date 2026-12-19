import React, { useMemo, useState } from 'react';
import {
  Activity,
  Database,
  Play,
  Plus,
  Server,
  Shield,
  Terminal,
  Trash2,
  UserPlus,
  Workflow,
  X,
} from 'lucide-react';
import {
  buildDefaultMysqlObjects,
  generateMysqlUserGrantsSql,
} from '../engine/mysqlServer';
import { safeJsonFetch } from '../lib/backendStatus';
import {
  DatabaseProject,
  LiveActivityEvent,
  MysqlObjectsConfig,
  MysqlTriggerDef,
  MysqlUserAccount,
  MysqlViewDef,
  SqlExecutionResult,
} from '../types/schema';

interface MysqlServerModalProps {
  isOpen: boolean;
  project: DatabaseProject;
  liveActivityLog: LiveActivityEvent[];
  onClose: () => void;
  onUpdateMysqlObjects: (next: MysqlObjectsConfig, summary: string) => void;
  onSwitchToMysqlDialect: () => void;
  onRecordQueryEvent: (sql: string, message: string) => void;
}

type MysqlTab = 'console' | 'status' | 'objects' | 'users' | 'binlog';

const QUICK_COMMANDS = [
  'SHOW DATABASES;',
  'SHOW FULL TABLES;',
  'SHOW TABLE STATUS;',
  'SHOW VARIABLES;',
  'SHOW PROCESSLIST;',
  'SHOW TRIGGERS;',
];

export function MysqlServerModal({
  isOpen,
  project,
  liveActivityLog,
  onClose,
  onUpdateMysqlObjects,
  onSwitchToMysqlDialect,
  onRecordQueryEvent,
}: MysqlServerModalProps) {
  const [activeTab, setActiveTab] = useState<MysqlTab>('console');
  const [query, setQuery] = useState<string>(() => {
    const firstTbl = project.tables[0]?.name ?? 'Users';
    return `SHOW FULL TABLES;\n-- Try: SHOW TABLE STATUS; or DESCRIBE \`${firstTbl}\`;`;
  });
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<SqlExecutionResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mysqlConfig = useMemo<MysqlObjectsConfig>(
    () => project.mysqlObjects ?? buildDefaultMysqlObjects(project),
    [project]
  );

  // New View state
  const [newViewName, setNewViewName] = useState('');
  const [newViewSql, setNewViewSql] = useState('');

  // New Trigger state
  const [newTriggerName, setNewTriggerName] = useState('');
  const [newTriggerTiming, setNewTriggerTiming] = useState<'BEFORE' | 'AFTER'>('AFTER');
  const [newTriggerEvent, setNewTriggerEvent] = useState<'INSERT' | 'UPDATE' | 'DELETE'>('INSERT');
  const [newTriggerTable, setNewTriggerTable] = useState(project.tables[0]?.name ?? 'Orders');
  const [newTriggerBody, setNewTriggerBody] = useState('BEGIN\n  SET @audit_ts = NOW();\nEND;');

  // New User state
  const [newUsername, setNewUsername] = useState('');
  const [newUserHost, setNewUserHost] = useState('%');
  const [newUserPrivs, setNewUserPrivs] = useState('SELECT, INSERT, UPDATE');

  if (!isOpen) return null;

  const firstTableName = project.tables[0]?.name ?? 'Orders';

  const runMysqlQuery = async (sqlToRun: string) => {
    const cleanLines = sqlToRun
      .split('\n')
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n')
      .trim();
    if (!cleanLines) {
      setError('Enter a SQL or MySQL command to execute.');
      return;
    }

    setRunning(true);
    setError(null);
    try {
      const res = await safeJsonFetch<SqlExecutionResult & { error?: string }>('/api/sql/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project: { ...project, dialect: 'mysql', mysqlObjects: mysqlConfig },
          query: cleanLines,
        }),
      });
      if (!res.ok || !res.data) {
        setError(res.error || 'MySQL query failed.');
        setResult(null);
      } else {
        setResult(res.data);
        onRecordQueryEvent(cleanLines, res.data.message || `Executed on MySQL 8.4 (${res.data.rowCount} rows)`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error.');
    } finally {
      setRunning(false);
    }
  };

  const handleAddView = () => {
    if (!newViewName.trim() || !newViewSql.trim()) return;
    const view: MysqlViewDef = {
      id: `view_${Date.now()}`,
      name: newViewName.trim().replace(/[^a-zA-Z0-9_]+/g, '_'),
      selectSql: newViewSql.trim(),
    };
    const next: MysqlObjectsConfig = {
      ...mysqlConfig,
      views: [...mysqlConfig.views, view],
    };
    onUpdateMysqlObjects(next, `Created MySQL VIEW "${view.name}"`);
    setNewViewName('');
    setNewViewSql('');
  };

  const handleAddTrigger = () => {
    if (!newTriggerName.trim() || !newTriggerTable.trim()) return;
    const tr: MysqlTriggerDef = {
      id: `trg_${Date.now()}`,
      name: newTriggerName.trim().replace(/[^a-zA-Z0-9_]+/g, '_'),
      timing: newTriggerTiming,
      event: newTriggerEvent,
      tableName: newTriggerTable,
      bodySql: newTriggerBody.trim() || 'BEGIN END;',
    };
    const next: MysqlObjectsConfig = {
      ...mysqlConfig,
      triggers: [...mysqlConfig.triggers, tr],
    };
    onUpdateMysqlObjects(next, `Added MySQL TRIGGER "${tr.name}" on ${tr.tableName}`);
    setNewTriggerName('');
  };

  const handleAddUser = () => {
    if (!newUsername.trim()) return;
    const privs = newUserPrivs
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    const privExpr = privs.length > 0 ? privs.join(', ') : 'SELECT';
    const scopeName = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'jarvis_db'}.*`;
    const acc: MysqlUserAccount = {
      id: `usr_${Date.now()}`,
      username: newUsername.trim().replace(/[^a-zA-Z0-9_]+/g, '_'),
      host: newUserHost.trim() || '%',
      privileges: `${privExpr} ON ${scopeName}`,
      active: true,
    };
    const next: MysqlObjectsConfig = {
      ...mysqlConfig,
      users: [...mysqlConfig.users, acc],
    };
    onUpdateMysqlObjects(next, `Provisioned MySQL user '${acc.username}'@'${acc.host}'`);
    setNewUsername('');
  };

  const totalRows = project.tables.reduce((acc, t) => acc + t.rows.length, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="mysql-server-title"
        data-testid="mysql-server-modal"
        className="w-full max-w-5xl max-h-[90vh] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-500">
              <Server className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2
                  id="mysql-server-title"
                  className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100"
                >
                  MySQL Server 8.4 Workbench
                </h2>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-emerald-500/40 bg-emerald-500/10 text-[10px] font-mono text-emerald-600 dark:text-emerald-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  ONLINE · InnoDB · utf8mb4
                </span>
              </div>
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                mysql://root@localhost:3306/{project.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'jarvis_db'} · {project.tables.length} tables · {totalRows} rows
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {project.dialect !== 'mysql' && (
              <button
                type="button"
                data-testid="mysql-switch-dialect-btn"
                onClick={onSwitchToMysqlDialect}
                className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-500/20"
              >
                Switch Active Dialect to MySQL
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close MySQL Server Workbench"
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 flex items-center gap-1.5 overflow-x-auto">
          {(
            [
              { id: 'console', label: 'Query Console', icon: Terminal },
              { id: 'status', label: 'Server Status & Tables', icon: Database },
              { id: 'objects', label: 'Views, Triggers & Procedures', icon: Workflow },
              { id: 'users', label: 'Users & Privileges', icon: Shield },
              { id: 'binlog', label: 'Live Binlog Stream', icon: Activity },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`mysql-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {activeTab === 'console' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {QUICK_COMMANDS.map((cmd) => (
                  <button
                    key={cmd}
                    type="button"
                    onClick={() => {
                      setQuery(cmd);
                      runMysqlQuery(cmd);
                    }}
                    className="px-2 py-1 text-[11px] font-mono rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-sky-400 text-slate-700 dark:text-slate-200"
                  >
                    {cmd}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    const cmd = `DESCRIBE \`${firstTableName}\`;`;
                    setQuery(cmd);
                    runMysqlQuery(cmd);
                  }}
                  className="px-2 py-1 text-[11px] font-mono rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-sky-400 text-sky-600 dark:text-sky-300"
                >
                  DESCRIBE `{firstTableName}`;
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const cmd = `SHOW INDEX FROM \`${firstTableName}\`;`;
                    setQuery(cmd);
                    runMysqlQuery(cmd);
                  }}
                  className="px-2 py-1 text-[11px] font-mono rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-sky-400 text-emerald-600 dark:text-emerald-300"
                >
                  SHOW INDEX FROM `{firstTableName}`;
                </button>
              </div>

              <div className="rounded-lg border border-slate-300 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-950">
                <textarea
                  rows={4}
                  data-testid="mysql-console-input"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="w-full p-3 text-xs font-mono bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none"
                  placeholder="SHOW TABLES; or SELECT * FROM `Orders`;"
                />
                <div className="px-3 py-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between bg-white dark:bg-slate-900/70">
                  <span className="text-[11px] font-mono text-slate-500">
                    Supports MySQL SHOW, DESCRIBE, SELECT, INSERT, UPDATE, JOIN queries
                  </span>
                  <button
                    type="button"
                    data-testid="mysql-run-query-btn"
                    disabled={running}
                    onClick={() => runMysqlQuery(query)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>{running ? 'Running...' : 'Execute Query'}</span>
                  </button>
                </div>
              </div>

              {error && (
                <div className="p-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-300 font-mono">
                  ERROR: {error}
                </div>
              )}

              {result && (
                <div
                  data-testid="mysql-console-result"
                  className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden"
                >
                  <div className="px-3 py-1.5 bg-slate-100 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] font-mono text-slate-600 dark:text-slate-300">
                    <span>{result.message}</span>
                    <span>{result.executionTimeMs} ms</span>
                  </div>
                  {result.columns.length > 0 && (
                    <div className="max-h-64 overflow-auto">
                      <table className="w-full text-xs border-collapse font-mono">
                        <thead>
                          <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                            {result.columns.map((c) => (
                              <th
                                key={c}
                                className="px-2.5 py-1.5 text-left font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
                              >
                                {c}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {result.rows.map((row, rIdx) => (
                            <tr key={rIdx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                              {row.map((val, cIdx) => (
                                <td
                                  key={cIdx}
                                  className="px-2.5 py-1.5 text-slate-700 dark:text-slate-300 whitespace-nowrap"
                                >
                                  {val === null || val === undefined ? 'NULL' : String(val)}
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

          {activeTab === 'status' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                  <div className="text-[11px] text-slate-500">Server Engine</div>
                  <div className="text-sm font-bold font-mono text-sky-600 dark:text-sky-400">
                    MySQL 8.4.0 InnoDB
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                  <div className="text-[11px] text-slate-500">Character Set</div>
                  <div className="text-sm font-bold font-mono text-emerald-600 dark:text-emerald-400">
                    utf8mb4_unicode_ci
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                  <div className="text-[11px] text-slate-500">Schema Tables</div>
                  <div className="text-sm font-bold font-mono text-violet-600 dark:text-violet-400">
                    {project.tables.length} Tables
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                  <div className="text-[11px] text-slate-500">Total Stored Rows</div>
                  <div className="text-sm font-bold font-mono text-amber-600 dark:text-amber-400">
                    {totalRows} Rows
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-3 py-2 bg-slate-100 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold">
                  InnoDB Table Inspector (SHOW TABLE STATUS)
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse font-mono">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-left">
                        <th className="px-3 py-2">Table Name</th>
                        <th className="px-3 py-2">Engine</th>
                        <th className="px-3 py-2">Columns</th>
                        <th className="px-3 py-2">Rows</th>
                        <th className="px-3 py-2">Collation</th>
                        <th className="px-3 py-2">Inspect</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {project.tables.map((t) => (
                        <tr key={t.id}>
                          <td className="px-3 py-2 font-semibold text-sky-600 dark:text-sky-400">
                            {t.name}
                          </td>
                          <td className="px-3 py-2">InnoDB</td>
                          <td className="px-3 py-2">{t.columns.length}</td>
                          <td className="px-3 py-2">{t.rows.length}</td>
                          <td className="px-3 py-2">utf8mb4_unicode_ci</td>
                          <td className="px-3 py-2">
                            <button
                              type="button"
                              onClick={() => {
                                const cmd = `DESCRIBE \`${t.name}\`;`;
                                setQuery(cmd);
                                setActiveTab('console');
                                runMysqlQuery(cmd);
                              }}
                              className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 hover:border-sky-400 text-[11px]"
                            >
                              DESCRIBE
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'objects' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Views Manager */}
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  MySQL Views ({mysqlConfig.views.length})
                </div>
                <div className="space-y-2 max-h-40 overflow-y-auto">
                  {mysqlConfig.views.map((v) => (
                    <div
                      key={v.id}
                      className="p-2 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-semibold text-sky-600 dark:text-sky-400">
                          VIEW `{v.name}`
                        </div>
                        <pre className="text-[10.5px] font-mono text-slate-500 truncate mt-0.5">
                          {v.selectSql}
                        </pre>
                      </div>
                      <button
                        type="button"
                        aria-label={`Delete view ${v.name}`}
                        onClick={() =>
                          onUpdateMysqlObjects(
                            { ...mysqlConfig, views: mysqlConfig.views.filter((x) => x.id !== v.id) },
                            `Removed MySQL VIEW "${v.name}"`
                          )
                        }
                        className="text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <input
                    type="text"
                    placeholder="View name (e.g. v_active_orders)"
                    value={newViewName}
                    onChange={(e) => setNewViewName(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <textarea
                    rows={2}
                    placeholder={`SELECT * FROM \`${firstTableName}\`;`}
                    value={newViewSql}
                    onChange={(e) => setNewViewSql(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    onClick={handleAddView}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded bg-sky-600 text-white hover:bg-sky-500"
                  >
                    <Plus className="w-3.5 h-3.5" /> Create View
                  </button>
                </div>
              </div>

              {/* Triggers & Stored Procedures */}
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  Triggers ({mysqlConfig.triggers.length}) & Procedures ({mysqlConfig.procedures.length})
                </div>
                <div className="space-y-2 max-h-40 overflow-y-auto">
                  {mysqlConfig.triggers.map((tr) => (
                    <div
                      key={tr.id}
                      className="p-2 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs flex items-start justify-between gap-2"
                    >
                      <div>
                        <div className="font-mono font-semibold text-amber-600 dark:text-amber-300">
                          TRIGGER `{tr.name}` ({tr.timing} {tr.event} ON `{tr.tableName}`)
                        </div>
                        <div className="text-[10.5px] font-mono text-slate-500 truncate">
                          {tr.bodySql}
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Delete trigger ${tr.name}`}
                        onClick={() =>
                          onUpdateMysqlObjects(
                            {
                              ...mysqlConfig,
                              triggers: mysqlConfig.triggers.filter((x) => x.id !== tr.id),
                            },
                            `Removed MySQL TRIGGER "${tr.name}"`
                          )
                        }
                        className="text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  {mysqlConfig.procedures.map((pr) => (
                    <div
                      key={pr.id}
                      className="p-2 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs"
                    >
                      <div className="font-mono font-semibold text-emerald-600 dark:text-emerald-300">
                        PROCEDURE `{pr.name}`({pr.params})
                      </div>
                      <div className="text-[10.5px] font-mono text-slate-500 truncate">
                        {pr.bodySql}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="grid grid-cols-3 gap-1.5">
                    <input
                      type="text"
                      placeholder="trg_name"
                      value={newTriggerName}
                      onChange={(e) => setNewTriggerName(e.target.value)}
                      className="px-2 py-1 text-xs font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                    <select
                      value={newTriggerTiming}
                      onChange={(e) => setNewTriggerTiming(e.target.value as 'BEFORE' | 'AFTER')}
                      className="px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="AFTER">AFTER</option>
                      <option value="BEFORE">BEFORE</option>
                    </select>
                    <select
                      value={newTriggerEvent}
                      onChange={(e) =>
                        setNewTriggerEvent(e.target.value as 'INSERT' | 'UPDATE' | 'DELETE')
                      }
                      className="px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="INSERT">INSERT</option>
                      <option value="UPDATE">UPDATE</option>
                      <option value="DELETE">DELETE</option>
                    </select>
                  </div>
                  <select
                    value={newTriggerTable}
                    onChange={(e) => setNewTriggerTable(e.target.value)}
                    className="w-full px-2 py-1 text-xs font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {project.tables.map((t) => (
                      <option key={t.id} value={t.name}>
                        ON {t.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleAddTrigger}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded bg-amber-600 text-white hover:bg-amber-500"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Trigger
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'users' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <div className="px-3 py-2 bg-slate-100 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold">
                    MySQL Accounts (mysql.user)
                  </div>
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {mysqlConfig.users.map((u) => (
                      <div key={u.id} className="p-2.5 flex items-center justify-between gap-2 text-xs">
                        <div>
                          <div className="font-mono font-semibold text-sky-600 dark:text-sky-400">
                            &apos;{u.username}&apos;@&apos;{u.host}&apos;
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {u.privileges}{!u.active ? ' (LOCKED)' : ''}
                          </div>
                        </div>
                        {mysqlConfig.users.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateMysqlObjects(
                                {
                                  ...mysqlConfig,
                                  users: mysqlConfig.users.filter((x) => x.id !== u.id),
                                },
                                `Revoked MySQL user '${u.username}'@'${u.host}'`
                              )
                            }
                            className="text-slate-400 hover:text-rose-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="text-xs font-semibold flex items-center gap-1.5">
                    <UserPlus className="w-3.5 h-3.5 text-emerald-500" />
                    Provision MySQL User & Privileges
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder="username (e.g. store_api)"
                      value={newUsername}
                      onChange={(e) => setNewUsername(e.target.value)}
                      className="px-2.5 py-1.5 text-xs font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                    <input
                      type="text"
                      placeholder="host (%)"
                      value={newUserHost}
                      onChange={(e) => setNewUserHost(e.target.value)}
                      className="px-2.5 py-1.5 text-xs font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <input
                    type="text"
                    placeholder="Privileges (SELECT, INSERT, UPDATE)"
                    value={newUserPrivs}
                    onChange={(e) => setNewUserPrivs(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    onClick={handleAddUser}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-emerald-600 text-white hover:bg-emerald-500"
                  >
                    <Plus className="w-3.5 h-3.5" /> Grant Account
                  </button>

                  <pre className="p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-[10.5px] font-mono text-slate-600 dark:text-slate-300 overflow-x-auto">
                    {generateMysqlUserGrantsSql(mysqlConfig.users)}
                  </pre>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'binlog' && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-3 py-2 bg-slate-100 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold flex items-center justify-between">
                <span>Live Server Binlog & Database Activity Stream</span>
                <span className="font-mono text-[11px] text-slate-500">
                  {liveActivityLog.length} events
                </span>
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
                {liveActivityLog.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    No live binlog events captured yet. Run a query, place an order, or edit live code to stream events here.
                  </div>
                ) : (
                  liveActivityLog.map((ev) => (
                    <div key={ev.id} className="px-3 py-2 text-xs font-mono flex items-start justify-between gap-3">
                      <div>
                        <span className="inline-block px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-600 dark:text-sky-300 text-[10px] mr-2 uppercase">
                          {ev.kind}
                        </span>
                        <span className="text-slate-700 dark:text-slate-200">{ev.summary}</span>
                      </div>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        {new Date(ev.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
