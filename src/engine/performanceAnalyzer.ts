import type {
  DatabaseProject,
  FolderImportStats,
  LiveActivityEvent,
} from '../types/schema';
import {
  buildProjectBrainGraph,
  runProjectSecurityAndBugAudit,
  type AnalyzedSourceFile,
} from './projectAuditor';

export interface IndexRecommendation {
  id: string;
  tableId: string;
  tableName: string;
  columnId: string;
  columnName: string;
  reason: string;
  estimatedGainPct: number;
  sqlStatement: string;
}

export interface TablePerformanceStat {
  tableId: string;
  tableName: string;
  columnsCount: number;
  rowsCount: number;
  indexedColumns: number;
  estimatedBytes: number;
  scanCostScore: number;
}

export interface QueryBenchmarkInsight {
  id: string;
  label: string;
  sql: string;
  estimatedMs: number;
  optimizedMs: number;
  status: 'fast' | 'moderate' | 'slow';
  note: string;
}

export interface PerformanceLabReport {
  score: number;
  estimatedDbSizeKb: number;
  avgQuerySpeedMs: number;
  slowQueriesCount: number;
  indexRecommendations: IndexRecommendation[];
  tableStats: TablePerformanceStat[];
  queryInsights: QueryBenchmarkInsight[];
}

export interface UnifiedAnalyticsMetrics {
  project: {
    files: number;
    folders: number;
    languages: string[];
    sizeKb: number;
  };
  bugs: {
    total: number;
    fixed: number;
    critical: number;
    warnings: number;
  };
  security: {
    score: number;
    vulnerabilities: number;
    passedChecks: number;
    status: 'Hardened' | 'Review Needed' | 'At Risk';
  };
  database: {
    tables: number;
    columns: number;
    relationships: number;
    records: number;
  };
  performance: {
    score: number;
    avgQuerySpeedMs: number;
    slowQueries: number;
    sizeKb: number;
  };
  synchronization: {
    status: 'Live Synced' | 'Ready' | 'Idle';
    liveLinksCount: number;
    totalEvents: number;
    lastSyncAt: string;
  };
}

export function analyzeSchemaPerformance(project: DatabaseProject): PerformanceLabReport {
  const indexRecommendations: IndexRecommendation[] = [];
  const tableStats: TablePerformanceStat[] = [];
  const queryInsights: QueryBenchmarkInsight[] = [];

  let totalBytes = 0;

  for (const tbl of project.tables) {
    const indexedColumns = tbl.columns.filter((c) => c.isIndexed || c.isPrimaryKey || c.isUnique).length;
    const rowPayloadBytes = tbl.rows.reduce(
      (sum, r) => sum + JSON.stringify(r.values).length,
      0
    );
    const schemaBytes = tbl.columns.length * 128 + rowPayloadBytes + 512;
    totalBytes += schemaBytes;

    // Recommend indexes on unindexed FKs and lookup columns (email, sku, slug, status, name, created_at)
    for (const col of tbl.columns) {
      if (col.isIndexed || col.isPrimaryKey || col.isUnique) continue;
      const lower = col.name.toLowerCase();
      if (col.isForeignKey) {
        indexRecommendations.push({
          id: `perf_idx_fk_${tbl.id}_${col.id}`,
          tableId: tbl.id,
          tableName: tbl.name,
          columnId: col.id,
          columnName: col.name,
          reason: 'Foreign key JOIN column benefits from B-Tree index',
          estimatedGainPct: 68,
          sqlStatement: `CREATE INDEX IF NOT EXISTS idx_${tbl.name.toLowerCase()}_${lower} ON ${tbl.name} (${col.name});`,
        });
      } else if (/^(email|username|sku|slug|status|code)$/.test(lower)) {
        indexRecommendations.push({
          id: `perf_idx_lookup_${tbl.id}_${col.id}`,
          tableId: tbl.id,
          tableName: tbl.name,
          columnId: col.id,
          columnName: col.name,
          reason: `Frequent WHERE lookup column "${col.name}" lacks an index`,
          estimatedGainPct: 52,
          sqlStatement: `CREATE INDEX IF NOT EXISTS idx_${tbl.name.toLowerCase()}_${lower} ON ${tbl.name} (${col.name});`,
        });
      }
    }

    const unindexedRatio = tbl.columns.length > 0
      ? (tbl.columns.length - indexedColumns) / tbl.columns.length
      : 0;
    const scanCostScore = Math.max(
      10,
      Math.round(100 - unindexedRatio * 35 - (tbl.rows.length > 100 ? 15 : 0))
    );

    tableStats.push({
      tableId: tbl.id,
      tableName: tbl.name,
      columnsCount: tbl.columns.length,
      rowsCount: tbl.rows.length,
      indexedColumns,
      estimatedBytes: schemaBytes,
      scanCostScore,
    });

    const pkCol = tbl.columns.find((c) => c.isPrimaryKey) ?? tbl.columns[0];
    const fkCol = tbl.columns.find((c) => c.isForeignKey);
    if (pkCol) {
      const hasOptimalIndex = Boolean(fkCol ? fkCol.isIndexed : pkCol.isIndexed || pkCol.isPrimaryKey);
      const estimatedMs = hasOptimalIndex ? 1.4 : 18.6;
      const optimizedMs = 1.2;
      queryInsights.push({
        id: `qi_${tbl.id}`,
        label: fkCol ? `JOIN / Filter ${tbl.name} by ${fkCol.name}` : `Point Lookup on ${tbl.name}`,
        sql: fkCol
          ? `SELECT * FROM "${tbl.name}" WHERE "${fkCol.name}" = ?;`
          : `SELECT * FROM "${tbl.name}" WHERE "${pkCol.name}" = ?;`,
        estimatedMs,
        optimizedMs,
        status: estimatedMs > 12 ? 'slow' : estimatedMs > 4 ? 'moderate' : 'fast',
        note: hasOptimalIndex
          ? 'Uses indexed B-Tree lookup'
          : `Triggers sequential scan until "${fkCol?.name}" is indexed`,
      });
    }
  }

  const slowQueriesCount = queryInsights.filter((q) => q.status === 'slow').length;
  const avgQuerySpeedMs =
    queryInsights.length === 0
      ? 1.0
      : Math.round(
          (queryInsights.reduce((s, q) => s + q.estimatedMs, 0) / queryInsights.length) * 10
        ) / 10;

  const penalty = indexRecommendations.length * 7 + slowQueriesCount * 8;
  const score = Math.max(25, Math.min(100, 100 - penalty));

  return {
    score,
    estimatedDbSizeKb: Math.max(1, Math.round((totalBytes / 1024) * 10) / 10),
    avgQuerySpeedMs,
    slowQueriesCount,
    indexRecommendations,
    tableStats,
    queryInsights,
  };
}

export function applyIndexRecommendation(
  project: DatabaseProject,
  rec: IndexRecommendation
): DatabaseProject {
  const nextTables = project.tables.map((t) =>
    t.id === rec.tableId
      ? {
          ...t,
          columns: t.columns.map((c) =>
            c.id === rec.columnId ? { ...c, isIndexed: true } : c
          ),
        }
      : t
  );
  const existingIdx = project.indexes ?? [];
  const idxName = `idx_${rec.tableName.toLowerCase()}_${rec.columnName.toLowerCase()}`;
  const alreadyListed = existingIdx.some(
    (i) => i.tableId === rec.tableId && i.columnIds.includes(rec.columnId)
  );
  const nextIndexes = alreadyListed
    ? existingIdx
    : [
        ...existingIdx,
        {
          id: `idx_perf_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          tableId: rec.tableId,
          name: idxName,
          columnIds: [rec.columnId],
          isUnique: false,
          indexType: 'BTREE' as const,
        },
      ];

  return {
    ...project,
    tables: nextTables,
    indexes: nextIndexes,
    updatedAt: new Date().toISOString(),
  };
}

export function computeUnifiedAnalytics(
  project: DatabaseProject,
  files: AnalyzedSourceFile[] = [],
  folderStats: FolderImportStats | null = null,
  liveActivityLog: LiveActivityEvent[] = [],
  appliedFindingIds: Set<string> = new Set()
): UnifiedAnalyticsMetrics {
  const brain = buildProjectBrainGraph(project, files, folderStats);
  const audit = runProjectSecurityAndBugAudit(project, files, appliedFindingIds);
  const perf = analyzeSchemaPerformance(project);

  const totalColumns = project.tables.reduce((s, t) => s + t.columns.length, 0);
  const totalRecords = project.tables.reduce((s, t) => s + t.rows.length, 0);
  const totalFileBytes = files.reduce((s, f) => s + f.size, 0);

  const fixedCount = audit.findings.filter((f) => f.fixed).length;
  const activeVulns = audit.findings.filter((f) => !f.fixed && f.category === 'security').length;
  const warnings = audit.findings.filter((f) => !f.fixed && (f.severity === 'Medium' || f.severity === 'Low')).length;

  return {
    project: {
      files: folderStats?.totalFiles ?? files.length,
      folders: folderStats?.totalFolders ?? 0,
      languages: brain.languages,
      sizeKb: Math.max(perf.estimatedDbSizeKb, Math.round((totalFileBytes / 1024) * 10) / 10),
    },
    bugs: {
      total: audit.findings.length,
      fixed: fixedCount,
      critical: audit.criticalCount,
      warnings,
    },
    security: {
      score: audit.score,
      vulnerabilities: activeVulns,
      passedChecks: audit.passedChecks.length,
      status: audit.score >= 85 ? 'Hardened' : audit.score >= 65 ? 'Review Needed' : 'At Risk',
    },
    database: {
      tables: project.tables.length,
      columns: totalColumns,
      relationships: project.relationships.length,
      records: totalRecords,
    },
    performance: {
      score: perf.score,
      avgQuerySpeedMs: perf.avgQuerySpeedMs,
      slowQueries: perf.slowQueriesCount,
      sizeKb: perf.estimatedDbSizeKb,
    },
    synchronization: {
      status:
        project.isTotalProjectLinked || (project.liveLinks?.length ?? 0) > 0
          ? 'Live Synced'
          : project.tables.length > 0
            ? 'Ready'
            : 'Idle',
      liveLinksCount: project.liveLinks?.length ?? 0,
      totalEvents: liveActivityLog.length,
      lastSyncAt: liveActivityLog[0]?.timestamp ?? 'Not yet synced',
    },
  };
}
