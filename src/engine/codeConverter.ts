import { CodeFormat, ColumnDataType, DatabaseProject, TableSchema } from '../types/schema';
import { generateFullSql, generateSingleTableSql, topologicalSortTables } from './sqlGenerator';

function toPascalCase(input: string): string {
  return input
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('') || 'TableModel';
}

function toSnakeCase(input: string): string {
  return input
    .trim()
    .replace(/([a-z])([A-Z])/g, '$1_$2')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .toLowerCase()
    .replace(/^_+|_+$/g, '') || 'field';
}

function mapSqlAlchemyType(dt: ColumnDataType): string {
  switch (dt) {
    case 'INT':
      return 'Integer';
    case 'BIGINT':
      return 'BigInteger';
    case 'VARCHAR(255)':
      return 'String(255)';
    case 'VARCHAR(100)':
      return 'String(100)';
    case 'TEXT':
      return 'Text';
    case 'BOOLEAN':
      return 'Boolean';
    case 'DECIMAL(10,2)':
      return 'Numeric(10, 2)';
    case 'FLOAT':
      return 'Float';
    case 'DATE':
      return 'Date';
    case 'DATETIME':
    case 'TIMESTAMP':
      return 'DateTime';
    case 'JSON':
      return 'JSON';
  }
}

function mapTsType(dt: ColumnDataType): string {
  switch (dt) {
    case 'INT':
    case 'BIGINT':
    case 'DECIMAL(10,2)':
    case 'FLOAT':
      return 'number';
    case 'BOOLEAN':
      return 'boolean';
    case 'JSON':
      return 'Record<string, unknown>';
    default:
      return 'string';
  }
}

export function generatePythonSqlAlchemy(project: DatabaseProject): string {
  const sorted = topologicalSortTables(project.tables, project.relationships);
  const models: string[] = [
    `from sqlalchemy import BigInteger, Boolean, Column, Date, DateTime, Float, ForeignKey, Integer, JSON, Numeric, String, Text, create_engine`,
    `from sqlalchemy.orm import DeclarativeBase, relationship, Session`,
    ``,
    `class Base(DeclarativeBase):`,
    `    pass`,
    ``,
  ];

  for (const table of sorted) {
    const className = toPascalCase(table.name);
    const lines: string[] = [
      `class ${className}(Base):`,
      `    __tablename__ = "${table.name}"`,
      ``,
    ];

    for (const col of table.columns) {
      const saType = mapSqlAlchemyType(col.dataType);
      const args: string[] = [saType];
      const rel = project.relationships.find(
        (r) => r.sourceTableId === table.id && r.sourceColumnId === col.id && r.type !== 'many-to-many'
      );
      if (rel) {
        const tgtTable = project.tables.find((t) => t.id === rel.targetTableId);
        const tgtCol = tgtTable?.columns.find((c) => c.id === rel.targetColumnId);
        if (tgtTable && tgtCol) {
          args.push(`ForeignKey("${tgtTable.name}.${tgtCol.name}", ondelete="${rel.onDelete}")`);
        }
      }
      if (col.isPrimaryKey) args.push(`primary_key=True`);
      if (col.isAutoIncrement) args.push(`autoincrement=True`);
      if (col.isUnique && !col.isPrimaryKey) args.push(`unique=True`);
      if (col.isIndexed && !col.isPrimaryKey && !col.isUnique) args.push(`index=True`);
      args.push(`nullable=${col.isNotNull || col.isPrimaryKey ? 'False' : 'True'}`);

      lines.push(`    ${toSnakeCase(col.name)} = Column(${args.join(', ')})`);
    }

    const outgoing = project.relationships.filter(
      (r) => r.sourceTableId === table.id && r.type !== 'many-to-many'
    );
    for (const rel of outgoing) {
      const tgt = project.tables.find((t) => t.id === rel.targetTableId);
      if (tgt) {
        lines.push(`    ${toSnakeCase(tgt.name)} = relationship("${toPascalCase(tgt.name)}")`);
      }
    }

    models.push(lines.join('\n'), ``);
  }

  models.push(
    `engine = create_engine("sqlite:///${toSnakeCase(project.name)}.db", echo=False)`,
    `Base.metadata.create_all(engine)`
  );
  return models.join('\n');
}

export function generateHtmlPreview(project: DatabaseProject): string {
  const sections = project.tables
    .map((table) => {
      const headers = table.columns
        .map((c) => {
          const flags = [
            c.isPrimaryKey ? 'PK' : '',
            c.isForeignKey ? 'FK' : '',
            c.isUnique && !c.isPrimaryKey ? 'UQ' : '',
          ]
            .filter(Boolean)
            .join(' ');
          return `<th>${escapeHtml(c.name)} <span class="type">${escapeHtml(c.dataType)}${flags ? ` · ${flags}` : ''}</span></th>`;
        })
        .join('');

      const rows =
        table.rows.length > 0
          ? table.rows
              .map(
                (r) =>
                  `<tr>${table.columns
                    .map((c) => `<td>${escapeHtml(String(r.values[c.id] ?? 'NULL'))}</td>`)
                    .join('')}</tr>`
              )
              .join('')
          : `<tr><td colspan="${Math.max(1, table.columns.length)}" class="empty">No rows defined</td></tr>`;

      return `<section class="card">
  <h2>${escapeHtml(table.name)} <span class="meta">${table.columns.length} columns · ${table.rows.length} rows</span></h2>
  <div class="table-wrap">
    <table>
      <thead><tr>${headers}</tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </div>
</section>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(project.name)}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; background: #0b1120; color: #e2e8f0; margin: 0; padding: 24px; }
  h1 { font-size: 20px; margin: 0 0 18px; color: #38bdf8; }
  .card { background: #111827; border: 1px solid #1e293b; border-radius: 10px; padding: 16px; margin-bottom: 18px; }
  h2 { font-size: 16px; margin: 0 0 12px; display: flex; justify-content: space-between; align-items: center; }
  .meta { font-size: 12px; font-weight: 400; color: #94a3b8; }
  .table-wrap { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #1e293b; }
  th { color: #cbd5e1; font-weight: 600; background: #0f172a; }
  .type { display: block; font-size: 11px; color: #38bdf8; font-weight: 400; font-family: monospace; }
  .empty { color: #64748b; text-align: center; padding: 14px; }
</style>
</head>
<body>
  <h1>${escapeHtml(project.name)}</h1>
  ${sections}
</body>
</html>`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function generateJavaScriptModels(project: DatabaseProject): string {
  const blocks: string[] = [`// Generated TypeScript/JavaScript Schema & Seed Store for ${project.name}`, ``];

  for (const table of project.tables) {
    const typeName = toPascalCase(table.name);
    const fields = table.columns
      .map((c) => `  ${c.name}${c.isNotNull || c.isPrimaryKey ? '' : '?'}: ${mapTsType(c.dataType)};`)
      .join('\n');

    blocks.push(`export interface ${typeName} {\n${fields}\n}`, ``);

    const sampleRecords = table.rows.map((r) => {
      const obj: Record<string, unknown> = {};
      for (const col of table.columns) {
        obj[col.name] = r.values[col.id] ?? null;
      }
      return obj;
    });

    blocks.push(
      `export const ${toSnakeCase(table.name)}Data: ${typeName}[] = ${JSON.stringify(sampleRecords, null, 2)};`,
      ``
    );
  }

  return blocks.join('\n');
}

export function generatePandasScript(project: DatabaseProject): string {
  const lines: string[] = [
    `import pandas as pd`,
    ``,
    `# Generated Pandas DataFrames from ${project.name}`,
    ``,
  ];

  for (const table of project.tables) {
    const varName = `${toSnakeCase(table.name)}_df`;
    const records = table.rows.map((r) => {
      const obj: Record<string, unknown> = {};
      for (const col of table.columns) {
        obj[col.name] = r.values[col.id] ?? null;
      }
      return obj;
    });

    const colsList = table.columns.map((c) => `"${c.name}"`).join(', ');
    lines.push(
      `${varName} = pd.DataFrame(${JSON.stringify(records, null, 2)}, columns=[${colsList}])`,
      `print("${table.name} shape:", ${varName}.shape)`,
      ``
    );
  }

  for (const rel of project.relationships) {
    if (rel.type === 'many-to-many') continue;
    const src = project.tables.find((t) => t.id === rel.sourceTableId);
    const tgt = project.tables.find((t) => t.id === rel.targetTableId);
    const srcCol = src?.columns.find((c) => c.id === rel.sourceColumnId);
    const tgtCol = tgt?.columns.find((c) => c.id === rel.targetColumnId);
    if (!src || !tgt || !srcCol || !tgtCol) continue;

    lines.push(
      `merged_${toSnakeCase(src.name)}_${toSnakeCase(tgt.name)} = pd.merge(`,
      `    ${toSnakeCase(src.name)}_df,`,
      `    ${toSnakeCase(tgt.name)}_df,`,
      `    left_on="${srcCol.name}",`,
      `    right_on="${tgtCol.name}",`,
      `    how="inner"`,
      `)`,
      `print(merged_${toSnakeCase(src.name)}_${toSnakeCase(tgt.name)}.head())`,
      ``
    );
  }

  return lines.join('\n');
}

export function generateScikitLearnPython(project: DatabaseProject): string {
  const primaryTable: TableSchema | undefined =
    project.tables.find((t) => t.rows.length > 0) ?? project.tables[0];

  if (!primaryTable) {
    return `# Add at least one table to generate a Scikit-learn preprocessing pipeline in Python.`;
  }

  const numericCols = primaryTable.columns
    .filter((c) => !c.isPrimaryKey && ['INT', 'BIGINT', 'DECIMAL(10,2)', 'FLOAT', 'BOOLEAN'].includes(c.dataType))
    .map((c) => c.name);
  const categoricalCols = primaryTable.columns
    .filter((c) => !c.isPrimaryKey && ['VARCHAR(255)', 'VARCHAR(100)', 'TEXT'].includes(c.dataType))
    .map((c) => c.name);

  const targetCol =
    categoricalCols[categoricalCols.length - 1] ??
    numericCols[numericCols.length - 1] ??
    primaryTable.columns[0]?.name ??
    'target';

  const featNumeric = numericCols.filter((c) => c !== targetCol);
  const featCat = categoricalCols.filter((c) => c !== targetCol);

  const records = primaryTable.rows.map((r) => {
    const obj: Record<string, unknown> = {};
    for (const col of primaryTable.columns) {
      obj[col.name] = r.values[col.id] ?? null;
    }
    return obj;
  });

  const isClassification = categoricalCols.includes(targetCol);
  const estimatorImport = isClassification
    ? 'from sklearn.ensemble import RandomForestClassifier'
    : 'from sklearn.ensemble import RandomForestRegressor';
  const estimatorClass = isClassification ? 'RandomForestClassifier(random_state=42)' : 'RandomForestRegressor(random_state=42)';

  return [
    `# Python + Scikit-learn Compatible Dataset & Pipeline for table "${primaryTable.name}"`,
    `# Note: Scikit-learn is a Python ML library executed within Python.`,
    `import pandas as pd`,
    `from sklearn.compose import ColumnTransformer`,
    `from sklearn.impute import SimpleImputer`,
    `from sklearn.pipeline import Pipeline`,
    `from sklearn.preprocessing import OneHotEncoder, StandardScaler`,
    `from sklearn.model_selection import train_test_split`,
    estimatorImport,
    ``,
    `raw_records = ${JSON.stringify(records, null, 2)}`,
    `df = pd.DataFrame(raw_records)`,
    ``,
    `numeric_features = ${JSON.stringify(featNumeric)}`,
    `categorical_features = ${JSON.stringify(featCat)}`,
    `target_column = "${targetCol}"`,
    ``,
    `preprocessor = ColumnTransformer(`,
    `    transformers=[`,
    `        ("num", Pipeline([("imputer", SimpleImputer(strategy="median")), ("scaler", StandardScaler())]), numeric_features),`,
    `        ("cat", Pipeline([("imputer", SimpleImputer(strategy="most_frequent")), ("onehot", OneHotEncoder(handle_unknown="ignore"))]), categorical_features),`,
    `    ],`,
    `    remainder="drop",`,
    `)`,
    ``,
    `model_pipeline = Pipeline([`,
    `    ("preprocessor", preprocessor),`,
    `    ("estimator", ${estimatorClass}),`,
    `])`,
    ``,
    `if len(df) >= 2 and target_column in df.columns:`,
    `    X = df.drop(columns=[target_column])`,
    `    y = df[target_column]`,
    `    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.25, random_state=42)`,
    `    model_pipeline.fit(X_train, y_train)`,
    `    print("Pipeline fitted. Features:", numeric_features + categorical_features)`,
  ].join('\n');
}

export function generateJsonExport(project: DatabaseProject): string {
  const payload = {
    project: project.name,
    dialect: project.dialect,
    updatedAt: project.updatedAt,
    tables: project.tables.map((t) => ({
      name: t.name,
      columns: t.columns.map((c) => ({
        name: c.name,
        dataType: c.dataType,
        primaryKey: c.isPrimaryKey,
        foreignKey: c.isForeignKey,
        unique: c.isUnique,
        notNull: c.isNotNull,
        autoIncrement: c.isAutoIncrement,
        indexed: c.isIndexed,
        defaultValue: c.defaultValue ?? null,
      })),
      rows: t.rows.map((r) => {
        const mapped: Record<string, unknown> = {};
        for (const col of t.columns) {
          mapped[col.name] = r.values[col.id] ?? null;
        }
        return mapped;
      }),
    })),
    relationships: project.relationships.map((r) => {
      const srcT = project.tables.find((t) => t.id === r.sourceTableId);
      const tgtT = project.tables.find((t) => t.id === r.targetTableId);
      const srcC = srcT?.columns.find((c) => c.id === r.sourceColumnId);
      const tgtC = tgtT?.columns.find((c) => c.id === r.targetColumnId);
      return {
        from: `${srcT?.name ?? ''}.${srcC?.name ?? ''}`,
        to: `${tgtT?.name ?? ''}.${tgtC?.name ?? ''}`,
        type: r.type,
        onDelete: r.onDelete,
        onUpdate: r.onUpdate,
      };
    }),
  };
  return JSON.stringify(payload, null, 2);
}

function escapeCsvCell(val: unknown): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function generateCsvExport(project: DatabaseProject, tableId?: string): string {
  const targetTables = tableId
    ? project.tables.filter((t) => t.id === tableId)
    : project.tables;

  if (targetTables.length === 0) return '';

  return targetTables
    .map((table) => {
      const header = table.columns.map((c) => escapeCsvCell(c.name)).join(',');
      const body = table.rows
        .map((row) =>
          table.columns.map((col) => escapeCsvCell(row.values[col.id] ?? '')).join(',')
        )
        .join('\n');
      const prefix = targetTables.length > 1 ? `# Table: ${table.name}\n` : '';
      return `${prefix}${header}${body ? `\n${body}` : ''}`;
    })
    .join('\n\n');
}

export function generateExcelExport(project: DatabaseProject, tableId?: string): string {
  const targetTables = tableId
    ? project.tables.filter((t) => t.id === tableId)
    : project.tables;

  if (targetTables.length === 0) return '';

  return targetTables
    .map((table) => {
      const header = table.columns.map((c) => escapeCsvCell(c.name)).join(',');
      const dataRows = table.rows.map((row) =>
        table.columns.map((col) => escapeCsvCell(row.values[col.id] ?? '')).join(',')
      );

      // Append an Excel formula summary row if at least one numeric non-PK column exists
      const hasNumeric = table.columns.some(
        (c) => !c.isPrimaryKey && ['INT', 'BIGINT', 'DECIMAL(10,2)', 'FLOAT'].includes(c.dataType)
      );
      const lastDataExcelRow = Math.max(2, table.rows.length + 1);
      const formulaCells = table.columns.map((c, idx) => {
        const colLetter = String.fromCharCode(65 + Math.min(25, idx));
        if (idx === 0) return 'TOTAL / COUNT';
        if (!c.isPrimaryKey && ['INT', 'BIGINT', 'DECIMAL(10,2)', 'FLOAT'].includes(c.dataType)) {
          return `"=SUM(${colLetter}2:${colLetter}${lastDataExcelRow})"`;
        }
        return idx === 1 ? `"=COUNTA(${colLetter}2:${colLetter}${lastDataExcelRow})"` : '';
      });

      const sheetHeader = targetTables.length > 1 ? `# Excel Sheet: ${table.name}\n` : '';
      const lines = [
        `${sheetHeader}${header}`,
        ...dataRows,
        ...(hasNumeric && table.rows.length > 0 ? [formulaCells.join(',')] : []),
      ];
      return lines.join('\n');
    })
    .join('\n\n');
}

function buildScopedProjectForTable(project: DatabaseProject, tableId?: string): DatabaseProject {
  if (!tableId) return project;
  const target = project.tables.find((t) => t.id === tableId);
  if (!target) return project;

  return {
    ...project,
    name: `${project.name} · ${target.name}`,
    tables: [target],
    relationships: project.relationships.filter(
      (r) => r.sourceTableId === target.id && r.targetTableId === target.id
    ),
    indexes: (project.indexes ?? []).filter((idx) => idx.tableId === target.id),
  };
}

function generateSingleTablePythonSqlAlchemy(project: DatabaseProject, tableId: string): string {
  const target = project.tables.find((t) => t.id === tableId);
  if (!target) return generatePythonSqlAlchemy(project);
  const models: string[] = [
    `from sqlalchemy import BigInteger, Boolean, Column, Date, DateTime, Float, ForeignKey, Integer, JSON, Numeric, String, Text, create_engine`,
    `from sqlalchemy.orm import DeclarativeBase, relationship, Session`,
    ``,
    `class Base(DeclarativeBase):`,
    `    pass`,
    ``,
  ];

  const className = toPascalCase(target.name);
  const lines: string[] = [
    `class ${className}(Base):`,
    `    __tablename__ = "${target.name}"`,
    ``,
  ];

  for (const col of target.columns) {
    const saType = mapSqlAlchemyType(col.dataType);
    const args: string[] = [saType];
    const rel = project.relationships.find(
      (r) => r.sourceTableId === target.id && r.sourceColumnId === col.id && r.type !== 'many-to-many'
    );
    if (rel) {
      const tgtTable = project.tables.find((t) => t.id === rel.targetTableId);
      const tgtCol = tgtTable?.columns.find((c) => c.id === rel.targetColumnId);
      if (tgtTable && tgtCol) {
        args.push(`ForeignKey("${tgtTable.name}.${tgtCol.name}", ondelete="${rel.onDelete}")`);
      }
    }
    if (col.isPrimaryKey) args.push(`primary_key=True`);
    if (col.isAutoIncrement) args.push(`autoincrement=True`);
    if (col.isUnique && !col.isPrimaryKey) args.push(`unique=True`);
    if (col.isIndexed && !col.isPrimaryKey && !col.isUnique) args.push(`index=True`);
    args.push(`nullable=${col.isNotNull || col.isPrimaryKey ? 'False' : 'True'}`);
    lines.push(`    ${toSnakeCase(col.name)} = Column(${args.join(', ')})`);
  }

  models.push(
    lines.join('\n'),
    ``,
    `engine = create_engine("sqlite:///${toSnakeCase(target.name)}.db", echo=False)`,
    `Base.metadata.create_all(engine)`
  );
  return models.join('\n');
}

function mapPrismaType(dt: ColumnDataType): string {
  switch (dt) {
    case 'INT':
      return 'Int';
    case 'BIGINT':
      return 'BigInt';
    case 'DECIMAL(10,2)':
      return 'Decimal';
    case 'FLOAT':
      return 'Float';
    case 'BOOLEAN':
      return 'Boolean';
    case 'DATE':
    case 'DATETIME':
    case 'TIMESTAMP':
      return 'DateTime';
    case 'JSON':
      return 'Json';
    default:
      return 'String';
  }
}

function generatePrismaSchema(project: DatabaseProject): string {
  const provider =
    project.dialect === 'postgresql'
      ? 'postgresql'
      : project.dialect === 'mysql'
        ? 'mysql'
        : 'sqlite';
  const lines: string[] = [
    `datasource db {`,
    `  provider = "${provider}"`,
    `  url      = env("DATABASE_URL")`,
    `}`,
    ``,
    `generator client {`,
    `  provider = "prisma-client-js"`,
    `}`,
    ``,
  ];

  for (const tbl of project.tables) {
    lines.push(`model ${toPascalCase(tbl.name)} {`);
    for (const col of tbl.columns) {
      const attrs: string[] = [];
      if (col.isPrimaryKey) attrs.push('@id');
      if (col.isAutoIncrement) attrs.push('@default(autoincrement())');
      if (col.isUnique && !col.isPrimaryKey) attrs.push('@unique');
      const opt = col.isNotNull || col.isPrimaryKey ? '' : '?';
      lines.push(
        `  ${toSnakeCase(col.name)} ${mapPrismaType(col.dataType)}${opt}${attrs.length ? ` ${attrs.join(' ')}` : ''}`
      );
    }
    lines.push(`  @@map("${tbl.name}")`);
    lines.push(`}`);
    lines.push('');
  }
  return lines.join('\n');
}

function generateDjangoModels(project: DatabaseProject): string {
  const lines: string[] = [`from django.db import models`, ``];
  for (const tbl of project.tables) {
    lines.push(`class ${toPascalCase(tbl.name)}(models.Model):`);
    for (const col of tbl.columns) {
      const rel = project.relationships.find(
        (r) => r.sourceTableId === tbl.id && r.sourceColumnId === col.id && r.type !== 'many-to-many'
      );
      if (rel) {
        const tgtT = project.tables.find((t) => t.id === rel.targetTableId);
        if (tgtT) {
          const onDelete = rel.onDelete === 'CASCADE' ? 'models.CASCADE' : 'models.PROTECT';
          lines.push(
            `    ${toSnakeCase(col.name)} = models.ForeignKey("${toPascalCase(tgtT.name)}", on_delete=${onDelete})`
          );
          continue;
        }
      }
      let field = 'models.CharField(max_length=255)';
      if (col.isPrimaryKey && col.isAutoIncrement) field = 'models.BigAutoField(primary_key=True)';
      else if (col.dataType === 'INT' || col.dataType === 'BIGINT') field = 'models.IntegerField()';
      else if (col.dataType === 'TEXT') field = 'models.TextField()';
      else if (col.dataType === 'BOOLEAN') field = 'models.BooleanField(default=False)';
      else if (col.dataType === 'DECIMAL(10,2)') field = 'models.DecimalField(max_digits=10, decimal_places=2)';
      else if (col.dataType === 'FLOAT') field = 'models.FloatField()';
      else if (col.dataType === 'DATE') field = 'models.DateField()';
      else if (col.dataType === 'DATETIME' || col.dataType === 'TIMESTAMP') field = 'models.DateTimeField()';
      else if (col.dataType === 'JSON') field = 'models.JSONField(default=dict)';
      lines.push(`    ${toSnakeCase(col.name)} = ${field}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

function generateMongoDbCollections(project: DatabaseProject): string {
  const warnings: string[] = [];
  if (project.relationships.length > 0) {
    warnings.push(
      `// Conversion note: MongoDB stores document references (ObjectId) instead of enforced SQL FOREIGN KEY cascade constraints (${project.relationships.length} relationship(s) mapped as reference fields).`
    );
  }
  const collections = project.tables.map((tbl) => {
    const props: Record<string, { bsonType: string; description: string }> = {};
    const required: string[] = [];
    for (const col of tbl.columns) {
      let bsonType = 'string';
      if (col.dataType === 'INT' || col.dataType === 'BIGINT') bsonType = 'int';
      else if (col.dataType === 'DECIMAL(10,2)' || col.dataType === 'FLOAT') bsonType = 'double';
      else if (col.dataType === 'BOOLEAN') bsonType = 'bool';
      else if (col.dataType === 'DATE' || col.dataType === 'DATETIME' || col.dataType === 'TIMESTAMP') bsonType = 'date';
      else if (col.dataType === 'JSON') bsonType = 'object';
      props[col.name] = {
        bsonType,
        description: `${col.dataType}${col.isPrimaryKey ? ' [PK]' : ''}${col.isForeignKey ? ' [Ref]' : ''}`,
      };
      if (col.isNotNull || col.isPrimaryKey) required.push(col.name);
    }
    return `db.createCollection("${toSnakeCase(tbl.name)}", {\n  validator: {\n    $jsonSchema: {\n      bsonType: "object",\n      required: ${JSON.stringify(required)},\n      properties: ${JSON.stringify(props, null, 6)}\n    }\n  }\n});`;
  });
  return [...warnings, '', ...collections].join('\n');
}

function generateSqlServerDdl(project: DatabaseProject): string {
  const mapTsql = (dt: ColumnDataType): string => {
    switch (dt) {
      case 'INT':
        return 'INT';
      case 'BIGINT':
        return 'BIGINT';
      case 'VARCHAR(255)':
        return 'NVARCHAR(255)';
      case 'VARCHAR(100)':
        return 'NVARCHAR(100)';
      case 'TEXT':
        return 'NVARCHAR(MAX)';
      case 'BOOLEAN':
        return 'BIT';
      case 'DECIMAL(10,2)':
        return 'DECIMAL(10,2)';
      case 'FLOAT':
        return 'FLOAT';
      case 'DATE':
        return 'DATE';
      case 'DATETIME':
      case 'TIMESTAMP':
        return 'DATETIME2';
      case 'JSON':
        return 'NVARCHAR(MAX)';
    }
  };
  return project.tables
    .map((t) => {
      const cols = t.columns.map((c) => {
        const parts = [`  [${c.name}] ${mapTsql(c.dataType)}`];
        if (c.isAutoIncrement) parts.push('IDENTITY(1,1)');
        if (c.isPrimaryKey) parts.push('PRIMARY KEY');
        else if (c.isNotNull) parts.push('NOT NULL');
        if (c.isUnique && !c.isPrimaryKey) parts.push('UNIQUE');
        return parts.join(' ');
      });
      return `CREATE TABLE [${t.name}] (\n${cols.join(',\n')}\n);`;
    })
    .join('\n\n');
}

export function convertProjectToFormat(
  project: DatabaseProject,
  format: CodeFormat,
  selectedTableId?: string,
  scopeToSelectedTable = false
): { code: string; extension: string; mimeType: string; label: string } {
  const effectiveTableId = scopeToSelectedTable ? selectedTableId : undefined;
  const scopedProject = buildScopedProjectForTable(project, effectiveTableId);

  switch (format) {
    case 'sql':
      return {
        code: effectiveTableId
          ? generateSingleTableSql(project, effectiveTableId)
          : generateFullSql(project),
        extension: 'sql',
        mimeType: 'text/sql',
        label: `SQL (${project.dialect.toUpperCase()})`,
      };
    case 'mariadb':
      return {
        code: `-- MariaDB 11 Compatible Schema\n${generateFullSql({ ...scopedProject, dialect: 'mysql' })}`,
        extension: 'sql',
        mimeType: 'text/sql',
        label: 'MariaDB SQL',
      };
    case 'sqlserver':
      return {
        code: generateSqlServerDdl(scopedProject),
        extension: 'sql',
        mimeType: 'text/sql',
        label: 'SQL Server (T-SQL)',
      };
    case 'mongodb':
      return {
        code: generateMongoDbCollections(scopedProject),
        extension: 'js',
        mimeType: 'text/javascript',
        label: 'MongoDB Collections',
      };
    case 'prisma':
      return {
        code: generatePrismaSchema(scopedProject),
        extension: 'prisma',
        mimeType: 'text/plain',
        label: 'Prisma Schema',
      };
    case 'django':
      return {
        code: generateDjangoModels(scopedProject),
        extension: 'py',
        mimeType: 'text/x-python',
        label: 'Django ORM (models.py)',
      };
    case 'excel':
      return {
        code: generateExcelExport(project, effectiveTableId),
        extension: 'csv',
        mimeType: 'text/csv',
        label: 'Excel (Sheet & Formulas CSV)',
      };
    case 'python':
      return {
        code: effectiveTableId
          ? generateSingleTablePythonSqlAlchemy(project, effectiveTableId)
          : generatePythonSqlAlchemy(project),
        extension: 'py',
        mimeType: 'text/x-python',
        label: 'Python (SQLAlchemy ORM)',
      };
    case 'html':
      return {
        code: generateHtmlPreview(scopedProject),
        extension: 'html',
        mimeType: 'text/html',
        label: 'HTML5 Data View',
      };
    case 'javascript':
      return {
        code: generateJavaScriptModels(scopedProject),
        extension: 'ts',
        mimeType: 'text/typescript',
        label: 'JavaScript / TypeScript',
      };
    case 'pandas':
      return {
        code: generatePandasScript(scopedProject),
        extension: 'py',
        mimeType: 'text/x-python',
        label: 'Python (Pandas DataFrame)',
      };
    case 'sklearn':
      return {
        code: generateScikitLearnPython(scopedProject),
        extension: 'py',
        mimeType: 'text/x-python',
        label: 'Python (Scikit-learn Pipeline)',
      };
    case 'json':
      return {
        code: generateJsonExport(scopedProject),
        extension: 'json',
        mimeType: 'application/json',
        label: 'JSON Schema & Data',
      };
    case 'csv':
      return {
        code: generateCsvExport(project, selectedTableId),
        extension: 'csv',
        mimeType: 'text/csv',
        label: 'CSV Table Export',
      };
  }
}
