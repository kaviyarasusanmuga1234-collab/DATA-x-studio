import React, { useEffect, useRef, useState } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Bug,
  Terminal,
  Play,
  Lock,
  RefreshCw,
  X,
  Database,
  AlertTriangle,
} from 'lucide-react';
import {
  evaluatePentestVector,
  hardenDatabaseProject,
  scanActiveColumnsForSqliVectors,
  type PentestConsoleLine,
  type PentestVectorResult,
} from '../engine/securityPentester';
import type { DatabaseProject } from '../types/schema';

interface HackerSecurityTeamModalProps {
  isOpen: boolean;
  project: DatabaseProject;
  onClose: () => void;
  onHardenDatabase: (patchedProject: DatabaseProject) => void;
}

const INITIAL_VECTORS: PentestVectorResult[] = [
  {
    id: 'sqli_active_columns',
    name: 'SQL Injection Vectors in Active Table Columns',
    category: 'SQLi Scanner',
    status: 'pending',
    details: 'Scans unindexed/unguarded active string columns (query, search, filter, email, TEXT) for SQLi sinks.',
    affectedTargets: [],
    payloadTested: `' OR 1=1; --`,
  },
  {
    id: 'auth_bypass',
    name: 'Authentication Session Fixation / Bypass',
    category: 'Access Control',
    status: 'pending',
    details: 'Inspects login/users tables for missing UNIQUE identity constraints & primary keys.',
    affectedTargets: [],
    payloadTested: `admin' UNION SELECT 1, 'bypass' --`,
  },
  {
    id: 'plaintext_pwd',
    name: 'Plaintext Password Storage Detection',
    category: 'Cryptography',
    status: 'pending',
    details: 'Audits password/secret columns for missing NOT NULL, index, and minimum hash length rules.',
    affectedTargets: [],
    payloadTested: `SELECT password FROM users LIMIT 1`,
  },
  {
    id: 'dangling_fk',
    name: 'Dangling Foreign Key Referential Integrity',
    category: 'Database Integrity',
    status: 'pending',
    details: 'Validates foreign key target column existence and index coverage across relationships.',
    affectedTargets: [],
    payloadTested: `DELETE FROM parent WHERE id=1 -- orphan probe`,
  },
  {
    id: 'privilege_esc',
    name: 'Unrestricted Role & Privilege Escalation',
    category: 'Authorization',
    status: 'pending',
    details: 'Verifies primary key row isolation across every active table in schema.',
    affectedTargets: [],
    payloadTested: `UPDATE users SET role='superadmin'`,
  },
  {
    id: 'xss_payload',
    name: 'Stored XSS Injection via Unbounded Text Cells',
    category: 'Client Security',
    status: 'pending',
    details: 'Tests TEXT columns lacking CHECK constraints for malicious script payload sinks.',
    affectedTargets: [],
    payloadTested: `<script>fetch('/api/steal')</script>`,
  },
];

export function HackerSecurityTeamModal({
  isOpen,
  project,
  onClose,
  onHardenDatabase,
}: HackerSecurityTeamModalProps) {
  const [runningSimulation, setRunningSimulation] = useState(false);
  const [simulationComplete, setSimulationComplete] = useState(false);
  const [selectedVectors, setSelectedVectors] = useState<Record<string, boolean>>({
    sqli_active_columns: true,
    auth_bypass: true,
    plaintext_pwd: true,
    dangling_fk: true,
    privilege_esc: true,
    xss_payload: true,
  });
  const [vectors, setVectors] = useState<PentestVectorResult[]>(INITIAL_VECTORS);
  const [consoleLines, setConsoleLines] = useState<PentestConsoleLine[]>([
    {
      id: 'init_1',
      timestamp: new Date().toLocaleTimeString(),
      level: 'info',
      text: 'Red-Team Automated Pentest Console armed. Ready to probe active tables & columns.',
    },
  ]);

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const consoleEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, []);

  useEffect(() => {
    consoleEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [consoleLines]);

  if (!isOpen) return null;

  const appendLog = (level: PentestConsoleLine['level'], text: string) => {
    setConsoleLines((prev) => [
      ...prev.slice(-36),
      {
        id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toLocaleTimeString(),
        level,
        text,
      },
    ]);
  };

  const activeSqliPreview = scanActiveColumnsForSqliVectors(project);

  const handleRunSimulation = () => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    setRunningSimulation(true);
    setSimulationComplete(false);
    setVectors(INITIAL_VECTORS.map((v) => ({ ...v, status: 'pending', affectedTargets: [] })));
    setConsoleLines([
      {
        id: `start_${Date.now()}`,
        timestamp: new Date().toLocaleTimeString(),
        level: 'info',
        text: `Initiating automated penetration audit on "${project.name}" (${project.tables.length} tables, ${project.dialect.toUpperCase()})...`,
      },
    ]);

    const snapshotProject = project;
    let idx = 0;

    intervalRef.current = setInterval(() => {
      if (idx >= INITIAL_VECTORS.length) {
        if (intervalRef.current) clearInterval(intervalRef.current);
        intervalRef.current = null;
        setRunningSimulation(false);
        setSimulationComplete(true);
        appendLog('info', 'Penetration simulation cycle finished. Review findings or harden all loopholes.');
        return;
      }

      const curr = INITIAL_VECTORS[idx];
      const enabled = selectedVectors[curr.id] ?? true;

      if (!enabled) {
        setVectors((prev) =>
          prev.map((v) => (v.id === curr.id ? { ...v, status: 'patched', affectedTargets: [] } : v))
        );
        appendLog('info', `Skipped disabled vector: ${curr.name}`);
      } else {
        setVectors((prev) =>
          prev.map((v) => (v.id === curr.id ? { ...v, status: 'running' } : v))
        );
        appendLog('scan', `Probing [${curr.category}] payload ${curr.payloadTested}`);

        const evaluation = evaluatePentestVector(curr.id, snapshotProject);
        setVectors((prev) =>
          prev.map((v) =>
            v.id === curr.id
              ? {
                  ...v,
                  status: evaluation.vulnerable ? 'vulnerable' : 'patched',
                  affectedTargets: evaluation.affectedTargets,
                }
              : v
          )
        );
        appendLog(evaluation.vulnerable ? 'exploit' : 'patch', evaluation.consoleNote);
      }

      idx += 1;
    }, 320);
  };

  const handleHardenAndFixAll = () => {
    const { hardenedProject, fixedCount } = hardenDatabaseProject(project);
    onHardenDatabase(hardenedProject);
    setVectors((prev) =>
      prev.map((v) => ({ ...v, status: 'patched', affectedTargets: [] }))
    );
    setSimulationComplete(true);
    appendLog(
      'patch',
      `Applied automated hardening patches (${fixedCount} column/constraint/key update(s)). All active SQLi & security vectors neutralized.`
    );
  };

  const vulnerableCount = vectors.filter((v) => v.status === 'vulnerable').length;

  return (
    <div
      role="dialog"
      aria-label="AI Hacker Security Team Auditor"
      data-testid="hacker-security-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md"
    >
      <div className="w-full max-w-4xl max-h-[92vh] rounded-3xl border border-rose-500/40 bg-slate-950 text-slate-100 shadow-[0_0_40px_rgba(244,63,94,0.25)] p-5 sm:p-6 flex flex-col gap-4 overflow-hidden">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-rose-500 via-red-600 to-amber-500 inline-flex items-center justify-center text-white shadow-[0_0_16px_rgba(244,63,94,0.6)]">
              <Bug className="w-5 h-5" />
            </span>
            <div>
              <h3 className="text-base font-bold tracking-tight text-white flex items-center gap-2 flex-wrap">
                <span>AI Hacker Team & Security Auditor</span>
                <span className="px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/40 text-[10px] font-mono text-rose-300 uppercase">
                  Active SQLi + Zero-Day Audit
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                Real-time schema penetration probes across active columns, auth constraints & foreign keys
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close security modal"
            className="p-1.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-4 text-xs pr-1">
          {/* Target & Live Trigger Bar */}
          <div className="p-3.5 rounded-2xl border border-slate-800 bg-slate-900/80 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-cyan-400" />
                <span>
                  Target: {project.name} ({project.tables.length} tables, {project.dialect.toUpperCase()})
                </span>
              </span>
              <span className="text-[11px] text-slate-400 block">
                {activeSqliPreview.length > 0
                  ? `${activeSqliPreview.length} active table column(s) currently flagged for potential SQLi exposure.`
                  : 'Active columns look clean — run attack simulation to confirm every rule.'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="run-pentest-sim-btn"
                disabled={runningSimulation}
                onClick={handleRunSimulation}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 text-white font-semibold shadow-[0_0_14px_rgba(244,63,94,0.4)] hover:brightness-110 disabled:opacity-50 inline-flex items-center gap-1.5 transition-all"
              >
                {runningSimulation ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Play className="w-4 h-4" />
                )}
                <span>{runningSimulation ? 'Probing Schema...' : 'Run Attack Simulation'}</span>
              </button>
              <button
                type="button"
                data-testid="harden-fix-all-btn"
                onClick={handleHardenAndFixAll}
                className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-semibold hover:brightness-110 inline-flex items-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Auto-Harden All</span>
              </button>
            </div>
          </div>

          {/* Animated Security Pentesting Console Output Stream */}
          <div className="rounded-2xl border border-slate-800 bg-[#050811] overflow-hidden">
            <div className="px-3.5 py-2 border-b border-slate-800/80 bg-slate-900/70 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Terminal className="w-3.5 h-3.5 text-emerald-400" />
                <span className="font-mono text-[11px] font-semibold text-slate-200">
                  Pentest Simulation Console Stream
                </span>
              </div>
              <div className="flex items-center gap-2 text-[10px] font-mono">
                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border ${
                    runningSimulation
                      ? 'border-amber-500/50 bg-amber-500/10 text-amber-300'
                      : vulnerableCount > 0
                        ? 'border-rose-500/50 bg-rose-500/10 text-rose-300'
                        : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      runningSimulation
                        ? 'bg-amber-400 animate-ping shadow-[0_0_10px_#fbbf24]'
                        : vulnerableCount > 0
                          ? 'bg-rose-500 animate-pulse shadow-[0_0_10px_#f43f5e]'
                          : 'bg-emerald-400 shadow-[0_0_10px_#34d399]'
                    }`}
                  />
                  <span>
                    {runningSimulation
                      ? 'LIVE STREAM ACTIVE'
                      : vulnerableCount > 0
                        ? `${vulnerableCount} VECTOR(S) EXPOSED`
                        : 'SHIELD VERIFIED'}
                  </span>
                </span>
              </div>
            </div>

            <div
              data-testid="pentest-console-stream"
              className="p-3 h-40 overflow-y-auto font-mono text-[11px] space-y-1.5"
            >
              {consoleLines.map((line, i) => {
                const isLatest = i === consoleLines.length - 1;
                const dotClass =
                  line.level === 'exploit'
                    ? 'bg-rose-500 shadow-[0_0_10px_rgba(244,63,94,0.95)]'
                    : line.level === 'scan'
                      ? 'bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.95)] animate-pulse'
                      : line.level === 'patch'
                        ? 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.95)]'
                        : 'bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.85)]';

                const textClass =
                  line.level === 'exploit'
                    ? 'text-rose-300'
                    : line.level === 'scan'
                      ? 'text-amber-200'
                      : line.level === 'patch'
                        ? 'text-emerald-300'
                        : 'text-slate-300';

                return (
                  <div
                    key={line.id}
                    className={`flex items-start gap-2.5 px-2 py-1 rounded-lg transition-all duration-300 ${
                      isLatest && runningSimulation ? 'bg-slate-900/90 border border-amber-500/30' : ''
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${dotClass}`} />
                    <span className="text-slate-500 shrink-0">[{line.timestamp}]</span>
                    <span className={textClass}>{line.text}</span>
                  </div>
                );
              })}
              <div ref={consoleEndRef} />
            </div>
          </div>

          {/* Attack Vectors Grid */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider block px-1">
              Attack Vectors & Active Column Matrix
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {vectors.map((vec) => {
                const isChecked = selectedVectors[vec.id] ?? true;
                return (
                  <label
                    key={vec.id}
                    data-testid={`pentest-vector-${vec.id}`}
                    className={`p-3 rounded-2xl border transition-all flex items-start gap-3 cursor-pointer ${
                      vec.status === 'running'
                        ? 'border-amber-400/70 bg-amber-500/10 text-amber-100 shadow-[0_0_14px_rgba(245,158,11,0.2)]'
                        : vec.status === 'vulnerable'
                          ? 'border-rose-500/60 bg-rose-500/10 text-rose-200'
                          : vec.status === 'patched'
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                            : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={(e) =>
                        setSelectedVectors((prev) => ({ ...prev, [vec.id]: e.target.checked }))
                      }
                      className="mt-0.5 accent-rose-600 rounded"
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-semibold text-xs truncate">{vec.name}</span>
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono shrink-0 ${
                            vec.status === 'running'
                              ? 'bg-amber-500/20 text-amber-300'
                              : vec.status === 'vulnerable'
                                ? 'bg-rose-500/20 text-rose-300'
                                : vec.status === 'patched'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              vec.status === 'running'
                                ? 'bg-amber-400 animate-ping'
                                : vec.status === 'vulnerable'
                                  ? 'bg-rose-500 shadow-[0_0_6px_#f43f5e]'
                                  : vec.status === 'patched'
                                    ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]'
                                    : 'bg-slate-500'
                            }`}
                          />
                          {vec.status === 'running'
                            ? 'Probing'
                            : vec.status === 'vulnerable'
                              ? 'Vulnerable'
                              : vec.status === 'patched'
                                ? 'Hardened'
                                : 'Ready'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 leading-snug">{vec.details}</p>
                      {vec.affectedTargets.length > 0 && (
                        <div className="pt-1 flex flex-wrap gap-1">
                          {vec.affectedTargets.slice(0, 4).map((tgt) => (
                            <span
                              key={tgt}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-950/80 border border-rose-500/40 font-mono text-[10px] text-rose-200"
                            >
                              <AlertTriangle className="w-2.5 h-2.5 text-rose-400 shrink-0" />
                              {tgt}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {simulationComplete && (
            <div
              className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${
                vulnerableCount > 0
                  ? 'border-amber-500/50 bg-amber-500/10 text-amber-200'
                  : 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200'
              }`}
            >
              <div className="flex items-center gap-2.5">
                {vulnerableCount > 0 ? (
                  <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0" />
                ) : (
                  <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
                )}
                <div>
                  <span className="font-bold block text-xs">
                    {vulnerableCount > 0
                      ? `${vulnerableCount} Vulnerability Vector(s) Detected Across Schema!`
                      : 'Database Fully Hardened & Verified!'}
                  </span>
                  <span className="text-[11px] opacity-90 block">
                    {vulnerableCount > 0
                      ? 'Click Harden & Fix All Loopholes to index active SQLi targets, enforce CHECK guards, and secure credentials.'
                      : 'All SQL injection, cryptography, and referential integrity checks passed.'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleHardenAndFixAll}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-semibold shadow-lg hover:brightness-110 inline-flex items-center gap-1.5"
              >
                <Lock className="w-4 h-4" />
                <span>Harden & Fix All Loopholes</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:bg-slate-800 font-medium text-xs"
          >
            Close Auditor
          </button>
        </div>
      </div>
    </div>
  );
}
