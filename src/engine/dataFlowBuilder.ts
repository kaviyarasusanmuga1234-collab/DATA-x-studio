import type { DatabaseProject, TableSchema } from '../types/schema';
import { classifyTableModule, type ProjectModuleId } from './projectAuditor';

export type DataFlowLayer = 'page' | 'api' | 'transform' | 'table';

export interface DataFlowNodeItem {
  id: string;
  layer: DataFlowLayer;
  title: string;
  subtitle: string;
  module: Exclude<ProjectModuleId, 'ALL'>;
  status: 'Synced' | 'Active' | 'Draft';
  tableId?: string;
  position: { x: number; y: number };
  fields: string[];
}

export interface DataFlowEdgeItem {
  id: string;
  source: string;
  target: string;
  label: string;
  status: 'live' | 'ready';
}

export interface DataFlowArchitecture {
  nodes: DataFlowNodeItem[];
  edges: DataFlowEdgeItem[];
}

function defaultPageName(table: TableSchema, mod: Exclude<ProjectModuleId, 'ALL'>): string {
  if (table.pageRoute) return table.pageRoute;
  switch (mod) {
    case 'LOGIN':
      return 'Login & Registration Page';
    case 'CART':
      return 'Shopping Cart Page';
    case 'ORDERS':
      return 'Checkout & Orders Page';
    case 'PROFILE':
      return `${table.name} Profile Page`;
    case 'PRODUCTS':
    default:
      return `${table.name} View Page`;
  }
}

function defaultApiName(table: TableSchema, mod: Exclude<ProjectModuleId, 'ALL'>): string {
  const slug = table.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  if (mod === 'LOGIN') return `POST /api/auth/${slug}`;
  if (mod === 'ORDERS') return `POST /api/orders/${slug}`;
  return `REST /api/${slug}`;
}

export function buildVisualDataFlow(project: DatabaseProject): DataFlowArchitecture {
  const nodes: DataFlowNodeItem[] = [];
  const edges: DataFlowEdgeItem[] = [];
  const rowHeight = 166;

  const liveTableIds = new Set((project.liveLinks ?? []).map((l) => l.tableId));

  project.tables.forEach((tbl, idx) => {
    const mod = classifyTableModule(tbl);
    const y = 40 + idx * rowHeight;
    const isLive = Boolean(project.isTotalProjectLinked || liveTableIds.has(tbl.id));
    const status: DataFlowNodeItem['status'] = isLive
      ? 'Synced'
      : tbl.rows.length > 0
        ? 'Active'
        : 'Draft';

    const pageId = `df_page_${tbl.id}`;
    const apiId = `df_api_${tbl.id}`;
    const transformId = `df_xfm_${tbl.id}`;
    const tableId = `df_tbl_${tbl.id}`;

    const cols = tbl.columns.map((c) => `${c.name}:${c.dataType}`);

    nodes.push({
      id: pageId,
      layer: 'page',
      title: defaultPageName(tbl, mod),
      subtitle: `${mod} UI Trigger`,
      module: mod,
      status,
      tableId: tbl.id,
      position: { x: 40, y },
      fields: tbl.columns.slice(0, 4).map((c) => c.name),
    });

    nodes.push({
      id: apiId,
      layer: 'api',
      title: defaultApiName(tbl, mod),
      subtitle: 'Validated API Route',
      module: mod,
      status,
      tableId: tbl.id,
      position: { x: 380, y },
      fields: [`payload -> ${tbl.name}`, `auth: ${mod === 'LOGIN' ? 'Session/JWT' : 'Bearer'}`],
    });

    nodes.push({
      id: transformId,
      layer: 'transform',
      title: `Validate & Map (${tbl.name})`,
      subtitle: 'Type & Constraint Guard',
      module: mod,
      status,
      tableId: tbl.id,
      position: { x: 720, y },
      fields: tbl.columns
        .filter((c) => c.isPrimaryKey || c.isForeignKey || c.isUnique || c.isNotNull)
        .slice(0, 4)
        .map((c) => `${c.name}${c.isPrimaryKey ? ' [PK]' : c.isForeignKey ? ' [FK]' : ' [REQ]'}`),
    });

    nodes.push({
      id: tableId,
      layer: 'table',
      title: tbl.name,
      subtitle: `${project.dialect.toUpperCase()} · ${tbl.rows.length} rows`,
      module: mod,
      status,
      tableId: tbl.id,
      position: { x: 1060, y },
      fields: cols.slice(0, 5),
    });

    edges.push({
      id: `dfe_p_a_${tbl.id}`,
      source: pageId,
      target: apiId,
      label: 'HTTP JSON',
      status: isLive ? 'live' : 'ready',
    });
    edges.push({
      id: `dfe_a_x_${tbl.id}`,
      source: apiId,
      target: transformId,
      label: 'Validate',
      status: isLive ? 'live' : 'ready',
    });
    edges.push({
      id: `dfe_x_t_${tbl.id}`,
      source: transformId,
      target: tableId,
      label: isLive ? 'Live Sync' : 'SQL Write',
      status: isLive ? 'live' : 'ready',
    });
  });

  // Connect downstream FK table-to-table lineage
  for (const rel of project.relationships) {
    edges.push({
      id: `dfe_fk_${rel.id}`,
      source: `df_tbl_${rel.sourceTableId}`,
      target: `df_tbl_${rel.targetTableId}`,
      label: rel.type,
      status: 'ready',
    });
  }

  return { nodes, edges };
}
