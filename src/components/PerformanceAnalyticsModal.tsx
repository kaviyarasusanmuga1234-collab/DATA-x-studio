import React, { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Download,
  FileCode2,
  FileText,
  Gauge,
  Plus,
  X,
} from 'lucide-react';
import { generateMarkdownDocumentation } from '../engine/docGenerator';
import {
  analyzeSchemaPerformance,
  computeUnifiedAnalytics,
  type IndexRecommendation,
} from '../engine/performanceAnalyzer';
import type { AnalyzedSourceFile } from '../engine/projectAuditor';
import type {
  DatabaseProject,
  FolderImportStats,
  LiveActivityEvent,
} from '../types/schema';

interface PerformanceAnalyticsModalProps {
  isOpen: boolean;
  project: DatabaseProject;
  analyzedFiles: AnalyzedSourceFile[];
  folderStats: FolderImportStats | null;
  liveActivityLog: LiveActivityEvent[];
  appliedFindingIds: Set<string>;
  onApplyIndexRec: (rec: IndexRecommendation) => void;
  onDownloadDocs: (format: 'md' | 'html' | 'pdf') => void;
  onClose: () => void;
}

export function PerformanceAnalyticsModal({
  isOpen,
  project,
  analyzedFiles,
  folderStats,
  liveActivityLog,
  appliedFindingIds,
  onApplyIndexRec,
  onDownloadDocs,
  onClose,
}: PerformanceAnalyticsModalProps) {
  const [tab, setTab] = useState<'perf' | 'analytics' | 'docs'>('perf');

  const perfReport = useMemo(() => analyzeSchemaPerformance(project), [project]);
  const analytics = useMemo(
    () =>
      computeUnifiedAnalytics(
        project,
        analyzedFiles,
        folderStats,
        liveActivityLog,
        appliedFindingIds
      ),
    [project, analyzedFiles, folderStats, liveActivityLog, appliedFindingIds]
  );
  const markdownPreview = useMemo(() => generateMarkdownDocumentation(project), [project]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="perf-analytics-title"
        data-testid="perf-analytics-modal"
        className="w-full max-w-4xl max-h-[90vh] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Gauge className="w-5 h-5 text-emerald-500 shrink-0" />
            <div>
              <h2
                id="perf-analytics-title"
                className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Performance Lab, 6-Domain Analytics & Documentation Studio
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Performance Score{' '}
                <span className="font-mono tabular-nums font-semibold">{perfReport.score}/100</span> · Avg Query{' '}
                <span className="font-mono tabular-nums">{perfReport.avgQuerySpeedMs} ms</span> · Est Size{' '}
                <span className="font-mono tabular-nums">{perfReport.estimatedDbSizeKb} KB</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Performance & Analytics modal"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 bg-slate-50/70 dark:bg-slate-950/50">
          <button
            type="button"
            data-testid="perf-tab-lab"
            onClick={() => setTab('perf')}
            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors ${
              tab === 'perf'
                ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Performance Lab
          </button>
          <button
            type="button"
            data-testid="perf-tab-analytics"
            onClick={() => setTab('analytics')}
            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors ${
              tab === 'analytics'
                ? 'border-sky-500 text-sky-600 dark:text-sky-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            6-Domain Analytics
          </button>
          <button
            type="button"
            data-testid="perf-tab-docs"
            onClick={() => setTab('docs')}
            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors ${
              tab === 'docs'
                ? 'border-violet-500 text-violet-600 dark:text-violet-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Auto Documentation
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {tab === 'perf' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10">
                  <div className="text-[11px] text-emerald-600 dark:text-emerald-300">Perf Score</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-300">
                    {perfReport.score}/100
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Avg Query Speed</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-sky-500">
                    {perfReport.avgQuerySpeedMs} ms
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Slow Queries</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-amber-500">
                    {perfReport.slowQueriesCount}
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Missing Indexes</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-violet-500">
                    {perfReport.indexRecommendations.length}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  Index Recommendations
                </div>
                {perfReport.indexRecommendations.length === 0 ? (
                  <div className="p-3.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>All detected Foreign Keys and lookup columns already carry optimal indexes.</span>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {perfReport.indexRecommendations.map((rec) => (
                      <div
                        key={rec.id}
                        data-testid={`perf-rec-${rec.id}`}
                        className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="space-y-0.5">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {rec.tableName}.{rec.columnName} ·{' '}
                            <span className="text-emerald-500 font-mono">+{rec.estimatedGainPct}% faster JOIN</span>
                          </div>
                          <div className="text-[11px] text-slate-500">{rec.reason}</div>
                          <div className="text-[10.5px] font-mono text-sky-600 dark:text-sky-400">
                            {rec.sqlStatement}
                          </div>
                        </div>
                        <button
                          type="button"
                          data-testid={`apply-index-rec-${rec.id}`}
                          onClick={() => onApplyIndexRec(rec)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-500 inline-flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Apply Index</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  Query Benchmark Estimates
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {perfReport.queryInsights.map((qi) => (
                    <div
                      key={qi.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold truncate">{qi.label}</span>
                        <span
                          className={`font-mono text-[11px] tabular-nums ${
                            qi.status === 'slow' ? 'text-amber-500' : 'text-emerald-500'
                          }`}
                        >
                          {qi.estimatedMs}ms → {qi.optimizedMs}ms
                        </span>
                      </div>
                      <div className="font-mono text-[10.5px] text-slate-500 truncate">{qi.sql}</div>
                      <div className="text-[11px] text-slate-400">{qi.note}</div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {tab === 'analytics' && (
            <div data-testid="analytics-6-domain-grid" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-500">
                  1. Project Intelligence
                </div>
                <div className="text-lg font-bold font-mono tabular-nums">
                  {analytics.project.files} files · {analytics.project.folders} folders
                </div>
                <div className="text-[11px] text-slate-500">
                  Stack: {analytics.project.languages.join(' · ')}
                </div>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-500">
                  2. Bugs & Schema Issues
                </div>
                <div className="text-lg font-bold font-mono tabular-nums">
                  {analytics.bugs.total} detected · {analytics.bugs.fixed} fixed
                </div>
                <div className="text-[11px] text-slate-500">
                  Critical: {analytics.bugs.critical} · Warnings: {analytics.bugs.warnings}
                </div>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-500">
                  3. Security Posture
                </div>
                <div className="text-lg font-bold font-mono tabular-nums">
                  {analytics.security.score}/100 ({analytics.security.status})
                </div>
                <div className="text-[11px] text-slate-500">
                  Active Risks: {analytics.security.vulnerabilities} · Passed: {analytics.security.passedChecks}
                </div>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-violet-500">
                  4. Database Schema
                </div>
                <div className="text-lg font-bold font-mono tabular-nums">
                  {analytics.database.tables} tables · {analytics.database.columns} cols
                </div>
                <div className="text-[11px] text-slate-500">
                  FK Links: {analytics.database.relationships} · Records: {analytics.database.records}
                </div>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-cyan-500">
                  5. Query Performance
                </div>
                <div className="text-lg font-bold font-mono tabular-nums">
                  {analytics.performance.score}/100 · {analytics.performance.avgQuerySpeedMs} ms
                </div>
                <div className="text-[11px] text-slate-500">
                  Slow Queries: {analytics.performance.slowQueries} · Footprint: {analytics.performance.sizeKb} KB
                </div>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                  6. Live Synchronization
                </div>
                <div className="text-lg font-bold font-mono tabular-nums">
                  {analytics.synchronization.status}
                </div>
                <div className="text-[11px] text-slate-500">
                  Endpoints: {analytics.synchronization.liveLinksCount} · Events: {analytics.synchronization.totalEvents}
                </div>
              </div>
            </div>
          )}

          {tab === 'docs' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
                  <BarChart3 className="w-4 h-4 text-violet-500" />
                  <span>Auto-Generated Database & API Documentation</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="export-docs-md-btn"
                    onClick={() => onDownloadDocs('md')}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-sky-400 inline-flex items-center gap-1.5 font-medium"
                  >
                    <Download className="w-3.5 h-3.5 text-sky-500" />
                    <span>Markdown (.md)</span>
                  </button>
                  <button
                    type="button"
                    data-testid="export-docs-html-btn"
                    onClick={() => onDownloadDocs('html')}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-emerald-400 inline-flex items-center gap-1.5 font-medium"
                  >
                    <FileCode2 className="w-3.5 h-3.5 text-emerald-500" />
                    <span>HTML Report</span>
                  </button>
                  <button
                    type="button"
                    data-testid="export-docs-pdf-btn"
                    onClick={() => onDownloadDocs('pdf')}
                    className="px-3 py-1.5 rounded-lg bg-violet-600 text-white hover:bg-violet-500 inline-flex items-center gap-1.5 font-semibold"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Export PDF Docs</span>
                  </button>
                </div>
              </div>
              <pre
                data-testid="docs-markdown-preview"
                className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-200 font-mono text-[11px] overflow-auto max-h-80 whitespace-pre-wrap"
              >
                {markdownPreview}
              </pre>
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-950/70 text-xs">
          <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
            <Activity className="w-3.5 h-3.5 text-emerald-500" />
            <span>Analytics and query performance update dynamically as tables change.</span>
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
