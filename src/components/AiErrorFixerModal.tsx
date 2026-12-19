import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Loader2,
  Play,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import type { AnalyzedSourceFile } from '../engine/projectAuditor';
import {
  AI_FIXER_CHECKPOINTS,
  executeAiFixerCheckpointStep,
  type AiFixerCheckpoint,
} from '../engine/securityPentester';
import type { DatabaseProject, ValidationIssue } from '../types/schema';

interface AiErrorFixerModalProps {
  isOpen: boolean;
  project: DatabaseProject;
  analyzedFiles: AnalyzedSourceFile[];
  validationIssues: ValidationIssue[];
  activeErrorBanner?: string | null;
  onRunningChange?: (running: boolean) => void;
  onApplyFixedProject: (nextProject: DatabaseProject, summary: string) => void;
  onClose: () => void;
}

export function AiErrorFixerModal({
  isOpen,
  project,
  analyzedFiles,
  validationIssues,
  activeErrorBanner,
  onRunningChange,
  onApplyFixedProject,
  onClose,
}: AiErrorFixerModalProps) {
  const [checkpoints, setCheckpoints] = useState<AiFixerCheckpoint[]>(() =>
    AI_FIXER_CHECKPOINTS.map((c) => ({ ...c, status: 'pending' }))
  );
  const [isRunning, setIsRunning] = useState(false);
  const [totalRepairs, setTotalRepairs] = useState(0);
  const [completed, setCompleted] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setCheckpoints(AI_FIXER_CHECKPOINTS.map((c) => ({ ...c, status: 'pending' })));
    setCompleted(false);
    setTotalRepairs(0);
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      onRunningChange?.(false);
    };
  }, [onRunningChange]);

  if (!isOpen) return null;

  const runAgentCheckpoints = () => {
    if (isRunning) return;
    setIsRunning(true);
    setCompleted(false);
    setTotalRepairs(0);
    onRunningChange?.(true);

    let workingProject = project;
    let cumulativeRepairs = 0;

    const runStep = (stepIdx: number) => {
      if (stepIdx >= AI_FIXER_CHECKPOINTS.length) {
        setIsRunning(false);
        setCompleted(true);
        onRunningChange?.(false);
        onApplyFixedProject(
          workingProject,
          cumulativeRepairs > 0
            ? `AI Agent repaired ${cumulativeRepairs} bug, error, and security issue(s) across ${AI_FIXER_CHECKPOINTS.length} checkpoints.`
            : 'AI Agent verified all 5 checkpoints — workspace is clean and hardened.'
        );
        return;
      }

      const targetCp = AI_FIXER_CHECKPOINTS[stepIdx];
      setCheckpoints((prev) =>
        prev.map((cp, i) => (i === stepIdx ? { ...cp, status: 'running' } : cp))
      );

      timerRef.current = setTimeout(() => {
        const res = executeAiFixerCheckpointStep(targetCp.id, workingProject, analyzedFiles);
        workingProject = res.nextProject;
        cumulativeRepairs += res.repairsApplied;
        setTotalRepairs(cumulativeRepairs);

        setCheckpoints((prev) =>
          prev.map((cp, i) =>
            i === stepIdx
              ? {
                  ...cp,
                  status: res.repairsApplied > 0 ? 'fixed' : 'passed',
                  summary: res.logMessage,
                }
              : cp
          )
        );

        runStep(stepIdx + 1);
      }, 360);
    };

    runStep(0);
  };

  const doneCount = checkpoints.filter((c) => c.status === 'fixed' || c.status === 'passed').length;
  const progressPct = Math.round((doneCount / checkpoints.length) * 100);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="AI Error & Security Fixer Agent"
      data-testid="ai-error-fixer-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md"
    >
      <div className="w-full max-w-2xl rounded-3xl border border-violet-500/40 bg-white dark:bg-[#0D1021] text-slate-900 dark:text-slate-100 shadow-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-violet-600 via-indigo-600 to-cyan-500 inline-flex items-center justify-center text-white shadow-[0_0_18px_rgba(124,58,237,0.5)]">
              <Bot className="w-5 h-5" />
            </span>
            <div>
              <h3 className="text-sm sm:text-base font-bold flex items-center gap-2">
                <span>AI Autonomous Bug & Error Fixer Agent</span>
                <span className="px-2 py-0.5 rounded-full bg-violet-500/15 border border-violet-500/40 text-[10px] font-mono text-violet-600 dark:text-violet-300">
                  5-Step Checkpoints
                </span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Clears validation errors, code bugs, dangling foreign keys & SQL injection loopholes step-by-step
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Agent"
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {(activeErrorBanner || validationIssues.length > 0) && !completed && (
          <div className="p-3 rounded-2xl border border-rose-500/40 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-200 flex items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="font-semibold">
                {activeErrorBanner
                  ? `Active Process Error: ${activeErrorBanner}`
                  : `${validationIssues.length} active schema/validation issue(s) queued for repair`}
              </div>
              <div className="text-[11px] opacity-85">
                Start the AI Agent to resolve every checkpoint automatically.
              </div>
            </div>
            <Sparkles className="w-4 h-4 text-rose-400 shrink-0" />
          </div>
        )}

        {/* Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-medium">
            <span className="text-slate-600 dark:text-slate-300">
              Agent Execution Progress ({doneCount}/{checkpoints.length} checkpoints)
            </span>
            <span className="font-mono text-violet-600 dark:text-violet-300">{progressPct}%</span>
          </div>
          <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              style={{ width: `${progressPct}%` }}
              className="h-full rounded-full bg-gradient-to-r from-violet-500 via-cyan-400 to-emerald-400 transition-all duration-300"
            />
          </div>
        </div>

        {/* Step-by-Step Checkpoint List */}
        <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1 text-xs">
          {checkpoints.map((cp) => (
            <div
              key={cp.id}
              data-testid={`ai-fixer-cp-${cp.id}`}
              className={`p-3 rounded-2xl border transition-all flex items-start gap-3 ${
                cp.status === 'running'
                  ? 'border-cyan-400/70 bg-cyan-500/10 shadow-[0_0_16px_rgba(34,211,238,0.18)]'
                  : cp.status === 'fixed'
                    ? 'border-emerald-500/50 bg-emerald-500/10'
                    : cp.status === 'passed'
                      ? 'border-sky-500/40 bg-sky-500/10'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60'
              }`}
            >
              <div className="mt-0.5 shrink-0">
                {cp.status === 'running' ? (
                  <Loader2 className="w-4 h-4 text-cyan-400 animate-spin" />
                ) : cp.status === 'fixed' ? (
                  <Wrench className="w-4 h-4 text-emerald-400" />
                ) : cp.status === 'passed' ? (
                  <CheckCircle2 className="w-4 h-4 text-sky-400" />
                ) : (
                  <span className="w-4 h-4 rounded-full border-2 border-slate-400/50 inline-block" />
                )}
              </div>
              <div className="flex-1 min-w-0 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-white">{cp.title}</span>
                  <span className="font-mono text-[10px] uppercase text-slate-500 dark:text-slate-400 shrink-0">
                    {cp.status}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  {cp.summary ?? cp.description}
                </p>
              </div>
            </div>
          ))}
        </div>

        {completed && (
          <div className="p-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200 text-xs flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
            <span>
              All 5 checkpoints completed! Applied <strong>{totalRepairs}</strong> automated fix(es) & security patches.
            </span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Close
          </button>
          <button
            type="button"
            data-testid="ai-agent-run-checkpoints-btn"
            disabled={isRunning}
            onClick={runAgentCheckpoints}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-xs font-semibold shadow-lg hover:brightness-110 disabled:opacity-50 inline-flex items-center gap-1.5"
          >
            {isRunning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            <span>{isRunning ? 'Repairing Step-by-Step...' : 'Run AI Error & Security Fixer'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
