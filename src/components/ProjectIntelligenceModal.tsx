import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  GitFork,
  Layers,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {
  analyzeTableImpact,
  buildProjectBrainGraph,
  PROJECT_MODULES,
  runProjectSecurityAndBugAudit,
  type AnalyzedSourceFile,
  type AuditFinding,
  type ProjectModuleId,
} from '../engine/projectAuditor';
import type { DatabaseProject, FolderImportStats } from '../types/schema';

export interface RepairRollbackEntry {
  findingId: string;
  title: string;
  appliedAt: string;
  previousProject: DatabaseProject;
}

interface ProjectIntelligenceModalProps {
  isOpen: boolean;
  initialTab?: 'brain' | 'audit' | 'modules';
  project: DatabaseProject;
  analyzedFiles: AnalyzedSourceFile[];
  folderStats: FolderImportStats | null;
  appliedFindingIds: Set<string>;
  repairedHistory: RepairRollbackEntry[];
  onApplyFindingRepair: (finding: AuditFinding) => void;
  onRollbackRepair: (findingId: string) => void;
  onSelectModule: (mod: ProjectModuleId) => void;
  onClose: () => void;
}

export function ProjectIntelligenceModal({
  isOpen,
  initialTab = 'brain',
  project,
  analyzedFiles,
  folderStats,
  appliedFindingIds,
  repairedHistory,
  onApplyFindingRepair,
  onRollbackRepair,
  onSelectModule,
  onClose,
}: ProjectIntelligenceModalProps) {
  const [tab, setTab] = useState<'brain' | 'audit' | 'modules'>(initialTab);
  const [impactTableId, setImpactTableId] = useState<string>(project.tables[0]?.id ?? '');
  const [pendingApprovalFinding, setPendingApprovalFinding] = useState<AuditFinding | null>(null);

  useEffect(() => {
    if (isOpen) setTab(initialTab);
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!project.tables.some((t) => t.id === impactTableId)) {
      setImpactTableId(project.tables[0]?.id ?? '');
    }
  }, [project.tables, impactTableId]);

  const brain = useMemo(
    () => buildProjectBrainGraph(project, analyzedFiles, folderStats),
    [project, analyzedFiles, folderStats]
  );

  const impactReport = useMemo(
    () => (impactTableId ? analyzeTableImpact(project, impactTableId, brain) : null),
    [project, impactTableId, brain]
  );

  const audit = useMemo(
    () => runProjectSecurityAndBugAudit(project, analyzedFiles, appliedFindingIds),
    [project, analyzedFiles, appliedFindingIds]
  );

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="project-intelligence-title"
        data-testid="project-intelligence-modal"
        className="w-full max-w-4xl max-h-[90vh] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Brain className="w-5 h-5 text-sky-500 shrink-0" />
            <div className="min-w-0">
              <h2
                id="project-intelligence-title"
                className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate"
              >
                AI Project Brain, Impact Graph & Security Auditor
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {project.name} · {brain.languages.join(' · ')} · Security Score{' '}
                <span className="font-mono tabular-nums font-semibold">{audit.score}/100</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Project Brain modal"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="px-5 pt-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 overflow-x-auto bg-slate-50/70 dark:bg-slate-950/50">
          <button
            type="button"
            data-testid="intel-tab-brain"
            onClick={() => setTab('brain')}
            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
              tab === 'brain'
                ? 'border-sky-500 text-sky-600 dark:text-sky-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            AI Brain & Impact Analysis
          </button>
          <button
            type="button"
            data-testid="intel-tab-audit"
            onClick={() => setTab('audit')}
            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
              tab === 'audit'
                ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <span>Bugs & Security</span>
            <span className="font-mono tabular-nums text-[11px] text-amber-500">
              ({audit.findings.filter((f) => !f.fixed).length})
            </span>
          </button>
          <button
            type="button"
            data-testid="intel-tab-modules"
            onClick={() => setTab('modules')}
            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
              tab === 'modules'
                ? 'border-violet-500 text-violet-600 dark:text-violet-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Application Modules
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {tab === 'brain' && (
            <>
              {/* Knowledge Graph Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
                  <div className="text-[11px] text-slate-500">Frontend Pages</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-sky-500">
                    {brain.pages.length}
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
                  <div className="text-[11px] text-slate-500">API Endpoints</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-violet-500">
                    {brain.apis.length}
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
                  <div className="text-[11px] text-slate-500">Database Tables</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-emerald-500">
                    {brain.tables.length}
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
                  <div className="text-[11px] text-slate-500">Graph Edges</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-amber-500">
                    {brain.edges.length}
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-1.5">
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  Detected Architecture Stack
                </div>
                <div className="text-slate-600 dark:text-slate-400">
                  Languages: <span className="font-mono text-slate-800 dark:text-slate-200">{brain.languages.join(' · ')}</span>
                  {'  |  '}
                  Frameworks: <span className="font-mono text-slate-800 dark:text-slate-200">{brain.frameworks.join(' · ')}</span>
                  {'  |  '}
                  Source Files Indexed: <span className="font-mono tabular-nums">{analyzedFiles.length}</span>
                </div>
              </div>

              {/* Impact Analysis Selector */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/70 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
                    <GitFork className="w-4 h-4 text-sky-500" />
                    <span>Pre-Change Impact Analysis</span>
                  </div>
                  <select
                    aria-label="Inspect table impact"
                    data-testid="impact-table-select"
                    value={impactTableId}
                    onChange={(e) => setImpactTableId(e.target.value)}
                    className="px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                  >
                    {project.tables.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>

                {impactReport ? (
                  <div data-testid="impact-analysis-report" className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                      <span className="text-slate-700 dark:text-slate-300">{impactReport.summary}</span>
                      <span
                        className={`font-mono text-[11px] font-bold uppercase ${
                          impactReport.riskLevel === 'high'
                            ? 'text-rose-500'
                            : impactReport.riskLevel === 'medium'
                              ? 'text-amber-500'
                              : 'text-emerald-500'
                        }`}
                      >
                        {impactReport.riskLevel} Impact Risk
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                        <div className="text-[11px] font-semibold text-sky-500 mb-1.5">
                          Affected Pages ({impactReport.affectedPages.length})
                        </div>
                        <ul className="space-y-1 text-slate-600 dark:text-slate-300 font-mono text-[11px]">
                          {impactReport.affectedPages.map((pg) => (
                            <li key={pg} className="truncate">• {pg}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                        <div className="text-[11px] font-semibold text-violet-500 mb-1.5">
                          Affected APIs ({impactReport.affectedApis.length})
                        </div>
                        <ul className="space-y-1 text-slate-600 dark:text-slate-300 font-mono text-[11px]">
                          {impactReport.affectedApis.map((api) => (
                            <li key={api} className="truncate">• {api}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                        <div className="text-[11px] font-semibold text-emerald-500 mb-1.5">
                          Dependent Tables ({impactReport.dependentTables.length})
                        </div>
                        {impactReport.dependentTables.length === 0 ? (
                          <p className="text-slate-400">No child FK tables reference this table.</p>
                        ) : (
                          <ul className="space-y-1 text-slate-600 dark:text-slate-300 font-mono text-[11px]">
                            {impactReport.dependentTables.map((dt) => (
                              <li key={dt} className="truncate">• {dt}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-slate-400">Add a table to analyze architectural impact.</p>
                )}
              </div>
            </>
          )}

          {tab === 'audit' && (
            <div className="space-y-4">
              {/* Security Score Header */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <div className="p-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10">
                  <div className="text-[11px] text-emerald-600 dark:text-emerald-300">Security Score</div>
                  <div
                    data-testid="audit-security-score"
                    className="text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-300"
                  >
                    {audit.score}/100
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Critical</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-rose-500">
                    {audit.criticalCount}
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">High</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-amber-500">
                    {audit.highCount}
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Medium</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-sky-500">
                    {audit.mediumCount}
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Passed Checks</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-emerald-500">
                    {audit.passedChecks.length}
                  </div>
                </div>
              </div>

              {/* Approval Preview Banner before applying fix */}
              {pendingApprovalFinding && (
                <div
                  data-testid="audit-repair-approval-box"
                  className="p-4 rounded-xl border border-amber-500/50 bg-amber-500/10 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-amber-700 dark:text-amber-300 inline-flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4" />
                      <span>Confirm Before / After Schema Repair: {pendingApprovalFinding.title}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setPendingApprovalFinding(null)}
                      className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                    >
                      Cancel
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 font-mono text-[11px]">
                    <div className="p-2.5 rounded-lg border border-rose-500/40 bg-rose-500/5">
                      <div className="text-[10px] font-bold text-rose-500 mb-1">BEFORE</div>
                      <pre className="whitespace-pre-wrap text-slate-700 dark:text-slate-300">
                        {pendingApprovalFinding.beforeCode}
                      </pre>
                    </div>
                    <div className="p-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/5">
                      <div className="text-[10px] font-bold text-emerald-500 mb-1">AFTER</div>
                      <pre className="whitespace-pre-wrap text-slate-700 dark:text-slate-300">
                        {pendingApprovalFinding.afterCode}
                      </pre>
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      data-testid="confirm-apply-repair-btn"
                      onClick={() => {
                        onApplyFindingRepair(pendingApprovalFinding);
                        setPendingApprovalFinding(null);
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-500"
                    >
                      Approve & Apply Repair
                    </button>
                  </div>
                </div>
              )}

              {/* Findings List */}
              {audit.findings.length === 0 ? (
                <div className="p-5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 flex items-center gap-3 text-emerald-700 dark:text-emerald-300">
                  <ShieldCheck className="w-5 h-5 shrink-0" />
                  <div>
                    <div className="font-semibold">All automated security & schema bug checks passed.</div>
                    <div className="text-[11px] opacity-80">
                      {audit.passedChecks.join(' · ')}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {audit.findings.map((finding) => (
                    <div
                      key={finding.id}
                      data-testid={`audit-finding-${finding.id}`}
                      className={`p-3.5 rounded-xl border space-y-2 ${
                        finding.fixed
                          ? 'border-emerald-500/40 bg-emerald-500/5'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {finding.fixed ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                          ) : (
                            <ShieldAlert
                              className={`w-4 h-4 shrink-0 ${
                                finding.severity === 'Critical'
                                  ? 'text-rose-500'
                                  : finding.severity === 'High'
                                    ? 'text-amber-500'
                                    : 'text-sky-500'
                              }`}
                            />
                          )}
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {finding.title}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500">
                            {finding.severity} · {finding.location}
                          </span>
                        </div>

                        {finding.fixed ? (
                          <button
                            type="button"
                            onClick={() => onRollbackRepair(finding.id)}
                            className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-medium inline-flex items-center gap-1 hover:border-amber-400"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Rollback</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            data-testid={`apply-fix-btn-${finding.id}`}
                            onClick={() => setPendingApprovalFinding(finding)}
                            className="px-2.5 py-1 rounded bg-sky-600 text-white text-[11px] font-semibold hover:bg-sky-500 inline-flex items-center gap-1"
                          >
                            <Wrench className="w-3 h-3" />
                            <span>Preview & Fix</span>
                          </button>
                        )}
                      </div>
                      <p className="text-slate-600 dark:text-slate-400">{finding.description}</p>
                    </div>
                  ))}
                </div>
              )}

              {/* Passed Checks & Repair Rollback History */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="font-semibold text-slate-800 dark:text-slate-200">
                    Passed Security Validations
                  </div>
                  {audit.passedChecks.map((chk) => (
                    <div key={chk} className="flex items-center gap-1.5 text-[11px] text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{chk}</span>
                    </div>
                  ))}
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="font-semibold text-slate-800 dark:text-slate-200">
                    Repair History ({repairedHistory.length})
                  </div>
                  {repairedHistory.length === 0 ? (
                    <p className="text-[11px] text-slate-400">No repairs applied in this session yet.</p>
                  ) : (
                    repairedHistory.map((item) => (
                      <div key={item.findingId} className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate text-slate-600 dark:text-slate-300">{item.title}</span>
                        <button
                          type="button"
                          onClick={() => onRollbackRepair(item.findingId)}
                          className="text-amber-500 hover:underline shrink-0"
                        >
                          Undo
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'modules' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {PROJECT_MODULES.map((mod) => (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => {
                    onSelectModule(mod.id);
                    onClose();
                  }}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 hover:border-sky-500 text-left space-y-1.5 transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                      <Layers className="w-4 h-4 text-sky-500" />
                      <span>{mod.label}</span>
                    </span>
                    <span className="font-mono tabular-nums text-xs text-sky-500">
                      {brain.moduleCounts[mod.id]} tables
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{mod.description}</p>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-950/70 text-xs">
          <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
            <span>Every repair records an automatic rollback checkpoint.</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-sky-600 text-white font-semibold hover:bg-sky-500"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
