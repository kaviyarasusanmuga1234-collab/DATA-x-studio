import {
  analyzeCsvFile,
  analyzeHtmlFile,
  analyzeJsonArrayOrSchema,
  analyzeSqlFile,
  inferColumnDataType,
} from './fileAnalyzer';
import { applyOptimalTableSizes, arrangeTablesStepByStep } from './layoutUtils';
import { TABLE_COLOR_PRESETS } from './schemaPresets';
import { detectRelationships } from './schemaValidator';
import {
  CellValue,
  ColumnSchema,
  FolderFileMapping,
  FolderImportStats,
  RelationshipSchema,
  TableRow,
  TableSchema,
} from '../types/schema';

export interface FolderFileInput {
  path: string;
  name: string;
  content?: string;
  imageDataUrl?: string;
  size?: number;
}

export interface FolderAnalysisResult {
  tables: TableSchema[];
  relationships: RelationshipSchema[];
  tailoredQueries: string;
  stats: FolderImportStats;
  summary: string;
}

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp']);
const CODE_EXTENSIONS = new Set(['tsx', 'jsx', 'ts', 'js', 'mjs', 'py', 'vue', 'svelte', 'php']);
const IGNORED_SEGMENTS = new Set(['node_modules', '.git', 'dist', 'build', '.next', '__pycache__']);

function isIgnoredPath(path: string): boolean {
  const parts = path.split('/').filter(Boolean);
  return parts.some((seg) => IGNORED_SEGMENTS.has(seg.toLowerCase()));
}

function getExt(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : '';
}

function makeUniqueTableName(raw: string, usedNames: Set<string>): string {
  const clean = raw.replace(/[^a-zA-Z0-9_]+/g, '_').replace(/^_+|_+$/g, '') || 'Table';
  let candidate = clean;
  let suffix = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    candidate = `${clean}_${suffix++}`;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

function buildSemanticPageTable(
  fileName: string,
  content: string,
  presetIndex: number,
  uid: string
): { table: TableSchema; queries: string } {
  const stem = fileName.replace(/\.[^.]+$/, '');
  const lower = `${stem} ${content.slice(0, 1500)}`.toLowerCase();
  const preset = TABLE_COLOR_PRESETS[presetIndex % TABLE_COLOR_PRESETS.length];

  const makeCol = (
    suffix: string,
    name: string,
    dataType: ColumnSchema['dataType'],
    opts: Partial<ColumnSchema> = {}
  ): ColumnSchema => ({
    id: `col_fld_${uid}_${suffix}`,
    name,
    dataType,
    isPrimaryKey: Boolean(opts.isPrimaryKey),
    isForeignKey: Boolean(opts.isForeignKey),
    isUnique: Boolean(opts.isUnique),
    isNotNull: Boolean(opts.isNotNull),
    isAutoIncrement: Boolean(opts.isAutoIncrement),
    isIndexed: Boolean(opts.isIndexed),
    isImage: Boolean(opts.isImage),
  });

  if (lower.includes('login') || lower.includes('signin') || lower.includes('auth')) {
    const cols = [
      makeCol('1', 'id', 'INT', { isPrimaryKey: true, isUnique: true, isNotNull: true, isAutoIncrement: true, isIndexed: true }),
      makeCol('2', 'user_id', 'INT', { isIndexed: true }),
      makeCol('3', 'email', 'VARCHAR(255)', { isUnique: true, isNotNull: true, isIndexed: true }),
      makeCol('4', 'password_hash', 'VARCHAR(255)', { isNotNull: true }),
      makeCol('5', 'last_login', 'DATETIME'),
    ];
    return {
      table: {
        id: `tbl_fld_${uid}`,
        name: 'Login_Sessions',
        position: { x: 80, y: 120 },
        width: 400,
        bgColor: preset.bgColor,
        borderColor: preset.borderColor,
        accentColor: preset.accentColor,
        textAlign: 'left',
        showRowsOnCanvas: true,
        columns: cols,
        rows: [
          {
            id: `row_fld_${uid}_1`,
            values: {
              [cols[0].id]: 1,
              [cols[1].id]: 1,
              [cols[2].id]: 'customer@shop.com',
              [cols[3].id]: 'hashed_pass_01',
              [cols[4].id]: '2026-12-09 10:00:00',
            },
          },
        ],
      },
      queries: `-- Login authentication query\nSELECT "id", "user_id", "email" FROM "Login_Sessions" WHERE "email" = 'customer@shop.com';`,
    };
  }

  if (lower.includes('product') || lower.includes('bag') || lower.includes('catalog') || lower.includes('item')) {
    const cols = [
      makeCol('1', 'product_id', 'INT', { isPrimaryKey: true, isUnique: true, isNotNull: true, isAutoIncrement: true, isIndexed: true }),
      makeCol('2', 'product_name', 'VARCHAR(255)', { isNotNull: true, isIndexed: true }),
      makeCol('3', 'rate', 'DECIMAL(10,2)', { isNotNull: true }),
      makeCol('4', 'details_description', 'TEXT'),
      makeCol('5', 'gst', 'VARCHAR(100)'),
      makeCol('6', 'image', 'VARCHAR(255)', { isImage: true }),
      makeCol('7', 'folder_location', 'VARCHAR(255)'),
    ];
    return {
      table: {
        id: `tbl_fld_${uid}`,
        name: 'Products',
        position: { x: 80, y: 120 },
        width: 480,
        bgColor: preset.bgColor,
        borderColor: preset.borderColor,
        accentColor: preset.accentColor,
        textAlign: 'left',
        showRowsOnCanvas: true,
        columns: cols,
        rows: [
          {
            id: `row_fld_${uid}_1`,
            values: {
              [cols[0].id]: 1,
              [cols[1].id]: 'Classic Travel Bag',
              [cols[2].id]: 1499,
              [cols[3].id]: 'Water-resistant laptop backpack',
              [cols[4].id]: '18%',
              [cols[5].id]: 'assets/bags/classic_bag.png',
              [cols[6].id]: 'assets/bags/classic_bag.png',
            },
          },
        ],
      },
      queries: `-- Products & GST lookup\nSELECT "product_id", "product_name", "rate", "gst" FROM "Products";`,
    };
  }

  if (lower.includes('order') || lower.includes('cart') || lower.includes('checkout') || lower.includes('payment')) {
    const cols = [
      makeCol('1', 'order_id', 'INT', { isPrimaryKey: true, isUnique: true, isNotNull: true, isAutoIncrement: true, isIndexed: true }),
      makeCol('2', 'user_id', 'INT', { isNotNull: true, isIndexed: true }),
      makeCol('3', 'product_id', 'INT', { isNotNull: true, isIndexed: true }),
      makeCol('4', 'quantity', 'INT', { isNotNull: true }),
      makeCol('5', 'total_amount', 'DECIMAL(10,2)', { isNotNull: true }),
    ];
    return {
      table: {
        id: `tbl_fld_${uid}`,
        name: 'Orders',
        position: { x: 80, y: 120 },
        width: 400,
        bgColor: preset.bgColor,
        borderColor: preset.borderColor,
        accentColor: preset.accentColor,
        textAlign: 'left',
        showRowsOnCanvas: true,
        columns: cols,
        rows: [
          {
            id: `row_fld_${uid}_1`,
            values: {
              [cols[0].id]: 101,
              [cols[1].id]: 1,
              [cols[2].id]: 1,
              [cols[3].id]: 2,
              [cols[4].id]: 2998,
            },
          },
        ],
      },
      queries: `-- Orders lookup\nSELECT * FROM "Orders" ORDER BY "order_id" DESC;`,
    };
  }

  if (lower.includes('user') || lower.includes('customer') || lower.includes('profile') || lower.includes('account')) {
    const cols = [
      makeCol('1', 'user_id', 'INT', { isPrimaryKey: true, isUnique: true, isNotNull: true, isAutoIncrement: true, isIndexed: true }),
      makeCol('2', 'full_name', 'VARCHAR(255)', { isNotNull: true }),
      makeCol('3', 'email', 'VARCHAR(255)', { isUnique: true, isNotNull: true, isIndexed: true }),
      makeCol('4', 'phone', 'VARCHAR(100)', { isUnique: true, isIndexed: true }),
    ];
    return {
      table: {
        id: `tbl_fld_${uid}`,
        name: 'Users',
        position: { x: 80, y: 120 },
        width: 390,
        bgColor: preset.bgColor,
        borderColor: preset.borderColor,
        accentColor: preset.accentColor,
        textAlign: 'left',
        showRowsOnCanvas: true,
        columns: cols,
        rows: [
          {
            id: `row_fld_${uid}_1`,
            values: {
              [cols[0].id]: 1,
              [cols[1].id]: 'Aarav Sharma',
              [cols[2].id]: 'customer@shop.com',
              [cols[3].id]: '9876543210',
            },
          },
        ],
      },
      queries: `-- Users lookup\nSELECT "user_id", "full_name", "email" FROM "Users";`,
    };
  }

  // Extract input/name hints from TSX/JSX/JS code if present
  const fieldNames = new Set<string>();
  const nameMatches = [...content.matchAll(/(?:name|id)\s*[:=]\s*["']([a-zA-Z0-9_]+)["']/g)];
  for (const m of nameMatches) {
    const n = m[1].trim();
    if (n.length > 1 && n.length < 32 && !['root', 'app', 'main', 'button', 'submit'].includes(n.toLowerCase())) {
      fieldNames.add(n);
    }
    if (fieldNames.size >= 5) break;
  }

  const baseName = stem.replace(/[^a-zA-Z0-9_]+/g, '_') || 'PageTable';
  const idCol = makeCol('1', 'id', 'INT', { isPrimaryKey: true, isUnique: true, isNotNull: true, isAutoIncrement: true, isIndexed: true });
  const extraCols =
    fieldNames.size > 0
      ? [...fieldNames].map((fn, i) =>
          makeCol(String(i + 2), fn, inferColumnDataType(fn, []), { isIndexed: fn.endsWith('_id') || fn === 'email' })
        )
      : [makeCol('2', 'title', 'VARCHAR(255)'), makeCol('3', 'details', 'TEXT')];

  const allCols = [idCol, ...extraCols];
  const sampleValues: Record<string, CellValue> = { [idCol.id]: 1 };
  extraCols.forEach((c) => {
    sampleValues[c.id] = c.dataType === 'INT' ? 1 : `${baseName}_item`;
  });

  return {
    table: {
      id: `tbl_fld_${uid}`,
      name: baseName,
      position: { x: 80, y: 120 },
      width: Math.max(340, allCols.length * 120),
      bgColor: preset.bgColor,
      borderColor: preset.borderColor,
      accentColor: preset.accentColor,
      textAlign: 'left',
      showRowsOnCanvas: true,
      columns: allCols,
      rows: [{ id: `row_fld_${uid}_1`, values: sampleValues }],
    },
    queries: `SELECT * FROM "${baseName}" LIMIT 50;`,
  };
}

function getCanonicalDomainKey(tableName: string, fileName: string, content: string): string {
  const combined = `${tableName} ${fileName.replace(/\.[^.]+$/, '')} ${content.slice(0, 600)}`.toLowerCase();
  const tblLow = tableName.toLowerCase();
  const stemLow = fileName.replace(/\.[^.]+$/, '').toLowerCase();

  if (/(login|signin|sign_in|auth|session|signup|register)/i.test(tblLow) || /(login|signin|sign_in|auth|session|signup|register)/i.test(stemLow)) {
    return 'domain:auth_login';
  }
  if (/(order|cart|checkout)/i.test(tblLow) || /(order|cart|checkout)/i.test(stemLow)) {
    return 'domain:orders';
  }
  if (/(payment|invoice|billing|transaction)/i.test(tblLow) || /(payment|invoice|billing|transaction)/i.test(stemLow)) {
    return 'domain:payments';
  }
  if (/(product|bag|catalog|inventory|merch)/i.test(tblLow) || /(product|bag|catalog|inventory|merch)/i.test(stemLow)) {
    return 'domain:products';
  }
  if (/(user|customer|profile|account|member)/i.test(tblLow) || /(user|customer|profile|account|member)/i.test(stemLow)) {
    return 'domain:users';
  }
  if (/categor/i.test(tblLow) || /categor/i.test(stemLow)) {
    return 'domain:categories';
  }
  if (/(review|rating|feedback)/i.test(tblLow) || /(review|rating|feedback)/i.test(stemLow)) {
    return 'domain:reviews';
  }
  if (combined.includes('<form') && combined.includes('password') && combined.includes('email')) {
    return 'domain:auth_login';
  }
  const normalized = tblLow
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/(_table|_page|_form|_data|_\d+)$/g, '')
    .replace(/^_+|_+$/g, '');
  return `table:${normalized || 'table'}`;
}

function mergeTableIntoTarget(existing: TableSchema, incoming: TableSchema): void {
  const colIdMap = new Map<string, string>();

  for (const inCol of incoming.columns) {
    const cleanIn = inCol.name.trim().toLowerCase();
    const matched = existing.columns.find((ec) => ec.name.trim().toLowerCase() === cleanIn);
    if (matched) {
      colIdMap.set(inCol.id, matched.id);
      if (inCol.isPrimaryKey && !existing.columns.some((c) => c.isPrimaryKey)) {
        matched.isPrimaryKey = true;
      }
      if (inCol.isUnique) matched.isUnique = true;
      if (inCol.isNotNull) matched.isNotNull = true;
      if (inCol.isIndexed) matched.isIndexed = true;
      if (inCol.isImage) matched.isImage = true;
    } else {
      const clonedCol: ColumnSchema = {
        ...inCol,
        isPrimaryKey: existing.columns.some((c) => c.isPrimaryKey) ? false : inCol.isPrimaryKey,
      };
      existing.columns.push(clonedCol);
      colIdMap.set(inCol.id, clonedCol.id);
    }
  }

  for (const inRow of incoming.rows) {
    const mappedValues: Record<string, CellValue> = {};
    for (const [k, v] of Object.entries(inRow.values)) {
      const targetColId = colIdMap.get(k);
      if (targetColId) mappedValues[targetColId] = v;
    }

    // Deduplicate rows by non-PK stringified fingerprint
    const nonPkCols = existing.columns.filter((c) => !c.isPrimaryKey);
    const incomingSig = nonPkCols
      .map((c) => String(mappedValues[c.id] ?? '').trim().toLowerCase())
      .join('|');
    const duplicate =
      incomingSig.replace(/\|/g, '') !== '' &&
      existing.rows.some((r) => {
        const sig = nonPkCols
          .map((c) => String(r.values[c.id] ?? '').trim().toLowerCase())
          .join('|');
        return sig === incomingSig;
      });

    if (!duplicate && Object.keys(mappedValues).length > 0) {
      const pkCol = existing.columns.find((c) => c.isPrimaryKey);
      if (pkCol && pkCol.isAutoIncrement) {
        const maxNum = existing.rows
          .map((r) => Number(r.values[pkCol.id]))
          .filter((n) => Number.isFinite(n));
        mappedValues[pkCol.id] = maxNum.length > 0 ? Math.max(...maxNum) + 1 : 1;
      }
      existing.rows.push({
        id: `${inRow.id}_m${existing.rows.length + 1}`,
        values: mappedValues,
      });
    }
  }
}

export function mergeImportedTablesWithProject(
  existingTables: TableSchema[],
  importedTables: TableSchema[]
): TableSchema[] {
  const next = existingTables.map((t) => ({
    ...t,
    columns: t.columns.map((c) => ({ ...c })),
    rows: t.rows.map((r) => ({ ...r, values: { ...r.values } })),
  }));
  const byDomain = new Map<string, TableSchema>();
  for (const t of next) {
    byDomain.set(getCanonicalDomainKey(t.name, t.name, ''), t);
  }
  for (const imp of importedTables) {
    const key = getCanonicalDomainKey(imp.name, imp.name, '');
    const target = byDomain.get(key);
    if (target) {
      mergeTableIntoTarget(target, imp);
    } else {
      next.push(imp);
      byDomain.set(key, imp);
    }
  }
  return next;
}

export function analyzeProjectFolder(
  rawFiles: FolderFileInput[],
  existingTableCount = 0
): FolderAnalysisResult {
  const files = rawFiles.filter((f) => !isIgnoredPath(f.path || f.name));
  const folderSet = new Set<string>();
  const subProjectSet = new Set<string>();
  let rootFolderName = 'ProjectFolder';

  for (const f of files) {
    const cleanPath = (f.path || f.name).replace(/\\/g, '/');
    const parts = cleanPath.split('/').filter(Boolean);
    if (parts.length > 1) {
      rootFolderName = parts[0];
      for (let i = 1; i < parts.length; i++) {
        const folderPath = parts.slice(0, i).join('/');
        folderSet.add(folderPath);
      }
      if (parts.length >= 2) {
        subProjectSet.add(parts[1]);
      }
    }
  }

  const tables: TableSchema[] = [];
  const usedNames = new Set<string>();
  const domainTableMap = new Map<string, TableSchema>();
  const fileMappings: FolderFileMapping[] = [];
  const queryBlocks: string[] = [];
  const imageFiles: FolderFileInput[] = [];
  let analyzedFileCount = 0;

  const registerOrConsolidateTable = (
    tbl: TableSchema,
    cleanPath: string,
    folderPath: string,
    fileName: string,
    content: string,
    kind: FolderFileMapping['kind']
  ) => {
    const domainKey = getCanonicalDomainKey(tbl.name, fileName, content);
    const existingDomainTable = domainTableMap.get(domainKey);
    if (existingDomainTable) {
      mergeTableIntoTarget(existingDomainTable, tbl);
      fileMappings.push({
        filePath: cleanPath,
        folderPath,
        tableName: existingDomainTable.name,
        kind,
      });
      return;
    }
    tbl.name = makeUniqueTableName(tbl.name, usedNames);
    tables.push(tbl);
    domainTableMap.set(domainKey, tbl);
    fileMappings.push({
      filePath: cleanPath,
      folderPath,
      tableName: tbl.name,
      kind,
    });
  };

  files.forEach((file, idx) => {
    const cleanPath = (file.path || file.name).replace(/\\/g, '/');
    const folderPath = cleanPath.includes('/')
      ? cleanPath.slice(0, cleanPath.lastIndexOf('/'))
      : rootFolderName;
    const ext = getExt(file.name);
    const content = file.content ?? '';

    if (IMAGE_EXTENSIONS.has(ext)) {
      imageFiles.push(file);
      return;
    }

    if (ext === 'csv' && content.trim()) {
      const res = analyzeCsvFile(content, file.name, existingTableCount + tables.length);
      for (const tbl of res.tables) {
        registerOrConsolidateTable(tbl, cleanPath, folderPath, file.name, content, 'csv');
      }
      if (res.tailoredQueries) queryBlocks.push(res.tailoredQueries);
      analyzedFileCount++;
      return;
    }

    if (ext === 'sql' && content.trim()) {
      const res = analyzeSqlFile(content);
      for (const tbl of res.tables) {
        registerOrConsolidateTable(tbl, cleanPath, folderPath, file.name, content, 'sql');
      }
      if (res.tailoredQueries) queryBlocks.push(res.tailoredQueries);
      analyzedFileCount++;
      return;
    }

    if (ext === 'json' && content.trim()) {
      // Skip config files like package.json or tsconfig.json unless no other files
      if (['package.json', 'package-lock.json', 'tsconfig.json'].includes(file.name.toLowerCase())) {
        return;
      }
      try {
        const res = analyzeJsonArrayOrSchema(content, file.name);
        const list = 'fullProject' in res ? res.fullProject.tables : res.tables;
        for (const tbl of list) {
          registerOrConsolidateTable(tbl, cleanPath, folderPath, file.name, content, 'json');
        }
        if ('tailoredQueries' in res && res.tailoredQueries) {
          queryBlocks.push(res.tailoredQueries);
        }
        analyzedFileCount++;
      } catch {
        // skip invalid JSON
      }
      return;
    }

    if (ext === 'html' || ext === 'htm') {
      const res = analyzeHtmlFile(content, file.name, existingTableCount + tables.length);
      for (const tbl of res.tables) {
        registerOrConsolidateTable(
          tbl,
          cleanPath,
          folderPath,
          file.name,
          content,
          content.includes('<table') ? 'html-table' : 'html-form'
        );
      }
      if (res.tailoredQueries) queryBlocks.push(res.tailoredQueries);
      analyzedFileCount++;
      return;
    }

    if (CODE_EXTENSIONS.has(ext)) {
      const uid = `${Date.now()}_${idx}`;
      const built = buildSemanticPageTable(
        file.name,
        content,
        existingTableCount + tables.length,
        uid
      );
      registerOrConsolidateTable(built.table, cleanPath, folderPath, file.name, content, 'code-page');
      queryBlocks.push(built.queries);
      analyzedFileCount++;
    }
  });

  // If image assets exist in the imported folder, create an Images catalog table preserving folder locations
  if (imageFiles.length > 0) {
    const uid = `${Date.now()}_img`;
    const preset = TABLE_COLOR_PRESETS[(existingTableCount + tables.length) % TABLE_COLOR_PRESETS.length];
    const colId = `col_img_id_${uid}`;
    const colName = `col_img_name_${uid}`;
    const colImg = `col_img_file_${uid}`;
    const colLoc = `col_img_loc_${uid}`;
    const imageAssets: Record<string, string> = {};

    const rows: TableRow[] = imageFiles.slice(0, 25).map((img, rIdx) => {
      const relPath = (img.path || img.name)
        .replace(/\\/g, '/')
        .replace(/^\.\//, '')
        .replace(/^\/+/, '');
      if (img.imageDataUrl) {
        imageAssets[relPath] = img.imageDataUrl;
      }
      fileMappings.push({
        filePath: relPath,
        folderPath: relPath.includes('/') ? relPath.slice(0, relPath.lastIndexOf('/')) : rootFolderName,
        tableName: 'Images',
        kind: 'image',
      });
      return {
        id: `row_img_${uid}_${rIdx}`,
        values: {
          [colId]: rIdx + 1,
          [colName]: img.name.replace(/\.[^.]+$/, ''),
          [colImg]: relPath,
          [colLoc]: relPath,
        },
      };
    });

    const hasProductsTable = tables.some((t) =>
      /product|bag|catalog|item/i.test(t.name) && t.columns.some((c) => c.isPrimaryKey)
    );
    const colProdId = hasProductsTable ? `col_img_prod_${uid}` : null;
    if (colProdId) {
      rows.forEach((r) => {
        r.values[colProdId] = 1;
      });
    }

    const imagesTableName = makeUniqueTableName('Images', usedNames);
    const imageColumns: ColumnSchema[] = [
      {
        id: colId,
        name: 'image_id',
        dataType: 'INT',
        isPrimaryKey: true,
        isForeignKey: false,
        isUnique: true,
        isNotNull: true,
        isAutoIncrement: true,
        isIndexed: true,
      },
      ...(colProdId
        ? [
            {
              id: colProdId,
              name: 'product_id',
              dataType: 'INT' as const,
              isPrimaryKey: false,
              isForeignKey: false,
              isUnique: false,
              isNotNull: false,
              isAutoIncrement: false,
              isIndexed: true,
            },
          ]
        : []),
      {
        id: colName,
        name: 'image_name',
        dataType: 'VARCHAR(255)',
        isPrimaryKey: false,
        isForeignKey: false,
        isUnique: false,
        isNotNull: true,
        isAutoIncrement: false,
        isIndexed: false,
      },
      {
        id: colImg,
        name: 'image',
        dataType: 'VARCHAR(255)',
        isPrimaryKey: false,
        isForeignKey: false,
        isUnique: false,
        isNotNull: false,
        isAutoIncrement: false,
        isIndexed: false,
        isImage: true,
      },
      {
        id: colLoc,
        name: 'folder_location',
        dataType: 'VARCHAR(255)',
        isPrimaryKey: false,
        isForeignKey: false,
        isUnique: false,
        isNotNull: false,
        isAutoIncrement: false,
        isIndexed: false,
      },
    ];

    tables.push({
      id: `tbl_img_${uid}`,
      name: imagesTableName,
      position: { x: 80, y: 120 },
      width: 560,
      bgColor: preset.bgColor,
      borderColor: preset.borderColor,
      accentColor: preset.accentColor,
      textAlign: 'left',
      showRowsOnCanvas: true,
      imageAssets,
      columns: imageColumns,
      rows,
    });
    queryBlocks.push(`SELECT "image_id", "image_name", "folder_location" FROM "${imagesTableName}";`);
    analyzedFileCount += imageFiles.length;
  }

  // Ensure every folder-imported table defines a Primary Key & unique contact identifiers
  for (const tbl of tables) {
    if (tbl.columns.length > 0 && !tbl.columns.some((c) => c.isPrimaryKey)) {
      const pkCandidate =
        tbl.columns.find((c) => /(^id$|_id$)/i.test(c.name)) ?? tbl.columns[0];
      pkCandidate.isPrimaryKey = true;
      pkCandidate.isNotNull = true;
      pkCandidate.isUnique = true;
      pkCandidate.isIndexed = true;
    }
    for (const c of tbl.columns) {
      if (/^(email|phone|mobile|sku|username)$/i.test(c.name.trim())) {
        c.isUnique = true;
        c.isIndexed = true;
      }
    }
  }

  // Ensure a Users table exists if Login_Users / Login_Sessions / Orders reference user_id
  const hasUserIdRef = tables.some((t) =>
    t.columns.some((c) => !c.isPrimaryKey && c.name.toLowerCase() === 'user_id')
  );
  const hasUsersTable = tables.some((t) =>
    ['users', 'user', 'customers'].includes(t.name.toLowerCase())
  );
  if (hasUserIdRef && !hasUsersTable) {
    const uid = `${Date.now()}_users_auto`;
    const built = buildSemanticPageTable('users.tsx', 'users account', existingTableCount + tables.length, uid);
    built.table.name = makeUniqueTableName('Users', usedNames);
    tables.unshift(built.table);
    queryBlocks.unshift(built.queries);
  }

  // Auto-detect and wire cross-table relationships across folder tables
  const suggestions = detectRelationships(tables, []);
  const relationships: RelationshipSchema[] = [];

  for (const det of suggestions) {
    const alreadyExists = relationships.some(
      (r) => r.sourceTableId === det.sourceTableId && r.sourceColumnId === det.sourceColumnId
    );
    if (alreadyExists) continue;

    const srcTbl = tables.find((t) => t.id === det.sourceTableId);
    const srcCol = srcTbl?.columns.find((c) => c.id === det.sourceColumnId);
    if (srcCol) {
      srcCol.isForeignKey = true;
      srcCol.isIndexed = true;
      srcCol.references = { tableId: det.targetTableId, columnId: det.targetColumnId };
    }

    relationships.push({
      id: `rel_fld_${Date.now()}_${relationships.length}`,
      sourceTableId: det.sourceTableId,
      sourceColumnId: det.sourceColumnId,
      targetTableId: det.targetTableId,
      targetColumnId: det.targetColumnId,
      type: det.suggestedType,
      onDelete: 'RESTRICT',
      onUpdate: 'CASCADE',
    });
  }

  // Auto-size every table to fit all columns cleanly and arrange step-by-step with zero overlap
  const sizedTables = applyOptimalTableSizes(tables);
  const arrangedTables = arrangeTablesStepByStep(sizedTables, relationships, 64);

  const stats: FolderImportStats = {
    rootFolderName,
    totalFiles: files.length,
    totalFolders: Math.max(1, folderSet.size),
    subProjects: [...subProjectSet],
    analyzedFileCount,
    imageFilesCount: imageFiles.length,
    generatedTablesCount: arrangedTables.length,
    detectedConnectionsCount: relationships.length,
    fileMappings,
  };

  return {
    tables: arrangedTables,
    relationships,
    tailoredQueries: queryBlocks.join('\n\n'),
    stats,
    summary: `Analyzed folder "${rootFolderName}": ${stats.totalFiles} files across ${stats.totalFolders} folder(s) → ${stats.generatedTablesCount} tables & ${stats.detectedConnectionsCount} auto-linked relationship(s).`,
  };
}
