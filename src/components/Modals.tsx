import React, { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FileCode2,
  Folder,
  FolderOpen,
  FolderPlus,
  Globe,
  Image,
  Key,
  Link2,
  MessageSquare,
  Network,
  Send,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { analyzeHtmlFile } from '../engine/fileAnalyzer';
import { resolveTableImageSrc } from '../engine/imageResolver';
import { validateNewRelationship } from '../engine/schemaValidator';
import { safeJsonFetch } from '../lib/backendStatus';
import { SafeImage } from './SafeImage';
import {
  AiConnectionsPlan,
  ColumnSchema,
  DatabaseProject,
  FolderImportStats,
  LiveActivityEvent,
  ReferentialAction,
  RelationshipSchema,
  RelationshipType,
  TableSchema,
} from '../types/schema';

interface ForeignKeyModalProps {
  isOpen: boolean;
  tables: TableSchema[];
  existingRels: RelationshipSchema[];
  sourceTableId: string;
  sourceColumnId: string;
  onClose: () => void;
  onConfirm: (
    targetTableId: string,
    targetColumnId: string,
    type: RelationshipType,
    onDelete: ReferentialAction
  ) => void;
}

export function ForeignKeyModal({
  isOpen,
  tables,
  existingRels,
  sourceTableId,
  sourceColumnId,
  onClose,
  onConfirm,
}: ForeignKeyModalProps) {
  const sourceTable = tables.find((t) => t.id === sourceTableId);
  const sourceCol = sourceTable?.columns.find((c) => c.id === sourceColumnId);

  const candidateTargets = tables.filter((t) => t.id !== sourceTableId);
  const [targetTableId, setTargetTableId] = useState(candidateTargets[0]?.id ?? '');
  const selectedTargetTable = tables.find((t) => t.id === targetTableId) ?? candidateTargets[0];
  const candidateCols = selectedTargetTable?.columns ?? [];
  const [targetColumnId, setTargetColumnId] = useState(
    candidateCols.find((c) => c.isPrimaryKey)?.id ?? candidateCols[0]?.id ?? ''
  );
  const [relType, setRelType] = useState<RelationshipType>('one-to-many');
  const [onDelete, setOnDelete] = useState<ReferentialAction>('RESTRICT');

  if (!isOpen || !sourceTable || !sourceCol) return null;

  const activeTargetTableId = selectedTargetTable?.id ?? '';
  const activeTargetColumnId =
    selectedTargetTable?.columns.some((c) => c.id === targetColumnId)
      ? targetColumnId
      : selectedTargetTable?.columns.find((c) => c.isPrimaryKey)?.id ??
        selectedTargetTable?.columns[0]?.id ??
        '';

  const check = activeTargetTableId && activeTargetColumnId
    ? validateNewRelationship(
        tables,
        existingRels,
        sourceTableId,
        sourceColumnId,
        activeTargetTableId,
        activeTargetColumnId
      )
    : { valid: false, reason: 'Select a target table and column.' };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="fk-modal-title"
        className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 id="fk-modal-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Connect Column to Table
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="text-slate-400 hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs">
          Source Column: <span className="font-semibold text-sky-600 dark:text-sky-400">{sourceTable.name}.{sourceCol.name}</span>
        </div>

        {candidateTargets.length === 0 ? (
          <p className="text-xs text-amber-500">
            Create at least one other table before connecting columns.
          </p>
        ) : (
          <div className="space-y-3">
            <div>
              <label htmlFor="fk-target-table" className="block text-xs font-medium mb-1">
                Target Table
              </label>
              <select
                id="fk-target-table"
                value={activeTargetTableId}
                onChange={(e) => {
                  const newTId = e.target.value;
                  setTargetTableId(newTId);
                  const tbl = tables.find((t) => t.id === newTId);
                  const pk = tbl?.columns.find((c) => c.isPrimaryKey) ?? tbl?.columns[0];
                  if (pk) setTargetColumnId(pk.id);
                }}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {candidateTargets.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="fk-target-col" className="block text-xs font-medium mb-1">
                Target Column
              </label>
              <select
                id="fk-target-col"
                value={activeTargetColumnId}
                onChange={(e) => setTargetColumnId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {selectedTargetTable?.columns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="fk-rel-type" className="block text-xs font-medium mb-1">
                  Connection Type
                </label>
                <select
                  id="fk-rel-type"
                  value={relType}
                  onChange={(e) => setRelType(e.target.value as RelationshipType)}
                  className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="one-to-one">One-to-One (1:1)</option>
                  <option value="one-to-many">One-to-Many (1:N)</option>
                  <option value="many-to-many">Many-to-Many (M:N)</option>
                </select>
              </div>
              <div>
                <label htmlFor="fk-on-delete" className="block text-xs font-medium mb-1">
                  ON DELETE
                </label>
                <select
                  id="fk-on-delete"
                  value={onDelete}
                  onChange={(e) => setOnDelete(e.target.value as ReferentialAction)}
                  className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="RESTRICT">RESTRICT</option>
                  <option value="CASCADE">CASCADE</option>
                  <option value="SET NULL">SET NULL</option>
                  <option value="NO ACTION">NO ACTION</option>
                </select>
              </div>
            </div>

            {!check.valid && (
              <div className="p-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-300">
                {check.reason}
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!check.valid}
            onClick={() => {
              onConfirm(activeTargetTableId, activeTargetColumnId, relType, onDelete);
              onClose();
            }}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-sky-600 text-white hover:bg-sky-500 disabled:opacity-40"
          >
            Connect Data
          </button>
        </div>
      </div>
    </div>
  );
}

interface ProjectsExportModalProps {
  isOpen: boolean;
  projects: DatabaseProject[];
  activeProjectId: string;
  onClose: () => void;
  onSwitchProject: (id: string) => void;
  onCreateProject: (name: string, starter: 'blank' | 'university' | 'ecommerce') => void;
  onDeleteProject: (id: string) => void;
  onExportSql: () => void;
  onExportJson: () => void;
  onExportCsv: () => void;
  onExportHtml: () => void;
  onExportDiagramPng: () => void;
  onImportFile: (file: File) => void;
}

export function ProjectsExportModal({
  isOpen,
  projects,
  activeProjectId,
  onClose,
  onSwitchProject,
  onCreateProject,
  onDeleteProject,
  onExportSql,
  onExportJson,
  onExportCsv,
  onExportHtml,
  onExportDiagramPng,
  onImportFile,
}: ProjectsExportModalProps) {
  const [newName, setNewName] = useState('');
  const [starter, setStarter] = useState<'blank' | 'university' | 'ecommerce'>('blank');

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="projects-modal-title"
        className="w-full max-w-xl rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-5 max-h-[85vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between">
          <h3 id="projects-modal-title" className="text-base font-semibold">
            Projects, File Import & Export
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Projects modal"
            className="text-slate-400 hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Export Actions */}
        <div>
          <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
            Export & Save Edited Data
          </h4>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={onExportDiagramPng}
              className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:border-sky-400"
            >
              <Image className="w-3.5 h-3.5 text-sky-400" /> Diagram (PNG)
            </button>
            <button
              type="button"
              onClick={onExportCsv}
              className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:border-sky-400"
            >
              Export CSV
            </button>
            <button
              type="button"
              onClick={onExportHtml}
              className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:border-sky-400"
            >
              Export HTML
            </button>
            <button
              type="button"
              onClick={onExportSql}
              className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:border-sky-400"
            >
              Export SQL
            </button>
            <button
              type="button"
              onClick={onExportJson}
              className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:border-sky-400"
            >
              Export JSON
            </button>
          </div>
        </div>

        {/* Import Any File */}
        <div className="p-3 rounded-lg border border-sky-500/30 bg-sky-500/5 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs">
            <div className="font-semibold text-slate-800 dark:text-slate-100">
              Import HTML, CSV, SQL, or JSON File
            </div>
            <div className="text-[11px] text-slate-500">
              View & edit imported files as tables, and auto-generate SQL queries for HTML pages
            </div>
          </div>
          <label className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-sky-600 text-white hover:bg-sky-500 cursor-pointer">
            <Upload className="w-3.5 h-3.5" /> Choose File
            <input
              type="file"
              accept=".html,.htm,.csv,.json,.sql,.txt"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  onImportFile(file);
                  onClose();
                }
              }}
            />
          </label>
        </div>

        {/* Saved Projects List */}
        <div>
          <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
            Saved Projects ({projects.length})
          </h4>
          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            {projects.map((p) => (
              <div
                key={p.id}
                className={`flex items-center justify-between p-2.5 rounded-lg border ${
                  p.id === activeProjectId
                    ? 'border-sky-500/60 bg-sky-500/10'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSwitchProject(p.id);
                    onClose();
                  }}
                  className="text-left flex-1 min-w-0"
                >
                  <div className="text-xs font-semibold truncate">{p.name}</div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {p.tables.length} tables · {p.dialect.toUpperCase()}
                  </div>
                </button>
                {projects.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeleteProject(p.id)}
                    aria-label={`Delete project ${p.name}`}
                    className="p-1 text-slate-400 hover:text-rose-500"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Create New Project */}
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
          <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            New Database Project
          </h4>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              placeholder="Project name (e.g. Student Registry)"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="flex-1 px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <select
              value={starter}
              aria-label="Starter template"
              onChange={(e) =>
                setStarter(e.target.value as 'blank' | 'university' | 'ecommerce')
              }
              className="px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="blank">Blank Canvas</option>
              <option value="university">University Preset</option>
              <option value="ecommerce">E-Commerce Preset</option>
            </select>
            <button
              type="button"
              onClick={() => {
                onCreateProject(newName.trim() || 'Untitled Database', starter);
                setNewName('');
                onClose();
              }}
              className="flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-sky-600 text-white hover:bg-sky-500 whitespace-nowrap"
            >
              <FolderPlus className="w-3.5 h-3.5" /> Create
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface AiSchemaModalProps {
  isOpen: boolean;
  project?: DatabaseProject;
  liveActivityLog?: LiveActivityEvent[];
  onClose: () => void;
  onGenerated: (payload: unknown) => void;
  onInstantHtmlAnalyzed: (htmlText: string, fileName: string) => void;
}

interface AiChatSource {
  uri: string;
  title: string;
}

interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  queries?: string[];
  sources?: AiChatSource[];
  modelUsed?: string;
}

export function AiSchemaModal({
  isOpen,
  project,
  liveActivityLog = [],
  onClose,
  onGenerated,
  onInstantHtmlAnalyzed,
}: AiSchemaModalProps) {
  const [activeTab, setActiveTab] = useState<'generate' | 'chat'>('chat');
  const [prompt, setPrompt] = useState('');
  const [fileName, setFileName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatMessages, setChatMessages] = useState<AiChatMessage[]>([]);
  const [chatModel, setChatModel] = useState<'gemini-4-hydrogen' | 'gemini-3.5-flash-lite'>(
    'gemini-4-hydrogen'
  );
  const [useSearchGrounding, setUseSearchGrounding] = useState(true);

  if (!isOpen) return null;

  const isHtmlInput = /<[a-z][\s\S]*>/i.test(prompt);

  const handleAskProjectAi = async (customQuestion?: string) => {
    const q = (customQuestion ?? chatInput).trim();
    if (!q || !project) return;
    const priorHistory = chatMessages.map((m) => ({
      role: m.role === 'user' ? 'user' : 'model',
      text: m.text,
    }));
    const userMsg: AiChatMessage = { id: `u_${Date.now()}`, role: 'user', text: q };
    setChatMessages((prev) => [...prev, userMsg]);
    if (!customQuestion) setChatInput('');
    setChatLoading(true);
    setError(null);
    try {
      const res = await safeJsonFetch<{
        answer?: string;
        suggestedQueries?: string[];
        sources?: Array<{ title: string; uri: string }>;
        modelUsed?: string;
        error?: string;
      }>('/api/ai/project-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: q,
          project,
          liveActivityLog,
          history: priorHistory,
          model: chatModel,
          useSearch: useSearchGrounding,
        }),
      });
      if (!res.ok || !res.data) {
        setError(res.error || 'AI Assistant could not respond.');
      } else {
        setChatMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now()}`,
            role: 'assistant',
            text: res.data!.answer || 'No response returned.',
            queries: Array.isArray(res.data!.suggestedQueries) ? res.data!.suggestedQueries : [],
            sources: Array.isArray(res.data!.sources) ? res.data!.sources : [],
            modelUsed: typeof res.data!.modelUsed === 'string' ? res.data!.modelUsed : chatModel,
          },
        ]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error.');
    } finally {
      setChatLoading(false);
    }
  };

  const handleAnalyzeWithAi = async () => {
    if (!prompt.trim()) {
      setError('Paste your HTML/project code or describe your project (e.g., Login page).');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await safeJsonFetch<{
        projectName?: string;
        summary?: string;
        tables?: unknown[];
        relationships?: unknown[];
        error?: string;
      }>('/api/ai/analyze-project', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codeOrDescription: prompt, fileName }),
      });
      if (!res.ok || !res.data) {
        setError(res.error || 'AI project analysis failed.');
        return;
      }
      onGenerated(res.data as Parameters<typeof onGenerated>[0]);
      setPrompt('');
      setFileName('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error.');
    } finally {
      setLoading(false);
    }
  };

  const handleInstantHtml = () => {
    if (!prompt.trim()) {
      setError('Paste HTML code first (or upload an HTML file).');
      return;
    }
    const result = analyzeHtmlFile(prompt, fileName || 'project_page.html');
    if (result.tables.length === 0) {
      setError('Could not detect forms or tables in that HTML.');
      return;
    }
    onInstantHtmlAnalyzed(prompt, fileName || 'project_page.html');
    setPrompt('');
    setFileName('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-modal-title"
        data-testid="ai-project-modal"
        className="w-full max-w-2xl max-h-[88vh] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-2xl flex flex-col gap-3.5"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 id="ai-modal-title" className="text-base font-semibold flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-sky-400" /> Project &amp; Live Updates AI Assistant
          </h3>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-100 dark:bg-slate-950">
              <button
                type="button"
                data-testid="ai-tab-chat"
                onClick={() => setActiveTab('chat')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md ${
                  activeTab === 'chat'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <MessageSquare className="w-3 h-3" />
                <span>Ask AI &amp; Live Updates</span>
              </button>
              <button
                type="button"
                data-testid="ai-tab-generate"
                onClick={() => setActiveTab('generate')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md ${
                  activeTab === 'generate'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                <span>Code / HTML Analyzer</span>
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close AI modal"
              className="text-slate-400 hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {activeTab === 'chat' ? (
          <div className="flex-1 min-h-0 flex flex-col gap-3">
            {project && (
              <div className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-[11px] flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-slate-700 dark:text-slate-200">
                  DB: <strong>{project.name}</strong> · {project.tables.length} tables ·{' '}
                  {project.tables.reduce((s, t) => s + t.rows.length, 0)} rows
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <select
                    aria-label="Gemini chat model"
                    data-testid="ai-chat-model-select"
                    value={chatModel}
                    onChange={(e) =>
                      setChatModel(e.target.value as 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite')
                    }
                    className="px-2 py-0.5 text-[10.5px] font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
                  >
                    <option value="gemini-4-hydrogen">Gemini 4 Hydrogen</option>
                    <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash Lite</option>
                  </select>
                  <button
                    type="button"
                    data-testid="ai-chat-search-toggle"
                    aria-pressed={useSearchGrounding}
                    onClick={() => setUseSearchGrounding((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10.5px] font-medium ${
                      useSearchGrounding
                        ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <Globe className="w-3 h-3" />
                    <span>Google Search</span>
                  </button>
                  {chatMessages.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setChatMessages([])}
                      className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-[10.5px] text-slate-500 hover:text-rose-500"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-1.5">
              {[
                'Explain my database and live updates',
                'Suggest MySQL vs PostgreSQL indexing best practices',
                'Summarize recent orders and row counts',
              ].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => handleAskProjectAi(q)}
                  className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] text-slate-700 dark:text-slate-200 hover:border-sky-400"
                >
                  {q}
                </button>
              ))}
            </div>

            <div
              data-testid="ai-chat-history"
              className="flex-1 min-h-[180px] max-h-64 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 p-3 space-y-2.5"
            >
              {chatMessages.length === 0 ? (
                <div className="text-xs text-slate-500 dark:text-slate-400 space-y-2">
                  <p>
                    Multi-turn Gemini database architect with live schema awareness and Google Search grounding. Ask in Tamil or English.
                  </p>
                  {liveActivityLog.length > 0 && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
                      <div className="text-[10.5px] font-semibold uppercase tracking-wider text-emerald-500">
                        Latest Live Updates ({liveActivityLog.length})
                      </div>
                      {liveActivityLog.slice(0, 4).map((ev) => (
                        <div key={ev.id} className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          • [{ev.kind}] {ev.summary}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                chatMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`p-2.5 rounded-lg text-xs whitespace-pre-line ${
                      msg.role === 'user'
                        ? 'ml-8 bg-sky-600 text-white'
                        : 'mr-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <div>{msg.text}</div>
                    {msg.queries && msg.queries.length > 0 && (
                      <pre className="mt-2 p-2 rounded bg-slate-100 dark:bg-slate-950 font-mono text-[10.5px] text-sky-600 dark:text-sky-300 overflow-x-auto">
                        {msg.queries.join('\n\n')}
                      </pre>
                    )}
                    {msg.sources && msg.sources.length > 0 && (
                      <div
                        data-testid="ai-chat-sources"
                        className="mt-2 pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-1.5"
                      >
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 w-full">
                          Grounded Sources
                        </span>
                        {msg.sources.slice(0, 5).map((src, idx) => (
                          <a
                            key={`${src.uri}_${idx}`}
                            href={src.uri}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[10.5px] text-sky-600 dark:text-sky-300 hover:border-sky-400 max-w-full truncate"
                          >
                            <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                            <span className="truncate max-w-[200px]">{src.title}</span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {error && (
              <div className="p-2 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-300">
                {error}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAskProjectAi();
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                data-testid="ai-chat-input"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ask AI about your project tables, links, or live order updates..."
                className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:border-sky-400"
              />
              <button
                type="submit"
                disabled={chatLoading || !chatInput.trim()}
                data-testid="ai-chat-send-btn"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-sky-600 text-white hover:bg-sky-500 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{chatLoading ? 'Thinking...' : 'Ask AI'}</span>
              </button>
            </form>
          </div>
        ) : (
          <>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Paste your project HTML/code (such as a Login page) or describe your app. Analyzes it to create editable tables and tailored SQL queries automatically.
            </p>

            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:border-sky-400 cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-sky-400" /> Load Code / HTML File
                <input
                  type="file"
                  accept=".html,.htm,.jsx,.tsx,.js,.py,.sql,.txt"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setFileName(f.name);
                    const r = new FileReader();
                    r.onload = () => {
                      if (typeof r.result === 'string') setPrompt(r.result);
                    };
                    r.readAsText(f);
                  }}
                />
              </label>
              {fileName && <span className="text-xs font-mono text-sky-400">{fileName}</span>}
            </div>

            <textarea
              rows={5}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={'Example:\n<form><input type="email" name="email"/><input type="password" name="password"/></form>\n\nOr describe: "I am creating a login page and student attendance portal..."'}
              aria-label="Paste project code or describe your project"
              className="w-full p-3 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:border-sky-400"
            />

            {error && (
              <div className="p-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-300">
                {error}
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
              >
                Cancel
              </button>
              {isHtmlInput && (
                <button
                  type="button"
                  onClick={handleInstantHtml}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg border border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25"
                >
                  Parse HTML Instantly
                </button>
              )}
              <button
                type="button"
                disabled={loading}
                onClick={handleAnalyzeWithAi}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-sky-600 text-white hover:bg-sky-500 disabled:opacity-50"
              >
                {loading ? 'Analyzing Project...' : 'Analyze & Generate Table + SQL'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

interface AddImageModalProps {
  isOpen: boolean;
  table: TableSchema | undefined;
  column: ColumnSchema | undefined;
  initialRowId?: string;
  onClose: () => void;
  onConfirm: (rowId: string | 'new', locationPath: string, dataUrl?: string) => void;
}

export function AddImageModal({
  isOpen,
  table,
  column,
  initialRowId,
  onClose,
  onConfirm,
}: AddImageModalProps) {
  const [targetRowId, setTargetRowId] = useState<string>(
    initialRowId || table?.rows[0]?.id || 'new'
  );
  const [locationPath, setLocationPath] = useState<string>(() => {
    if (!table || !column) return '';
    const r = table.rows.find((x) => x.id === (initialRowId || table.rows[0]?.id));
    const val = r?.values[column.id];
    return val ? String(val) : '';
  });
  const [previewDataUrl, setPreviewDataUrl] = useState<string | undefined>(() => {
    if (!table || !locationPath) return undefined;
    return table.imageAssets?.[locationPath];
  });

  if (!isOpen || !table || !column) return null;

  const handleFileChange = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    const relPath =
      (file as File & { webkitRelativePath?: string }).webkitRelativePath ||
      `assets/images/${file.name}`;
    setLocationPath(relPath);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPreviewDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-image-modal-title"
        className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3
            id="add-image-modal-title"
            className="text-base font-semibold flex items-center gap-2 text-slate-900 dark:text-slate-100"
          >
            <Image className="w-4 h-4 text-emerald-400" />
            Add Image to {table.name}.{column.name}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Add Image modal"
            className="text-slate-400 hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            <span>Pick Image File</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleFileChange(e.target.files)}
            />
          </label>

          <label className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 cursor-pointer">
            <FolderOpen className="w-3.5 h-3.5" />
            <span>Pick From Folder</span>
            <input
              type="file"
              accept="image/*"
              multiple
              {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
              className="hidden"
              onChange={(e) => handleFileChange(e.target.files)}
            />
          </label>
        </div>

        <div>
          <label
            htmlFor="img-target-row"
            className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
          >
            Target Row
          </label>
          <select
            id="img-target-row"
            value={targetRowId}
            onChange={(e) => setTargetRowId(e.target.value)}
            className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            {table.rows.map((r, i) => {
              const firstVal = Object.values(r.values).find((v) => v !== null && v !== '') ?? '';
              return (
                <option key={r.id} value={r.id}>
                  Row #{i + 1} {firstVal ? `(${String(firstVal).slice(0, 24)})` : ''}
                </option>
              );
            })}
            <option value="new">+ Create New Row with Image</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="img-folder-location"
            className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
          >
            File / Folder Location
          </label>
          <input
            id="img-folder-location"
            type="text"
            value={locationPath}
            onChange={(e) => setLocationPath(e.target.value)}
            placeholder="e.g. shop/assets/bags/leather_bag.png"
            className="w-full px-2.5 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <p className="text-[11px] text-slate-500 mt-1">
            Folder path is stored cleanly in SQL and auto-filled into any folder/location column on this row.
          </p>
        </div>

        {(() => {
          const resolvedPreview =
            previewDataUrl || resolveTableImageSrc(locationPath, table.imageAssets);
          if (!resolvedPreview) return null;
          return (
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center gap-3">
              <SafeImage
                src={resolvedPreview}
                alt="Selected preview"
                className="w-14 h-14 object-cover rounded-md border border-slate-300 dark:border-slate-700 shrink-0"
                fallback={
                  <span className="w-14 h-14 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-400 inline-flex items-center justify-center shrink-0">
                    <Image className="w-5 h-5" />
                  </span>
                }
              />
              <div className="text-xs min-w-0">
                <div className="font-semibold text-emerald-600 dark:text-emerald-400">
                  Image Ready
                </div>
                <div className="text-[11px] font-mono text-slate-500 truncate">{locationPath}</div>
              </div>
            </div>
          );
        })()}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!locationPath.trim()}
            onClick={() => {
              onConfirm(targetRowId, locationPath.trim(), previewDataUrl);
              onClose();
            }}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-40"
          >
            Save Image to Table
          </button>
        </div>
      </div>
    </div>
  );
}

interface FolderSummaryModalProps {
  stats: FolderImportStats | null;
  onClose: () => void;
  onLinkTotalProject?: () => void;
}

export function FolderSummaryModal({ stats, onClose, onLinkTotalProject }: FolderSummaryModalProps) {
  if (!stats) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="folder-summary-title"
        data-testid="folder-summary-modal"
        className="w-full max-w-xl rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4 max-h-[85vh] flex flex-col"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-sky-400" />
            <h3 id="folder-summary-title" className="text-base font-semibold">
              Project Folder Analysis: {stats.rootFolderName}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Folder Summary"
            className="text-slate-400 hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-3 py-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>
            Consolidated duplicate modules into single tables &amp; provisioned live project database.
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
            <div className="text-[11px] text-slate-500">Total Files</div>
            <div className="text-lg font-bold font-mono tabular-nums text-sky-600 dark:text-sky-400">
              {stats.totalFiles}
            </div>
          </div>
          <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
            <div className="text-[11px] text-slate-500">Folders</div>
            <div className="text-lg font-bold font-mono tabular-nums text-violet-600 dark:text-violet-400">
              {stats.totalFolders}
            </div>
          </div>
          <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
            <div className="text-[11px] text-slate-500">Tables Created</div>
            <div className="text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              {stats.generatedTablesCount}
            </div>
          </div>
          <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
            <div className="text-[11px] text-slate-500">Auto-Links</div>
            <div className="text-lg font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
              {stats.detectedConnectionsCount}
            </div>
          </div>
        </div>

        {stats.subProjects.length > 0 && (
          <div>
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
              Detected Subfolders / Modules ({stats.subProjects.length})
            </div>
            <div className="flex flex-wrap gap-1.5">
              {stats.subProjects.map((sp) => (
                <span
                  key={sp}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                >
                  <Folder className="w-3 h-3 text-sky-400" />
                  {sp}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 border border-slate-200 dark:border-slate-800 rounded-lg p-2.5 bg-slate-50/50 dark:bg-slate-950/60">
          <div className="text-[11px] font-semibold text-slate-500 mb-1">
            Analyzed Files → Generated Tables
          </div>
          {stats.fileMappings.map((m, i) => (
            <div
              key={`${m.filePath}_${i}`}
              className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs"
            >
              <span className="flex items-center gap-1.5 min-w-0 truncate font-mono text-[11px] text-slate-600 dark:text-slate-300">
                <FileCode2 className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                <span className="truncate">{m.filePath}</span>
              </span>
              <span className="shrink-0 font-semibold text-emerald-600 dark:text-emerald-400">
                → {m.tableName}
              </span>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          {onLinkTotalProject && (
            <button
              type="button"
              data-testid="folder-modal-link-btn"
              onClick={() => {
                onClose();
                onLinkTotalProject();
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-500"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Link Total Project</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-sky-600 text-white hover:bg-sky-500"
          >
            View Tables on Canvas
          </button>
        </div>
      </div>
    </div>
  );
}

interface AiConnectionsModalProps {
  isOpen: boolean;
  project: DatabaseProject;
  onClose: () => void;
  onApplyPlan: (plan: AiConnectionsPlan) => void;
}

export function AiConnectionsModal({
  isOpen,
  project,
  onClose,
  onApplyPlan,
}: AiConnectionsModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<AiConnectionsPlan | null>(null);

  if (!isOpen) return null;

  const handleAnalyze = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await safeJsonFetch<AiConnectionsPlan & { error?: string }>('/api/ai/connections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project }),
      });
      if (!res.ok || !res.data) {
        setError(res.error || 'AI Connections analysis failed.');
        return;
      }
      setPlan(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error.');
    } finally {
      setLoading(false);
    }
  };

  const totalProposals =
    (plan?.primaryKeyUpdates.length ?? 0) +
    (plan?.uniqueUpdates.length ?? 0) +
    (plan?.relationships.length ?? 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-connections-modal-title"
        data-testid="ai-connections-modal"
        className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4 max-h-[85vh] flex flex-col"
      >
        <div className="flex items-center justify-between">
          <h3
            id="ai-connections-modal-title"
            className="text-base font-semibold flex items-center gap-2 text-slate-900 dark:text-slate-100"
          >
            <Network className="w-4 h-4 text-violet-400" />
            AI Connections & Key Integrity Analyzer
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Connections modal"
            className="text-slate-400 hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-400">
          Inspects all tables in <span className="font-semibold text-slate-800 dark:text-slate-200">{project.name}</span> ({project.tables.length} tables, {project.relationships.length} existing connections) to recommend Primary Keys, Unique constraints (email, phone, SKU), and Foreign Key links.
        </p>

        {error && (
          <div
            data-testid="ai-connections-error"
            className="p-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-300"
          >
            {error}
          </div>
        )}

        {plan && (
          <div className="flex-1 min-h-0 overflow-y-auto space-y-3 border border-slate-200 dark:border-slate-800 rounded-lg p-3 bg-slate-50/70 dark:bg-slate-950/70">
            <div className="text-xs text-slate-700 dark:text-slate-200 font-medium">
              {plan.summary}
            </div>

            {plan.primaryKeyUpdates.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-500 flex items-center gap-1.5">
                  <Key className="w-3.5 h-3.5" /> Primary Key Updates ({plan.primaryKeyUpdates.length})
                </div>
                {plan.primaryKeyUpdates.map((pk, i) => (
                  <div
                    key={`pk_${i}`}
                    className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs"
                  >
                    <span className="font-mono font-semibold text-amber-500">
                      {pk.tableName}.{pk.columnName}
                    </span>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {pk.reason}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {plan.uniqueUpdates.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-500">
                  Unique Constraints ({plan.uniqueUpdates.length})
                </div>
                {plan.uniqueUpdates.map((uq, i) => (
                  <div
                    key={`uq_${i}`}
                    className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs"
                  >
                    <span className="font-mono font-semibold text-sky-500">
                      {uq.tableName}.{uq.columnName}
                    </span>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {uq.reason}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {plan.relationships.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-violet-400 flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5" /> Foreign Key Connections ({plan.relationships.length})
                </div>
                {plan.relationships.map((rel, i) => (
                  <div
                    key={`rel_${i}`}
                    className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-violet-400">
                        {rel.sourceTable}.{rel.sourceColumn} → {rel.targetTable}.{rel.targetColumn}
                      </span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-400">
                        {rel.type}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {rel.reason}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {totalProposals === 0 && (
              <div className="text-xs text-emerald-500">
                All tables already have valid Primary Keys, Unique keys, and accurate Foreign Key links.
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Close
          </button>
          <button
            type="button"
            disabled={loading || project.tables.length === 0}
            onClick={handleAnalyze}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-violet-500/50 bg-violet-500/15 text-violet-700 dark:text-violet-300 hover:bg-violet-500/25 disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {loading ? 'Analyzing Schema Connections...' : plan ? 'Re-Analyze' : 'Analyze Connections (AI)'}
          </button>
          {plan && totalProposals > 0 && (
            <button
              type="button"
              onClick={() => {
                onApplyPlan(plan);
                onClose();
              }}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-500"
            >
              Apply All AI Connections ({totalProposals})
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

