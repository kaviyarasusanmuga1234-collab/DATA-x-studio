import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Cable,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Play,
  PlugZap,
  Plus,
  Puzzle,
  RefreshCw,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import { safeJsonFetch } from '../lib/backendStatus';
import type { DatabaseProject } from '../types/schema';

interface McpToolDef {
  name: string;
  description: string;
  mutating: boolean;
}

type McpPermissionMode = 'read_only' | 'approval_required' | 'full_access';

interface McpServerItem {
  id: string;
  name: string;
  provider: 'Gemini' | 'Claude' | 'ChatGPT' | 'Antigravity' | 'Custom';
  endpoint: string;
  transport: 'streamable-http' | 'stdio' | 'sse';
  connected: boolean;
  permissionMode: McpPermissionMode;
  tools: McpToolDef[];
  lastCheckedAt: string;
}

interface StudioPluginItem {
  id: string;
  name: string;
  category: string;
  description: string;
  enabled: boolean;
  accessScope: 'Full Read & Write' | 'Read & Sync';
  author: string;
}

interface McpLogItem {
  id: string;
  timestamp: string;
  serverName: string;
  message: string;
  ok: boolean;
}

interface McpControlModalProps {
  isOpen: boolean;
  project: DatabaseProject;
  onRecordActivity: (summary: string) => void;
  onProjectUpdated?: (nextProject: DatabaseProject, summary: string) => void;
  onClose: () => void;
}

export function McpControlModal({
  isOpen,
  project,
  onRecordActivity,
  onProjectUpdated,
  onClose,
}: McpControlModalProps) {
  const [activeTab, setActiveTab] = useState<'bridges' | 'plugins'>('bridges');
  const [servers, setServers] = useState<McpServerItem[]>([]);
  const [plugins, setPlugins] = useState<StudioPluginItem[]>([]);
  const [logs, setLogs] = useState<McpLogItem[]>([]);
  const [selectedServerId, setSelectedServerId] = useState<string>('');
  const [toolOutput, setToolOutput] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedRpc, setCopiedRpc] = useState(false);
  const [pendingApproval, setPendingApproval] = useState<{
    serverId: string;
    toolName: string;
  } | null>(null);

  const [newName, setNewName] = useState('');
  const [newEndpoint, setNewEndpoint] = useState('');
  const [newTransport, setNewTransport] = useState<'streamable-http' | 'stdio' | 'sse'>('streamable-http');

  const fetchServers = useCallback(async () => {
    const res = await safeJsonFetch<{
      servers?: McpServerItem[];
      logs?: McpLogItem[];
      plugins?: StudioPluginItem[];
    }>('/api/mcp/servers');
    if (!res.ok || !res.data) return;
    const list = res.data.servers ?? [];
    setServers(list);
    setLogs(res.data.logs ?? []);
    if (Array.isArray(res.data.plugins)) {
      setPlugins(res.data.plugins);
    }
    setSelectedServerId((prev) => (list.some((s) => s.id === prev) ? prev : list[0]?.id ?? ''));
  }, []);

  useEffect(() => {
    if (isOpen) void fetchServers();
  }, [isOpen, fetchServers]);

  const activeServer = servers.find((s) => s.id === selectedServerId) ?? servers[0] ?? null;

  const toggleConnection = async (
    srv: McpServerItem,
    connect: boolean,
    permissionMode?: McpPermissionMode
  ) => {
    setErrorMsg(null);
    const res = await safeJsonFetch<{ servers?: McpServerItem[]; logs?: McpLogItem[]; error?: string }>(
      '/api/mcp/connect',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ serverId: srv.id, connect, permissionMode }),
      }
    );
    if (res.ok && res.data) {
      setServers(res.data.servers ?? []);
      setLogs(res.data.logs ?? []);
      onRecordActivity(`MCP ${srv.name}: ${connect ? 'connected' : 'disconnected'}`);
    } else {
      setErrorMsg(res.error || 'Unable to update MCP connection.');
    }
  };

  const handleGrantAllFullAccess = async () => {
    setErrorMsg(null);
    const res = await safeJsonFetch<{ servers?: McpServerItem[]; logs?: McpLogItem[] }>(
      '/api/mcp/grant-full-access',
      { method: 'POST' }
    );
    if (res.ok && res.data) {
      setServers(res.data.servers ?? []);
      setLogs(res.data.logs ?? []);
      onRecordActivity('Granted Full Read & Write App Access to all connected AI MCP bridges');
    } else {
      setErrorMsg(res.error || 'Could not grant full MCP access.');
    }
  };

  const handleTogglePlugin = async (plugin: StudioPluginItem) => {
    setErrorMsg(null);
    const res = await safeJsonFetch<{ plugins?: StudioPluginItem[]; logs?: McpLogItem[] }>(
      '/api/plugins/toggle',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pluginId: plugin.id, enabled: !plugin.enabled }),
      }
    );
    if (res.ok && res.data) {
      setPlugins(res.data.plugins ?? []);
      setLogs(res.data.logs ?? []);
      onRecordActivity(`Plugin "${plugin.name}" ${!plugin.enabled ? 'enabled' : 'disabled'}`);
    } else {
      setErrorMsg(res.error || 'Could not toggle studio plugin.');
    }
  };

  const executeTool = async (serverId: string, toolName: string, approved = false) => {
    setErrorMsg(null);
    const targetSrv = servers.find((s) => s.id === serverId);
    const targetTool = targetSrv?.tools.find((t) => t.name === toolName);
    if (targetSrv && !targetSrv.connected) {
      setErrorMsg(`"${targetSrv.name}" is disconnected. Connect it first.`);
      return;
    }
    if (targetSrv && targetTool?.mutating && targetSrv.permissionMode === 'read_only') {
      setErrorMsg(`Blocked "${toolName}": server permission is set to Read-Only.`);
      return;
    }
    if (!approved && targetSrv && targetTool?.mutating && targetSrv.permissionMode === 'approval_required') {
      setPendingApproval({ serverId, toolName });
      return;
    }
    const res = await safeJsonFetch<{
      requiresApproval?: boolean;
      error?: string;
      output?: unknown;
      logs?: McpLogItem[];
      updatedProject?: DatabaseProject;
    }>('/api/mcp/execute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ serverId, toolName, approved, project }),
    });
    if (res.status === 409 && res.data?.requiresApproval) {
      setPendingApproval({ serverId, toolName });
      return;
    }
    if (!res.ok || !res.data) {
      setErrorMsg(res.error || 'Tool execution blocked.');
      void fetchServers();
      return;
    }
    setPendingApproval(null);
    setToolOutput(JSON.stringify(res.data.output, null, 2));
    setLogs(res.data.logs ?? []);
    if (res.data.updatedProject && onProjectUpdated) {
      onProjectUpdated(
        res.data.updatedProject,
        `MCP "${toolName}" updated active schema live`
      );
    } else {
      onRecordActivity(`Executed MCP tool "${toolName}"`);
    }
  };

  const handleAddServer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newEndpoint.trim()) return;
    setErrorMsg(null);
    const res = await safeJsonFetch<{ servers?: McpServerItem[]; logs?: McpLogItem[]; error?: string }>(
      '/api/mcp/servers',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName,
          endpoint: newEndpoint,
          transport: newTransport,
          provider: 'Custom',
          permissionMode: 'full_access',
        }),
      }
    );
    if (res.ok && res.data) {
      setServers(res.data.servers ?? []);
      setLogs(res.data.logs ?? []);
      setNewName('');
      setNewEndpoint('');
      onRecordActivity(`Added custom MCP server "${newName}" with Full Access`);
    } else {
      setErrorMsg(res.error || 'Could not register MCP server.');
    }
  };

  if (!isOpen) return null;

  const rpcOrigin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const mcpConfigSnippet = JSON.stringify(
    {
      mcpServers: {
        'jarvis-db-studio': {
          url: `${rpcOrigin}/api/mcp/rpc`,
          transport: 'streamable-http',
          permissions: 'full_read_write',
        },
      },
    },
    null,
    2
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="mcp-control-title"
        data-testid="mcp-control-modal"
        className="w-full max-w-5xl max-h-[90vh] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-600 to-sky-600 inline-flex items-center justify-center text-white shadow-md shrink-0">
              <Bot className="w-5 h-5" />
            </span>
            <div>
              <h2
                id="mcp-control-title"
                className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                MCP AI Control Center & Plugins Marketplace
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Full Read & Write App Access for Claude, ChatGPT, Gemini & Google Antigravity + Studio Plugins
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-0.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950 text-xs font-semibold">
              <button
                type="button"
                data-testid="mcp-tab-bridges"
                onClick={() => setActiveTab('bridges')}
                className={`px-3 py-1 rounded-lg inline-flex items-center gap-1.5 transition-all ${
                  activeTab === 'bridges'
                    ? 'bg-violet-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <PlugZap className="w-3.5 h-3.5" />
                <span>AI MCP Bridges</span>
              </button>
              <button
                type="button"
                data-testid="mcp-tab-plugins"
                onClick={() => setActiveTab('plugins')}
                className={`px-3 py-1 rounded-lg inline-flex items-center gap-1.5 transition-all ${
                  activeTab === 'plugins'
                    ? 'bg-violet-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Puzzle className="w-3.5 h-3.5" />
                <span>Plugins ({plugins.filter((p) => p.enabled).length})</span>
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close MCP Control Center"
              className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        {activeTab === 'plugins' ? (
          <div
            data-testid="mcp-plugins-panel"
            className="flex-1 overflow-y-auto p-5 space-y-4 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl border border-violet-500/40 bg-violet-500/10">
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-4 h-4 text-violet-400 shrink-0" />
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    Installed Studio Extensions & AI Connectors
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-300">
                    Enable or disable plugins to extend schema sync, security scanning, and mobile exports
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleGrantAllFullAccess()}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-500 inline-flex items-center gap-1.5"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Grant All AIs Full App Access</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {plugins.map((plugin) => (
                <div
                  key={plugin.id}
                  data-testid={`studio-plugin-${plugin.id}`}
                  className={`p-4 rounded-xl border transition-all flex flex-col justify-between gap-3 ${
                    plugin.enabled
                      ? 'border-emerald-500/45 bg-emerald-500/5'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm">
                        {plugin.name}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800 text-[10px] font-mono text-slate-600 dark:text-slate-300 shrink-0">
                        {plugin.category}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                      {plugin.description}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    <span className="text-[10.5px] font-mono text-slate-500">
                      {plugin.author} · {plugin.accessScope}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={plugin.enabled}
                      data-testid={`plugin-toggle-${plugin.id}`}
                      onClick={() => void handleTogglePlugin(plugin)}
                      className={`px-3 py-1 rounded-lg font-semibold text-[11px] transition-colors ${
                        plugin.enabled
                          ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                          : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      {plugin.enabled ? 'Enabled' : 'Enable Plugin'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
            {/* Left: MCP Server Directory + Grant Full Access + Add Server */}
            <div className="lg:col-span-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  MCP Bridges ({servers.length})
                </span>
                <button
                  type="button"
                  data-testid="mcp-grant-full-access-btn"
                  onClick={() => void handleGrantAllFullAccess()}
                  className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 text-white text-[10.5px] font-semibold hover:brightness-110 inline-flex items-center gap-1"
                >
                  <KeyRound className="w-3 h-3" />
                  <span>Grant All AIs Full App Access</span>
                </button>
              </div>

              <div className="space-y-2">
                {servers.map((srv) => (
                  <div
                    key={srv.id}
                    data-testid={`mcp-server-${srv.id}`}
                    onClick={() => setSelectedServerId(srv.id)}
                    className={`p-3 rounded-xl border cursor-pointer transition-colors space-y-1.5 ${
                      activeServer?.id === srv.id
                        ? 'border-sky-500 bg-sky-500/10'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 hover:border-slate-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {srv.name}
                      </span>
                      <span
                        className={`font-mono text-[10px] font-semibold ${
                          srv.connected ? 'text-emerald-500' : 'text-slate-400'
                        }`}
                      >
                        {srv.connected ? 'Connected' : 'Offline'}
                      </span>
                    </div>
                    <div className="text-[10.5px] font-mono text-slate-500 truncate">
                      {srv.provider} · {srv.transport} · {srv.endpoint}
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <select
                        aria-label={`Permission mode for ${srv.name}`}
                        value={srv.permissionMode}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          void toggleConnection(
                            srv,
                            srv.connected,
                            e.target.value as McpPermissionMode
                          )
                        }
                        className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10.5px]"
                      >
                        <option value="full_access">Full Read & Write Access</option>
                        <option value="approval_required">Approval Required</option>
                        <option value="read_only">Read-Only Safe</option>
                      </select>
                      <button
                        type="button"
                        data-testid={`mcp-connect-toggle-${srv.id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void toggleConnection(srv, !srv.connected);
                        }}
                        className={`px-2.5 py-1 rounded text-[10.5px] font-semibold ${
                          srv.connected
                            ? 'border border-rose-500/40 text-rose-500 hover:bg-rose-500/10'
                            : 'bg-emerald-600 text-white hover:bg-emerald-500'
                        }`}
                      >
                        {srv.connected ? 'Disconnect' : 'Connect'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* External Client JSON-RPC Config Snippet */}
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-200 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-semibold text-sky-300">
                    External AI Config (Claude / ChatGPT / Antigravity)
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(mcpConfigSnippet);
                        setCopiedRpc(true);
                        setTimeout(() => setCopiedRpc(false), 1500);
                      } catch {
                        // ignore
                      }
                    }}
                    className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] inline-flex items-center gap-1"
                  >
                    {copiedRpc ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedRpc ? 'Copied' : 'Copy JSON'}</span>
                  </button>
                </div>
                <pre className="text-[10px] font-mono text-emerald-300 overflow-x-auto leading-snug">
                  {mcpConfigSnippet}
                </pre>
              </div>

              <form
                onSubmit={(e) => void handleAddServer(e)}
                className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2 bg-slate-50/50 dark:bg-slate-950/40"
              >
                <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5 text-sky-500" />
                  <span>Register Custom MCP Server</span>
                </div>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Server name (e.g. Local Drizzle MCP)"
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={newEndpoint}
                    onChange={(e) => setNewEndpoint(e.target.value)}
                    placeholder="https://localhost:3100/mcp"
                    className="flex-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[11px]"
                  />
                  <select
                    aria-label="MCP transport protocol"
                    value={newTransport}
                    onChange={(e) =>
                      setNewTransport(e.target.value as 'streamable-http' | 'stdio' | 'sse')
                    }
                    className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value="streamable-http">HTTP</option>
                    <option value="stdio">stdio</option>
                    <option value="sse">SSE</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="w-full py-1.5 rounded-lg bg-sky-600 text-white font-semibold hover:bg-sky-500"
                >
                  Add & Connect MCP Bridge
                </button>
              </form>
            </div>

            {/* Right: Discovered Tools, Approval Prompt, Output & Logs */}
            <div className="lg:col-span-7 space-y-3">
              {errorMsg && (
                <div className="p-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-300">
                  {errorMsg}
                </div>
              )}

              {pendingApproval && (
                <div
                  data-testid="mcp-approval-prompt"
                  className="p-3 rounded-xl border border-amber-500/50 bg-amber-500/10 flex flex-wrap items-center justify-between gap-2"
                >
                  <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
                    <AlertTriangle className="w-4 h-4" />
                    <span>Approve mutating MCP tool &ldquo;{pendingApproval.toolName}&rdquo;?</span>
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setPendingApproval(null)}
                      className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700"
                    >
                      Deny
                    </button>
                    <button
                      type="button"
                      data-testid="mcp-confirm-approve-btn"
                      onClick={() => void executeTool(pendingApproval.serverId, pendingApproval.toolName, true)}
                      className="px-3 py-1 rounded bg-emerald-600 text-white font-semibold hover:bg-emerald-500"
                    >
                      Approve & Run
                    </button>
                  </div>
                </div>
              )}

              {activeServer && (
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                      <Cable className="w-4 h-4 text-sky-500" />
                      <span>Tools Exposed by {activeServer.name}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-500">
                      <Shield className="w-3 h-3" />
                      <span>
                        {activeServer.permissionMode === 'full_access'
                          ? 'Full Read & Write Access'
                          : activeServer.permissionMode === 'read_only'
                            ? 'Read-Only'
                            : 'Approval Gated'}
                      </span>
                    </span>
                  </div>

                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                    {activeServer.tools.map((tool) => (
                      <div
                        key={tool.name}
                        className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {tool.name}
                            {tool.mutating && (
                              <span className="ml-2 text-[10px] text-amber-500 font-sans">
                                · Write Tool
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">{tool.description}</div>
                        </div>
                        <button
                          type="button"
                          data-testid={`mcp-run-${tool.name}`}
                          onClick={() => void executeTool(activeServer.id, tool.name, false)}
                          className="px-2.5 py-1 rounded bg-sky-600 text-white text-[11px] font-semibold hover:bg-sky-500 inline-flex items-center gap-1 shrink-0"
                        >
                          <Play className="w-3 h-3" />
                          <span>Run</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {toolOutput && (
                <div className="space-y-1">
                  <div className="font-semibold text-emerald-500 inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>MCP Tool Response Payload</span>
                  </div>
                  <pre
                    data-testid="mcp-tool-output"
                    className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 text-sky-200 font-mono text-[11px] overflow-auto max-h-40"
                  >
                    {toolOutput}
                  </pre>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    MCP Connection & Audit Logs
                  </span>
                  <button
                    type="button"
                    onClick={() => void fetchServers()}
                    className="text-[11px] text-sky-500 hover:underline inline-flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Refresh</span>
                  </button>
                </div>
                <div className="space-y-1 max-h-36 overflow-y-auto">
                  {logs.map((log) => (
                    <div
                      key={log.id}
                      className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-between gap-2 font-mono text-[10.5px]"
                    >
                      <span className="truncate">
                        <span className={log.ok ? 'text-emerald-500' : 'text-rose-500'}>
                          [{log.serverName}]
                        </span>{' '}
                        {log.message}
                      </span>
                      <span className="text-slate-400 shrink-0">{log.timestamp}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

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
