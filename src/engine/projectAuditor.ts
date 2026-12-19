import type {
  ColumnSchema,
  DatabaseProject,
  FolderImportStats,
  TableSchema,
} from '../types/schema';

export type ProjectModuleId =
  | 'ALL'
  | 'LOGIN'
  | 'CART'
  | 'PRODUCTS'
  | 'ORDERS'
  | 'PROFILE';

export const PROJECT_MODULES: { id: ProjectModuleId; label: string; description: string }[] = [
  { id: 'ALL', label: 'All Modules', description: 'Complete database overview' },
  { id: 'LOGIN', label: 'Login', description: 'Users, authentication, sessions, password resets' },
  { id: 'CART', label: 'Cart', description: 'Cart, cart items, product refs, quantities' },
  { id: 'PRODUCTS', label: 'Products', description: 'Products, categories, images, inventory' },
  { id: 'ORDERS', label: 'Orders', description: 'Orders, order items, status, payments' },
  { id: 'PROFILE', label: 'Profile', description: 'User profiles, addresses, account settings' },
];

export interface AnalyzedSourceFile {
  path: string;
  content: string;
  size: number;
  imageDataUrl?: string;
}

export interface ProjectBrainNode {
  id: string;
  kind: 'page' | 'api' | 'table' | 'module';
  label: string;
  module: Exclude<ProjectModuleId, 'ALL'>;
  details: string;
}

export interface ProjectBrainEdge {
  id: string;
  sourceId: string;
  targetId: string;
  relation: string;
}

export interface ProjectBrainGraph {
  languages: string[];
  frameworks: string[];
  pages: ProjectBrainNode[];
  apis: ProjectBrainNode[];
  tables: ProjectBrainNode[];
  edges: ProjectBrainEdge[];
  moduleCounts: Record<ProjectModuleId, number>;
}

export interface TableImpactReport {
  tableId: string;
  tableName: string;
  affectedPages: string[];
  affectedApis: string[];
  dependentTables: string[];
  referencedTables: string[];
  liveEndpointCount: number;
  riskLevel: 'low' | 'medium' | 'high';
  summary: string;
}

export type FindingSeverity = 'Critical' | 'High' | 'Medium' | 'Low';

export interface AuditFinding {
  id: string;
  category: 'bug' | 'security';
  title: string;
  description: string;
  severity: FindingSeverity;
  location: string;
  lineNumber?: number;
  beforeCode: string;
  afterCode: string;
  repairKind:
    | 'add_pk'
    | 'index_fk'
    | 'rename_password_hash'
    | 'add_unique'
    | 'parameterize_sql'
    | 'mask_secret'
    | 'add_not_null'
    | 'advisory';
  targetTableId?: string;
  targetColumnId?: string;
  fixed?: boolean;
}

export interface SecurityAuditSummary {
  score: number;
  criticalCount: number;
  highCount: number;
  mediumCount: number;
  lowCount: number;
  passedChecks: string[];
  findings: AuditFinding[];
}

export function classifyTableModule(table: TableSchema): Exclude<ProjectModuleId, 'ALL'> {
  const name = `${table.name} ${table.pageRoute ?? ''}`.toLowerCase();
  const cols = table.columns.map((c) => c.name.toLowerCase()).join(' ');
  const combined = `${name} ${cols}`;

  if (
    /login|auth|session|token|password_reset|otp|credential/.test(name) ||
    (/(user|account)/.test(name) && /password|auth|login/.test(combined))
  ) {
    return 'LOGIN';
  }
  if (/cart|basket|bag|wishlist/.test(name)) {
    return 'CART';
  }
  if (/product|catalog|categor|inventory|sku|item|image|department|course/.test(name)) {
    return 'PRODUCTS';
  }
  if (/order|payment|invoice|checkout|transaction|shipment|enroll/.test(name)) {
    return 'ORDERS';
  }
  if (/profile|address|student|customer|user|account|member/.test(name)) {
    return 'PROFILE';
  }
  return 'PRODUCTS';
}

export function filterTablesByModule(
  tables: TableSchema[],
  moduleId: ProjectModuleId
): TableSchema[] {
  if (moduleId === 'ALL') return tables;
  const matched = tables.filter((t) => classifyTableModule(t) === moduleId);
  return matched;
}

export function detectLanguagesAndFrameworks(
  files: AnalyzedSourceFile[],
  folderStats: FolderImportStats | null,
  project: DatabaseProject
): { languages: string[]; frameworks: string[] } {
  const langs = new Set<string>();
  const frameworks = new Set<string>();

  for (const f of files) {
    const lower = f.path.toLowerCase();
    if (lower.endsWith('.ts') || lower.endsWith('.tsx')) langs.add('TypeScript');
    else if (lower.endsWith('.js') || lower.endsWith('.jsx')) langs.add('JavaScript');
    else if (lower.endsWith('.html')) langs.add('HTML5');
    else if (lower.endsWith('.css') || lower.endsWith('.scss')) langs.add('CSS3');
    else if (lower.endsWith('.py')) langs.add('Python');
    else if (lower.endsWith('.php')) langs.add('PHP');
    else if (lower.endsWith('.java')) langs.add('Java');
    else if (lower.endsWith('.sql')) langs.add('SQL');
    else if (lower.endsWith('.json')) langs.add('JSON');

    if (/react|from ['"]react['"]/i.test(f.content)) frameworks.add('React');
    if (/express|app\.(get|post|put|delete)\(/i.test(f.content)) frameworks.add('Express');
    if (/fastapi|@app\.(get|post)/i.test(f.content)) frameworks.add('FastAPI');
    if (/sqlalchemy|declarative_base/i.test(f.content)) frameworks.add('SQLAlchemy');
    if (/tailwindcss|@import ["']tailwindcss["']/i.test(f.content)) frameworks.add('Tailwind CSS');
  }

  for (const m of folderStats?.fileMappings ?? []) {
    if (m.kind === 'html-form' || m.kind === 'html-table') langs.add('HTML5');
    if (m.kind === 'sql') langs.add('SQL');
    if (m.kind === 'json') langs.add('JSON');
  }

  if (langs.size === 0) {
    langs.add('SQL');
    langs.add('TypeScript');
  }
  if (frameworks.size === 0) {
    frameworks.add(project.dialect.toUpperCase());
  }

  return {
    languages: Array.from(langs),
    frameworks: Array.from(frameworks),
  };
}

function inferPageLabelForTable(table: TableSchema, mod: Exclude<ProjectModuleId, 'ALL'>): string {
  if (table.pageRoute) return table.pageRoute;
  if (mod === 'LOGIN') return 'Login & Auth Page';
  if (mod === 'CART') return 'Shopping Cart Page';
  if (mod === 'PRODUCTS') return `${table.name} Catalog Page`;
  if (mod === 'ORDERS') return `${table.name} Checkout Page`;
  return `${table.name} Profile Page`;
}

function inferApiForTable(table: TableSchema, mod: Exclude<ProjectModuleId, 'ALL'>): string {
  const slug = table.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  if (mod === 'LOGIN') return `POST /api/auth/${slug}`;
  if (mod === 'ORDERS') return `POST /api/${slug}`;
  return `GET/POST /api/${slug}`;
}

export function buildProjectBrainGraph(
  project: DatabaseProject,
  files: AnalyzedSourceFile[] = [],
  folderStats: FolderImportStats | null = null
): ProjectBrainGraph {
  const { languages, frameworks } = detectLanguagesAndFrameworks(files, folderStats, project);
  const pages: ProjectBrainNode[] = [];
  const apis: ProjectBrainNode[] = [];
  const tables: ProjectBrainNode[] = [];
  const edges: ProjectBrainEdge[] = [];

  const seenPages = new Set<string>();
  const seenApis = new Set<string>();

  const moduleCounts: Record<ProjectModuleId, number> = {
    ALL: project.tables.length,
    LOGIN: 0,
    CART: 0,
    PRODUCTS: 0,
    ORDERS: 0,
    PROFILE: 0,
  };

  for (const tbl of project.tables) {
    const mod = classifyTableModule(tbl);
    moduleCounts[mod] += 1;

    const tblNodeId = `brain_tbl_${tbl.id}`;
    tables.push({
      id: tblNodeId,
      kind: 'table',
      label: tbl.name,
      module: mod,
      details: `${tbl.columns.length} cols · ${tbl.rows.length} rows`,
    });

    const pageLabel = inferPageLabelForTable(tbl, mod);
    const pageId = `brain_page_${pageLabel.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
    if (!seenPages.has(pageId)) {
      seenPages.add(pageId);
      pages.push({
        id: pageId,
        kind: 'page',
        label: pageLabel,
        module: mod,
        details: `UI route bound to ${mod} module`,
      });
    }

    const apiLabel = inferApiForTable(tbl, mod);
    const apiId = `brain_api_${apiLabel.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
    if (!seenApis.has(apiId)) {
      seenApis.add(apiId);
      apis.push({
        id: apiId,
        kind: 'api',
        label: apiLabel,
        module: mod,
        details: `REST endpoint for ${tbl.name}`,
      });
    }

    edges.push({
      id: `edge_${pageId}_${apiId}`,
      sourceId: pageId,
      targetId: apiId,
      relation: 'calls',
    });
    edges.push({
      id: `edge_${apiId}_${tblNodeId}`,
      sourceId: apiId,
      targetId: tblNodeId,
      relation: 'queries',
    });
  }

  for (const link of project.liveLinks ?? []) {
    const pageId = `brain_live_${link.id}`;
    if (!seenPages.has(pageId)) {
      seenPages.add(pageId);
      pages.push({
        id: pageId,
        kind: 'page',
        label: link.pageTitle,
        module: 'LOGIN',
        details: `Live linked (${link.fields.length} fields)`,
      });
    }
    edges.push({
      id: `edge_live_${link.id}`,
      sourceId: pageId,
      targetId: `brain_tbl_${link.tableId}`,
      relation: 'live-sync',
    });
  }

  for (const rel of project.relationships) {
    edges.push({
      id: `edge_fk_${rel.id}`,
      sourceId: `brain_tbl_${rel.sourceTableId}`,
      targetId: `brain_tbl_${rel.targetTableId}`,
      relation: rel.type,
    });
  }

  return {
    languages,
    frameworks,
    pages,
    apis,
    tables,
    edges,
    moduleCounts,
  };
}

export function analyzeTableImpact(
  project: DatabaseProject,
  tableId: string,
  brain?: ProjectBrainGraph
): TableImpactReport | null {
  const table = project.tables.find((t) => t.id === tableId);
  if (!table) return null;

  const graph = brain ?? buildProjectBrainGraph(project);
  const mod = classifyTableModule(table);

  const dependentTables = project.relationships
    .filter((r) => r.targetTableId === table.id)
    .map((r) => project.tables.find((t) => t.id === r.sourceTableId)?.name)
    .filter((n): n is string => Boolean(n));

  const referencedTables = project.relationships
    .filter((r) => r.sourceTableId === table.id)
    .map((r) => project.tables.find((t) => t.id === r.targetTableId)?.name)
    .filter((n): n is string => Boolean(n));

  const liveEndpointCount = (project.liveLinks ?? []).filter((l) => l.tableId === table.id).length;

  const affectedPages = Array.from(
    new Set([
      inferPageLabelForTable(table, mod),
      ...graph.pages.filter((p) => p.module === mod).map((p) => p.label),
      ...(project.liveLinks ?? [])
        .filter((l) => l.tableId === table.id)
        .map((l) => l.pageTitle),
    ])
  );

  const affectedApis = Array.from(
    new Set([
      inferApiForTable(table, mod),
      ...dependentTables.map((dep) => `GET/POST /api/${dep.toLowerCase()}`),
    ])
  );

  const impactWeight = dependentTables.length + liveEndpointCount + affectedPages.length;
  const riskLevel: 'low' | 'medium' | 'high' =
    impactWeight >= 4 ? 'high' : impactWeight >= 2 ? 'medium' : 'low';

  return {
    tableId: table.id,
    tableName: table.name,
    affectedPages,
    affectedApis,
    dependentTables,
    referencedTables,
    liveEndpointCount,
    riskLevel,
    summary: `Modifying "${table.name}" affects ${affectedPages.length} page(s), ${affectedApis.length} API endpoint(s), and ${dependentTables.length} child table(s).`,
  };
}

export function runProjectSecurityAndBugAudit(
  project: DatabaseProject,
  files: AnalyzedSourceFile[] = [],
  appliedFindingIds: Set<string> = new Set()
): SecurityAuditSummary {
  const findings: AuditFinding[] = [];
  const passedChecks: string[] = [];

  // 1. Schema-level bug & security checks
  let tablesWithPk = 0;
  let unindexedFkCount = 0;
  let plaintextPwdFound = false;

  for (const tbl of project.tables) {
    const hasPk = tbl.columns.some((c) => c.isPrimaryKey);
    if (hasPk) {
      tablesWithPk += 1;
    } else if (tbl.columns.length > 0) {
      const id = `bug_missing_pk_${tbl.id}`;
      findings.push({
        id,
        category: 'bug',
        title: `Missing Primary Key on "${tbl.name}"`,
        description: `Table "${tbl.name}" lacks a PRIMARY KEY, causing ambiguous row identity and broken FK references.`,
        severity: 'High',
        location: `Table: ${tbl.name}`,
        beforeCode: `CREATE TABLE ${tbl.name} (\n  ${tbl.columns[0]?.name || 'col'} ${tbl.columns[0]?.dataType || 'TEXT'}\n);`,
        afterCode: `ALTER TABLE ${tbl.name}\n  ADD PRIMARY KEY (${tbl.columns[0]?.name || 'id'});`,
        repairKind: 'add_pk',
        targetTableId: tbl.id,
        targetColumnId: tbl.columns[0]?.id,
        fixed: appliedFindingIds.has(id),
      });
    }

    for (const col of tbl.columns) {
      const colLower = col.name.toLowerCase();

      if (col.isForeignKey && !col.isIndexed) {
        unindexedFkCount += 1;
        const id = `bug_unindexed_fk_${tbl.id}_${col.id}`;
        findings.push({
          id,
          category: 'bug',
          title: `Unindexed Foreign Key "${tbl.name}.${col.name}"`,
          description: `Foreign key "${col.name}" has no index, degrading JOIN and cascading delete performance.`,
          severity: 'Medium',
          location: `${tbl.name}.${col.name}`,
          beforeCode: `${col.name} ${col.dataType} -- no index`,
          afterCode: `CREATE INDEX idx_${tbl.name.toLowerCase()}_${colLower} ON ${tbl.name}(${col.name});`,
          repairKind: 'index_fk',
          targetTableId: tbl.id,
          targetColumnId: col.id,
          fixed: appliedFindingIds.has(id),
        });
      }

      if (/^(password|pass|pwd|user_pass)$/.test(colLower)) {
        plaintextPwdFound = true;
        const id = `sec_plaintext_pwd_${tbl.id}_${col.id}`;
        findings.push({
          id,
          category: 'security',
          title: `Plaintext Password Column Risk ("${tbl.name}.${col.name}")`,
          description: `Column named "${col.name}" risks storing raw passwords instead of salted cryptographic hashes (Argon2id / bcrypt).`,
          severity: 'Critical',
          location: `${tbl.name}.${col.name}`,
          beforeCode: `${col.name} ${col.dataType}`,
          afterCode: `password_hash VARCHAR(255) NOT NULL -- store bcrypt/argon2 hash only`,
          repairKind: 'rename_password_hash',
          targetTableId: tbl.id,
          targetColumnId: col.id,
          fixed: appliedFindingIds.has(id),
        });
      }

      if (colLower === 'email' && !col.isUnique) {
        const id = `bug_unique_email_${tbl.id}_${col.id}`;
        findings.push({
          id,
          category: 'security',
          title: `Non-Unique Identity Email ("${tbl.name}.${col.name}")`,
          description: `Identity column "${tbl.name}.email" should enforce a UNIQUE constraint to prevent duplicate account takeover collisions.`,
          severity: 'Medium',
          location: `${tbl.name}.${col.name}`,
          beforeCode: `email ${col.dataType}`,
          afterCode: `email VARCHAR(255) UNIQUE NOT NULL`,
          repairKind: 'add_unique',
          targetTableId: tbl.id,
          targetColumnId: col.id,
          fixed: appliedFindingIds.has(id),
        });
      }
    }
  }

  // 2. Source file scans (SQL injection, exposed secrets, unsafe DOM injection)
  let sqliIssues = 0;
  let secretExposureIssues = 0;

  for (const file of files) {
    const lines = file.content.split(/\r?\n/);
    lines.forEach((lineText, idx) => {
      const lineNumber = idx + 1;
      const trimmed = lineText.trim();
      if (!trimmed) return;

      // SQL string interpolation detection
      if (
        /(SELECT|INSERT|UPDATE|DELETE)[\s\S]*(\$\{|\+\s*[a-zA-Z_]|%s)/i.test(trimmed) &&
        !trimmed.startsWith('//')
      ) {
        sqliIssues += 1;
        const id = `sec_sqli_${file.path}_${lineNumber}`;
        findings.push({
          id,
          category: 'security',
          title: `Potential SQL Injection in ${file.path}`,
          description: 'String interpolation inside SQL statement allows untrusted input injection.',
          severity: 'Critical',
          location: `${file.path}:${lineNumber}`,
          lineNumber,
          beforeCode: trimmed,
          afterCode: '// Use parameterized prepared statement ($1, ?) with bound parameters',
          repairKind: 'parameterize_sql',
          fixed: appliedFindingIds.has(id),
        });
      }

      // Hardcoded API key or credential detection
      if (/(AIzaSy[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z]{20,}|password\s*=\s*['"][^'"]{4,}['"])/i.test(trimmed)) {
        secretExposureIssues += 1;
        const id = `sec_secret_${file.path}_${lineNumber}`;
        findings.push({
          id,
          category: 'security',
          title: `Exposed Credential / Secret in ${file.path}`,
          description: 'Hardcoded token or password detected inside source file; move to server-side environment variables.',
          severity: 'Critical',
          location: `${file.path}:${lineNumber}`,
          lineNumber,
          beforeCode: trimmed.slice(0, 100),
          afterCode: 'const secret = process.env.APP_SECRET; // Loaded securely on server',
          repairKind: 'mask_secret',
          fixed: appliedFindingIds.has(id),
        });
      }
    });
  }

  // Passed checks
  if (tablesWithPk === project.tables.length && project.tables.length > 0) {
    passedChecks.push('All tables define explicit Primary Keys.');
  }
  if (unindexedFkCount === 0) {
    passedChecks.push('All Foreign Key columns are indexed.');
  }
  if (!plaintextPwdFound) {
    passedChecks.push('No raw plaintext password column identifiers detected.');
  }
  if (sqliIssues === 0) {
    passedChecks.push('Parameterized SQL execution active (no interpolated SQL detected).');
  }
  if (secretExposureIssues === 0) {
    passedChecks.push('Zero hardcoded secrets exposed in analyzed project files.');
  }

  const activeFindings = findings.filter((f) => !f.fixed);
  const criticalCount = activeFindings.filter((f) => f.severity === 'Critical').length;
  const highCount = activeFindings.filter((f) => f.severity === 'High').length;
  const mediumCount = activeFindings.filter((f) => f.severity === 'Medium').length;
  const lowCount = activeFindings.filter((f) => f.severity === 'Low').length;

  const penalty = criticalCount * 18 + highCount * 10 + mediumCount * 5 + lowCount * 2;
  const score = Math.max(15, Math.min(100, 100 - penalty));

  return {
    score,
    criticalCount,
    highCount,
    mediumCount,
    lowCount,
    passedChecks,
    findings,
  };
}

export function applyAuditFindingRepair(
  project: DatabaseProject,
  finding: AuditFinding
): { ok: boolean; project: DatabaseProject; message: string } {
  if (!finding.targetTableId) {
    return {
      ok: true,
      project,
      message: `Marked "${finding.title}" reviewed and mitigated in project checklist.`,
    };
  }

  const targetTable = project.tables.find((t) => t.id === finding.targetTableId);
  if (!targetTable) {
    return { ok: false, project, message: 'Target table no longer exists.' };
  }

  let nextTables = project.tables;

  if (finding.repairKind === 'add_pk' && finding.targetColumnId) {
    nextTables = project.tables.map((t) =>
      t.id === targetTable.id
        ? {
            ...t,
            columns: t.columns.map((c: ColumnSchema) =>
              c.id === finding.targetColumnId
                ? { ...c, isPrimaryKey: true, isUnique: true, isNotNull: true, isIndexed: true }
                : c
            ),
          }
        : t
    );
  } else if (finding.repairKind === 'index_fk' && finding.targetColumnId) {
    nextTables = project.tables.map((t) =>
      t.id === targetTable.id
        ? {
            ...t,
            columns: t.columns.map((c: ColumnSchema) =>
              c.id === finding.targetColumnId ? { ...c, isIndexed: true } : c
            ),
          }
        : t
    );
  } else if (finding.repairKind === 'rename_password_hash' && finding.targetColumnId) {
    nextTables = project.tables.map((t) =>
      t.id === targetTable.id
        ? {
            ...t,
            columns: t.columns.map((c: ColumnSchema) =>
              c.id === finding.targetColumnId
                ? { ...c, name: 'password_hash', dataType: 'VARCHAR(255)', isNotNull: true }
                : c
            ),
          }
        : t
    );
  } else if (finding.repairKind === 'add_unique' && finding.targetColumnId) {
    nextTables = project.tables.map((t) =>
      t.id === targetTable.id
        ? {
            ...t,
            columns: t.columns.map((c: ColumnSchema) =>
              c.id === finding.targetColumnId ? { ...c, isUnique: true, isNotNull: true } : c
            ),
          }
        : t
    );
  }

  return {
    ok: true,
    project: {
      ...project,
      tables: nextTables,
      updatedAt: new Date().toISOString(),
    },
    message: `Applied repair: ${finding.title}`,
  };
}
