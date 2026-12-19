import {
  CodeFormat,
  ColumnDataType,
  ColumnSchema,
  DatabaseProject,
  TableSchema,
} from '../types/schema';

export interface LiveCodeSyncResult {
  ok: true;
  project: DatabaseProject;
  changedTablesCount: number;
  summary: string;
}

export interface LiveCodeSyncError {
  ok: false;
  error: string;
}

export const LIVE_CODE_SYNC_SUPPORTED_FORMATS: CodeFormat[] = ['sql', 'python', 'javascript', 'json'];

interface ParsedJsonTableItem {
  name: string;
  columns: Array<Record<string, unknown>>;
}

interface ParsedColSpec {
  name: string;
  dataType: ColumnDataType;
  isPrimaryKey: boolean;
  isUnique: boolean;
  isNotNull: boolean;
  isAutoIncrement: boolean;
}

interface ParsedTableSpec {
  tableName: string;
  columns: ParsedColSpec[];
}

function normalizeDataType(rawType: string): ColumnDataType {
  const upper = rawType.toUpperCase().trim();
  if (upper.includes('BIGINT')) return 'BIGINT';
  if (upper.includes('BOOLEAN') || upper.includes('BOOL') || upper.includes('TINYINT(1)')) return 'BOOLEAN';
  if (upper.includes('DECIMAL') || upper.includes('NUMERIC')) return 'DECIMAL(10,2)';
  if (upper.includes('FLOAT') || upper.includes('DOUBLE') || upper.includes('REAL')) return 'FLOAT';
  if (upper.includes('DATETIME')) return 'DATETIME';
  if (upper.includes('TIMESTAMP')) return 'TIMESTAMP';
  if (upper === 'DATE') return 'DATE';
  if (upper.includes('JSON')) return 'JSON';
  if (upper.includes('TEXT')) return 'TEXT';
  if (upper.includes('VARCHAR(100)') || upper.includes('STRING(100)')) return 'VARCHAR(100)';
  if (upper.includes('INT') || upper.includes('SERIAL')) return 'INT';
  return 'VARCHAR(255)';
}

function splitTopLevelCommas(body: string): string[] {
  const parts: string[] = [];
  let current = '';
  let parenDepth = 0;
  let quote: string | null = null;

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quote) {
      current += ch;
      if (ch === quote && body[i - 1] !== '\\') quote = null;
      continue;
    }
    if (ch === '\'' || ch === '"' || ch === '`') {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === '(') parenDepth++;
    else if (ch === ')' && parenDepth > 0) parenDepth--;

    if (ch === ',' && parenDepth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function parseSqlTables(code: string): ParsedTableSpec[] {
  const specs: ParsedTableSpec[] = [];
  const createRe = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"[]?([a-zA-Z0-9_]+)[`"\]]?\s*\(/gi;
  let match: RegExpExecArray | null;

  while ((match = createRe.exec(code)) !== null) {
    const tableName = match[1].trim();
    const startIdx = match.index + match[0].length;
    let depth = 1;
    let i = startIdx;
    let quote: string | null = null;

    while (i < code.length && depth > 0) {
      const ch = code[i];
      if (quote) {
        if (ch === quote && code[i - 1] !== '\\') quote = null;
      } else if (ch === '\'' || ch === '"' || ch === '`') {
        quote = ch;
      } else if (ch === '(') {
        depth++;
      } else if (ch === ')') {
        depth--;
      }
      i++;
    }

    if (depth !== 0) continue;
    const body = code.slice(startIdx, i - 1);
    const items = splitTopLevelCommas(body);
    const columns: ParsedColSpec[] = [];
    const pkColumns = new Set<string>();
    const uniqueColumns = new Set<string>();

    for (const item of items) {
      const cleaned = item.replace(/--[^\n]*/g, '').trim();
      if (!cleaned) continue;

      const tblPk = cleaned.match(/^(?:CONSTRAINT\s+\S+\s+)?PRIMARY\s+KEY\s*\(([^)]+)\)/i);
      if (tblPk) {
        tblPk[1]
          .split(',')
          .map((s) => s.replace(/[`"[\]\s]/g, '').toLowerCase())
          .filter(Boolean)
          .forEach((n) => pkColumns.add(n));
        continue;
      }

      const tblUq = cleaned.match(/^(?:CONSTRAINT\s+\S+\s+)?UNIQUE\s*(?:KEY|INDEX)?\s*\S*\s*\(([^)]+)\)/i);
      if (tblUq) {
        tblUq[1]
          .split(',')
          .map((s) => s.replace(/[`"[\]\s]/g, '').toLowerCase())
          .filter(Boolean)
          .forEach((n) => uniqueColumns.add(n));
        continue;
      }

      if (/^(?:CONSTRAINT|FOREIGN\s+KEY|PRIMARY\s+KEY|UNIQUE|KEY|INDEX|CHECK)\b/i.test(cleaned)) {
        continue;
      }

      const colMatch = cleaned.match(/^[`"[]?([a-zA-Z0-9_]+)[`"\]]?\s+([a-zA-Z0-9_]+(?:\s*\([^)]*\))?)(.*)$/i);
      if (!colMatch) continue;

      const colName = colMatch[1].trim();
      const rawType = colMatch[2].trim();
      const rest = colMatch[3] ?? '';

      columns.push({
        name: colName,
        dataType: normalizeDataType(rawType),
        isPrimaryKey: /\bPRIMARY\s+KEY\b/i.test(rest),
        isUnique: /\bUNIQUE\b/i.test(rest),
        isNotNull: /\bNOT\s+NULL\b/i.test(rest) || /\bPRIMARY\s+KEY\b/i.test(rest),
        isAutoIncrement: /\b(?:AUTO_INCREMENT|AUTOINCREMENT)\b/i.test(rest),
      });
    }

    for (const col of columns) {
      if (pkColumns.has(col.name.toLowerCase())) {
        col.isPrimaryKey = true;
        col.isNotNull = true;
        col.isUnique = true;
      }
      if (uniqueColumns.has(col.name.toLowerCase())) {
        col.isUnique = true;
      }
    }

    if (columns.length > 0) {
      specs.push({ tableName, columns });
    }
  }

  return specs;
}

function parsePythonSqlAlchemyTables(code: string): ParsedTableSpec[] {
  const specs: ParsedTableSpec[] = [];
  const classBlocks = code.split(/(?=^class\s+[A-Za-z0-9_]+\s*\(Base\)\s*:)/gm);

  for (const block of classBlocks) {
    const clsMatch = block.match(/^class\s+([A-Za-z0-9_]+)\s*\(Base\)\s*:/);
    if (!clsMatch) continue;

    const tblNameMatch = block.match(/__tablename__\s*=\s*["']([^"']+)["']/);
    const tableName = tblNameMatch ? tblNameMatch[1].trim() : clsMatch[1].trim();
    const columns: ParsedColSpec[] = [];

    const colLineRe = /^\s+([a-zA-Z0-9_]+)\s*=\s*Column\((.+)\)\s*$/gm;
    let m: RegExpExecArray | null;
    while ((m = colLineRe.exec(block)) !== null) {
      const colName = m[1].trim();
      const argsStr = m[2];
      const firstArg = splitTopLevelCommas(argsStr)[0] ?? 'String(255)';
      columns.push({
        name: colName,
        dataType: normalizeDataType(firstArg),
        isPrimaryKey: /primary_key\s*=\s*True/i.test(argsStr),
        isUnique: /unique\s*=\s*True/i.test(argsStr),
        isNotNull: /nullable\s*=\s*False/i.test(argsStr) || /primary_key\s*=\s*True/i.test(argsStr),
        isAutoIncrement: /autoincrement\s*=\s*True/i.test(argsStr),
      });
    }

    if (columns.length > 0) {
      specs.push({ tableName, columns });
    }
  }

  return specs;
}

function parseTypeScriptInterfaces(code: string): ParsedTableSpec[] {
  const specs: ParsedTableSpec[] = [];
  const ifaceRe = /export\s+interface\s+([a-zA-Z0-9_]+)\s*\{([^}]*)\}/g;
  let m: RegExpExecArray | null;

  while ((m = ifaceRe.exec(code)) !== null) {
    const tableName = m[1].trim();
    const body = m[2];
    const columns: ParsedColSpec[] = [];
    const lines = body.split('\n');
    for (const line of lines) {
      const fieldMatch = line.trim().match(/^([a-zA-Z0-9_]+)(\?)?\s*:\s*([^;]+);?$/);
      if (!fieldMatch) continue;
      const name = fieldMatch[1].trim();
      const optional = Boolean(fieldMatch[2]);
      const tsType = fieldMatch[3].trim().toLowerCase();
      let dataType: ColumnDataType = 'VARCHAR(255)';
      if (tsType === 'number') dataType = /price|rate|amount|total|gpa/i.test(name) ? 'DECIMAL(10,2)' : 'INT';
      else if (tsType === 'boolean') dataType = 'BOOLEAN';
      else if (tsType.includes('record')) dataType = 'JSON';

      columns.push({
        name,
        dataType,
        isPrimaryKey: columns.length === 0 && /(^id$|_id$)/i.test(name),
        isUnique: /^(email|username|phone|sku)$/i.test(name),
        isNotNull: !optional,
        isAutoIncrement: columns.length === 0 && /(^id$|_id$)/i.test(name),
      });
    }
    if (columns.length > 0) {
      specs.push({ tableName, columns });
    }
  }

  return specs;
}

function parseJsonSchemaTables(code: string): ParsedTableSpec[] {
  try {
    const parsed = JSON.parse(code);
    if (!parsed || !Array.isArray(parsed.tables)) return [];
    return parsed.tables
      .filter((t: unknown): t is ParsedJsonTableItem =>
        Boolean(t && typeof t === 'object' && 'name' in t && Array.isArray((t as { columns?: unknown }).columns))
      )
      .map((t: ParsedJsonTableItem) => ({
        tableName: String(t.name),
        columns: t.columns.map((c: Record<string, unknown>) => ({
          name: String(c.name || 'col'),
          dataType: normalizeDataType(String(c.dataType || 'VARCHAR(255)')),
          isPrimaryKey: Boolean(c.primaryKey ?? c.isPrimaryKey),
          isUnique: Boolean(c.unique ?? c.isUnique),
          isNotNull: Boolean(c.notNull ?? c.isNotNull),
          isAutoIncrement: Boolean(c.autoIncrement ?? c.isAutoIncrement),
        })),
      }))
      .filter((t: ParsedTableSpec) => t.columns.length > 0);
  } catch {
    return [];
  }
}

function mergeParsedSpecIntoTable(existing: TableSchema, spec: ParsedTableSpec): TableSchema {
  const usedExistingIds = new Set<string>();
  const nextColumns: ColumnSchema[] = [];

  spec.columns.forEach((parsedCol, idx) => {
    // 1. Try exact name match
    let matched = existing.columns.find(
      (c) => !usedExistingIds.has(c.id) && c.name.toLowerCase() === parsedCol.name.toLowerCase()
    );

    // 2. Positional match when a column is renamed in-place (e.g. username -> user_id)
    if (!matched && idx < existing.columns.length && !usedExistingIds.has(existing.columns[idx].id)) {
      const candidateAtPos = existing.columns[idx];
      const candidateStillAppearsLater = spec.columns
        .slice(idx + 1)
        .some((later) => later.name.toLowerCase() === candidateAtPos.name.toLowerCase());
      if (!candidateStillAppearsLater) {
        matched = candidateAtPos;
      }
    }

    if (matched) {
      usedExistingIds.add(matched.id);
      nextColumns.push({
        ...matched,
        name: parsedCol.name,
        dataType: parsedCol.dataType,
        isPrimaryKey: parsedCol.isPrimaryKey,
        isUnique: parsedCol.isUnique || parsedCol.isPrimaryKey,
        isNotNull: parsedCol.isNotNull || parsedCol.isPrimaryKey,
        isAutoIncrement: parsedCol.isAutoIncrement,
      });
    } else {
      nextColumns.push({
        id: `col_sync_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        name: parsedCol.name,
        dataType: parsedCol.dataType,
        isPrimaryKey: parsedCol.isPrimaryKey,
        isForeignKey: false,
        isUnique: parsedCol.isUnique,
        isNotNull: parsedCol.isNotNull,
        isAutoIncrement: parsedCol.isAutoIncrement,
        isIndexed: parsedCol.isPrimaryKey || parsedCol.isUnique,
      });
    }
  });

  const validColIds = new Set(nextColumns.map((c) => c.id));
  const updatedRows = existing.rows.map((r) => {
    const nextValues: Record<string, string | number | boolean | null> = {};
    for (const col of nextColumns) {
      nextValues[col.id] = col.id in r.values ? r.values[col.id] : null;
    }
    return { ...r, values: nextValues };
  });

  // Preserve valid col IDs cleanup
  void validColIds;

  return {
    ...existing,
    name: spec.tableName,
    columns: nextColumns,
    rows: updatedRows,
  };
}

export function syncSchemaFromLiveCode(
  project: DatabaseProject,
  editedCode: string,
  format: CodeFormat,
  selectedTableId?: string | null,
  scopeToSelectedOnly = false
): LiveCodeSyncResult | LiveCodeSyncError {
  if (!editedCode.trim()) {
    return { ok: false, error: 'Live code buffer is empty.' };
  }

  let parsedSpecs: ParsedTableSpec[] = [];
  if (format === 'sql') {
    parsedSpecs = parseSqlTables(editedCode);
  } else if (format === 'python') {
    parsedSpecs = parsePythonSqlAlchemyTables(editedCode);
  } else if (format === 'javascript') {
    parsedSpecs = parseTypeScriptInterfaces(editedCode);
  } else if (format === 'json') {
    parsedSpecs = parseJsonSchemaTables(editedCode);
  } else {
    return {
      ok: false,
      error: `Live table sync supports SQL, Python (SQLAlchemy), JavaScript/TS, and JSON. Switch format to edit tables from code.`,
    };
  }

  if (parsedSpecs.length === 0) {
    return { ok: false, error: 'No complete table definitions detected yet.' };
  }

  let changedTablesCount = 0;
  const matchedTableIds = new Set<string>();
  const nextTables = project.tables.map((t) => ({ ...t }));

  parsedSpecs.forEach((spec, specIdx) => {
    let targetIdx = -1;

    if (scopeToSelectedOnly && selectedTableId && parsedSpecs.length === 1) {
      targetIdx = nextTables.findIndex((t) => t.id === selectedTableId);
    }
    if (targetIdx < 0) {
      targetIdx = nextTables.findIndex(
        (t) => !matchedTableIds.has(t.id) && t.name.toLowerCase() === spec.tableName.toLowerCase()
      );
    }
    // Single-table positional rename if table name itself changed in single-table or matching slot
    if (targetIdx < 0 && parsedSpecs.length === nextTables.length && specIdx < nextTables.length) {
      const candidate = nextTables[specIdx];
      const candidateStillMatchesAnother = parsedSpecs.some(
        (s, i) => i !== specIdx && s.tableName.toLowerCase() === candidate.name.toLowerCase()
      );
      if (!matchedTableIds.has(candidate.id) && !candidateStillMatchesAnother) {
        targetIdx = specIdx;
      }
    }

    if (targetIdx >= 0) {
      const prev = nextTables[targetIdx];
      matchedTableIds.add(prev.id);
      const merged = mergeParsedSpecIntoTable(prev, spec);
      if (JSON.stringify(prev.columns) !== JSON.stringify(merged.columns) || prev.name !== merged.name) {
        changedTablesCount++;
      }
      nextTables[targetIdx] = merged;
    }
  });

  if (changedTablesCount === 0) {
    return {
      ok: true,
      project,
      changedTablesCount: 0,
      summary: 'No schema column changes needed.',
    };
  }

  return {
    ok: true,
    project: {
      ...project,
      tables: nextTables,
      updatedAt: new Date().toISOString(),
    },
    changedTablesCount,
    summary: `Synced ${changedTablesCount} table${changedTablesCount === 1 ? '' : 's'} live from code.`,
  };
}
