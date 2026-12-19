import type {
  CellValue,
  ColumnDataType,
  ColumnSchema,
  DatabaseProject,
  TableRow,
  TableSchema,
} from '../types/schema';

export interface SchemaSnapshot {
  id: string;
  projectId: string;
  versionNumber: number;
  label: string;
  createdAt: string;
  summary: string;
  project: DatabaseProject;
}

export interface ColumnDiffEntry {
  tableName: string;
  columnName: string;
  change: 'added' | 'removed' | 'type_changed';
  fromType?: ColumnDataType;
  toType?: ColumnDataType;
}

export interface SchemaDiffResult {
  addedTables: string[];
  removedTables: string[];
  modifiedColumns: ColumnDiffEntry[];
  addedRelationships: string[];
  removedRelationships: string[];
  addedIndexes: string[];
  removedIndexes: string[];
  migrationSql: string;
  totalChanges: number;
}

export interface RestoreCompatibilityReport {
  compatible: boolean;
  warnings: string[];
}

export function createSchemaSnapshot(
  project: DatabaseProject,
  existingSnapshots: SchemaSnapshot[],
  label?: string
): SchemaSnapshot {
  const versionNumber =
    existingSnapshots.length === 0
      ? 1
      : Math.max(...existingSnapshots.map((s) => s.versionNumber)) + 1;
  const totalRows = project.tables.reduce((acc, t) => acc + t.rows.length, 0);
  const cloned = JSON.parse(JSON.stringify(project)) as DatabaseProject;

  return {
    id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    projectId: project.id,
    versionNumber,
    label: label?.trim() || `Version ${versionNumber}: ${project.tables.length} tables`,
    createdAt: new Date().toISOString(),
    summary: `${project.tables.length} tables · ${project.relationships.length} links · ${totalRows} rows`,
    project: cloned,
  };
}

export function diffSchemaVersions(
  fromProject: DatabaseProject,
  toProject: DatabaseProject
): SchemaDiffResult {
  const fromTableMap = new Map(fromProject.tables.map((t) => [t.name.toLowerCase(), t]));
  const toTableMap = new Map(toProject.tables.map((t) => [t.name.toLowerCase(), t]));

  const addedTables: string[] = [];
  const removedTables: string[] = [];
  const modifiedColumns: ColumnDiffEntry[] = [];
  const sqlLines: string[] = [];

  for (const t of toProject.tables) {
    if (!fromTableMap.has(t.name.toLowerCase())) {
      addedTables.push(t.name);
      const colDefs = t.columns
        .map((c) => `  "${c.name}" ${c.dataType}${c.isPrimaryKey ? ' PRIMARY KEY' : ''}`)
        .join(',\n');
      sqlLines.push(`CREATE TABLE IF NOT EXISTS "${t.name}" (\n${colDefs}\n);`);
    }
  }

  for (const t of fromProject.tables) {
    if (!toTableMap.has(t.name.toLowerCase())) {
      removedTables.push(t.name);
      sqlLines.push(`-- DROP TABLE IF EXISTS "${t.name}"; -- Verify backup before dropping`);
    }
  }

  for (const toTbl of toProject.tables) {
    const fromTbl = fromTableMap.get(toTbl.name.toLowerCase());
    if (!fromTbl) continue;

    const fromCols = new Map(fromTbl.columns.map((c) => [c.name.toLowerCase(), c]));
    const toCols = new Map(toTbl.columns.map((c) => [c.name.toLowerCase(), c]));

    for (const col of toTbl.columns) {
      const prevCol = fromCols.get(col.name.toLowerCase());
      if (!prevCol) {
        modifiedColumns.push({
          tableName: toTbl.name,
          columnName: col.name,
          change: 'added',
          toType: col.dataType,
        });
        sqlLines.push(
          `ALTER TABLE "${toTbl.name}" ADD COLUMN "${col.name}" ${col.dataType}${col.isNotNull ? ' NOT NULL' : ''};`
        );
      } else if (prevCol.dataType !== col.dataType) {
        modifiedColumns.push({
          tableName: toTbl.name,
          columnName: col.name,
          change: 'type_changed',
          fromType: prevCol.dataType,
          toType: col.dataType,
        });
        sqlLines.push(
          `-- Column type change on "${toTbl.name}"."${col.name}": ${prevCol.dataType} -> ${col.dataType}`
        );
      }
    }

    for (const prevCol of fromTbl.columns) {
      if (!toCols.has(prevCol.name.toLowerCase())) {
        modifiedColumns.push({
          tableName: toTbl.name,
          columnName: prevCol.name,
          change: 'removed',
          fromType: prevCol.dataType,
        });
        sqlLines.push(`ALTER TABLE "${toTbl.name}" DROP COLUMN "${prevCol.name}";`);
      }
    }
  }

  const relSignature = (proj: DatabaseProject) =>
    proj.relationships.map((r) => {
      const sT = proj.tables.find((t) => t.id === r.sourceTableId)?.name ?? r.sourceTableId;
      const tT = proj.tables.find((t) => t.id === r.targetTableId)?.name ?? r.targetTableId;
      return `${sT} -> ${tT} (${r.type})`;
    });

  const fromRels = new Set(relSignature(fromProject));
  const toRels = new Set(relSignature(toProject));

  const addedRelationships = Array.from(toRels).filter((r) => !fromRels.has(r));
  const removedRelationships = Array.from(fromRels).filter((r) => !toRels.has(r));

  const fromIdxSet = new Set((fromProject.indexes ?? []).map((i) => i.name));
  const toIdxSet = new Set((toProject.indexes ?? []).map((i) => i.name));

  const addedIndexes = Array.from(toIdxSet).filter((n) => !fromIdxSet.has(n));
  const removedIndexes = Array.from(fromIdxSet).filter((n) => !toIdxSet.has(n));

  const totalChanges =
    addedTables.length +
    removedTables.length +
    modifiedColumns.length +
    addedRelationships.length +
    removedRelationships.length +
    addedIndexes.length +
    removedIndexes.length;

  return {
    addedTables,
    removedTables,
    modifiedColumns,
    addedRelationships,
    removedRelationships,
    addedIndexes,
    removedIndexes,
    migrationSql:
      sqlLines.length > 0
        ? sqlLines.join('\n\n')
        : '-- No schema migration statements required; versions match.',
    totalChanges,
  };
}

export function checkRestoreCompatibility(
  currentProject: DatabaseProject,
  targetSnapshot: SchemaSnapshot
): RestoreCompatibilityReport {
  const warnings: string[] = [];
  const diff = diffSchemaVersions(currentProject, targetSnapshot.project);

  for (const removedName of diff.removedTables) {
    const tbl = currentProject.tables.find((t) => t.name === removedName);
    if (tbl && tbl.rows.length > 0) {
      warnings.push(
        `Restoring will remove table "${removedName}" which currently holds ${tbl.rows.length} row(s).`
      );
    }
  }

  for (const colChange of diff.modifiedColumns) {
    if (colChange.change === 'removed') {
      warnings.push(
        `Restoring removes column "${colChange.tableName}.${colChange.columnName}".`
      );
    }
  }

  return {
    compatible: warnings.length === 0,
    warnings,
  };
}

export function restoreSchemaFromSnapshot(
  currentProject: DatabaseProject,
  targetSnapshot: SchemaSnapshot
): { restoredProject: DatabaseProject; backupSnapshot: SchemaSnapshot } {
  const backupSnapshot = createSchemaSnapshot(
    currentProject,
    [targetSnapshot],
    `Auto-backup before restore to v${targetSnapshot.versionNumber}`
  );
  const restored = JSON.parse(JSON.stringify(targetSnapshot.project)) as DatabaseProject;
  restored.updatedAt = new Date().toISOString();
  return { restoredProject: restored, backupSnapshot };
}

// Synthetic test data generator (strictly synthetic example.test domains, zero real PII)
const SYNTHETIC_FIRST_NAMES = ['Aarav', 'Meera', 'Liam', 'Sophia', 'Noah', 'Diya', 'Ethan', 'Ananya'];
const SYNTHETIC_LAST_NAMES = ['Sharma', 'Patel', 'Walker', 'Bennett', 'Iyer', 'Brooks', 'Nair', 'Hayes'];
const SYNTHETIC_ITEMS = [
  'Studio Mechanical Keyboard',
  'Ergonomic Desk Lamp',
  'Noise-Isolating Headset',
  'USB-C Docking Hub',
  '4K Reference Monitor',
  'Wireless Trackpad',
];

function syntheticCellValue(
  col: ColumnSchema,
  table: TableSchema,
  indexOffset: number,
  project: DatabaseProject
): CellValue {
  const lower = col.name.toLowerCase();

  // If FK references target table with existing rows, pick a valid existing target value!
  if (col.isForeignKey && col.references) {
    const targetTable = project.tables.find((t) => t.id === col.references!.tableId);
    if (targetTable && targetTable.rows.length > 0) {
      const refRow = targetTable.rows[indexOffset % targetTable.rows.length];
      const refVal = refRow.values[col.references.columnId];
      if (refVal !== undefined && refVal !== null) return refVal;
    }
  }

  if (col.isPrimaryKey || col.isAutoIncrement) {
    if (col.dataType === 'INT' || col.dataType === 'BIGINT') {
      const maxExisting = table.rows
        .map((r) => Number(r.values[col.id]))
        .filter((n) => Number.isFinite(n));
      const base = maxExisting.length > 0 ? Math.max(...maxExisting) : 0;
      return base + indexOffset + 1;
    }
    return `id_${Date.now().toString(36)}_${indexOffset + 1}`;
  }

  const seq = table.rows.length + indexOffset + 1;
  const first = SYNTHETIC_FIRST_NAMES[seq % SYNTHETIC_FIRST_NAMES.length];
  const last = SYNTHETIC_LAST_NAMES[(seq + 2) % SYNTHETIC_LAST_NAMES.length];

  if (lower.includes('email')) {
    return `${first.toLowerCase()}.${last.toLowerCase()}.${seq}@example.test`;
  }
  if (lower.includes('phone') || lower.includes('mobile')) {
    return `+1-555-01${String(10 + (seq % 89)).padStart(2, '0')}`;
  }
  if (lower.includes('password_hash') || lower.includes('password')) {
    return `$2b$10$syntheticHashToken${String(seq).padStart(4, '0')}`;
  }
  if (lower.includes('username')) {
    return `${first.toLowerCase()}_${seq}`;
  }
  if (lower.includes('status')) {
    const statuses = ['Active', 'Paid', 'Processing', 'Completed'];
    return statuses[seq % statuses.length];
  }
  if (lower.includes('product') || lower.includes('title') || lower.includes('course')) {
    return `${SYNTHETIC_ITEMS[seq % SYNTHETIC_ITEMS.length]} #${seq}`;
  }
  if (lower.includes('name')) {
    return `${first} ${last}`;
  }
  if (lower.includes('sku')) {
    return `SKU-${String(1000 + seq)}`;
  }

  switch (col.dataType) {
    case 'INT':
    case 'BIGINT':
      return 10 + seq * 3;
    case 'DECIMAL(10,2)':
    case 'FLOAT':
      return Number((19.99 + seq * 12.5).toFixed(2));
    case 'BOOLEAN':
      return seq % 2 === 0;
    case 'DATE':
      return `2026-0${1 + (seq % 9)}-${String(10 + (seq % 18)).padStart(2, '0')}`;
    case 'DATETIME':
    case 'TIMESTAMP':
      return new Date(Date.now() - seq * 3600_000).toISOString();
    case 'JSON':
      return JSON.stringify({ synthetic: true, seq });
    default:
      return `${col.name}_${seq}`;
  }
}

export function generateSyntheticRowsForTable(
  project: DatabaseProject,
  tableId: string,
  count: number
): { project: DatabaseProject; addedRowIds: string[]; addedCount: number } {
  const safeCount = Math.max(1, Math.min(50, Math.round(count)));
  const target = project.tables.find((t) => t.id === tableId);
  if (!target) {
    return { project, addedRowIds: [], addedCount: 0 };
  }

  const createdRows: TableRow[] = [];
  const runningTable: TableSchema = { ...target, rows: [...target.rows] };

  for (let i = 0; i < safeCount; i += 1) {
    const values: Record<string, CellValue> = {};
    for (const col of runningTable.columns) {
      values[col.id] = syntheticCellValue(col, runningTable, 0, project);
    }
    const row: TableRow = {
      id: `row_gen_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 5)}`,
      values,
    };
    createdRows.push(row);
    runningTable.rows.push(row);
  }

  const nextTables = project.tables.map((t) =>
    t.id === tableId
      ? {
          ...t,
          showRowsOnCanvas: true,
          rows: [...t.rows, ...createdRows],
        }
      : t
  );

  return {
    project: {
      ...project,
      tables: nextTables,
      updatedAt: new Date().toISOString(),
    },
    addedRowIds: createdRows.map((r) => r.id),
    addedCount: createdRows.length,
  };
}
