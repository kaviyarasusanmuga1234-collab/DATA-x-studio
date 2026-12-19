import {
  AiConnectionsPlan,
  ColumnDataType,
  ColumnSchema,
  DatabaseProject,
  DetectedRelationship,
  RelationshipSchema,
  SchemaHealthSummary,
  TableIndexSchema,
  TableSchema,
  ValidationIssue,
  ValidationRuleConfig,
} from '../types/schema';
import { applyOptimalTableSizes, resolveTableOverlaps } from './layoutUtils';

export const DEFAULT_VALIDATION_RULES: ValidationRuleConfig[] = [
  {
    id: 'rule_dangling_fk',
    name: 'Detect Dangling Foreign Keys',
    description: 'Flag FK columns without active relationships and relationships pointing to missing tables/columns.',
    kind: 'dangling_fk',
    severity: 'error',
    enabled: true,
    builtIn: true,
  },
  {
    id: 'rule_unindexed_fk',
    name: 'Require Index on Foreign Keys',
    description: 'Warn when foreign key columns lack an index (single or composite) for join performance.',
    kind: 'unindexed_fk',
    severity: 'warning',
    enabled: true,
    builtIn: true,
  },
  {
    id: 'rule_unindexed_lookup',
    name: 'Index Lookup Columns (email / sku / *_id)',
    description: 'Check columns matching common lookup patterns so queries stay fast.',
    kind: 'unindexed_pattern',
    pattern: 'email|sku|_id$',
    severity: 'warning',
    enabled: true,
    builtIn: true,
  },
  {
    id: 'rule_missing_pk',
    name: 'Require Primary Key per Table',
    description: 'Ensure every table defines at least one Primary Key column.',
    kind: 'missing_pk',
    severity: 'warning',
    enabled: true,
    builtIn: true,
  },
  {
    id: 'rule_duplicate_names',
    name: 'Unique Table & Column Names',
    description: 'Detect empty or duplicate table/column names and broken type constraints.',
    kind: 'duplicate_names',
    severity: 'error',
    enabled: true,
    builtIn: true,
  },
];

export function isColumnCoveredByIndex(
  tableId: string,
  col: ColumnSchema,
  indexes: TableIndexSchema[] = []
): boolean {
  if (col.isPrimaryKey || col.isUnique || col.isIndexed) return true;
  return indexes.some((idx) => idx.tableId === tableId && idx.columnIds.includes(col.id));
}

function safeRegex(pattern: string): RegExp | null {
  try {
    return new RegExp(pattern, 'i');
  } catch {
    return null;
  }
}

export function areTypesCompatible(typeA: ColumnDataType, typeB: ColumnDataType): boolean {
  const intGroup = new Set<ColumnDataType>(['INT', 'BIGINT']);
  const stringGroup = new Set<ColumnDataType>(['VARCHAR(255)', 'VARCHAR(100)', 'TEXT']);
  const floatGroup = new Set<ColumnDataType>(['DECIMAL(10,2)', 'FLOAT']);
  const dateGroup = new Set<ColumnDataType>(['DATE', 'DATETIME', 'TIMESTAMP']);

  if (typeA === typeB) return true;
  if (intGroup.has(typeA) && intGroup.has(typeB)) return true;
  if (stringGroup.has(typeA) && stringGroup.has(typeB)) return true;
  if (floatGroup.has(typeA) && floatGroup.has(typeB)) return true;
  if (dateGroup.has(typeA) && dateGroup.has(typeB)) return true;
  return false;
}

export function validateNewRelationship(
  tables: TableSchema[],
  existingRels: RelationshipSchema[],
  sourceTableId: string,
  sourceColumnId: string,
  targetTableId: string,
  targetColumnId: string
): { valid: boolean; reason?: string } {
  const sourceTable = tables.find((t) => t.id === sourceTableId);
  const targetTable = tables.find((t) => t.id === targetTableId);
  if (!sourceTable || !targetTable) {
    return { valid: false, reason: 'Source or target table does not exist.' };
  }

  const sourceCol = sourceTable.columns.find((c) => c.id === sourceColumnId);
  const targetCol = targetTable.columns.find((c) => c.id === targetColumnId);
  if (!sourceCol || !targetCol) {
    return { valid: false, reason: 'Source or target column does not exist.' };
  }

  if (sourceTableId === targetTableId && sourceColumnId === targetColumnId) {
    return { valid: false, reason: 'A column cannot reference itself.' };
  }

  if (!targetCol.isPrimaryKey && !targetCol.isUnique) {
    return {
      valid: false,
      reason: `Target column "${targetTable.name}.${targetCol.name}" must be a Primary Key or Unique Key.`,
    };
  }

  if (!areTypesCompatible(sourceCol.dataType, targetCol.dataType)) {
    return {
      valid: false,
      reason: `Incompatible data types: "${sourceCol.name}" (${sourceCol.dataType}) cannot reference "${targetCol.name}" (${targetCol.dataType}).`,
    };
  }

  const duplicate = existingRels.some(
    (r) =>
      r.sourceTableId === sourceTableId &&
      r.sourceColumnId === sourceColumnId &&
      r.targetTableId === targetTableId &&
      r.targetColumnId === targetColumnId
  );
  if (duplicate) {
    return { valid: false, reason: 'This relationship already exists.' };
  }

  return { valid: true };
}

export function validateSchema(
  tables: TableSchema[],
  relationships: RelationshipSchema[],
  indexes: TableIndexSchema[] = [],
  rules: ValidationRuleConfig[] = DEFAULT_VALIDATION_RULES
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const activeRules = rules.filter((r) => r.enabled && r.severity !== 'off');
  const getRulesByKind = (kind: ValidationRuleConfig['kind']) =>
    activeRules.filter((r) => r.kind === kind);

  const dupRules = getRulesByKind('duplicate_names');
  const pkRules = getRulesByKind('missing_pk');
  const danglingRules = getRulesByKind('dangling_fk');
  const unindexedFkRules = getRulesByKind('unindexed_fk');
  const unindexedPatternRules = getRulesByKind('unindexed_pattern');
  const requireColRules = getRulesByKind('require_column');

  const tableNameMap = new Map<string, string[]>();

  for (const table of tables) {
    const trimmed = table.name.trim();
    if (dupRules.length > 0) {
      const sev = dupRules[0].severity === 'error' ? 'error' : 'warning';
      if (!trimmed) {
        issues.push({
          id: `empty_tname_${table.id}`,
          ruleId: dupRules[0].id,
          severity: sev,
          message: 'A table has an empty name.',
          tableId: table.id,
        });
      } else {
        const key = trimmed.toLowerCase();
        tableNameMap.set(key, [...(tableNameMap.get(key) ?? []), table.id]);
        if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(trimmed)) {
          issues.push({
            id: `invalid_tname_${table.id}`,
            ruleId: dupRules[0].id,
            severity: 'warning',
            message: `Table "${trimmed}" contains characters that require identifier quoting.`,
            tableId: table.id,
          });
        }
      }

      if (table.columns.length === 0) {
        issues.push({
          id: `no_cols_${table.id}`,
          ruleId: dupRules[0].id,
          severity: 'error',
          message: `Table "${table.name}" has no columns.`,
          tableId: table.id,
        });
      }
    }

    if (pkRules.length > 0 && table.columns.length > 0) {
      const hasPk = table.columns.some((c) => c.isPrimaryKey);
      if (!hasPk) {
        const rule = pkRules[0];
        issues.push({
          id: `no_pk_${table.id}`,
          ruleId: rule.id,
          severity: rule.severity === 'error' ? 'error' : 'warning',
          message: `Table "${table.name}" does not define a Primary Key.`,
          tableId: table.id,
          fixAction: {
            type: 'create_pk',
            label: 'Fix: Set 1st Col PK',
            tableId: table.id,
            columnId: table.columns[0]?.id,
          },
        });
      }
    }

    // Custom required column rules
    for (const rule of requireColRules) {
      const tblRegex = rule.targetTablePattern?.trim() ? safeRegex(rule.targetTablePattern.trim()) : null;
      if (tblRegex && !tblRegex.test(table.name)) continue;
      const colRegex = rule.pattern?.trim() ? safeRegex(rule.pattern.trim()) : null;
      if (!colRegex) continue;
      const hasMatch = table.columns.some((c) => colRegex.test(c.name));
      if (!hasMatch) {
        const suggestedColName =
          (rule.pattern ?? '').replace(/[^a-zA-Z0-9_]/g, '') || 'required_col';
        issues.push({
          id: `req_col_${rule.id}_${table.id}`,
          ruleId: rule.id,
          severity: rule.severity === 'error' ? 'error' : 'warning',
          message: `[${rule.name}] Table "${table.name}" is missing a column matching "${rule.pattern}".`,
          tableId: table.id,
          fixAction: {
            type: 'add_column',
            label: `Fix: Add "${suggestedColName}"`,
            tableId: table.id,
            columnName: suggestedColName,
          },
        });
      }
    }

    const colNames = new Set<string>();
    for (const col of table.columns) {
      const cName = col.name.trim().toLowerCase();
      if (dupRules.length > 0) {
        if (!cName) {
          issues.push({
            id: `empty_cname_${col.id}`,
            ruleId: dupRules[0].id,
            severity: 'error',
            message: `Table "${table.name}" contains an unnamed column.`,
            tableId: table.id,
            columnId: col.id,
          });
        } else if (colNames.has(cName)) {
          issues.push({
            id: `dup_col_${col.id}`,
            ruleId: dupRules[0].id,
            severity: 'error',
            message: `Duplicate column "${col.name}" in table "${table.name}".`,
            tableId: table.id,
            columnId: col.id,
          });
        } else {
          colNames.add(cName);
        }
      }

      // Check dangling foreign keys (marked FK without active relationship, or references missing target)
      if (danglingRules.length > 0 && col.isForeignKey) {
        const rel = relationships.find(
          (r) => r.sourceTableId === table.id && r.sourceColumnId === col.id
        );
        const rule = danglingRules[0];
        if (!rel) {
          issues.push({
            id: `unlinked_fk_${col.id}`,
            ruleId: rule.id,
            severity: rule.severity === 'error' ? 'error' : 'warning',
            message: `Dangling FK: "${table.name}.${col.name}" has no connected Primary Key.`,
            tableId: table.id,
            columnId: col.id,
            fixAction: {
              type: 'connect_fk',
              label: 'Fix: Connect FK',
              tableId: table.id,
              columnId: col.id,
            },
          });
        }
      }

      // Check unindexed foreign key columns
      if (unindexedFkRules.length > 0 && col.isForeignKey) {
        const rule = unindexedFkRules[0];
        if (!isColumnCoveredByIndex(table.id, col, indexes)) {
          issues.push({
            id: `unindexed_fk_${col.id}`,
            ruleId: rule.id,
            severity: rule.severity === 'error' ? 'error' : 'warning',
            message: `Unindexed FK column "${table.name}.${col.name}" should have an index.`,
            tableId: table.id,
            columnId: col.id,
            fixAction: {
              type: 'add_index',
              label: 'Fix: Add Index',
              tableId: table.id,
              columnId: col.id,
            },
          });
        }
      }

      // Check custom/pattern unindexed column rules
      for (const rule of unindexedPatternRules) {
        const tblRegex = rule.targetTablePattern?.trim()
          ? safeRegex(rule.targetTablePattern.trim())
          : null;
        if (tblRegex && !tblRegex.test(table.name)) continue;
        const colRegex = rule.pattern?.trim() ? safeRegex(rule.pattern.trim()) : null;
        if (!colRegex || !colRegex.test(col.name)) continue;
        if (isColumnCoveredByIndex(table.id, col, indexes)) continue;
        // Avoid duplicating unindexed_fk warning if unindexed_fk rule already flagged this FK
        if (col.isForeignKey && unindexedFkRules.length > 0) continue;

        issues.push({
          id: `unindexed_pat_${rule.id}_${col.id}`,
          ruleId: rule.id,
          severity: rule.severity === 'error' ? 'error' : 'warning',
          message: `Unindexed column "${table.name}.${col.name}" matches rule "${rule.name}".`,
          tableId: table.id,
          columnId: col.id,
          fixAction: {
            type: 'add_index',
            label: 'Fix: Add Index',
            tableId: table.id,
            columnId: col.id,
          },
        });
      }
    }
  }

  if (dupRules.length > 0) {
    for (const [nameKey, ids] of tableNameMap.entries()) {
      if (ids.length > 1) {
        issues.push({
          id: `dup_table_${nameKey}`,
          ruleId: dupRules[0].id,
          severity: 'error',
          message: `Duplicate table name "${nameKey}" found (${ids.length} tables).`,
          tableId: ids[1],
        });
      }
    }
  }

  for (const rel of relationships) {
    const srcTable = tables.find((t) => t.id === rel.sourceTableId);
    const tgtTable = tables.find((t) => t.id === rel.targetTableId);
    const srcCol = srcTable?.columns.find((c) => c.id === rel.sourceColumnId);
    const tgtCol = tgtTable?.columns.find((c) => c.id === rel.targetColumnId);

    if (!srcTable || !tgtTable || !srcCol || !tgtCol) {
      if (danglingRules.length > 0) {
        issues.push({
          id: `broken_rel_${rel.id}`,
          ruleId: danglingRules[0].id,
          severity: danglingRules[0].severity === 'error' ? 'error' : 'warning',
          message: 'Dangling relationship references a missing table or column.',
          relationshipId: rel.id,
        });
      }
      continue;
    }

    if (!tgtCol.isPrimaryKey && !tgtCol.isUnique) {
      issues.push({
        id: `nonkey_target_${rel.id}`,
        severity: 'error',
        message: `Relationship target "${tgtTable.name}.${tgtCol.name}" must be Primary Key or Unique.`,
        relationshipId: rel.id,
        tableId: tgtTable.id,
        columnId: tgtCol.id,
      });
    }

    if (!areTypesCompatible(srcCol.dataType, tgtCol.dataType)) {
      issues.push({
        id: `type_mismatch_${rel.id}`,
        severity: 'error',
        message: `Type mismatch: "${srcTable.name}.${srcCol.name}" (${srcCol.dataType}) → "${tgtTable.name}.${tgtCol.name}" (${tgtCol.dataType}).`,
        relationshipId: rel.id,
        tableId: srcTable.id,
        columnId: srcCol.id,
      });
    }
  }

  return issues;
}

export function computeSchemaHealth(
  tables: TableSchema[],
  issues: ValidationIssue[]
): SchemaHealthSummary {
  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  const totalIssues = errorCount + warningCount;

  if (tables.length === 0 && totalIssues === 0) {
    return {
      score: 100,
      errorCount: 0,
      warningCount: 0,
      totalIssues: 0,
      status: 'healthy',
    };
  }

  const rawScore = 100 - errorCount * 15 - warningCount * 5;
  const score = Math.max(0, Math.min(100, rawScore));
  const status: SchemaHealthSummary['status'] =
    errorCount > 0 || score < 60
      ? 'critical'
      : warningCount > 0 || score < 95
        ? 'warning'
        : 'healthy';

  return {
    score,
    errorCount,
    warningCount,
    totalIssues,
    status,
  };
}

function getNormalizedTableStems(tableName: string): string[] {
  const lower = tableName.trim().toLowerCase();
  const withoutSuffix = lower.replace(
    /(_table|_tables|_sessions|_session|_users|_user|_catalog|_page|_pages|_data|_form|_list|_registration)+$/i,
    ''
  );
  const candidates = new Set<string>([lower, withoutSuffix]);
  for (const base of [...candidates]) {
    if (base.endsWith('ies')) {
      candidates.add(`${base.slice(0, -3)}y`);
    } else if (base.endsWith('s') && base.length > 2) {
      candidates.add(base.slice(0, -1));
    }
  }
  return [...candidates].filter(Boolean);
}

export function detectRelationships(
  tables: TableSchema[],
  existingRels: RelationshipSchema[]
): DetectedRelationship[] {
  const suggestions: DetectedRelationship[] = [];

  for (const srcTable of tables) {
    for (const srcCol of srcTable.columns) {
      if (srcCol.isPrimaryKey) continue;

      const srcColLower = srcCol.name.toLowerCase();

      for (const tgtTable of tables) {
        if (tgtTable.id === srcTable.id) continue;
        const pkCols = tgtTable.columns.filter((c) => c.isPrimaryKey);
        const pk = pkCols.length === 1 ? pkCols[0] : tgtTable.columns.find((c) => c.isUnique);
        if (!pk) continue;

        const pkLower = pk.name.toLowerCase();
        const stems = getNormalizedTableStems(tgtTable.name);

        const stemMatches = stems.some(
          (stem) => srcColLower === `${stem}_id` || srcColLower === `${stem}id`
        );
        const pkMatches =
          pkLower !== 'id' && srcColLower === pkLower;

        // Match shared unique lookup keys such as Orders.email -> Users.email
        const uniqueColMatch = tgtTable.columns.find(
          (c) =>
            (c.isUnique || c.isPrimaryKey) &&
            !c.isPrimaryKey &&
            ['email', 'user_email', 'sku', 'product_sku'].includes(c.name.toLowerCase()) &&
            c.name.toLowerCase() === srcColLower
        );

        const targetCol = stemMatches || pkMatches ? pk : uniqueColMatch;
        if (!targetCol) continue;
        if (!areTypesCompatible(srcCol.dataType, targetCol.dataType)) continue;

        const alreadyLinked = existingRels.some(
          (r) =>
            r.sourceTableId === srcTable.id &&
            r.sourceColumnId === srcCol.id &&
            r.targetTableId === tgtTable.id &&
            r.targetColumnId === targetCol.id
        );
        if (alreadyLinked) continue;

        // Avoid emitting duplicate suggestions from the same source column
        const alreadySuggestedForCol = suggestions.some(
          (s) => s.sourceTableId === srcTable.id && s.sourceColumnId === srcCol.id
        );
        if (alreadySuggestedForCol) continue;

        suggestions.push({
          sourceTableId: srcTable.id,
          sourceColumnId: srcCol.id,
          sourceTableName: srcTable.name,
          sourceColumnName: srcCol.name,
          targetTableId: tgtTable.id,
          targetColumnId: targetCol.id,
          targetTableName: tgtTable.name,
          targetColumnName: targetCol.name,
          suggestedType: srcCol.isUnique ? 'one-to-one' : 'one-to-many',
        });
      }
    }
  }

  return suggestions;
}

export function applyAiConnectionsPlan(
  project: DatabaseProject,
  plan: AiConnectionsPlan
): {
  project: DatabaseProject;
  stats: {
    pksAdded: number;
    uniquesAdded: number;
    relationshipsAdded: number;
    columnsCreated: number;
  };
} {
  let tables = project.tables.map((t) => ({
    ...t,
    columns: t.columns.map((c) => ({ ...c })),
    rows: t.rows.map((r) => ({ ...r, values: { ...r.values } })),
  }));
  const relationships = [...project.relationships];

  let pksAdded = 0;
  let uniquesAdded = 0;
  let relationshipsAdded = 0;
  let columnsCreated = 0;

  // 1. Primary Key recommendations
  for (const pkRec of plan.primaryKeyUpdates || []) {
    const tbl = tables.find(
      (t) => t.name.trim().toLowerCase() === pkRec.tableName.trim().toLowerCase()
    );
    if (!tbl) continue;
    let col = tbl.columns.find(
      (c) => c.name.trim().toLowerCase() === pkRec.columnName.trim().toLowerCase()
    );
    if (!col) {
      const newId = `col_ai_pk_${Date.now()}_${columnsCreated++}`;
      col = {
        id: newId,
        name: pkRec.columnName.trim() || 'id',
        dataType: 'INT',
        isPrimaryKey: true,
        isForeignKey: false,
        isUnique: true,
        isNotNull: true,
        isAutoIncrement: true,
        isIndexed: true,
      };
      tbl.columns.unshift(col);
      tbl.rows.forEach((r, idx) => {
        r.values[newId] = idx + 1;
      });
      pksAdded++;
    } else if (!col.isPrimaryKey) {
      col.isPrimaryKey = true;
      col.isNotNull = true;
      col.isUnique = true;
      col.isIndexed = true;
      pksAdded++;
    }
  }

  // 2. Unique constraint recommendations (e.g., phone, email, sku)
  for (const uqRec of plan.uniqueUpdates || []) {
    const tbl = tables.find(
      (t) => t.name.trim().toLowerCase() === uqRec.tableName.trim().toLowerCase()
    );
    if (!tbl) continue;
    const col = tbl.columns.find(
      (c) => c.name.trim().toLowerCase() === uqRec.columnName.trim().toLowerCase()
    );
    if (col && !col.isUnique) {
      col.isUnique = true;
      col.isIndexed = true;
      uniquesAdded++;
    }
  }

  // 3. Relationship recommendations (creating missing FK columns cleanly if needed)
  for (const relRec of plan.relationships || []) {
    const srcTbl = tables.find(
      (t) => t.name.trim().toLowerCase() === relRec.sourceTable.trim().toLowerCase()
    );
    const tgtTbl = tables.find(
      (t) => t.name.trim().toLowerCase() === relRec.targetTable.trim().toLowerCase()
    );
    if (!srcTbl || !tgtTbl || srcTbl.id === tgtTbl.id) continue;

    let tgtCol = tgtTbl.columns.find(
      (c) => c.name.trim().toLowerCase() === relRec.targetColumn.trim().toLowerCase()
    );
    if (!tgtCol) {
      tgtCol = tgtTbl.columns.find((c) => c.isPrimaryKey) ?? tgtTbl.columns[0];
    }
    if (!tgtCol) continue;

    if (!tgtCol.isPrimaryKey && !tgtCol.isUnique) {
      const hasPk = tgtTbl.columns.some((c) => c.isPrimaryKey);
      if (!hasPk) {
        tgtCol.isPrimaryKey = true;
        tgtCol.isNotNull = true;
        pksAdded++;
      }
      tgtCol.isUnique = true;
      tgtCol.isIndexed = true;
      uniquesAdded++;
    }

    let srcCol = srcTbl.columns.find(
      (c) => c.name.trim().toLowerCase() === relRec.sourceColumn.trim().toLowerCase()
    );
    if (!srcCol) {
      const newColId = `col_ai_fk_${Date.now()}_${columnsCreated++}`;
      srcCol = {
        id: newColId,
        name: relRec.sourceColumn.trim() || `${tgtCol.name}`,
        dataType: tgtCol.dataType,
        isPrimaryKey: false,
        isForeignKey: true,
        isUnique: relRec.type === 'one-to-one',
        isNotNull: true,
        isAutoIncrement: false,
        isIndexed: true,
        references: { tableId: tgtTbl.id, columnId: tgtCol.id },
      };
      srcTbl.columns.push(srcCol);
      const firstTgtVal = tgtTbl.rows[0]?.values[tgtCol.id] ?? 1;
      srcTbl.rows.forEach((r) => {
        r.values[newColId] = firstTgtVal;
      });
    } else if (!areTypesCompatible(srcCol.dataType, tgtCol.dataType)) {
      srcCol.dataType = tgtCol.dataType;
    }

    const check = validateNewRelationship(
      tables,
      relationships,
      srcTbl.id,
      srcCol.id,
      tgtTbl.id,
      tgtCol.id
    );
    if (!check.valid) continue;

    srcCol.isForeignKey = true;
    srcCol.isIndexed = true;
    srcCol.references = { tableId: tgtTbl.id, columnId: tgtCol.id };

    relationships.push({
      id: `rel_ai_${Date.now()}_${relationshipsAdded}`,
      sourceTableId: srcTbl.id,
      sourceColumnId: srcCol.id,
      targetTableId: tgtTbl.id,
      targetColumnId: tgtCol.id,
      type:
        relRec.type === 'one-to-one' || relRec.type === 'many-to-many'
          ? relRec.type
          : 'one-to-many',
      onDelete: 'RESTRICT',
      onUpdate: 'CASCADE',
    });
    relationshipsAdded++;
  }

  tables = resolveTableOverlaps(applyOptimalTableSizes(tables), undefined, 56);

  return {
    project: {
      ...project,
      tables,
      relationships,
    },
    stats: {
      pksAdded,
      uniquesAdded,
      relationshipsAdded,
      columnsCreated,
    },
  };
}

