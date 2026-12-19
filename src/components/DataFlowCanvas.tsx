import React, { useEffect, useMemo, useState } from 'react';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import { ArrowRight, Database, Globe, Server, ShieldCheck, X } from 'lucide-react';
import { buildVisualDataFlow, type DataFlowNodeItem } from '../engine/dataFlowBuilder';
import type { DatabaseProject } from '../types/schema';

interface DataFlowCanvasProps {
  project: DatabaseProject;
  theme: 'dark' | 'light';
  onOpenTableInDesigner: (tableId: string) => void;
}

type FlowNodeData = Record<string, unknown> & {
  item: DataFlowNodeItem;
  isHighlighted: boolean;
};

function DataFlowCardNode({ data }: NodeProps<Node<FlowNodeData>>) {
  const { item, isHighlighted } = data;
  const layerBadge =
    item.layer === 'page'
      ? { label: 'Frontend Page', icon: Globe, accent: 'border-sky-500/60 bg-sky-500/10 text-sky-500' }
      : item.layer === 'api'
        ? { label: 'API Route', icon: Server, accent: 'border-violet-500/60 bg-violet-500/10 text-violet-400' }
        : item.layer === 'transform'
          ? { label: 'Validation', icon: ShieldCheck, accent: 'border-amber-500/60 bg-amber-500/10 text-amber-400' }
          : { label: 'Database Table', icon: Database, accent: 'border-emerald-500/60 bg-emerald-500/10 text-emerald-400' };

  const Icon = layerBadge.icon;

  return (
    <div
      data-testid={`dataflow-node-${item.id}`}
      className={`w-[248px] rounded-xl border bg-white/95 dark:bg-[#0E1120]/95 shadow-lg transition-all p-3 ${
        isHighlighted
          ? 'border-violet-400 ring-2 ring-violet-500/55 shadow-[0_0_20px_rgba(124,58,237,0.28)]'
          : 'border-slate-200 dark:border-[#242A4A] hover:border-violet-400'
      }`}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!w-2.5 !h-2.5 !bg-sky-400 !border-2 !border-slate-900"
      />
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className={`inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded border ${layerBadge.accent}`}>
          <Icon className="w-3 h-3" />
          <span>{layerBadge.label}</span>
        </span>
        <span
          className={`text-[10px] font-mono ${
            item.status === 'Synced'
              ? 'text-emerald-500'
              : item.status === 'Active'
                ? 'text-sky-400'
                : 'text-slate-400'
          }`}
        >
          {item.status}
        </span>
      </div>
      <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
        {item.title}
      </div>
      <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate mb-2">
        {item.subtitle}
      </div>
      <div className="space-y-0.5 border-t border-slate-200/70 dark:border-slate-800 pt-1.5">
        {item.fields.slice(0, 3).map((f) => (
          <div key={f} className="text-[10px] font-mono text-slate-600 dark:text-slate-300 truncate">
            • {f}
          </div>
        ))}
      </div>
      <Handle
        type="source"
        position={Position.Right}
        className="!w-2.5 !h-2.5 !bg-emerald-400 !border-2 !border-slate-900"
      />
    </div>
  );
}

const nodeTypes = {
  flowCard: DataFlowCardNode,
};

function DataFlowCanvasInner({ project, theme, onOpenTableInDesigner }: DataFlowCanvasProps) {
  const flowArch = useMemo(() => buildVisualDataFlow(project), [project]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const connectedSet = useMemo(() => {
    const ids = new Set<string>();
    if (!selectedNodeId) return ids;
    ids.add(selectedNodeId);
    for (const e of flowArch.edges) {
      if (e.source === selectedNodeId) ids.add(e.target);
      if (e.target === selectedNodeId) ids.add(e.source);
    }
    return ids;
  }, [flowArch.edges, selectedNodeId]);

  const initialNodes = useMemo<Node<FlowNodeData>[]>(
    () =>
      flowArch.nodes.map((item) => ({
        id: item.id,
        type: 'flowCard',
        position: item.position,
        data: {
          item,
          isHighlighted: connectedSet.has(item.id),
        },
      })),
    [flowArch.nodes, connectedSet]
  );

  const initialEdges = useMemo<Edge[]>(
    () =>
      flowArch.edges.map((e) => {
        const active =
          !selectedNodeId || e.source === selectedNodeId || e.target === selectedNodeId;
        const color = e.status === 'live' ? '#10b981' : '#38bdf8';
        return {
          id: e.id,
          source: e.source,
          target: e.target,
          label: e.label,
          animated: e.status === 'live',
          markerEnd: { type: MarkerType.ArrowClosed, color },
          style: {
            stroke: color,
            strokeWidth: active ? 2.2 : 1.2,
            opacity: active ? 0.95 : 0.3,
          },
          labelStyle: { fontSize: 10, fill: theme === 'dark' ? '#cbd5e1' : '#334155' },
        };
      }),
    [flowArch.edges, selectedNodeId, theme]
  );

  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);

  useEffect(() => {
    setNodes(initialNodes);
  }, [initialNodes, setNodes]);

  useEffect(() => {
    setEdges(initialEdges);
  }, [initialEdges, setEdges]);

  const selectedItem = useMemo(
    () => flowArch.nodes.find((n) => n.id === selectedNodeId) ?? null,
    [flowArch.nodes, selectedNodeId]
  );

  const upstream = useMemo(
    () =>
      flowArch.edges
        .filter((e) => e.target === selectedNodeId)
        .map((e) => flowArch.nodes.find((n) => n.id === e.source))
        .filter((n): n is DataFlowNodeItem => Boolean(n)),
    [flowArch, selectedNodeId]
  );

  const downstream = useMemo(
    () =>
      flowArch.edges
        .filter((e) => e.source === selectedNodeId)
        .map((e) => flowArch.nodes.find((n) => n.id === e.target))
        .filter((n): n is DataFlowNodeItem => Boolean(n)),
    [flowArch, selectedNodeId]
  );

  return (
    <div data-testid="dataflow-canvas" className="flex-1 flex min-h-0 relative bg-slate-100 dark:bg-[#070912]">
      <div className="flex-1 relative">
        <div className="absolute top-3 left-3 z-20 px-3 py-2 rounded-xl border border-slate-200 dark:border-[#252B48] bg-white/90 dark:bg-[#101324]/95 backdrop-blur-md text-xs flex flex-wrap items-center gap-3 shadow-lg">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            Visual Data Flow Architecture
          </span>
          <span className="text-slate-500 dark:text-slate-400">
            Page → API Route → Validation → Database Table
          </span>
        </div>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeClick={(_e, node) => setSelectedNodeId(node.id)}
          onPaneClick={() => setSelectedNodeId(null)}
          fitView
          fitViewOptions={{ padding: 0.16 }}
        >
          <Background gap={20} size={1} color={theme === 'dark' ? '#232845' : '#cbd5e1'} />
          <Controls />
        </ReactFlow>
      </div>

      {selectedItem && (
        <aside
          data-testid="dataflow-inspector"
          className="w-80 border-l border-slate-200 dark:border-[#1E223D] bg-white dark:bg-[#0B0D18] p-4 overflow-y-auto shrink-0 space-y-4"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[11px] font-mono text-sky-500 uppercase">{selectedItem.layer}</div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{selectedItem.title}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">{selectedItem.subtitle}</p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedNodeId(null)}
              aria-label="Close data flow inspector"
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Upstream Dependencies ({upstream.length})
            </div>
            {upstream.length === 0 ? (
              <p className="text-xs text-slate-400">Entry node (no upstream source).</p>
            ) : (
              upstream.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => setSelectedNodeId(u.id)}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs hover:border-sky-400 flex items-center justify-between gap-2"
                >
                  <span className="truncate">{u.title}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>
              ))
            )}
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Downstream Targets ({downstream.length})
            </div>
            {downstream.length === 0 ? (
              <p className="text-xs text-slate-400">Terminal storage node.</p>
            ) : (
              downstream.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setSelectedNodeId(d.id)}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs hover:border-emerald-400 flex items-center justify-between gap-2"
                >
                  <span className="truncate">{d.title}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                </button>
              ))
            )}
          </div>

          {selectedItem.tableId && (
            <button
              type="button"
              onClick={() => onOpenTableInDesigner(selectedItem.tableId!)}
              className="w-full py-2 px-3 rounded-lg bg-sky-600 text-white text-xs font-semibold hover:bg-sky-500 transition-colors"
            >
              Inspect Table in Visual Designer
            </button>
          )}
        </aside>
      )}
    </div>
  );
}

export function DataFlowCanvas(props: DataFlowCanvasProps) {
  return (
    <ReactFlowProvider>
      <DataFlowCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
