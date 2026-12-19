import { TABLE_COLOR_PRESETS } from './schemaPresets';
import { calculateOptimalTableWidth } from './layoutUtils';
import {
  CellValue,
  ColumnDataType,
  ColumnSchema,
  DatabaseProject,
  RelationshipSchema,
  TableRow,
  TableSchema,
} from '../types/schema';

export interface FileAnalysisResult {
  tables: TableSchema[];
  relationships: RelationshipSchema[];
  tailoredQueries: string;
  summary: string;
}

export function inferColumnDataType(
  colName: string,
  values: CellValue[]
): ColumnDataType {
  const lower = colName.toLowerCase();
  if (lower.endsWith('_id') || lower === 'id' || lower.includes('phone') || lower.includes('age') || lower.includes('count')) {
    const allInt = values.every((v) => v === null || v === '' || /^-?\d+$/.test(String(v).trim()));
    if (allInt) return 'INT';
  }
  const nonEmpty = values.filter((v) => v !== null && v !== undefined && String(v).trim() !== '');
  if (nonEmpty.length > 0) {
    if (nonEmpty.every((v) => typeof v === 'boolean' || /^(true|false)$/i.test(String(v).trim()))) {
      return 'BOOLEAN';
    }
    if (nonEmpty.every((v) => /^-?\d+$/.test(String(v).trim()))) {
      return 'INT';
    }
    if (nonEmpty.every((v) => /^-?\d+\.\d+$/.test(String(v).trim()))) {
      return 'DECIMAL(10,2)';
    }
    if (nonEmpty.every((v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v).trim()))) {
      return 'DATE';
    }
  }
  if (lower.includes('date') || lower.includes('created')) return 'DATETIME';
  if (lower.includes('price') || lower.includes('gpa') || lower.includes('amount')) return 'DECIMAL(10,2)';
  return 'VARCHAR(255)';
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cell.trim());
        cell = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && next === '\n') i++;
        row.push(cell.trim());
        if (row.some((c) => c !== '')) rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c !== '')) rows.push(row);
  }
  return rows;
}

export function analyzeCsvFile(csvText: string, fileName: string, offsetIdx = 0): FileAnalysisResult {
  const parsed = parseCsvRows(csvText);
  const baseName = fileName.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_]+/g, '_') || 'ImportedTable';
  if (parsed.length === 0) {
    return {
      tables: [],
      relationships: [],
      tailoredQueries: '',
      summary: 'CSV file was empty.',
    };
  }

  const headers = parsed[0].map((h, i) => h || `Column_${i + 1}`);
  const dataRows = parsed.slice(1);
  const preset = TABLE_COLOR_PRESETS[offsetIdx % TABLE_COLOR_PRESETS.length];
  const tableId = `tbl_imp_${Date.now()}_${offsetIdx}`;

  const columns: ColumnSchema[] = headers.map((header, idx) => {
    const sampleVals = dataRows.map((r) => r[idx] ?? '');
    const low = header.trim().toLowerCase();
    const shouldBeUnique =
      idx === 0 || /^(email|phone|mobile|contact|sku|username)$/i.test(low);
    return {
      id: `col_imp_${Date.now()}_${idx}`,
      name: header,
      dataType: inferColumnDataType(header, sampleVals),
      isPrimaryKey: idx === 0,
      isForeignKey: false,
      isUnique: shouldBeUnique,
      isNotNull: idx === 0,
      isAutoIncrement: false,
      isIndexed: shouldBeUnique,
    };
  });

  const rows: TableRow[] = dataRows.map((r, rIdx) => {
    const values: Record<string, CellValue> = {};
    columns.forEach((col, cIdx) => {
      const raw = r[cIdx] ?? '';
      if (col.dataType === 'INT' || col.dataType === 'DECIMAL(10,2)') {
        values[col.id] = raw !== '' && !Number.isNaN(Number(raw)) ? Number(raw) : raw;
      } else {
        values[col.id] = raw;
      }
    });
    return { id: `row_imp_${Date.now()}_${rIdx}`, values };
  });

  const baseTable: TableSchema = {
    id: tableId,
    name: baseName,
    position: { x: 80 + (offsetIdx % 3) * 440, y: 120 },
    width: 360,
    bgColor: preset.bgColor,
    borderColor: preset.borderColor,
    accentColor: preset.accentColor,
    textAlign: 'left',
    showRowsOnCanvas: true,
    columns,
    rows,
  };
  const table: TableSchema = {
    ...baseTable,
    width: calculateOptimalTableWidth(baseTable),
  };

  const tailoredQueries = [
    `-- Queries for imported CSV table "${baseName}"`,
    `SELECT * FROM "${baseName}" LIMIT 50;`,
    `SELECT COUNT(*) AS total_rows FROM "${baseName}";`,
  ].join('\n');

  return {
    tables: [table],
    relationships: [],
    tailoredQueries,
    summary: `Imported "${baseName}" (${columns.length} columns, ${rows.length} rows) from CSV.`,
  };
}

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function getAttr(tag: string, attr: string): string | null {
  const re = new RegExp(`${attr}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = tag.match(re);
  return m ? (m[1] ?? m[2] ?? m[3] ?? null) : null;
}

export function analyzeHtmlFile(htmlText: string, fileName: string, offsetIdx = 0): FileAnalysisResult {
  const tables: TableSchema[] = [];
  const queryBlocks: string[] = [];
  const baseName = fileName.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_]+/g, '_') || 'PageData';

  // 1. Parse any HTML <table> elements into editable visual tables
  const tableMatches = [...htmlText.matchAll(/<table[^>]*>([\s\S]*?)<\/table>/gi)];
  tableMatches.forEach((tm, tIdx) => {
    const inner = tm[1];
    const trMatches = [...inner.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
    if (trMatches.length === 0) return;

    const firstCells = [...trMatches[0][1].matchAll(/<(th|td)[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) =>
      stripTags(m[2])
    );
    const hasTh = /<th\b/i.test(trMatches[0][1]);
    const headers = hasTh
      ? firstCells.map((h, i) => h || `Column_${i + 1}`)
      : firstCells.map((_, i) => `Column_${i + 1}`);
    const bodyTrs = hasTh ? trMatches.slice(1) : trMatches;

    const bodyRows = bodyTrs.map((tr) =>
      [...tr[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((m) => stripTags(m[1]))
    );

    const preset = TABLE_COLOR_PRESETS[(offsetIdx + tIdx) % TABLE_COLOR_PRESETS.length];
    const tableName = tableMatches.length > 1 ? `${baseName}_Table_${tIdx + 1}` : `${baseName}_Table`;
    const columns: ColumnSchema[] = headers.map((h, cIdx) => ({
      id: `col_html_${Date.now()}_${tIdx}_${cIdx}`,
      name: h,
      dataType: inferColumnDataType(
        h,
        bodyRows.map((r) => r[cIdx] ?? '')
      ),
      isPrimaryKey: cIdx === 0,
      isForeignKey: false,
      isUnique: cIdx === 0,
      isNotNull: cIdx === 0,
      isAutoIncrement: false,
      isIndexed: cIdx === 0,
    }));

    const rows: TableRow[] = bodyRows.map((r, rIdx) => {
      const values: Record<string, CellValue> = {};
      columns.forEach((c, cIdx) => {
        values[c.id] = r[cIdx] ?? '';
      });
      return { id: `row_html_${Date.now()}_${tIdx}_${rIdx}`, values };
    });

    const tbl: TableSchema = {
      id: `tbl_html_${Date.now()}_${tIdx}`,
      name: tableName,
      position: { x: 80 + ((offsetIdx + tIdx) % 3) * 440, y: 120 },
      width: 360,
      bgColor: preset.bgColor,
      borderColor: preset.borderColor,
      accentColor: preset.accentColor,
      textAlign: 'left',
      showRowsOnCanvas: true,
      columns,
      rows,
    };
    tbl.width = calculateOptimalTableWidth(tbl);
    tables.push(tbl);

    queryBlocks.push(`-- HTML Table "${tableName}" Query\nSELECT * FROM "${tableName}" LIMIT 50;`);
  });

  // 2. Parse HTML <form> / <input> / <select> / <textarea> (e.g., Login Page, Signup, Contact)
  const formFields: { name: string; inputType: string }[] = [];
  const inputTags = [
    ...htmlText.matchAll(/<(input|select|textarea)\b[^>]*>/gi),
  ];
  const seenNames = new Set<string>();

  for (const m of inputTags) {
    const tag = m[0];
    const inputType = (getAttr(tag, 'type') || 'text').toLowerCase();
    if (['submit', 'button', 'reset', 'hidden'].includes(inputType)) continue;
    const rawName =
      getAttr(tag, 'name') ||
      getAttr(tag, 'id') ||
      getAttr(tag, 'placeholder') ||
      (inputType === 'email' ? 'email' : inputType === 'password' ? 'password' : '');
    const cleanName = rawName.trim().replace(/[^a-zA-Z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
    if (!cleanName || seenNames.has(cleanName.toLowerCase())) continue;
    seenNames.add(cleanName.toLowerCase());
    formFields.push({ name: cleanName, inputType });
  }

  if (formFields.length > 0) {
    const lowerFields = formFields.map((f) => f.name.toLowerCase());
    const hasPassword =
      lowerFields.some((n) => n.includes('pass')) ||
      formFields.some((f) => f.inputType === 'password');
    const hasEmailOrUser = lowerFields.some(
      (n) => n.includes('email') || n.includes('user') || n.includes('login')
    );
    const isLogin = hasPassword && hasEmailOrUser;
    const isSignup = isLogin && lowerFields.some((n) => n.includes('name') || n.includes('phone') || n.includes('confirm'));

    const formTableName = isSignup
      ? 'Users_Registration'
      : isLogin
        ? 'Login_Users'
        : `${baseName}_Form`;

    const preset = TABLE_COLOR_PRESETS[(offsetIdx + tables.length) % TABLE_COLOR_PRESETS.length];
    const idCol: ColumnSchema = {
      id: `col_form_id_${Date.now()}`,
      name: 'id',
      dataType: 'INT',
      isPrimaryKey: true,
      isForeignKey: false,
      isUnique: true,
      isNotNull: true,
      isAutoIncrement: true,
      isIndexed: true,
    };

    const fieldCols: ColumnSchema[] = formFields.map((f, i) => {
      const low = f.name.toLowerCase();
      const isUniq =
        f.inputType === 'email' ||
        /email|username|phone|mobile|sku/.test(low);
      return {
        id: `col_form_${Date.now()}_${i}`,
        name: f.name,
        dataType:
          f.inputType === 'number'
            ? 'INT'
            : f.inputType === 'date'
              ? 'DATE'
              : f.inputType === 'checkbox'
                ? 'BOOLEAN'
                : 'VARCHAR(255)',
        isPrimaryKey: false,
        isForeignKey: false,
        isUnique: isUniq,
        isNotNull: true,
        isAutoIncrement: false,
        isIndexed: isUniq,
      };
    });

    const allCols = [idCol, ...fieldCols];
    const sampleValues: Record<string, CellValue> = { [idCol.id]: 1 };
    for (const fc of fieldCols) {
      const ln = fc.name.toLowerCase();
      if (ln.includes('email')) sampleValues[fc.id] = 'user@example.com';
      else if (ln.includes('pass')) sampleValues[fc.id] = 'hashed_secret_123';
      else if (ln.includes('user')) sampleValues[fc.id] = 'alex_dev';
      else if (ln.includes('phone')) sampleValues[fc.id] = '9876543210';
      else if (ln.includes('name')) sampleValues[fc.id] = 'Alex Rivera';
      else sampleValues[fc.id] = fc.dataType === 'INT' ? 1 : 'sample_value';
    }

    const formTbl: TableSchema = {
      id: `tbl_form_${Date.now()}`,
      name: formTableName,
      position: { x: 80 + ((offsetIdx + tables.length) % 3) * 440, y: 120 },
      width: 380,
      bgColor: preset.bgColor,
      borderColor: preset.borderColor,
      accentColor: preset.accentColor,
      textAlign: 'left',
      showRowsOnCanvas: true,
      columns: allCols,
      rows: [{ id: `row_form_${Date.now()}`, values: sampleValues }],
    };
    formTbl.width = calculateOptimalTableWidth(formTbl);
    tables.push(formTbl);

    if (isLogin) {
      const userCol = fieldCols.find(
        (c) => c.name.toLowerCase().includes('email') || c.name.toLowerCase().includes('user')
      ) ?? fieldCols[0];
      const passCol = fieldCols.find((c) => c.name.toLowerCase().includes('pass')) ?? fieldCols[1];
      const colList = fieldCols.map((c) => `"${c.name}"`).join(', ');
      const valList = fieldCols.map((c) => `'${String(sampleValues[c.id])}'`).join(', ');

      queryBlocks.push(
        `-- Authentication Query for Imported Login Page (${formTableName})`,
        `SELECT "id", "${userCol.name}"\nFROM "${formTableName}"\nWHERE "${userCol.name}" = '${sampleValues[userCol.id]}'\n  AND "${passCol?.name ?? 'password'}" = '${sampleValues[passCol?.id ?? ''] ?? 'hashed_secret_123'}';`,
        `\n-- Register / Insert User from Form`,
        `INSERT INTO "${formTableName}" (${colList})\nVALUES (${valList});`,
        `\n-- Update User Credentials`,
        `UPDATE "${formTableName}"\nSET "${passCol?.name ?? 'password'}" = 'new_hashed_secret'\nWHERE "${userCol.name}" = '${sampleValues[userCol.id]}';`
      );
    } else {
      const colList = fieldCols.map((c) => `"${c.name}"`).join(', ');
      const valList = fieldCols.map((c) => `'${String(sampleValues[c.id])}'`).join(', ');
      queryBlocks.push(
        `-- Form Submission Queries for "${formTableName}"`,
        `INSERT INTO "${formTableName}" (${colList}) VALUES (${valList});`,
        `SELECT * FROM "${formTableName}" ORDER BY "id" DESC LIMIT 50;`
      );
    }
  }

  // Fallback if HTML had neither <table> nor <form>/<input>
  if (tables.length === 0) {
    const preset = TABLE_COLOR_PRESETS[offsetIdx % TABLE_COLOR_PRESETS.length];
    const c1 = `col_html_id_${Date.now()}`;
    const c2 = `col_html_title_${Date.now()}`;
    tables.push({
      id: `tbl_html_page_${Date.now()}`,
      name: baseName,
      position: { x: 80, y: 120 },
      width: 360,
      bgColor: preset.bgColor,
      borderColor: preset.borderColor,
      accentColor: preset.accentColor,
      textAlign: 'left',
      showRowsOnCanvas: true,
      columns: [
        {
          id: c1,
          name: 'id',
          dataType: 'INT',
          isPrimaryKey: true,
          isForeignKey: false,
          isUnique: true,
          isNotNull: true,
          isAutoIncrement: true,
          isIndexed: true,
        },
        {
          id: c2,
          name: 'content',
          dataType: 'TEXT',
          isPrimaryKey: false,
          isForeignKey: false,
          isUnique: false,
          isNotNull: false,
          isAutoIncrement: false,
          isIndexed: false,
        },
      ],
      rows: [{ id: `row_html_fb_${Date.now()}`, values: { [c1]: 1, [c2]: baseName } }],
    });
    queryBlocks.push(`SELECT * FROM "${baseName}" LIMIT 50;`);
  }

  return {
    tables,
    relationships: [],
    tailoredQueries: queryBlocks.join('\n'),
    summary: `Analyzed HTML "${fileName}" and created ${tables.length} editable table(s) with tailored SQL queries.`,
  };
}

export function analyzeSqlFile(sqlText: string): FileAnalysisResult {
  const tables: TableSchema[] = [];
  const createMatches = [
    ...sqlText.matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["`]?([a-zA-Z0-9_]+)["`]?\s*\(([\s\S]*?)\);/gi),
  ];

  createMatches.forEach((m, idx) => {
    const tableName = m[1];
    const body = m[2];
    const lines = body
      .split(/,(?![^(]*\))/)
      .map((l) => l.trim())
      .filter(Boolean);

    const cols: ColumnSchema[] = [];
    for (const line of lines) {
      if (/^(PRIMARY\s+KEY|FOREIGN\s+KEY|UNIQUE|CHECK|CONSTRAINT)/i.test(line)) continue;
      const parts = line.split(/\s+/);
      if (parts.length < 1) continue;
      const colName = parts[0].replace(/["`]/g, '');
      const upper = line.toUpperCase();
      let dataType: ColumnDataType = 'VARCHAR(255)';
      if (upper.includes('INT')) dataType = 'INT';
      else if (upper.includes('DECIMAL') || upper.includes('REAL') || upper.includes('FLOAT'))
        dataType = 'DECIMAL(10,2)';
      else if (upper.includes('BOOL')) dataType = 'BOOLEAN';
      else if (upper.includes('TEXT')) dataType = 'TEXT';
      else if (upper.includes('DATE')) dataType = 'DATE';

      cols.push({
        id: `col_sql_${Date.now()}_${idx}_${cols.length}`,
        name: colName,
        dataType,
        isPrimaryKey: upper.includes('PRIMARY KEY'),
        isForeignKey: false,
        isUnique: upper.includes('UNIQUE') || upper.includes('PRIMARY KEY'),
        isNotNull: upper.includes('NOT NULL') || upper.includes('PRIMARY KEY'),
        isAutoIncrement: upper.includes('AUTOINCREMENT') || upper.includes('AUTO_INCREMENT'),
        isIndexed: upper.includes('PRIMARY KEY'),
      });
    }

    const preset = TABLE_COLOR_PRESETS[idx % TABLE_COLOR_PRESETS.length];
    const sqlTbl: TableSchema = {
      id: `tbl_sql_${Date.now()}_${idx}`,
      name: tableName,
      position: { x: 80 + (idx % 3) * 440, y: 120 + Math.floor(idx / 3) * 300 },
      width: 360,
      bgColor: preset.bgColor,
      borderColor: preset.borderColor,
      accentColor: preset.accentColor,
      textAlign: 'left',
      showRowsOnCanvas: true,
      columns: cols,
      rows: [],
    };
    sqlTbl.width = calculateOptimalTableWidth(sqlTbl);
    tables.push(sqlTbl);
  });

  // Parse INSERT INTO statements into editable rows
  const insertMatches = [
    ...sqlText.matchAll(
      /INSERT\s+INTO\s+["`]?([a-zA-Z0-9_]+)["`]?\s*\(([^)]+)\)\s*VALUES\s*\(([^;]+)\);/gi
    ),
  ];
  for (const ins of insertMatches) {
    const tName = ins[1];
    const table = tables.find((t) => t.name.toLowerCase() === tName.toLowerCase());
    if (!table) continue;
    const colNames = ins[2].split(',').map((s) => s.trim().replace(/["`]/g, ''));
    const rawVals = ins[3].split(',').map((s) => s.trim().replace(/^'|'$/g, ''));
    const values: Record<string, CellValue> = {};
    colNames.forEach((cn, i) => {
      const col = table.columns.find((c) => c.name.toLowerCase() === cn.toLowerCase());
      if (!col) return;
      const val = rawVals[i] ?? '';
      values[col.id] =
        (col.dataType === 'INT' || col.dataType === 'DECIMAL(10,2)') &&
        val !== '' &&
        !Number.isNaN(Number(val))
          ? Number(val)
          : val;
    });
    table.rows.push({ id: `row_sql_${Date.now()}_${table.rows.length}`, values });
  }

  return {
    tables,
    relationships: [],
    tailoredQueries: sqlText.trim(),
    summary: `Imported ${tables.length} table(s) from SQL script.`,
  };
}

export function analyzeJsonArrayOrSchema(
  jsonText: string,
  fileName: string
): FileAnalysisResult | { fullProject: DatabaseProject } {
  const parsed = JSON.parse(jsonText);
  if (parsed && Array.isArray(parsed.tables)) {
    // Delegate to existing schema format if structured JARVIS JSON
    const tables: TableSchema[] = parsed.tables.map((t: Record<string, unknown>, idx: number) => {
      const preset = TABLE_COLOR_PRESETS[idx % TABLE_COLOR_PRESETS.length];
      const colsRaw = Array.isArray(t.columns) ? t.columns : [];
      const columns: ColumnSchema[] = colsRaw.map((c: Record<string, unknown>, cIdx: number) => ({
        id: `col_j_${Date.now()}_${idx}_${cIdx}`,
        name: String(c.name ?? `Column_${cIdx + 1}`),
        dataType: (String(c.dataType || 'VARCHAR(255)') as ColumnDataType),
        isPrimaryKey: Boolean(c.primaryKey ?? c.isPrimaryKey),
        isForeignKey: Boolean(c.foreignKey ?? c.isForeignKey),
        isUnique: Boolean(c.unique ?? c.isUnique),
        isNotNull: Boolean(c.notNull ?? c.isNotNull),
        isAutoIncrement: Boolean(c.autoIncrement ?? c.isAutoIncrement),
        isIndexed: Boolean(c.indexed ?? c.isIndexed),
      }));
      const colMap = new Map(columns.map((c) => [c.name, c.id]));
      const rowsRaw = Array.isArray(t.rows) ? t.rows : [];
      const rows: TableRow[] = rowsRaw.map((r: Record<string, unknown>, rIdx: number) => {
        const values: Record<string, CellValue> = {};
        for (const [k, v] of Object.entries(r)) {
          const cid = colMap.get(k);
          if (cid) values[cid] = (v as CellValue) ?? null;
        }
        return { id: `row_j_${Date.now()}_${idx}_${rIdx}`, values };
      });
      const tbl: TableSchema = {
        id: `tbl_j_${Date.now()}_${idx}`,
        name: String(t.name ?? `Table_${idx + 1}`),
        position: { x: 80 + (idx % 3) * 440, y: 120 + Math.floor(idx / 3) * 300 },
        width: 360,
        bgColor: preset.bgColor,
        borderColor: preset.borderColor,
        accentColor: preset.accentColor,
        textAlign: 'left',
        showRowsOnCanvas: true,
        columns,
        rows,
      };
      tbl.width = calculateOptimalTableWidth(tbl);
      return tbl;
    });

    return {
      fullProject: {
        id: `proj_imp_${Date.now()}`,
        name: String(parsed.project ?? parsed.name ?? fileName.replace(/\.json$/i, '')),
        dialect: parsed.dialect || 'sqlite',
        tables,
        relationships: [],
        updatedAt: new Date().toISOString(),
      },
    };
  }

  // Arbitrary JSON array of records -> turn into a single editable table
  const arr = Array.isArray(parsed) ? parsed : [parsed];
  const keys = Array.from(
    new Set(arr.flatMap((item) => (item && typeof item === 'object' ? Object.keys(item) : [])))
  );
  const baseName = fileName.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_]+/g, '_') || 'JsonData';
  const preset = TABLE_COLOR_PRESETS[0];
  const columns: ColumnSchema[] = keys.map((k, idx) => ({
    id: `col_ja_${Date.now()}_${idx}`,
    name: k,
    dataType: inferColumnDataType(
      k,
      arr.map((row) => (row as Record<string, CellValue>)?.[k] ?? null)
    ),
    isPrimaryKey: idx === 0,
    isForeignKey: false,
    isUnique: idx === 0,
    isNotNull: idx === 0,
    isAutoIncrement: false,
    isIndexed: idx === 0,
  }));

  const rows: TableRow[] = arr.map((item, rIdx) => {
    const values: Record<string, CellValue> = {};
    columns.forEach((c) => {
      values[c.id] = ((item as Record<string, unknown>)?.[c.name] as CellValue) ?? '';
    });
    return { id: `row_ja_${Date.now()}_${rIdx}`, values };
  });

  const jsonTbl: TableSchema = {
    id: `tbl_ja_${Date.now()}`,
    name: baseName,
    position: { x: 80, y: 120 },
    width: 360,
    bgColor: preset.bgColor,
    borderColor: preset.borderColor,
    accentColor: preset.accentColor,
    textAlign: 'left',
    showRowsOnCanvas: true,
    columns,
    rows,
  };
  jsonTbl.width = calculateOptimalTableWidth(jsonTbl);

  return {
    tables: [jsonTbl],
    relationships: [],
    tailoredQueries: `SELECT * FROM "${baseName}" LIMIT 50;`,
    summary: `Imported JSON data as table "${baseName}" (${rows.length} rows).`,
  };
}
