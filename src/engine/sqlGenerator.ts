import {
  CellValue,
  ColumnDataType,
  ColumnSchema,
  DatabaseProject,
  IndexMethod,
  RelationshipSchema,
  SqlDialect,
  TableSchema,
} from '../types/schema';

export function quoteIdentifier(name: string, dialect: SqlDialect): string {
  const clean = name.replace(/["`]/g, '');
  return dialect === 'mysql' ? `\`${clean}\`` : `"${clean}"`;
}

export function mapDataType(
  dataType: ColumnDataType,
  dialect: SqlDialect,
  isAutoIncrement: boolean
): string {
  if (dialect === 'postgresql' && isAutoIncrement) {
    return dataType === 'BIGINT' ? 'BIGSERIAL' : 'SERIAL';
  }
  if (dialect === 'sqlite') {
    if (isAutoIncrement) return 'INTEGER';
    switch (dataType) {
      case 'INT':
      case 'BIGINT':
        return 'INTEGER';
      case 'DECIMAL(10,2)':
      case 'FLOAT':
        return 'REAL';
      case 'BOOLEAN':
        return 'INTEGER';
      default:
        return dataType;
    }
  }
  if (dialect === 'mysql') {
    if (dataType === 'BOOLEAN') return 'TINYINT(1)';
    return dataType;
  }
  // postgresql
  switch (dataType) {
    case 'DATETIME':
      return 'TIMESTAMP';
    case 'JSON':
      return 'JSONB';
    default:
      return dataType;
  }
}

export function formatSqlLiteral(val: CellValue, dataType: ColumnDataType): string {
  if (val === null || val === undefined || val === '') return 'NULL';
  if (typeof val === 'boolean') return val ? '1' : '0';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : 'NULL';
  const str = String(val);
  if (
    (dataType === 'INT' ||
      dataType === 'BIGINT' ||
      dataType === 'FLOAT' ||
      dataType === 'DECIMAL(10,2)') &&
    str !== '' &&
    !Number.isNaN(Number(str))
  ) {
    return str;
  }
  if (dataType === 'BOOLEAN') {
    const low = str.toLowerCase();
    if (low === 'true' || low === '1') return '1';
    if (low === 'false' || low === '0') return '0';
  }
  return `'${str.replace(/'/g, "''")}'`;
}

export function topologicalSortTables(
  tables: TableSchema[],
  relationships: RelationshipSchema[]
): TableSchema[] {
  const byId = new Map(tables.map((t) => [t.id, t]));
  const deps = new Map<string, Set<string>>();
  for (const t of tables) deps.set(t.id, new Set());

  for (const rel of relationships) {
    if (rel.sourceTableId !== rel.targetTableId && byId.has(rel.sourceTableId) && byId.has(rel.targetTableId)) {
      // sourceTable depends on targetTable
      deps.get(rel.sourceTableId)?.add(rel.targetTableId);
    }
  }

  const visited = new Set<string>();
  const visiting = new Set<string>();
  const ordered: TableSchema[] = [];

  function visit(id: string) {
    if (visited.has(id) || visiting.has(id)) return;
    visiting.add(id);
    for (const depId of deps.get(id) ?? []) {
      visit(depId);
    }
    visiting.delete(id);
    visited.add(id);
    const tbl = byId.get(id);
    if (tbl) ordered.push(tbl);
  }

  for (const t of tables) visit(t.id);
  return ordered;
}

function buildColumnDefinition(col: ColumnSchema, dialect: SqlDialect, singlePk: boolean): string {
  const qCol = quoteIdentifier(col.name, dialect);
  const sqlType = mapDataType(col.dataType, dialect, col.isAutoIncrement);
  const parts: string[] = [qCol, sqlType];

  if (col.isPrimaryKey && singlePk) {
    parts.push('PRIMARY KEY');
    if (col.isAutoIncrement) {
      if (dialect === 'sqlite') parts.push('AUTOINCREMENT');
      if (dialect === 'mysql') parts.push('AUTO_INCREMENT');
    }
  } else {
    if (col.isAutoIncrement && dialect === 'mysql') {
      parts.push('AUTO_INCREMENT');
    }
  }

  if (col.isNotNull && !(col.isPrimaryKey && singlePk)) {
    parts.push('NOT NULL');
  }
  if (col.isUnique && !col.isPrimaryKey) {
    parts.push('UNIQUE');
  }
  if (col.defaultValue && col.defaultValue.trim() !== '') {
    parts.push(`DEFAULT ${col.defaultValue.trim()}`);
  }
  if (col.checkConstraint && col.checkConstraint.trim() !== '') {
    parts.push(`CHECK (${col.checkConstraint.trim()})`);
  }

  return parts.join(' ');
}

export function generateCreateTablesSql(
  project: DatabaseProject,
  includeIndexes = true
): string {
  const { tables, relationships, dialect } = project;
  const sorted = topologicalSortTables(tables, relationships);
  const chunks: string[] = [];

  for (const table of sorted) {
    const qTable = quoteIdentifier(table.name, dialect);
    const pkCols = table.columns.filter((c) => c.isPrimaryKey);
    const singlePk = pkCols.length === 1;
    const lines: string[] = table.columns.map((c) => `  ${buildColumnDefinition(c, dialect, singlePk)}`);

    if (pkCols.length > 1) {
      const pkList = pkCols.map((c) => quoteIdentifier(c.name, dialect)).join(', ');
      lines.push(`  PRIMARY KEY (${pkList})`);
    }

    const tableRels = relationships.filter(
      (r) => r.sourceTableId === table.id && r.type !== 'many-to-many'
    );
    for (const rel of tableRels) {
      const srcCol = table.columns.find((c) => c.id === rel.sourceColumnId);
      const tgtTable = tables.find((t) => t.id === rel.targetTableId);
      const tgtCol = tgtTable?.columns.find((c) => c.id === rel.targetColumnId);
      if (srcCol && tgtTable && tgtCol) {
        lines.push(
          `  FOREIGN KEY (${quoteIdentifier(srcCol.name, dialect)}) REFERENCES ${quoteIdentifier(
            tgtTable.name,
            dialect
          )} (${quoteIdentifier(tgtCol.name, dialect)}) ON DELETE ${rel.onDelete} ON UPDATE ${rel.onUpdate}`
        );
      }
    }

    chunks.push(`CREATE TABLE IF NOT EXISTS ${qTable} (\n${lines.join(',\n')}\n);`);

    if (includeIndexes) {
      const explicitIndexes = (project.indexes ?? []).filter((idx) => idx.tableId === table.id);
      const emittedKeys = new Set<string>();

      for (const idx of explicitIndexes) {
        const cols = idx.columnIds
          .map((cid) => table.columns.find((c) => c.id === cid))
          .filter((c): c is ColumnSchema => Boolean(c));
        if (cols.length === 0) continue;
        const colKey = cols.map((c) => c.id).join(',');
        emittedKeys.add(colKey);
        const colListSql = cols.map((c) => quoteIdentifier(c.name, dialect)).join(', ');
        const uniqueKw = idx.isUnique ? 'UNIQUE ' : '';
        const safeName =
          idx.name.trim() ||
          `${idx.isUnique ? 'uq' : 'idx'}_${table.name.toLowerCase()}_${cols
            .map((c) => c.name.toLowerCase())
            .join('_')}`;
        const method: IndexMethod = idx.indexType === 'HASH' ? 'HASH' : 'BTREE';
        if (dialect === 'postgresql') {
          const pgMethod = idx.isUnique && method === 'HASH' ? 'BTREE' : method;
          chunks.push(
            `CREATE ${uniqueKw}INDEX IF NOT EXISTS ${quoteIdentifier(
              safeName,
              dialect
            )} ON ${qTable} USING ${pgMethod} (${colListSql});`
          );
        } else if (dialect === 'mysql') {
          chunks.push(
            `CREATE ${uniqueKw}INDEX IF NOT EXISTS ${quoteIdentifier(
              safeName,
              dialect
            )} ON ${qTable} (${colListSql}) USING ${method};`
          );
        } else {
          const methodNote = idx.indexType ? ` -- Method: ${method}` : '';
          chunks.push(
            `CREATE ${uniqueKw}INDEX IF NOT EXISTS ${quoteIdentifier(
              safeName,
              dialect
            )} ON ${qTable} (${colListSql});${methodNote}`
          );
        }
      }

      for (const col of table.columns) {
        if (col.isIndexed && !col.isPrimaryKey && !col.isUnique && !emittedKeys.has(col.id)) {
          const idxName = `idx_${table.name.toLowerCase()}_${col.name.toLowerCase()}`;
          chunks.push(
            `CREATE INDEX IF NOT EXISTS ${quoteIdentifier(idxName, dialect)} ON ${qTable} (${quoteIdentifier(
              col.name,
              dialect
            )});`
          );
        }
      }
    }
  }

  // Generate junction tables for explicit M:N relationships
  const m2mRels = relationships.filter((r) => r.type === 'many-to-many');
  for (const rel of m2mRels) {
    const srcTable = tables.find((t) => t.id === rel.sourceTableId);
    const tgtTable = tables.find((t) => t.id === rel.targetTableId);
    const srcCol = srcTable?.columns.find((c) => c.id === rel.sourceColumnId);
    const tgtCol = tgtTable?.columns.find((c) => c.id === rel.targetColumnId);
    if (!srcTable || !tgtTable || !srcCol || !tgtCol) continue;

    const junctionName = `${srcTable.name}_${tgtTable.name}`;
    const qJunc = quoteIdentifier(junctionName, dialect);
    const colA = `${srcTable.name.toLowerCase()}_${srcCol.name}`;
    const colB = `${tgtTable.name.toLowerCase()}_${tgtCol.name}`;
    const qColA = quoteIdentifier(colA, dialect);
    const qColB = quoteIdentifier(colB, dialect);
    const typeA = mapDataType(srcCol.dataType, dialect, false);
    const typeB = mapDataType(tgtCol.dataType, dialect, false);

    chunks.push(
      `CREATE TABLE IF NOT EXISTS ${qJunc} (\n  ${qColA} ${typeA} NOT NULL,\n  ${qColB} ${typeB} NOT NULL,\n  PRIMARY KEY (${qColA}, ${qColB}),\n  FOREIGN KEY (${qColA}) REFERENCES ${quoteIdentifier(
        srcTable.name,
        dialect
      )} (${quoteIdentifier(srcCol.name, dialect)}) ON DELETE CASCADE,\n  FOREIGN KEY (${qColB}) REFERENCES ${quoteIdentifier(
        tgtTable.name,
        dialect
      )} (${quoteIdentifier(tgtCol.name, dialect)}) ON DELETE CASCADE\n);`
    );
  }

  return chunks.join('\n\n');
}

export function generateInsertSql(project: DatabaseProject): string {
  const { tables, relationships, dialect } = project;
  const sorted = topologicalSortTables(tables, relationships);
  const statements: string[] = [];

  for (const table of sorted) {
    if (table.rows.length === 0 || table.columns.length === 0) continue;
    const qTable = quoteIdentifier(table.name, dialect);
    const colNames = table.columns.map((c) => quoteIdentifier(c.name, dialect)).join(', ');

    for (const row of table.rows) {
      const vals = table.columns
        .map((c) => formatSqlLiteral(row.values[c.id] ?? null, c.dataType))
        .join(', ');
      statements.push(`INSERT INTO ${qTable} (${colNames}) VALUES (${vals});`);
    }
  }

  return statements.join('\n');
}

export function generateAlterSql(project: DatabaseProject): string {
  const { tables, dialect } = project;
  const lines: string[] = [];
  for (const table of tables) {
    const qTable = quoteIdentifier(table.name, dialect);
    const sampleCol = table.columns[table.columns.length - 1];
    if (sampleCol) {
      lines.push(
        `-- Example schema evolution for ${table.name}\nALTER TABLE ${qTable} ADD COLUMN ${quoteIdentifier(
          `${sampleCol.name}_note`,
          dialect
        )} ${mapDataType('VARCHAR(255)', dialect, false)};`
      );
    }
  }
  return lines.join('\n\n');
}

export function generateDropSql(project: DatabaseProject): string {
  const sorted = topologicalSortTables(project.tables, project.relationships).reverse();
  return sorted
    .map((t) => `DROP TABLE IF EXISTS ${quoteIdentifier(t.name, project.dialect)};`)
    .join('\n');
}

export function generateSelectJoinSql(project: DatabaseProject): string {
  const { tables, relationships, dialect } = project;
  const queries: string[] = [];

  for (const table of tables) {
    const qTable = quoteIdentifier(table.name, dialect);
    queries.push(`SELECT * FROM ${qTable} LIMIT 50;`);
  }

  for (const rel of relationships) {
    if (rel.type === 'many-to-many') continue;
    const src = tables.find((t) => t.id === rel.sourceTableId);
    const tgt = tables.find((t) => t.id === rel.targetTableId);
    const srcCol = src?.columns.find((c) => c.id === rel.sourceColumnId);
    const tgtCol = tgt?.columns.find((c) => c.id === rel.targetColumnId);
    if (!src || !tgt || !srcCol || !tgtCol) continue;

    const qSrc = quoteIdentifier(src.name, dialect);
    const qTgt = quoteIdentifier(tgt.name, dialect);
    queries.push(
      `SELECT ${qSrc}.*, ${qTgt}.*\nFROM ${qSrc}\nINNER JOIN ${qTgt} ON ${qSrc}.${quoteIdentifier(
        srcCol.name,
        dialect
      )} = ${qTgt}.${quoteIdentifier(tgtCol.name, dialect)};`
    );
  }

  return queries.join('\n\n');
}

export function generateUpdateDeleteSql(project: DatabaseProject): string {
  const { tables, dialect } = project;
  const lines: string[] = [];

  for (const table of tables) {
    const qTable = quoteIdentifier(table.name, dialect);
    const pk = table.columns.find((c) => c.isPrimaryKey) ?? table.columns[0];
    const nonPk = table.columns.find((c) => !c.isPrimaryKey) ?? table.columns[0];
    if (!pk || !nonPk) continue;

    const firstRow = table.rows[0];
    const pkVal = firstRow ? formatSqlLiteral(firstRow.values[pk.id] ?? 1, pk.dataType) : '1';
    const updVal = firstRow
      ? formatSqlLiteral(firstRow.values[nonPk.id] ?? 'Updated', nonPk.dataType)
      : "'Updated'";

    lines.push(
      `UPDATE ${qTable} SET ${quoteIdentifier(nonPk.name, dialect)} = ${updVal} WHERE ${quoteIdentifier(
        pk.name,
        dialect
      )} = ${pkVal};`
    );
    lines.push(
      `DELETE FROM ${qTable} WHERE ${quoteIdentifier(pk.name, dialect)} = ${pkVal};`
    );
  }

  return lines.join('\n');
}

export function generateFullSql(project: DatabaseProject): string {
  const ddl = generateCreateTablesSql(project, true);
  const inserts = generateInsertSql(project);
  const joins = generateSelectJoinSql(project);
  const alter = generateAlterSql(project);
  const updDel = generateUpdateDeleteSql(project);
  const drops = generateDropSql(project);

  const mysqlExtra: string[] = [];
  if (project.mysqlObjects) {
    const { views, triggers, procedures, users } = project.mysqlObjects;
    if (views.length > 0) {
      mysqlExtra.push(
        `-- 7. MYSQL VIEWS\n${views
          .map((v) => `CREATE OR REPLACE VIEW ${quoteIdentifier(v.name, project.dialect)} AS\n${v.selectSql.replace(/;+$/, '')};`)
          .join('\n\n')}`
      );
    }
    if (triggers.length > 0) {
      mysqlExtra.push(
        `-- 8. MYSQL TRIGGERS\n${triggers
          .map(
            (tr) =>
              `CREATE TRIGGER ${quoteIdentifier(tr.name, project.dialect)} ${tr.timing} ${tr.event} ON ${quoteIdentifier(
                tr.tableName,
                project.dialect
              )}\nFOR EACH ROW ${tr.bodySql}`
          )
          .join('\n\n')}`
      );
    }
    if (procedures.length > 0) {
      mysqlExtra.push(
        `-- 9. MYSQL STORED PROCEDURES\n${procedures
          .map(
            (pr) =>
              `CREATE PROCEDURE ${quoteIdentifier(pr.name, project.dialect)}(${pr.params})\n${pr.bodySql}`
          )
          .join('\n\n')}`
      );
    }
    if (users.length > 0 && project.dialect === 'mysql') {
      mysqlExtra.push(
        `-- 10. MYSQL USERS & PRIVILEGES\n${users
          .map((u) => {
            const grantExpr = /\bON\b/i.test(u.privileges)
              ? u.privileges
              : `${u.privileges} ON *.*`;
            return `CREATE USER IF NOT EXISTS '${u.username}'@'${u.host}' IDENTIFIED BY '********'${
              u.active ? '' : ' ACCOUNT LOCK'
            };\nGRANT ${grantExpr} TO '${u.username}'@'${u.host}';`;
          })
          .join('\n')}\nFLUSH PRIVILEGES;`
      );
    }
  }

  return [
    `-- =========================================`,
    `-- Project: ${project.name}`,
    `-- Dialect: ${project.dialect.toUpperCase()}`,
    `-- =========================================`,
    ``,
    `-- 1. CREATE TABLES & INDEXES`,
    ddl || '-- No tables defined.',
    ``,
    `-- 2. INSERT SEED DATA`,
    inserts || '-- No seed rows defined.',
    ``,
    `-- 3. SELECT & JOIN QUERIES`,
    joins || '-- No queries available.',
    ``,
    `-- 4. UPDATE & DELETE TEMPLATES`,
    updDel || '-- No update/delete templates.',
    ``,
    `-- 5. ALTER TABLE EXAMPLES`,
    alter || '-- No alter templates.',
    ``,
    `-- 6. DROP TABLES (REVERSE DEPENDENCY ORDER)`,
    drops || '-- No tables to drop.',
    ...(mysqlExtra.length > 0 ? ['', ...mysqlExtra] : []),
  ].join('\n');
}

export function generateSingleTableSql(project: DatabaseProject, tableId: string): string {
  const table = project.tables.find((t) => t.id === tableId);
  if (!table) return generateFullSql(project);

  const { dialect, relationships } = project;
  const qTable = quoteIdentifier(table.name, dialect);
  const pkCols = table.columns.filter((c) => c.isPrimaryKey);
  const singlePk = pkCols.length === 1;
  const lines: string[] = table.columns.map((c) => `  ${buildColumnDefinition(c, dialect, singlePk)}`);

  if (pkCols.length > 1) {
    lines.push(`  PRIMARY KEY (${pkCols.map((c) => quoteIdentifier(c.name, dialect)).join(', ')})`);
  }

  const tableRels = relationships.filter(
    (r) => r.sourceTableId === table.id && r.type !== 'many-to-many'
  );
  for (const rel of tableRels) {
    const srcCol = table.columns.find((c) => c.id === rel.sourceColumnId);
    const tgtTable = project.tables.find((t) => t.id === rel.targetTableId);
    const tgtCol = tgtTable?.columns.find((c) => c.id === rel.targetColumnId);
    if (srcCol && tgtTable && tgtCol) {
      lines.push(
        `  FOREIGN KEY (${quoteIdentifier(srcCol.name, dialect)}) REFERENCES ${quoteIdentifier(
          tgtTable.name,
          dialect
        )} (${quoteIdentifier(tgtCol.name, dialect)}) ON DELETE ${rel.onDelete} ON UPDATE ${rel.onUpdate}`
      );
    }
  }

  const ddl = `CREATE TABLE IF NOT EXISTS ${qTable} (\n${lines.join(',\n')}\n);`;
  const colNames = table.columns.map((c) => quoteIdentifier(c.name, dialect)).join(', ');
  const inserts =
    table.rows.length > 0 && table.columns.length > 0
      ? table.rows
          .map(
            (r) =>
              `INSERT INTO ${qTable} (${colNames}) VALUES (${table.columns
                .map((c) => formatSqlLiteral(r.values[c.id] ?? null, c.dataType))
                .join(', ')});`
          )
          .join('\n')
      : '-- No sample rows in this table.';

  const selectSql = `SELECT * FROM ${qTable} LIMIT 50;`;

  return [
    `-- =========================================`,
    `-- Table: ${table.name} (${dialect.toUpperCase()})`,
    `-- =========================================`,
    ``,
    `-- 1. CREATE TABLE`,
    ddl,
    ``,
    `-- 2. INSERT DATA`,
    inserts,
    ``,
    `-- 3. QUERY`,
    selectSql,
  ].join('\n');
}

export function generateExecutableSqliteSetup(project: DatabaseProject): string {
  const sqliteProj: DatabaseProject = { ...project, dialect: 'sqlite' };
  const ddl = generateCreateTablesSql(sqliteProj, true);
  const inserts = generateInsertSql(sqliteProj);
  return `PRAGMA foreign_keys = ON;\n\n${ddl}\n\n${inserts}`;
}

export function getSqlDownloadFilename(projectName: string, dialect: SqlDialect): string {
  const slug =
    projectName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'jarvis_schema';
  return `${slug}_${dialect}.sql`;
}
