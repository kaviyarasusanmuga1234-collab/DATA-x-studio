import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultUniversityProject } from './schemaPresets';
import {
  areTypesCompatible,
  computeSchemaHealth,
  detectRelationships,
  validateNewRelationship,
  validateSchema,
} from './schemaValidator';
import {
  generateCreateTablesSql,
  generateExecutableSqliteSetup,
  generateFullSql,
  generateSelectJoinSql,
  getSqlDownloadFilename,
} from './sqlGenerator';
import { convertProjectToFormat } from './codeConverter';
import {
  arrangeTablesStepByStep,
  clampAdjustableUiPreferences,
  filterFkConnectedTablesAndRelationships,
  getDefaultUiPreferences,
  getPropertiesDensityMode,
  getRelationshipColorPalette,
  getSidebarDensityMode,
  getTabStripLayoutMode,
} from './layoutUtils';
import { getPdfExportFilename } from './pdfExporter';
import {
  LIVE_PAGE_PRESETS,
  autoLinkPageToTable,
  buildLiveRowFromSubmission,
  createLiveOrderSubmission,
  linkEntireProjectToDatabase,
  parseHtmlFormFields,
} from './liveLink';
import { analyzeProjectFolder } from './folderAnalyzer';
import { syncSchemaFromLiveCode } from './liveCodeSync';
import { buildDefaultMysqlObjects, tryExecuteMysqlAdminCommand } from './mysqlServer';
import {
  buildVoiceSystemInstruction,
  executeQuickVoicePhrase,
  executeVoiceToolAction,
  VOICE_QUICK_COMMANDS,
  VOICE_TOOL_SPECS,
} from './voiceActions';

test('default university project validates with zero errors', () => {
  const project = createDefaultUniversityProject();
  const issues = validateSchema(project.tables, project.relationships);
  const errors = issues.filter((i) => i.severity === 'error');
  assert.equal(errors.length, 0);
});

test('validateNewRelationship rejects incompatible types and non-key targets', () => {
  const project = createDefaultUniversityProject();
  // student_name (VARCHAR) -> department_id (INT PK) should fail
  const badType = validateNewRelationship(
    project.tables,
    project.relationships,
    'tbl_students',
    'col_stu_name',
    'tbl_departments',
    'col_dept_id'
  );
  assert.equal(badType.valid, false);
  assert.match(badType.reason ?? '', /Incompatible data types/);

  // Linking to non-PK non-unique column (Students.gpa) should fail
  const nonKey = validateNewRelationship(
    project.tables,
    project.relationships,
    'tbl_departments',
    'col_dept_id',
    'tbl_students',
    'col_stu_gpa'
  );
  assert.equal(nonKey.valid, false);
  assert.match(nonKey.reason ?? '', /Primary Key or Unique/);
});

test('areTypesCompatible groups integers, strings, floats, and dates properly', () => {
  assert.equal(areTypesCompatible('INT', 'BIGINT'), true);
  assert.equal(areTypesCompatible('VARCHAR(100)', 'TEXT'), true);
  assert.equal(areTypesCompatible('INT', 'VARCHAR(100)'), false);
  assert.equal(areTypesCompatible('BOOLEAN', 'DATE'), false);
});

test('detectRelationships suggests unlinked FK matching target PK', () => {
  const project = createDefaultUniversityProject();
  // Remove existing relationship so auto-detect finds it
  const suggestions = detectRelationships(project.tables, []);
  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0].sourceTableName, 'Students');
  assert.equal(suggestions[0].targetTableName, 'Departments');
  assert.equal(suggestions[0].suggestedType, 'one-to-many');
});

test('SQL generator orders parent table before child table and generates JOINs', () => {
  const project = createDefaultUniversityProject();
  const ddl = generateCreateTablesSql(project);
  const deptPos = ddl.indexOf('CREATE TABLE IF NOT EXISTS "Departments"');
  const stuPos = ddl.indexOf('CREATE TABLE IF NOT EXISTS "Students"');
  assert.ok(deptPos >= 0 && stuPos > deptPos, 'Departments must precede Students');

  const joins = generateSelectJoinSql(project);
  assert.match(joins, /INNER JOIN "Departments"/);

  const fullSql = generateFullSql(project);
  assert.match(fullSql, /INSERT INTO "Departments"/);
  assert.match(fullSql, /INSERT INTO "Students"/);

  const execSql = generateExecutableSqliteSetup(project);
  assert.match(execSql, /PRAGMA foreign_keys = ON;/);
});

test('convertProjectToFormat produces valid output for all 8 target formats', () => {
  const project = createDefaultUniversityProject();
  const formats = ['sql', 'python', 'html', 'javascript', 'pandas', 'sklearn', 'json', 'csv'] as const;

  for (const fmt of formats) {
    const out = convertProjectToFormat(project, fmt);
    assert.ok(out.code.length > 20, `Expected non-empty output for ${fmt}`);
  }

  const py = convertProjectToFormat(project, 'python').code;
  assert.match(py, /class Departments\(Base\)/);
  assert.match(py, /ForeignKey\("Departments\.department_id"/);

  const pandas = convertProjectToFormat(project, 'pandas').code;
  assert.match(pandas, /pd\.DataFrame/);
  assert.match(pandas, /pd\.merge/);

  const sklearn = convertProjectToFormat(project, 'sklearn').code;
  assert.match(sklearn, /ColumnTransformer/);
  assert.match(sklearn, /RandomForest/);

  const jsonOut = JSON.parse(convertProjectToFormat(project, 'json').code);
  assert.equal(jsonOut.tables.length, 2);
  assert.equal(jsonOut.relationships.length, 1);
});

import {
  analyzeCsvFile,
  analyzeHtmlFile,
  analyzeSqlFile,
  inferColumnDataType,
} from './fileAnalyzer';

test('analyzeHtmlFile detects login form fields and generates auth SQL queries', () => {
  const loginHtml = `
    <html>
      <body>
        <form action="/login" method="POST">
          <input type="email" name="email" placeholder="Email" />
          <input type="password" name="password" placeholder="Password" />
          <button type="submit">Sign In</button>
        </form>
      </body>
    </html>
  `;
  const result = analyzeHtmlFile(loginHtml, 'login.html');
  assert.equal(result.tables.length, 1);
  assert.equal(result.tables[0].name, 'Login_Users');
  assert.ok(result.tables[0].columns.some((c) => c.name === 'email'));
  assert.ok(result.tables[0].columns.some((c) => c.name === 'password'));
  assert.match(result.tailoredQueries, /SELECT "id", "email"/);
  assert.match(result.tailoredQueries, /INSERT INTO "Login_Users"/);
});

test('analyzeCsvFile parses headers and rows into an editable table', () => {
  const csv = `name,class,phone_number\nAarav,10-A,9876543210\nDiya,10-B,9123456789`;
  const result = analyzeCsvFile(csv, 'students_list.csv');
  assert.equal(result.tables.length, 1);
  assert.equal(result.tables[0].name, 'students_list');
  assert.equal(result.tables[0].columns.length, 3);
  assert.equal(result.tables[0].rows.length, 2);
  assert.equal(inferColumnDataType('phone_number', ['9876543210']), 'INT');
});

test('analyzeSqlFile parses CREATE TABLE and INSERT INTO into visual tables', () => {
  const sql = `CREATE TABLE Accounts (id INT PRIMARY KEY, username VARCHAR(100)); INSERT INTO Accounts (id, username) VALUES (1, 'kaviyarasu');`;
  const result = analyzeSqlFile(sql);
  assert.equal(result.tables.length, 1);
  assert.equal(result.tables[0].name, 'Accounts');
  assert.equal(result.tables[0].rows.length, 1);
});

import {
  autoArrangeTablesWithGap,
  getTableBounds,
  resolveTableOverlaps,
  tablesOverlapWithGap,
} from './layoutUtils';

test('resolveTableOverlaps separates vertically and horizontally stacked tables with a clean gap', () => {
  const project = createDefaultUniversityProject();
  const stacked = [
    { ...project.tables[0], position: { x: 100, y: 120 }, width: 320, height: 180 },
    // Stacked directly overlapping/touching below table 0
    { ...project.tables[1], position: { x: 110, y: 200 }, width: 320, height: 180 },
  ];

  const separated = resolveTableOverlaps(stacked, stacked[0].id, 56);
  const b0 = getTableBounds(separated[0]);
  const b1 = getTableBounds(separated[1]);
  assert.equal(tablesOverlapWithGap(b0, b1, 56), false);
  // Anchor stayed at x=100, y=120 while second table moved clear with >=56px gap
  assert.equal(b0.x, 100);
  assert.equal(b0.y, 120);
  assert.ok(b1.y >= b0.y + b0.height + 56 || b1.x >= b0.x + b0.width + 56);
});

test('autoArrangeTablesWithGap lays out all tables with guaranteed minimum gap', () => {
  const project = createDefaultUniversityProject();
  const crowded = [
    { ...project.tables[0], position: { x: 50, y: 50 } },
    { ...project.tables[1], position: { x: 60, y: 60 } },
  ];
  const arranged = autoArrangeTablesWithGap(crowded, 64);
  const b0 = getTableBounds(arranged[0]);
  const b1 = getTableBounds(arranged[1]);
  assert.equal(tablesOverlapWithGap(b0, b1, 64), false);
});

import { DEFAULT_VALIDATION_RULES } from './schemaValidator';
import { TableIndexSchema, ValidationRuleConfig } from '../types/schema';

test('validation rules builder catches dangling FKs and unindexed columns, and clears when indexed', () => {
  const project = createDefaultUniversityProject();
  // Remove FK relationship so Students.department_id becomes a dangling FK, and strip index flag
  const stuTable = project.tables.find((t) => t.id === 'tbl_students')!;
  const deptCol = stuTable.columns.find((c) => c.id === 'col_stu_dept_id')!;
  deptCol.isIndexed = false;

  const customRules: ValidationRuleConfig[] = [
    ...DEFAULT_VALIDATION_RULES,
    {
      id: 'rule_custom_gpa',
      name: 'Index GPA lookup column',
      description: 'Ensure gpa is indexed',
      kind: 'unindexed_pattern',
      pattern: '^gpa$',
      severity: 'warning',
      enabled: true,
    },
  ];

  const issuesBefore = validateSchema(project.tables, [], [], customRules);
  assert.ok(issuesBefore.some((i) => i.id.startsWith('unlinked_fk_') && i.severity === 'error'));
  assert.ok(issuesBefore.some((i) => i.id.startsWith('unindexed_fk_')));
  assert.ok(issuesBefore.some((i) => i.id.includes('rule_custom_gpa')));

  // Cover both columns using a composite index in TableIndexSchema
  const compositeIndex: TableIndexSchema = {
    id: 'idx_comp_1',
    tableId: stuTable.id,
    name: 'idx_students_dept_gpa',
    columnIds: ['col_stu_dept_id', 'col_stu_gpa'],
    isUnique: false,
  };

  const issuesAfter = validateSchema(
    project.tables,
    project.relationships,
    [compositeIndex],
    customRules
  );
  assert.equal(issuesAfter.some((i) => i.id.startsWith('unindexed_fk_')), false);
  assert.equal(issuesAfter.some((i) => i.id.includes('rule_custom_gpa')), false);
  assert.equal(issuesAfter.some((i) => i.id.startsWith('unlinked_fk_')), false);
});

test('SQL generator emits composite and unique CREATE INDEX statements', () => {
  const project = createDefaultUniversityProject();
  project.indexes = [
    {
      id: 'idx_uq_stu',
      tableId: 'tbl_students',
      name: 'uq_students_name_dept',
      columnIds: ['col_stu_name', 'col_stu_dept_id'],
      isUnique: true,
    },
  ];
  const ddl = generateCreateTablesSql(project, true);
  assert.match(
    ddl,
    /CREATE UNIQUE INDEX IF NOT EXISTS "uq_students_name_dept" ON "Students" \("student_name", "department_id"\);/
  );
});

test('analyzeProjectFolder scans nested subfolders, creates per-file tables, image catalog, and relationships', () => {
  const result = analyzeProjectFolder([
    {
      path: 'ecommerce_app/pages/login.html',
      name: 'login.html',
      content: '<form><input type="email" name="email"/><input type="password" name="password"/></form>',
    },
    {
      path: 'ecommerce_app/pages/products.tsx',
      name: 'products.tsx',
      content: 'export function ProductsPage() { return <div>Bag Store</div>; }',
    },
    {
      path: 'ecommerce_app/pages/orders.tsx',
      name: 'orders.tsx',
      content: 'export function OrdersPage() { return <div>Checkout</div>; }',
    },
    {
      path: 'ecommerce_app/data/categories.csv',
      name: 'categories.csv',
      content: 'category_id,category_name\n1,Travel Bags\n2,Laptop Backpacks',
    },
    {
      path: 'ecommerce_app/assets/bags/leather_bag.png',
      name: 'leather_bag.png',
      imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    },
  ]);

  assert.equal(result.stats.rootFolderName, 'ecommerce_app');
  assert.equal(result.stats.totalFiles, 5);
  assert.ok(result.stats.totalFolders >= 3);
  assert.ok(result.stats.subProjects.includes('pages'));
  assert.ok(result.stats.subProjects.includes('assets'));
  assert.ok(result.tables.some((t) => t.name === 'Login_Users'));
  assert.ok(result.tables.some((t) => t.name === 'Products'));
  assert.ok(result.tables.some((t) => t.name === 'Orders'));
  assert.ok(result.tables.some((t) => t.name === 'categories'));
  const imgTbl = result.tables.find((t) => t.name === 'Images');
  assert.ok(imgTbl, 'Expected Images catalog table');
  assert.equal(imgTbl.imageAssets?.['ecommerce_app/assets/bags/leather_bag.png'], 'data:image/png;base64,iVBORw0KGgo=');
  assert.ok(result.relationships.length >= 1, 'Expected auto-detected cross-table FK links');
});

import { TABLE_TEMPLATES, instantiateTemplate } from './schemaPresets';
import { calculateOptimalTableWidth } from './layoutUtils';
import { applyAiConnectionsPlan } from './schemaValidator';

test('calculateOptimalTableWidth sizes Bag_Products wide enough to avoid horizontal scrolling', () => {
  const bagTpl = TABLE_TEMPLATES.find((t) => t.id === 'tpl_bag_products')!;
  const bagTable = instantiateTemplate(bagTpl, { x: 80, y: 120 }, []);
  const optimal = calculateOptimalTableWidth(bagTable);
  assert.ok(optimal >= 960, `Expected Bag_Products width >= 960px, got ${optimal}`);
  assert.ok(bagTable.width >= optimal, 'Instantiated template should apply optimal width');
});

test('detectRelationships matches suffixed imported tables such as products_Table and Login_Sessions', () => {
  const folderRes = analyzeProjectFolder([
    {
      path: 'shop/pages/login.html',
      name: 'login.html',
      content: '<form><input type="email" name="email"/><input type="password" name="password"/></form>',
    },
    {
      path: 'shop/pages/products.html',
      name: 'products.html',
      content: '<table><tr><th>product_id</th><th>product_name</th><th>rate</th></tr><tr><td>1</td><td>Backpack</td><td>999</td></tr></table>',
    },
    {
      path: 'shop/pages/orders.tsx',
      name: 'orders.tsx',
      content: 'export default function Orders() { return <div>Orders</div>; }',
    },
  ]);

  const prodRel = folderRes.relationships.find((r) => {
    const src = folderRes.tables.find((t) => t.id === r.sourceTableId);
    const tgt = folderRes.tables.find((t) => t.id === r.targetTableId);
    return src?.name === 'Orders' && tgt?.name === 'products_Table';
  });
  assert.ok(prodRel, 'Expected Orders.product_id to auto-connect to products_Table.product_id');
});

test('applyAiConnectionsPlan sets Primary Keys, Unique constraints, and FK relationships cleanly', () => {
  const rawProject = createDefaultUniversityProject();
  // Strip PK on first table & add a phone column without unique to verify AI plan fixes both
  rawProject.tables[0].columns[0].isPrimaryKey = false;
  rawProject.tables[0].columns[0].isUnique = false;
  rawProject.tables[0].columns.push({
    id: 'col_dept_phone',
    name: 'phone',
    dataType: 'VARCHAR(100)',
    isPrimaryKey: false,
    isForeignKey: false,
    isUnique: false,
    isNotNull: false,
    isAutoIncrement: false,
    isIndexed: false,
  });
  rawProject.relationships = [];

  const applied = applyAiConnectionsPlan(rawProject, {
    summary: 'Added PK, unique phone, and FK link',
    primaryKeyUpdates: [
      { tableName: 'Departments', columnName: 'department_id', reason: 'Primary identifier' },
    ],
    uniqueUpdates: [
      { tableName: 'Departments', columnName: 'phone', reason: 'Contact phone numbers must be unique' },
    ],
    relationships: [
      {
        sourceTable: 'Students',
        sourceColumn: 'department_id',
        targetTable: 'Departments',
        targetColumn: 'department_id',
        type: 'one-to-many',
        reason: 'Each student belongs to a department',
      },
    ],
  });

  assert.equal(applied.stats.pksAdded, 1);
  assert.equal(applied.stats.uniquesAdded, 1);
  assert.equal(applied.stats.relationshipsAdded, 1);
  const deptTable = applied.project.tables.find((t) => t.name === 'Departments')!;
  assert.equal(deptTable.columns[0].isPrimaryKey, true);
  assert.equal(deptTable.columns.find((c) => c.name === 'phone')?.isUnique, true);
  assert.equal(applied.project.relationships.length, 1);
});

test('convertProjectToFormat supports excel and single-table scoping across SQL and Python', () => {
  const project = createDefaultUniversityProject();
  const studentsSql = convertProjectToFormat(project, 'sql', 'tbl_students', true);
  assert.match(studentsSql.code, /CREATE TABLE IF NOT EXISTS "Students"/);
  assert.doesNotMatch(studentsSql.code, /CREATE TABLE IF NOT EXISTS "Departments"/);
  assert.match(studentsSql.code, /REFERENCES "Departments"/);

  const excelOut = convertProjectToFormat(project, 'excel', 'tbl_students', true);
  assert.match(excelOut.code, /student_id,student_name,gpa,department_id/);
  assert.match(excelOut.code, /=SUM\(/);

  const pyOut = convertProjectToFormat(project, 'python', 'tbl_students', true);
  assert.match(pyOut.code, /class Students\(Base\)/);
  assert.doesNotMatch(pyOut.code, /class Departments\(Base\)/);
});

test('SQL generator emits composite B-Tree and Hash index clauses across dialects', () => {
  const base = createDefaultUniversityProject();
  base.indexes = [
    {
      id: 'idx_comp_btree',
      tableId: 'tbl_students',
      name: 'idx_students_name_gpa',
      columnIds: ['col_stu_name', 'col_stu_gpa'],
      isUnique: false,
      indexType: 'BTREE',
    },
    {
      id: 'idx_comp_hash',
      tableId: 'tbl_students',
      name: 'idx_students_dept_hash',
      columnIds: ['col_stu_dept_id', 'col_stu_name'],
      isUnique: false,
      indexType: 'HASH',
    },
  ];

  const pgSql = generateCreateTablesSql({ ...base, dialect: 'postgresql' }, true);
  assert.match(
    pgSql,
    /CREATE INDEX IF NOT EXISTS "idx_students_name_gpa" ON "Students" USING BTREE \("student_name", "gpa"\);/
  );
  assert.match(
    pgSql,
    /CREATE INDEX IF NOT EXISTS "idx_students_dept_hash" ON "Students" USING HASH \("department_id", "student_name"\);/
  );

  const mysqlSql = generateCreateTablesSql({ ...base, dialect: 'mysql' }, true);
  assert.match(
    mysqlSql,
    /CREATE INDEX IF NOT EXISTS `idx_students_name_gpa` ON `Students` \(`student_name`, `gpa`\) USING BTREE;/
  );
  assert.match(
    mysqlSql,
    /CREATE INDEX IF NOT EXISTS `idx_students_dept_hash` ON `Students` \(`department_id`, `student_name`\) USING HASH;/
  );

  const sqliteSetup = generateExecutableSqliteSetup(base);
  assert.match(
    sqliteSetup,
    /CREATE INDEX IF NOT EXISTS "idx_students_dept_hash" ON "Students" \("department_id", "student_name"\); -- Method: HASH/
  );
});

test('computeSchemaHealth computes score, warning count, and status accurately', () => {
  const project = createDefaultUniversityProject();
  const cleanIssues = validateSchema(project.tables, project.relationships);
  const cleanHealth = computeSchemaHealth(project.tables, cleanIssues);
  assert.equal(cleanHealth.score, 100);
  assert.equal(cleanHealth.warningCount, 0);
  assert.equal(cleanHealth.errorCount, 0);
  assert.equal(cleanHealth.status, 'healthy');

  // Remove primary key on Students and drop relationships to generate error + warning
  const brokenTables = project.tables.map((t) =>
    t.id === 'tbl_students'
      ? {
          ...t,
          columns: t.columns.map((c) => ({ ...c, isPrimaryKey: false, isIndexed: false })),
        }
      : t
  );
  const brokenIssues = validateSchema(brokenTables, []);
  const brokenHealth = computeSchemaHealth(brokenTables, brokenIssues);
  assert.ok(brokenHealth.errorCount >= 1);
  assert.ok(brokenHealth.warningCount >= 1);
  assert.ok(brokenHealth.score < 85);
  assert.equal(brokenHealth.status, 'critical');
});

test('arrangeTablesStepByStep orders Login -> Users -> Products -> Orders -> Payments sequentially', () => {
  const base = createDefaultUniversityProject();
  const template = base.tables[0];
  const unordered = [
    { ...template, id: 't_pay', name: 'Payments', position: { x: 10, y: 10 } },
    { ...template, id: 't_ord', name: 'Orders', position: { x: 20, y: 20 } },
    { ...template, id: 't_prod', name: 'Products', position: { x: 30, y: 30 } },
    { ...template, id: 't_login', name: 'Login_Sessions', position: { x: 40, y: 40 } },
    { ...template, id: 't_user', name: 'Users', position: { x: 50, y: 50 } },
  ];

  const arranged = arrangeTablesStepByStep(unordered, [], 64);
  assert.deepEqual(
    arranged.map((t) => t.name),
    ['Login_Sessions', 'Users', 'Products', 'Orders', 'Payments']
  );
  assert.deepEqual(
    arranged.map((t) => t.stepOrder),
    [1, 2, 3, 4, 5]
  );
  assert.ok(arranged[1].position.x > arranged[0].position.x + arranged[0].width);
});

test('liveLink auto-links Login Page fields to a database table and stores live submitted rows', () => {
  const project = createDefaultUniversityProject();
  const loginPreset = LIVE_PAGE_PRESETS.find((p) => p.id === 'login')!;
  const parsed = parseHtmlFormFields(
    '<form><input type="email" name="email" required /><input type="password" name="password" required /></form>'
  );
  assert.equal(parsed.length, 2);

  const linked = autoLinkPageToTable(project, {
    pageTitle: loginPreset.pageTitle,
    pageSlug: loginPreset.pageSlug,
    targetTableId: '__create_new__',
    newTableName: 'Login_Sessions',
    fields: loginPreset.fields,
  });

  const linkedTbl = linked.project.tables.find((t) => t.id === linked.tableId)!;
  assert.equal(linkedTbl.name, 'Login_Sessions');
  assert.equal(linkedTbl.stepOrder, 1);
  assert.ok(linkedTbl.columns.some((c) => c.name === 'email'));
  assert.ok(linkedTbl.columns.some((c) => c.name === 'password_hash'));

  const submitResult = buildLiveRowFromSubmission(linkedTbl, linked.linkConfig, {
    email: 'kaviyarasu@example.com',
    password: 'mySecretPassword',
    username: 'kavi',
  });
  assert.equal(submitResult.ok, true);
  if (submitResult.ok) {
    const emailCol = linkedTbl.columns.find((c) => c.name === 'email')!;
    assert.equal(submitResult.row.values[emailCol.id], 'kaviyarasu@example.com');
  }
});

test('adaptive sidebar and tab strip density modes rearrange cleanly by size', () => {
  assert.equal(getSidebarDensityMode(220), 'compact');
  assert.equal(getSidebarDensityMode(280), 'standard');
  assert.equal(getSidebarDensityMode(360), 'wide');

  assert.equal(getPropertiesDensityMode(250), 'compact');
  assert.equal(getPropertiesDensityMode(320), 'standard');
  assert.equal(getPropertiesDensityMode(420), 'wide');

  assert.equal(getTabStripLayoutMode(38), 'compact');
  assert.equal(getTabStripLayoutMode(72), 'comfortable');
  assert.equal(getTabStripLayoutMode(112), 'expanded');
});

test('getSqlDownloadFilename generates dialect-specific SQL filenames cleanly', () => {
  assert.equal(
    getSqlDownloadFilename('University Academic Schema', 'postgresql'),
    'university_academic_schema_postgresql.sql'
  );
  assert.equal(getSqlDownloadFilename('My Store!!', 'mysql'), 'my_store_mysql.sql');
  assert.equal(getSqlDownloadFilename('', 'sqlite'), 'jarvis_schema_sqlite.sql');
});

test('getRelationshipColorPalette returns distinct color palettes per relationship type', () => {
  const oneToOne = getRelationshipColorPalette('one-to-one');
  const oneToMany = getRelationshipColorPalette('one-to-many');
  const manyToMany = getRelationshipColorPalette('many-to-many');

  assert.equal(oneToOne.label, '1 : 1');
  assert.equal(oneToMany.label, '1 : N');
  assert.equal(manyToMany.label, 'M : N');

  assert.notEqual(oneToOne.marker, oneToMany.marker);
  assert.notEqual(oneToMany.marker, manyToMany.marker);
  assert.notEqual(oneToOne.marker, manyToMany.marker);
});

test('filterFkConnectedTablesAndRelationships displays only foreign-key connected tables when enabled', () => {
  const project = createDefaultUniversityProject();
  const isolated = {
    ...project.tables[0],
    id: 'tbl_standalone',
    name: 'Standalone_Notes',
    columns: [
      {
        id: 'col_note_id',
        name: 'note_id',
        dataType: 'INT' as const,
        isPrimaryKey: true,
        isForeignKey: false,
        isUnique: true,
        isNotNull: true,
        isAutoIncrement: true,
        isIndexed: true,
      },
    ],
    rows: [],
  };
  const allTables = [...project.tables, isolated];

  const unfiltered = filterFkConnectedTablesAndRelationships(
    allTables,
    project.relationships,
    false
  );
  assert.equal(unfiltered.tables.length, 3);

  const filtered = filterFkConnectedTablesAndRelationships(
    allTables,
    project.relationships,
    true
  );
  assert.equal(filtered.tables.length, 2);
  assert.ok(!filtered.tables.some((t) => t.id === 'tbl_standalone'));
  assert.equal(filtered.relationships.length, project.relationships.length);
});

test('getPdfExportFilename sanitizes project names cleanly', () => {
  assert.equal(
    getPdfExportFilename('University Academic Schema'),
    'university_academic_schema_diagram.pdf'
  );
  assert.equal(getPdfExportFilename(''), 'jarvis_schema_diagram.pdf');
});

test('analyzeProjectFolder consolidates multiple login, product, and order files into single tables', () => {
  const res = analyzeProjectFolder([
    {
      path: 'shop/auth/login.html',
      name: 'login.html',
      content: '<form><input type="email" name="email"/><input type="password" name="password"/></form>',
    },
    {
      path: 'shop/auth/LoginForm.tsx',
      name: 'LoginForm.tsx',
      content: 'export function LoginForm() { return <form name="login"/>; }',
    },
    {
      path: 'shop/auth/AuthContext.tsx',
      name: 'AuthContext.tsx',
      content: 'export const AuthContext = {};',
    },
    {
      path: 'shop/catalog/products.tsx',
      name: 'products.tsx',
      content: 'export function Products() { return null; }',
    },
    {
      path: 'shop/catalog/ProductCard.tsx',
      name: 'ProductCard.tsx',
      content: 'export function ProductCard() { return null; }',
    },
    {
      path: 'shop/checkout/orders.tsx',
      name: 'orders.tsx',
      content: 'export function Orders() { return null; }',
    },
    {
      path: 'shop/checkout/CheckoutCart.tsx',
      name: 'CheckoutCart.tsx',
      content: 'export function CheckoutCart() { return null; }',
    },
  ]);

  const loginTables = res.tables.filter((t) => /login|auth/i.test(t.name));
  const productTables = res.tables.filter((t) => /product/i.test(t.name));
  const orderTables = res.tables.filter((t) => /order|checkout/i.test(t.name));

  assert.equal(loginTables.length, 1, `Expected 1 consolidated login table, got ${loginTables.map((t) => t.name).join(', ')}`);
  assert.equal(productTables.length, 1, 'Expected 1 consolidated product table');
  assert.equal(orderTables.length, 1, 'Expected 1 consolidated order table');
  assert.ok(res.stats.fileMappings.filter((m) => m.tableName === loginTables[0].name).length >= 3);
});

test('syncSchemaFromLiveCode renames columns cleanly while preserving row data and FKs', () => {
  const project = createDefaultUniversityProject();
  const students = project.tables.find((t) => t.id === 'tbl_students')!;
  const origNameCol = students.columns.find((c) => c.name === 'student_name')!;
  const origRowVal = students.rows[0].values[origNameCol.id];

  const generatedSql = convertProjectToFormat(project, 'sql', 'tbl_students', true).code;
  const editedSql = generatedSql.replace('"student_name"', '"user_id"');

  const synced = syncSchemaFromLiveCode(project, editedSql, 'sql', 'tbl_students', true);
  assert.equal(synced.ok, true);
  assert.equal(synced.changedTablesCount, 1);

  const updatedStudents = synced.project.tables.find((t) => t.id === 'tbl_students')!;
  const renamedCol = updatedStudents.columns.find((c) => c.id === origNameCol.id)!;
  assert.equal(renamedCol.name, 'user_id');
  assert.equal(updatedStudents.rows[0].values[origNameCol.id], origRowVal);
  assert.equal(synced.project.relationships.length, project.relationships.length);
});

test('linkEntireProjectToDatabase and createLiveOrderSubmission place live e-commerce orders', () => {
  const folder = analyzeProjectFolder([
    { path: 'store/login.html', name: 'login.html', content: '<form><input type="email" name="email"/><input type="password" name="password"/></form>' },
    { path: 'store/products.tsx', name: 'products.tsx', content: 'export const Products = () => null;' },
    { path: 'store/orders.tsx', name: 'orders.tsx', content: 'export const Orders = () => null;' },
  ]);
  const proj = {
    id: 'proj_shop_live',
    name: 'Shop Live',
    dialect: 'mysql' as const,
    tables: folder.tables,
    relationships: folder.relationships,
    updatedAt: new Date().toISOString(),
  };

  const linked = linkEntireProjectToDatabase(proj);
  assert.equal(linked.project.isTotalProjectLinked, true);
  assert.ok(linked.linkedTablesCount >= 3);

  const ordersBefore = linked.project.tables.find((t) => t.id === linked.ordersTableId)!.rows.length;
  const orderRes = createLiveOrderSubmission(linked.project, {
    customerName: 'Kavi Kumar',
    customerEmail: 'kavi@shop.com',
    quantity: 3,
  });
  assert.equal(orderRes.ok, true);
  if (orderRes.ok) {
    const ordersAfter = orderRes.project.tables.find((t) => t.id === orderRes.ordersTableId)!.rows.length;
    assert.equal(ordersAfter, ordersBefore + 1);
  }
});

test('tryExecuteMysqlAdminCommand and generateFullSql support MySQL Workbench commands and objects', () => {
  const project = createDefaultUniversityProject();
  project.dialect = 'mysql';
  project.mysqlObjects = buildDefaultMysqlObjects(project);

  const showTables = tryExecuteMysqlAdminCommand(project, 'SHOW FULL TABLES;');
  assert.ok(showTables);
  assert.ok(showTables.rowCount >= 2);
  assert.ok(showTables.rows.some((r) => String(r[0]) === 'Students'));

  const describeRes = tryExecuteMysqlAdminCommand(project, 'DESCRIBE `Students`;');
  assert.ok(describeRes);
  assert.ok(describeRes.columns.includes('Field'));
  assert.ok(describeRes.rows.some((r) => String(r[0]) === 'student_name'));

  const showVars = tryExecuteMysqlAdminCommand(project, 'SHOW VARIABLES;');
  assert.ok(showVars && showVars.rows.some((r) => String(r[0]) === 'version'));

  const fullSql = generateFullSql(project);
  assert.match(fullSql, /CREATE OR REPLACE VIEW/);
  assert.match(fullSql, /CREATE TRIGGER/);
  assert.match(fullSql, /CREATE PROCEDURE/);
});

test('voiceActions executes create, column add/rename/delete, FK link, project link, and delete cleanly', () => {
  let proj = createDefaultUniversityProject();
  assert.ok(VOICE_TOOL_SPECS.length >= 16);

  // 1. Create table
  const createRes = executeVoiceToolAction(proj, 'create_table', {
    tableName: 'Payments',
    columns: [
      { name: 'payment_id', dataType: 'INT', isPrimaryKey: true },
      { name: 'amount', dataType: 'DECIMAL(10,2)', isNotNull: true },
    ],
  });
  assert.equal(createRes.ok, true);
  assert.ok(createRes.project);
  proj = createRes.project!;
  assert.ok(proj.tables.some((t) => t.name === 'Payments'));

  // 2. Add column & rename column
  const addCol = executeVoiceToolAction(proj, 'add_column', {
    tableName: 'Payments',
    columnName: 'student_ref',
    dataType: 'INT',
  });
  assert.equal(addCol.ok, true);
  proj = addCol.project!;

  const renCol = executeVoiceToolAction(proj, 'rename_column', {
    tableName: 'Payments',
    oldColumnName: 'student_ref',
    newColumnName: 'student_id',
  });
  assert.equal(renCol.ok, true);
  proj = renCol.project!;

  // 3. Link FK between Payments.student_id -> Students PK
  const linkFk = executeVoiceToolAction(proj, 'connect_tables_fk', {
    sourceTable: 'Payments',
    sourceColumn: 'student_id',
    targetTable: 'Students',
    relationshipType: 'one-to-many',
  });
  assert.equal(linkFk.ok, true);
  proj = linkFk.project!;
  assert.equal(proj.relationships.length, 2);

  // 4. Add row & toggle dialect & open panel & link total project
  const addRow = executeVoiceToolAction(proj, 'add_row', {
    tableName: 'Payments',
    valuesJson: '{"amount": 499.5}',
  });
  assert.equal(addRow.ok, true);
  assert.equal(addRow.addedRowIds?.length, 1);
  proj = addRow.project!;

  const dialectRes = executeVoiceToolAction(proj, 'switch_dialect', { dialect: 'mysql' });
  assert.equal(dialectRes.ok, true);
  assert.equal(dialectRes.project!.dialect, 'mysql');
  proj = dialectRes.project!;

  const totalLinkRes = executeVoiceToolAction(proj, 'link_total_project', {});
  assert.equal(totalLinkRes.ok, true);
  assert.equal(totalLinkRes.project!.isTotalProjectLinked, true);
  assert.equal(totalLinkRes.uiEffects?.[0]?.type, 'link_total_project');

  const panelRes = executeVoiceToolAction(proj, 'open_tool_panel', { tool: 'index' });
  assert.equal(panelRes.ok, true);
  assert.deepEqual(panelRes.uiEffects?.[0], { type: 'open_panel', panel: 'index' });

  // 5. Delete table
  const delRes = executeVoiceToolAction(proj, 'delete_table', { tableName: 'Payments' });
  assert.equal(delRes.ok, true);
  assert.ok(!delRes.project!.tables.some((t) => t.name === 'Payments'));
  assert.equal(delRes.project!.relationships.length, 1);

  const sysPrompt = buildVoiceSystemInstruction(proj);
  assert.match(sysPrompt, /Students/);
  assert.match(sysPrompt, /Tamil/);
  assert.match(sysPrompt, /NEVER repeat/);
});

test('VOICE_QUICK_COMMANDS includes Create table users and Connect columns and executes cleanly', () => {
  assert.ok(VOICE_QUICK_COMMANDS.some((c) => c.phrase === 'Create table users'));
  assert.ok(VOICE_QUICK_COMMANDS.some((c) => c.phrase === 'Connect columns'));

  let proj = createDefaultUniversityProject();
  const createUsers = executeQuickVoicePhrase(proj, 'Create table users');
  assert.equal(createUsers.ok, true);
  assert.ok(createUsers.project?.tables.some((t) => t.name === 'users'));
  proj = createUsers.project!;

  const addEmail = executeQuickVoicePhrase(proj, 'Add email column to users');
  assert.equal(addEmail.ok, true);
  const usersTbl = addEmail.project?.tables.find((t) => t.name === 'users');
  assert.ok(usersTbl?.columns.some((c) => c.name === 'email'));
  proj = addEmail.project!;

  // Add an unlinked orders table with user_id so 'Connect columns' links it via FK automatically
  const createOrders = executeVoiceToolAction(proj, 'create_table', {
    tableName: 'orders',
    columns: [
      { name: 'id', dataType: 'INT', isPrimaryKey: true },
      { name: 'user_id', dataType: 'INT' },
    ],
  });
  assert.equal(createOrders.ok, true);
  proj = createOrders.project!;

  const connectRes = executeQuickVoicePhrase(proj, 'Connect columns');
  assert.equal(connectRes.ok, true);
  assert.equal(connectRes.project?.relationships.length, 2);

  const mysqlRes = executeQuickVoicePhrase(proj, 'Switch to MySQL');
  assert.equal(mysqlRes.ok, true);
  assert.equal(mysqlRes.project?.dialect, 'mysql');
});

test('clampAdjustableUiPreferences clamps panel widths, workbench height, scale, and optional module bar', () => {
  const defaults = getDefaultUiPreferences();
  assert.equal(defaults.showModuleBar, false);
  assert.equal(defaults.componentScale, 'standard');

  const clamped = clampAdjustableUiPreferences({
    leftSidebarWidth: 999,
    rightSidebarWidth: 100,
    workbenchHeight: 900,
    componentScale: 'compact',
    showModuleBar: true,
  });
  assert.equal(clamped.leftSidebarWidth, 500);
  assert.equal(clamped.rightSidebarWidth, 240);
  assert.equal(clamped.workbenchHeight, 460);
  assert.equal(clamped.componentScale, 'compact');
  assert.equal(clamped.showModuleBar, true);
});


