import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getSpeechErrorMessage,
  hashLocalPassword,
  isLikelySpeechEcho,
  isLoopbackUrl,
  isSpeechSynthesisBusy,
  normalizeOllamaUrl,
  runLocalOfflineCommand,
  runSpeechDiagnostics,
  splitSpeechChunks,
} from './localOfflineAgent';
import {
  isSafeImageUrl,
  normalizeAssetPath,
  resolveTableImageSrc,
  sanitizeAvatarUrl,
} from './imageResolver';
import {
  checkBackendAvailable,
  checkGeminiHttpAvailable,
  isStaticHostingHostname,
  resetBackendCheckCacheForTests,
  safeJsonFetch,
} from '../lib/backendStatus';
import healthHandler from '../../api/health';
import aiStatusHandler from '../../api/ai/status';
import liveCommandHandler from '../../api/ai/live-command';
import ttsHandler from '../../api/ai/tts';
import { convertProjectToFormat } from './codeConverter';
import { buildVisualDataFlow } from './dataFlowBuilder';
import {
  generateHtmlDocumentation,
  generateMarkdownDocumentation,
} from './docGenerator';
import {
  analyzeSchemaPerformance,
  applyIndexRecommendation,
  computeUnifiedAnalytics,
} from './performanceAnalyzer';
import {
  analyzeTableImpact,
  applyAuditFindingRepair,
  buildProjectBrainGraph,
  classifyTableModule,
  filterTablesByModule,
  runProjectSecurityAndBugAudit,
  type AnalyzedSourceFile,
} from './projectAuditor';
import {
  createDefaultUniversityProject,
  createEcommerceStarterProject,
} from './schemaPresets';
import {
  checkRestoreCompatibility,
  createSchemaSnapshot,
  diffSchemaVersions,
  generateSyntheticRowsForTable,
  restoreSchemaFromSnapshot,
} from './schemaTimeMachine';
import {
  AI_FIXER_CHECKPOINTS,
  evaluatePentestVector,
  executeAiFixerCheckpointStep,
  hardenDatabaseProject,
  runUnifiedFixAndHarden,
  scanActiveColumnsForSqliVectors,
} from './securityPentester';
import {
  buildConnectedProjectZipBlob,
  buildConnectedZipEntries,
} from './projectZipExporter';
import {
  buildInstrumentedHtmlDoc,
  extractPreviewPages,
  resolveBindingsForPage,
} from './livePreviewBuilder';
import {
  collectImportedNamedBindings,
  detectUiComponents,
  extractAppRoutes,
  findProjectEntryFile,
  inlineHtmlFolderAssets,
  resolveVirtualImport,
} from './previewBundler';
import {
  buildVoiceSystemInstruction,
  detectSpokenLanguageSwitch,
  executeVoiceToolAction,
} from './voiceActions';

test('Module classification & filtering splits Ecommerce tables cleanly across modules', () => {
  const ecom = createEcommerceStarterProject();
  assert.equal(filterTablesByModule(ecom.tables, 'ALL').length, ecom.tables.length);

  const ordersTables = filterTablesByModule(ecom.tables, 'ORDERS');
  assert.ok(ordersTables.some((t) => t.name.toLowerCase().includes('order')));

  const profileTables = filterTablesByModule(ecom.tables, 'PROFILE');
  assert.ok(profileTables.some((t) => t.name.toLowerCase().includes('customer')));

  const uni = createDefaultUniversityProject();
  const productTables = filterTablesByModule(uni.tables, 'PRODUCTS');
  assert.ok(productTables.some((t) => t.name.toLowerCase().includes('department')));

  const loginMod = classifyTableModule({
    id: 't_login',
    name: 'Auth_Sessions',
    position: { x: 0, y: 0 },
    width: 300,
    bgColor: '#000',
    borderColor: '#111',
    accentColor: '#222',
    textAlign: 'left',
    columns: [
      {
        id: 'c1',
        name: 'password',
        dataType: 'VARCHAR(255)',
        isPrimaryKey: false,
        isForeignKey: false,
        isUnique: false,
        isNotNull: true,
        isAutoIncrement: false,
        isIndexed: false,
      },
    ],
    rows: [],
  });
  assert.equal(loginMod, 'LOGIN');
});

test('AI Project Brain builds knowledge graph & pre-change impact report', () => {
  const ecom = createEcommerceStarterProject();
  const files: AnalyzedSourceFile[] = [
    { path: 'src/pages/Login.tsx', content: "import React from 'react';", size: 220 },
    { path: 'server/routes.ts', content: "app.post('/api/orders', handler);", size: 340 },
  ];
  const brain = buildProjectBrainGraph(ecom, files, null);
  assert.ok(brain.languages.includes('TypeScript'));
  assert.ok(brain.frameworks.includes('React'));
  assert.ok(brain.frameworks.includes('Express'));
  assert.ok(brain.tables.length === ecom.tables.length);
  assert.ok(brain.edges.length > 0);

  const targetTable = ecom.tables.find((t) => t.name === 'Customers') ?? ecom.tables[0];
  const impact = analyzeTableImpact(ecom, targetTable.id, brain);
  assert.ok(impact !== null);
  assert.ok(impact!.affectedPages.length >= 1);
  assert.ok(impact!.affectedApis.length >= 1);
  assert.ok(impact!.summary.includes(targetTable.name));
});

test('Bug & Security Auditor detects plaintext password, missing PK, SQLi, secrets & applies repair', () => {
  const proj = createDefaultUniversityProject();
  proj.tables.push({
    id: 'tbl_insecure',
    name: 'LegacyAuth',
    position: { x: 0, y: 0 },
    width: 320,
    bgColor: '#0f172a',
    borderColor: '#334155',
    accentColor: '#38bdf8',
    textAlign: 'left',
    columns: [
      {
        id: 'col_bad_id',
        name: 'uid',
        dataType: 'INT',
        isPrimaryKey: false,
        isForeignKey: false,
        isUnique: false,
        isNotNull: false,
        isAutoIncrement: false,
        isIndexed: false,
      },
      {
        id: 'col_plain_pwd',
        name: 'password',
        dataType: 'VARCHAR(255)',
        isPrimaryKey: false,
        isForeignKey: false,
        isUnique: false,
        isNotNull: false,
        isAutoIncrement: false,
        isIndexed: false,
      },
    ],
    rows: [],
  });

  const files: AnalyzedSourceFile[] = [
    {
      path: 'api/login.ts',
      content: 'const q = `SELECT * FROM users WHERE email = ${req.body.email}`;',
      size: 120,
    },
  ];

  const audit = runProjectSecurityAndBugAudit(proj, files);
  assert.ok(audit.criticalCount >= 2);
  assert.ok(audit.score < 85);

  const pwdFinding = audit.findings.find((f) => f.repairKind === 'rename_password_hash');
  assert.ok(pwdFinding, 'Should flag plaintext password column');
  const repaired = applyAuditFindingRepair(proj, pwdFinding!);
  assert.equal(repaired.ok, true);
  const fixedTbl = repaired.project.tables.find((t) => t.id === 'tbl_insecure')!;
  assert.equal(fixedTbl.columns.find((c) => c.id === 'col_plain_pwd')?.name, 'password_hash');

  const applied = new Set<string>([pwdFinding!.id]);
  const afterAudit = runProjectSecurityAndBugAudit(repaired.project, files, applied);
  assert.ok(afterAudit.score > audit.score);
});

test('Visual Data Flow Builder generates Page -> API -> Transform -> Table pipeline', () => {
  const ecom = createEcommerceStarterProject();
  const flow = buildVisualDataFlow(ecom);
  const layers = new Set(flow.nodes.map((n) => n.layer));
  assert.ok(layers.has('page'));
  assert.ok(layers.has('api'));
  assert.ok(layers.has('transform'));
  assert.ok(layers.has('table'));
  assert.ok(flow.edges.length >= ecom.tables.length * 3);
});

test('Time Machine snapshots, diff SQL, compatibility check, restore backup, and non-PII data generator', () => {
  const baseProj = createEcommerceStarterProject();
  const v1 = createSchemaSnapshot(baseProj, [], 'Initial Baseline');

  const modifiedProj = JSON.parse(JSON.stringify(baseProj)) as typeof baseProj;
  modifiedProj.tables[0].columns.push({
    id: 'col_loyalty',
    name: 'loyalty_tier',
    dataType: 'VARCHAR(100)',
    isPrimaryKey: false,
    isForeignKey: false,
    isUnique: false,
    isNotNull: false,
    isAutoIncrement: false,
    isIndexed: false,
  });

  const diff = diffSchemaVersions(v1.project, modifiedProj);
  assert.ok(diff.totalChanges >= 1);
  assert.ok(diff.migrationSql.includes('ADD COLUMN "loyalty_tier"'));

  const compat = checkRestoreCompatibility(modifiedProj, v1);
  assert.equal(compat.compatible, false);
  assert.ok(compat.warnings.some((w) => w.includes('loyalty_tier')));

  const { restoredProject, backupSnapshot } = restoreSchemaFromSnapshot(modifiedProj, v1);
  assert.equal(
    restoredProject.tables[0].columns.some((c) => c.name === 'loyalty_tier'),
    false
  );
  assert.ok(backupSnapshot.label.includes('Auto-backup'));

  const targetTbl = restoredProject.tables[0];
  const gen = generateSyntheticRowsForTable(restoredProject, targetTbl.id, 3);
  assert.equal(gen.addedCount, 3);
  assert.equal(gen.addedRowIds.length, 3);
  const updatedTbl = gen.project.tables.find((t) => t.id === targetTbl.id)!;
  assert.equal(updatedTbl.rows.length, targetTbl.rows.length + 3);
  const emailCol = updatedTbl.columns.find((c) => c.name.toLowerCase().includes('email'));
  if (emailCol) {
    const lastEmail = String(updatedTbl.rows[updatedTbl.rows.length - 1].values[emailCol.id]);
    assert.ok(lastEmail.endsWith('@example.test'));
  }
});

test('Performance Lab, Index Recommendations, 6-Domain Analytics & Auto Documentation', () => {
  const uni = createDefaultUniversityProject();
  // Unindex a FK column to ensure a recommendation is produced
  const studentsTbl = uni.tables.find((t) => t.name === 'Students')!;
  const fkCol = studentsTbl.columns.find((c) => c.isForeignKey)!;
  fkCol.isIndexed = false;

  const perfBefore = analyzeSchemaPerformance(uni);
  assert.ok(perfBefore.indexRecommendations.length >= 1);

  const afterProj = applyIndexRecommendation(uni, perfBefore.indexRecommendations[0]);
  const perfAfter = analyzeSchemaPerformance(afterProj);
  assert.ok(perfAfter.score >= perfBefore.score);

  const analytics = computeUnifiedAnalytics(afterProj, [], null, [], new Set());
  assert.equal(analytics.database.tables, afterProj.tables.length);
  assert.ok(analytics.security.score >= 15);
  assert.ok(analytics.performance.score >= 25);

  const md = generateMarkdownDocumentation(afterProj);
  assert.ok(md.includes(`# ${afterProj.name}`));
  assert.ok(md.includes('## Tables & Column Dictionary'));

  const html = generateHtmlDocumentation(afterProj);
  assert.ok(html.includes('<!DOCTYPE html>'));
  assert.ok(html.includes('<table>'));
});

test('Universal Converter generates Prisma, Django ORM, MongoDB, SQL Server, and MariaDB', () => {
  const uni = createDefaultUniversityProject();
  const prismaOut = convertProjectToFormat(uni, 'prisma');
  assert.ok(prismaOut.code.includes('model Students'));

  const djangoOut = convertProjectToFormat(uni, 'django');
  assert.ok(djangoOut.code.includes('models.Model'));

  const mongoOut = convertProjectToFormat(uni, 'mongodb');
  assert.ok(mongoOut.code.includes('createCollection("students"'));

  const mssqlOut = convertProjectToFormat(uni, 'sqlserver');
  assert.ok(mssqlOut.code.includes('CREATE TABLE [Students]'));

  const mariadbOut = convertProjectToFormat(uni, 'mariadb');
  assert.ok(mariadbOut.code.includes('CREATE TABLE'));
});

test('Voice Actions support opening Ultimate Pro panels, docs export & multilingual language switching', () => {
  const uni = createDefaultUniversityProject();
  const brainRes = executeVoiceToolAction(uni, 'open_tool_panel', { tool: 'project_brain' });
  assert.equal(brainRes.ok, true);
  assert.equal(brainRes.uiEffects?.[0]?.type, 'open_panel');

  const docsRes = executeVoiceToolAction(uni, 'export_workspace', { format: 'docs_md' });
  assert.equal(docsRes.ok, true);
  assert.deepEqual(docsRes.uiEffects?.[0], { type: 'export', format: 'docs_md' });

  const langRes = executeVoiceToolAction(uni, 'switch_voice_language', { language: 'ta' });
  assert.equal(langRes.ok, true);
  assert.deepEqual(langRes.uiEffects?.[0], { type: 'voice_language', language: 'ta' });

  assert.equal(detectSpokenLanguageSwitch('please speak in tamil'), 'ta');
  assert.equal(detectSpokenLanguageSwitch('switch language to spanish'), 'es');
  assert.equal(detectSpokenLanguageSwitch('speak in hindi please'), 'hi');

  const sysPrompt = buildVoiceSystemInstruction(uni, 'ta');
  assert.ok(sysPrompt.includes('Tamil'));
});

test('Security Pentester detects active column SQLi vectors & AI Fixer runs all 5 checkpoints cleanly', () => {
  const proj = createEcommerceStarterProject();
  proj.tables.push({
    id: 'tbl_search_sinks',
    name: 'SearchLogs',
    position: { x: 0, y: 0 },
    width: 300,
    bgColor: '#0f172a',
    borderColor: '#334155',
    accentColor: '#38bdf8',
    textAlign: 'left',
    columns: [
      {
        id: 'col_raw_q',
        name: 'raw_query',
        dataType: 'TEXT',
        isPrimaryKey: false,
        isForeignKey: false,
        isUnique: false,
        isNotNull: false,
        isAutoIncrement: false,
        isIndexed: false,
      },
    ],
    rows: [],
  });

  const sqliVectors = scanActiveColumnsForSqliVectors(proj);
  assert.ok(sqliVectors.some((v) => v.columnName === 'raw_query'));

  const evalRes = evaluatePentestVector('sqli_active_columns', proj);
  assert.equal(evalRes.vulnerable, true);
  assert.ok(evalRes.affectedTargets.some((t) => t.includes('SearchLogs.raw_query')));

  const hardened = hardenDatabaseProject(proj);
  assert.ok(hardened.fixedCount >= 2);
  assert.equal(evaluatePentestVector('sqli_active_columns', hardened.hardenedProject).vulnerable, false);

  let stepProj = proj;
  let totalRepairs = 0;
  for (const cp of AI_FIXER_CHECKPOINTS) {
    const out = executeAiFixerCheckpointStep(cp.id, stepProj, []);
    stepProj = out.nextProject;
    totalRepairs += out.repairsApplied;
  }
  assert.ok(totalRepairs >= 1);
  assert.equal(
    stepProj.tables.find((t) => t.id === 'tbl_search_sinks')?.columns.some((c) => c.isPrimaryKey),
    true
  );
});

test('Live Preview Builder extracts pages, instruments HTML, and resolves table bindings', () => {
  const ecom = createEcommerceStarterProject();
  const generatedPages = extractPreviewPages(ecom, []);
  assert.ok(generatedPages.length >= 1);

  const customPages = extractPreviewPages(ecom, [
    {
      path: 'src/pages/LoginPage.html',
      content: '<form data-db-table="Customers"><input name="email"/><button type="submit">Sign In</button></form>',
      size: 100,
    },
  ]);
  assert.equal(customPages[0].route, '/login');
  const htmlDoc = buildInstrumentedHtmlDoc(customPages[0].code, customPages[0], ecom);
  assert.ok(htmlDoc.includes('jarvis_preview_submit'));

  const bindings = resolveBindingsForPage(customPages[0], ecom, [
    {
      anchorId: 'el_0_form',
      label: 'Login Form',
      tag: 'form',
      route: '/login',
      tableHint: 'Customers',
      rect: { top: 10, left: 10, width: 200, height: 120 },
    },
  ]);
  assert.equal(bindings.length, 1);
  assert.equal(bindings[0].tableName, 'Customers');
});

test('Multi-file React & HTML folder bundler resolves virtual imports, skips Vite mount index, detects UI components, and inlines assets', () => {
  const fileMap = new Map<string, string>([
    ['my-shop/index.html', '<html><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>'],
    ['my-shop/src/main.tsx', 'import App from "./App";'],
    ['my-shop/src/App.tsx', 'import Navbar from "./components/Navbar"; export default function App(){ return <Navbar />; }'],
    ['my-shop/src/components/Navbar.tsx', 'import { formatPrice } from "../utils/format"; export function Navbar(){ return <nav>{formatPrice(10)}</nav>; }'],
    ['my-shop/src/utils/format.ts', 'export const formatPrice = (n: number) => `$${n}`;'],
    ['my-shop/src/index.css', '.nav { color: cyan; }'],
  ]);

  assert.equal(
    resolveVirtualImport('my-shop/src/App.tsx', './components/Navbar', fileMap),
    'my-shop/src/components/Navbar.tsx'
  );
  assert.equal(
    resolveVirtualImport('my-shop/src/components/Navbar.tsx', '../utils/format', fileMap),
    'my-shop/src/utils/format.ts'
  );
  assert.equal(
    resolveVirtualImport('my-shop/src/App.tsx', '@/utils/format', fileMap),
    'my-shop/src/utils/format.ts'
  );

  const files: AnalyzedSourceFile[] = Array.from(fileMap.entries()).map(([path, content]) => ({
    path,
    content,
    size: content.length,
  }));

  assert.equal(findProjectEntryFile(files), 'my-shop/src/App.tsx');

  const comps = detectUiComponents(files);
  assert.ok(comps.some((c) => c.name === 'App'));
  assert.ok(comps.some((c) => c.name === 'Navbar'));

  const ecom = createEcommerceStarterProject();
  const pages = extractPreviewPages(ecom, files);
  assert.equal(pages[0].kind, 'react');
  assert.equal(pages[0].route, '/');
  assert.equal(pages[0].sourcePath, 'my-shop/src/App.tsx');

  const htmlFolderFiles: AnalyzedSourceFile[] = [
    {
      path: 'site/index.html',
      content: '<html><head><link rel="stylesheet" href="styles.css"></head><body><img src="logo.png" /><script src="app.js"></script></body></html>',
      size: 120,
    },
    { path: 'site/styles.css', content: 'body { color: #22d3ee; }', size: 24 },
    { path: 'site/app.js', content: 'console.log("loaded");', size: 22 },
    { path: 'site/logo.png', content: '', size: 10, imageDataUrl: 'data:image/png;base64,AAA' },
  ];

  const inlined = inlineHtmlFolderAssets(htmlFolderFiles[0].content, 'site/index.html', htmlFolderFiles);
  assert.ok(inlined.includes('body { color: #22d3ee; }'));
  assert.ok(inlined.includes('console.log("loaded");'));
  assert.ok(inlined.includes('data:image/png;base64,AAA'));

  const instrumented = buildInstrumentedHtmlDoc(inlined, {
    id: 'p1',
    title: 'Home',
    route: '/',
    kind: 'html',
    code: inlined,
    linkedTableIds: [],
  }, ecom);
  assert.ok(instrumented.includes('jarvis_highlight_anchor'));
  assert.ok(instrumented.includes('MutationObserver'));
});

test('Dynamic import extraction, App Router extraction, and case-insensitive resolution handle complex React folders', () => {
  const files: AnalyzedSourceFile[] = [
    {
      path: 'full stack e-commerce/client/src/App.tsx',
      content: `
        import { BrowserRouter, Routes, Route } from 'react-router-dom';
        import AuthPage from './pages/AuthPage';
        import ProductsPage from './pages/ProductsPage';
        export default function App() {
          return (
            <BrowserRouter>
              <Routes>
                <Route path="/" element={<ProductsPage />} />
                <Route path="/login" element={<AuthPage />} />
                <Route path="/products/:id" element={<ProductsPage />} />
              </Routes>
            </BrowserRouter>
          );
        }
      `,
      size: 320,
    },
    {
      path: 'full stack e-commerce/client/src/pages/AuthPage.tsx',
      content: `
        import { useSearchParams, Link } from 'react-router-dom';
        import { useToast } from '../context/ToastContext';
        export default function AuthPage() {
          const [sp] = useSearchParams();
          const { showToast } = useToast();
          return <form><button type="submit">Login {sp.get('mode')}</button></form>;
        }
      `,
      size: 280,
    },
    {
      path: 'full stack e-commerce/client/src/pages/ProductsPage.tsx',
      content: 'export default function ProductsPage() { return <button>Add to Cart</button>; }',
      size: 90,
    },
    {
      path: 'full stack e-commerce/client/src/context/toastContext.tsx',
      content: 'export function useToast() { return { showToast: () => {} }; }',
      size: 70,
    },
  ];

  const fileMap = new Map(files.map((f) => [f.path, f.content]));
  assert.equal(
    resolveVirtualImport(
      'full stack e-commerce/client/src/pages/AuthPage.tsx',
      '../context/ToastContext',
      fileMap
    ),
    'full stack e-commerce/client/src/context/toastContext.tsx'
  );
  assert.equal(
    resolveVirtualImport(
      'full stack e-commerce/client/src/pages/AuthPage.tsx',
      'context/ToastContext',
      fileMap
    ),
    'full stack e-commerce/client/src/context/toastContext.tsx'
  );

  const bindings = collectImportedNamedBindings(files);
  assert.ok(bindings.get('react-router-dom')?.includes('useSearchParams'));
  assert.ok(bindings.get('../context/ToastContext')?.includes('useToast'));

  const appRoutes = extractAppRoutes(files);
  assert.ok(appRoutes.some((r) => r.path === '/login' && r.componentName === 'AuthPage'));
  assert.ok(appRoutes.some((r) => r.path === '/products/1' && r.componentName === 'ProductsPage'));

  const ecom = createEcommerceStarterProject();
  const pages = extractPreviewPages(ecom, files);
  const loginPage = pages.find((p) => p.route === '/login');
  assert.ok(loginPage);
  assert.equal(loginPage.bundleEntryPath, 'full stack e-commerce/client/src/App.tsx');
  assert.equal(loginPage.sourcePath, 'full stack e-commerce/client/src/pages/AuthPage.tsx');

  const doc = buildInstrumentedHtmlDoc('<html><body></body></html>', loginPage, ecom);
  assert.ok(doc.includes('jarvis_internal_route'));
  assert.ok(doc.includes('DB_TABLES'));
});

test('CRA .js JSX projects, reversed HTML link attrs, CSS url() images, and sandbox storage polyfills work cleanly', () => {
  const craFiles: AnalyzedSourceFile[] = [
    {
      path: 'cra-app/public/index.html',
      content: '<!doctype html><html><body><div id="root"></div></body></html>',
      size: 62,
    },
    {
      path: 'cra-app/src/index.js',
      content: 'import React from "react"; import App from "./App";',
      size: 52,
    },
    {
      path: 'cra-app/src/App.js',
      content: `
        import React from 'react';
        import { Routes, Route } from 'react-router-dom';
        import Catalog from './pages/Catalog';
        export default function App() {
          return <Routes><Route path="/" element={<Catalog />} /><Route path="/orders" element={<Catalog />} /></Routes>;
        }
      `,
      size: 230,
    },
    {
      path: 'cra-app/src/pages/Catalog.js',
      content: `
        import React from 'react';
        export default function Catalog() { return <button className="btn">Buy Now</button>; }
      `,
      size: 110,
    },
  ];

  const ecom = createEcommerceStarterProject();
  const craPages = extractPreviewPages(ecom, craFiles);
  assert.ok(craPages.length >= 2);
  assert.equal(craPages[0].kind, 'react');
  assert.equal(craPages[0].sourcePath, 'cra-app/src/App.js');
  assert.ok(!craPages.some((p) => p.sourcePath === 'cra-app/public/index.html'));

  const htmlFiles: AnalyzedSourceFile[] = [
    {
      path: 'shop-html/index.html',
      content: '<html><head><link href="css/main.css" rel="stylesheet"></head><body><button>Pay</button><script defer src="js/app.js"></script></body></html>',
      size: 135,
    },
    {
      path: 'shop-html/css/main.css',
      content: '.hero { background-image: url("../img/banner.png"); }',
      size: 54,
    },
    {
      path: 'shop-html/js/app.js',
      content: 'window.ready = true;',
      size: 20,
    },
    {
      path: 'shop-html/img/banner.png',
      content: '',
      size: 12,
      imageDataUrl: 'data:image/png;base64,BANNER',
    },
  ];
  const inlined = inlineHtmlFolderAssets(htmlFiles[0].content, 'shop-html/index.html', htmlFiles);
  assert.ok(inlined.includes('data:image/png;base64,BANNER'));
  assert.ok(inlined.includes('window.ready = true;'));

  const doc = buildInstrumentedHtmlDoc(inlined, {
    id: 'page_html_1',
    title: 'Home',
    route: '/',
    kind: 'html',
    code: inlined,
    linkedTableIds: [],
  }, ecom);
  const polyIdx = doc.indexOf('jarvis-sandbox-polyfills');
  const scriptIdx = doc.indexOf('window.ready = true;');
  assert.ok(polyIdx > 0 && scriptIdx > polyIdx);
  assert.ok(doc.includes('jarvis_preview_height'));
  assert.ok(doc.includes('page_html_1'));
});

test('Live Preview live typing, login email/password sync, column auto-creation, and custom UI-to-column wires work end-to-end', async () => {
  const { applyLivePreviewValuesToTable } = await import('./livePreviewBuilder');
  const uni = createDefaultUniversityProject();
  const baseTable = uni.tables[0];

  // 1. Typing Email ID in UI creates/populates missing email column live in a draft row
  const draft1 = applyLivePreviewValuesToTable(
    baseTable,
    { email: 'alice@example.com' },
    { fallbackRowId: 'draft_1', autoCreateMissingColumns: true }
  );
  assert.equal(draft1.rowId, 'draft_1');
  assert.ok(draft1.createdColumns.includes('email'));
  const emailCol = draft1.nextTable.columns.find((c) => c.name === 'email')!;
  assert.equal(draft1.nextTable.rows.find((r) => r.id === 'draft_1')?.values[emailCol.id], 'alice@example.com');

  // 2. Typing Password updates the SAME draft row cleanly (preserving email)
  const draft2 = applyLivePreviewValuesToTable(
    draft1.nextTable,
    { password: 'superSecret123' },
    { existingRowId: draft1.rowId, autoCreateMissingColumns: true }
  );
  assert.equal(draft2.rowId, 'draft_1');
  assert.equal(draft2.nextTable.rows.length, draft1.nextTable.rows.length);
  const passCol = draft2.nextTable.columns.find((c) => c.name === 'password')!;
  const updatedRow = draft2.nextTable.rows.find((r) => r.id === 'draft_1')!;
  assert.equal(updatedRow.values[emailCol.id], 'alice@example.com');
  assert.equal(updatedRow.values[passCol.id], 'superSecret123');

  // 3. Explicit custom wire columnOverrides route value straight to wired target column
  const targetCol = draft2.nextTable.columns[1];
  const wired = applyLivePreviewValuesToTable(
    draft2.nextTable,
    {},
    {
      fallbackRowId: 'committed_wire_1',
      columnOverrides: { [targetCol.id]: 'wired@domain.io' },
    }
  );
  assert.equal(
    wired.nextTable.rows.find((r) => r.id === 'committed_wire_1')?.values[targetCol.id],
    'wired@domain.io'
  );

  // 4. Bridge HTML exposes individual inputs inside <form> + live input events + custom wire bindings
  const instrumentedLogin = buildInstrumentedHtmlDoc(
    '<form><input type="email" placeholder="Email" /><input type="password" placeholder="Password" /><button>Login</button></form>',
    { id: 'pg_login', title: 'Login', route: '/login', kind: 'html', code: '', linkedTableIds: [wired.nextTable.id] },
    { ...uni, tables: [wired.nextTable] }
  );
  assert.ok(instrumentedLogin.includes('jarvis_preview_live_input'));
  assert.ok(instrumentedLogin.includes('collectFieldsFromContainer'));
  assert.ok(instrumentedLogin.includes('jarvis_db_sync'));

  const projWithWire = {
    ...uni,
    tables: [wired.nextTable],
    previewWires: [
      {
        id: 'pw_1',
        pageRoute: '/login',
        anchorId: 'el_input_email_0',
        anchorLabel: 'Email',
        anchorTag: 'input' as const,
        fieldKey: 'email',
        tableId: wired.nextTable.id,
        columnId: emailCol.id,
        createdAt: new Date().toISOString(),
      },
    ],
  };
  const resolved = resolveBindingsForPage(
    { id: 'pg_login', title: 'Login', route: '/login', kind: 'html', code: '', linkedTableIds: [wired.nextTable.id] },
    projWithWire,
    [
      {
        anchorId: 'el_input_email_0',
        label: 'Email',
        tag: 'input',
        route: '/login',
        fieldKey: 'email',
        inputType: 'email',
        rect: { top: 20, left: 20, width: 200, height: 34 },
      },
    ]
  );
  const customBinding = resolved.find((b) => b.isCustom);
  assert.ok(customBinding);
  assert.equal(customBinding?.columnId, emailCol.id);
  assert.equal(customBinding?.columnName, 'email');
});

test('Strict single-column wire isolation, connected zip export, unified Fix & Secure, and Live Voice preview tools', async () => {
  const { applyLivePreviewValuesToTable } = await import('./livePreviewBuilder');
  const uni = createDefaultUniversityProject();
  const students = uni.tables[0];
  const emailCol = students.columns.find((c) => c.name.toLowerCase().includes('email')) ?? students.columns[1];
  const beforeColCount = students.columns.length;

  // 1. Strict single-column isolation: ONLY columnOverrides writes; extra fields in rowDataMap are ignored & never auto-created
  const strictRes = applyLivePreviewValuesToTable(
    students,
    { password_secret: 'abc123', extra_unwired: 'should_not_leak' },
    {
      fallbackRowId: 'strict_row_1',
      columnOverrides: { [emailCol.id]: 'strict@uni.edu' },
      strictWiredOnly: true,
      autoCreateMissingColumns: true,
    }
  );
  assert.equal(strictRes.createdColumns.length, 0);
  assert.equal(strictRes.nextTable.columns.length, beforeColCount);
  const strictRow = strictRes.nextTable.rows.find((r) => r.id === 'strict_row_1');
  assert.equal(strictRow?.values[emailCol.id], 'strict@uni.edu');

  // 2. Unified Fix & Secure cleans dangling previewWires, keeps valid wires, adds missing PK, and passes pentest vectors
  const projToHarden = {
    ...uni,
    tables: [
      ...uni.tables,
      {
        id: 'tbl_raw_auth',
        name: 'RawAuth',
        position: { x: 0, y: 0 },
        width: 300,
        bgColor: '#0f172a',
        borderColor: '#334155',
        accentColor: '#38bdf8',
        textAlign: 'left' as const,
        columns: [
          {
            id: 'col_raw_pass',
            name: 'password',
            dataType: 'VARCHAR(255)' as const,
            isPrimaryKey: false,
            isForeignKey: false,
            isUnique: false,
            isNotNull: false,
            isAutoIncrement: false,
            isIndexed: false,
          },
        ],
        rows: [],
      },
    ],
    previewWires: [
      {
        id: 'pw_valid',
        pageRoute: '/login',
        anchorId: 'btn_1',
        anchorLabel: 'Email',
        anchorTag: 'input' as const,
        fieldKey: 'email',
        tableId: students.id,
        columnId: emailCol.id,
        createdAt: new Date().toISOString(),
      },
      {
        id: 'pw_broken',
        pageRoute: '/login',
        anchorId: 'btn_2',
        anchorLabel: 'Ghost',
        anchorTag: 'button' as const,
        tableId: 'tbl_does_not_exist',
        columnId: 'col_missing',
        createdAt: new Date().toISOString(),
      },
    ],
  };

  const fixReport = runUnifiedFixAndHarden(projToHarden, []);
  assert.equal(fixReport.removedBrokenWires, 1);
  assert.equal(fixReport.project.previewWires?.length, 1);
  assert.equal(fixReport.project.previewWires?.[0].id, 'pw_valid');
  assert.equal(fixReport.vectorsChecked, 6);
  assert.ok(fixReport.vectorsPatched >= 5);
  assert.ok(
    fixReport.project.tables.find((t) => t.id === 'tbl_raw_auth')?.columns.some((c) => c.isPrimaryKey)
  );

  // 3. Connected full-stack Zip exporter bundles Express server, schema.sql, db-connections.json, and injects bridge
  const importedFiles: AnalyzedSourceFile[] = [
    {
      path: 'web/login.html',
      content: '<html><body><form><input name="email"/><button type="submit">Go</button></form></body></html>',
      size: 92,
    },
  ];
  const zipEntries = buildConnectedZipEntries(fixReport.project, importedFiles);
  assert.ok(zipEntries['package.json'].includes('express'));
  assert.ok(zipEntries['database/schema.sql'].includes('CREATE TABLE'));
  assert.ok(zipEntries['server.js'].includes('/api/tables/:tableName'));
  assert.ok(zipEntries['public/db-client-bridge.js'].includes('WIRE_MAPPINGS'));
  assert.ok(zipEntries['public/web/login.html'].includes('/db-client-bridge.js'));
  assert.ok(zipEntries['db-connections.json'].includes('pw_valid'));

  const zipRes = await buildConnectedProjectZipBlob(fixReport.project, importedFiles);
  assert.ok(zipRes.blob.size > 200);
  const headerBytes = new Uint8Array(await zipRes.blob.slice(0, 2).arrayBuffer());
  assert.equal(String.fromCharCode(headerBytes[0], headerBytes[1]), 'PK');

  // 4. Live Voice Preview tools & system instruction with previewContext
  const sysInstr = buildVoiceSystemInstruction(fixReport.project, 'auto', {
    importedFiles: ['web/login.html'],
    pages: [{ route: '/login', title: 'Login' }],
    anchors: [{ pageRoute: '/login', anchorId: 'in_email', label: 'Email', tag: 'input', fieldKey: 'email' }],
  });
  assert.ok(sysInstr.includes('connect_ui_to_column'));
  assert.ok(sysInstr.includes('web/login.html'));

  const wireToolRes = executeVoiceToolAction(fixReport.project, 'connect_ui_to_column', {
    tableName: students.name,
    columnName: emailCol.name,
    uiTarget: 'Email',
    pageRoute: '/login',
  });
  assert.equal(wireToolRes.ok, true);
  assert.ok(wireToolRes.uiEffects?.some((e) => e.type === 'connect_ui_wire'));

  const testToolRes = executeVoiceToolAction(fixReport.project, 'test_live_preview_data', {
    valuesJson: '{"email":"voice@test.com"}',
    pageRoute: '/login',
    submit: true,
  });
  assert.equal(testToolRes.ok, true);
  assert.ok(testToolRes.uiEffects?.some((e) => e.type === 'test_live_preview'));

  const fixToolRes = executeVoiceToolAction(fixReport.project, 'run_fix_errors_and_security', {});
  assert.equal(fixToolRes.ok, true);
  assert.ok(fixToolRes.uiEffects?.some((e) => e.type === 'fix_and_harden'));

  const zipToolRes = executeVoiceToolAction(fixReport.project, 'export_project_zip', {});
  assert.equal(zipToolRes.ok, true);
  assert.ok(zipToolRes.uiEffects?.some((e) => e.type === 'export_zip'));

  const delToolRes = executeVoiceToolAction(fixReport.project, 'delete_imported_file', {
    filePath: 'web/login.html',
  });
  assert.equal(delToolRes.ok, true);
  assert.ok(delToolRes.uiEffects?.some((e) => e.type === 'delete_imported_file'));
});

test('Auto-connecting wires attach only to matching DB tables and never spam every UI button', () => {
  const ecom = createEcommerceStarterProject();
  // Add a dedicated LoginUsers table alongside Products/Orders/Customers
  const loginTable = {
    id: 'tbl_login_users',
    name: 'LoginUsers',
    position: { x: 0, y: 0 },
    width: 300,
    bgColor: '#0f172a',
    borderColor: '#334155',
    accentColor: '#22d3ee',
    textAlign: 'left' as const,
    columns: [
      { id: 'lu_id', name: 'id', dataType: 'INT' as const, isPrimaryKey: true, isForeignKey: false, isUnique: true, isNotNull: true, isAutoIncrement: true, isIndexed: true },
      { id: 'lu_email', name: 'email', dataType: 'VARCHAR(255)' as const, isPrimaryKey: false, isForeignKey: false, isUnique: true, isNotNull: true, isAutoIncrement: false, isIndexed: true },
      { id: 'lu_pass', name: 'password', dataType: 'VARCHAR(255)' as const, isPrimaryKey: false, isForeignKey: false, isUnique: false, isNotNull: true, isAutoIncrement: false, isIndexed: false },
    ],
    rows: [],
  };
  const proj = { ...ecom, tables: [...ecom.tables, loginTable] };

  // 1. Login page matches ONLY LoginUsers (not Products/Orders/etc.)
  const loginPages = extractPreviewPages(proj, [
    {
      path: 'src/pages/LoginPage.html',
      content: '<form><input name="email"/><input name="password"/><button>Sign In</button><button>Cancel</button><button>Forgot Password</button><button>Back to Home</button></form>',
      size: 160,
    },
  ]);
  assert.deepEqual(loginPages[0].linkedTableIds, ['tbl_login_users']);

  const loginBindings = resolveBindingsForPage(loginPages[0], proj, [
    { anchorId: 'btn_cancel', label: 'Cancel', tag: 'button', route: '/login', rect: { top: 10, left: 10, width: 80, height: 32 } },
    { anchorId: 'btn_forgot', label: 'Forgot Password', tag: 'button', route: '/login', tableHint: 'LoginUsers', rect: { top: 45, left: 10, width: 120, height: 32 } },
    { anchorId: 'btn_home', label: 'Back to Home', tag: 'button', route: '/login', rect: { top: 80, left: 10, width: 110, height: 32 } },
    { anchorId: 'btn_signin', label: 'Sign In', tag: 'button', route: '/login', tableHint: 'LoginUsers', rect: { top: 120, left: 10, width: 90, height: 36 } },
    { anchorId: 'in_email', label: 'Email', tag: 'input', fieldKey: 'email', route: '/login', tableHint: 'LoginUsers', rect: { top: 160, left: 10, width: 200, height: 36 } },
    { anchorId: 'form_login', label: 'Login Form', tag: 'form', route: '/login', rect: { top: 10, left: 10, width: 260, height: 220 } },
  ]);

  // Every binding must anchor directly to matching LoginUsers columns — zero lines to buttons or redundant form wrapper
  assert.ok(loginBindings.length >= 1);
  assert.ok(loginBindings.every((b) => b.tableId === 'tbl_login_users'));
  assert.ok(!loginBindings.some((b) => ['btn_cancel', 'btn_forgot', 'btn_home', 'btn_signin', 'form_login'].includes(b.anchorId)));
  assert.ok(loginBindings.some((b) => b.anchorId === 'in_email' && b.columnName === 'email'));

  // Multi-column login page assigns a unique color to every wire line
  const multiColBindings = resolveBindingsForPage(loginPages[0], proj, [
    { anchorId: 'in_email', label: 'Email', tag: 'input', fieldKey: 'email', route: '/login', tableHint: 'LoginUsers', rect: { top: 60, left: 10, width: 200, height: 36 } },
    { anchorId: 'in_pass', label: 'Password', tag: 'input', fieldKey: 'password', route: '/login', tableHint: 'LoginUsers', rect: { top: 110, left: 10, width: 200, height: 36 } },
    { anchorId: 'btn_signin', label: 'Sign In', tag: 'button', route: '/login', tableHint: 'LoginUsers', rect: { top: 160, left: 10, width: 90, height: 36 } },
    { anchorId: 'btn_cancel', label: 'Cancel', tag: 'button', route: '/login', rect: { top: 160, left: 110, width: 80, height: 36 } },
  ]);
  assert.equal(multiColBindings.length, 2);
  assert.ok(multiColBindings.some((b) => b.anchorId === 'in_email' && b.columnName === 'email'));
  assert.ok(multiColBindings.some((b) => b.anchorId === 'in_pass' && b.columnName === 'password'));
  const wireColors = new Set(multiColBindings.map((b) => b.color.toLowerCase()));
  assert.equal(wireColors.size, multiColBindings.length);

  // Even without a <form>, buttons are excluded from auto-wires while matching column inputs connect
  const noFormBindings = resolveBindingsForPage(loginPages[0], proj, [
    { anchorId: 'in_email', label: 'Email', tag: 'input', fieldKey: 'email', route: '/login', rect: { top: 20, left: 10, width: 200, height: 36 } },
    { anchorId: 'btn_signin_only', label: 'Sign In', tag: 'button', route: '/login', tableHint: 'LoginUsers', rect: { top: 70, left: 10, width: 90, height: 36 } },
  ]);
  assert.equal(noFormBindings.length, 1);
  assert.equal(noFormBindings[0].anchorId, 'in_email');
  assert.equal(noFormBindings[0].columnName, 'email');

  // 2. Unrelated About page with buttons gets ZERO auto-connecting lines (no tables[0] fallback)
  const aboutPages = extractPreviewPages(proj, [
    {
      path: 'src/pages/AboutPage.html',
      content: '<div><h1>About Us</h1><button>Learn More</button><button>Close</button></div>',
      size: 80,
    },
  ]);
  assert.deepEqual(aboutPages[0].linkedTableIds, []);
  const aboutBindings = resolveBindingsForPage(aboutPages[0], proj, [
    { anchorId: 'btn_learn', label: 'Learn More', tag: 'button', route: '/about', rect: { top: 20, left: 20, width: 100, height: 32 } },
    { anchorId: 'btn_close', label: 'Close', tag: 'button', route: '/about', rect: { top: 60, left: 20, width: 80, height: 32 } },
  ]);
  assert.equal(aboutBindings.length, 0);

  // 3. No matching login table in University schema => ZERO auto-lines on imported LoginPage
  const uni = createDefaultUniversityProject();
  const uniLoginPages = extractPreviewPages(uni, [
    {
      path: 'login.html',
      content: '<form><input name="email"/><button type="submit">Login</button></form>',
      size: 80,
    },
  ]);
  assert.deepEqual(uniLoginPages[0].linkedTableIds, []);
  const uniLoginBindings = resolveBindingsForPage(uniLoginPages[0], uni, [
    { anchorId: 'form_1', label: 'Login Form', tag: 'form', route: '/login', rect: { top: 10, left: 10, width: 220, height: 140 } },
    { anchorId: 'btn_login', label: 'Login', tag: 'button', route: '/login', rect: { top: 110, left: 10, width: 90, height: 32 } },
  ]);
  assert.equal(uniLoginBindings.length, 0);

  // 4. Bridge HTML no longer emits fallback TABLE_NAMES[0] and supports dynamic glow colorMap
  const doc = buildInstrumentedHtmlDoc('<button>Random Button</button>', uniLoginPages[0], uni);
  assert.ok(!doc.includes('return TABLE_NAMES[0];'));
  assert.ok(doc.includes('--jarvis-hl-color'));
  assert.ok(doc.includes('colorMap'));
});

test('Offline local voice command engine, Ollama loopback guard, and local salted password hash work with zero API keys', async () => {
  const ecom = createEcommerceStarterProject();

  // Offline Tamil + English commands
  const createRes = runLocalOfflineCommand('Orders table create pannu', ecom, 'auto');
  assert.equal(createRes.engine, 'local_offline');
  assert.equal(createRes.functionCalls[0]?.name, 'create_table');
  assert.equal(createRes.functionCalls[0]?.args?.tableName, 'Orders');

  const colRes = runLocalOfflineCommand('Add phone column to Customers', ecom, 'en');
  assert.equal(colRes.functionCalls[0]?.name, 'add_column');
  assert.equal(colRes.functionCalls[0]?.args?.tableName, 'Customers');
  assert.equal(colRes.functionCalls[0]?.args?.columnName, 'phone');

  const fixRes = runLocalOfflineCommand('Fix errors and security', ecom, 'en');
  assert.equal(fixRes.functionCalls[0]?.name, 'run_fix_errors_and_security');

  const dialectRes = runLocalOfflineCommand('Switch to MySQL', ecom, 'en');
  assert.equal(dialectRes.functionCalls[0]?.name, 'switch_dialect');
  assert.equal(dialectRes.functionCalls[0]?.args?.dialect, 'mysql');

  const zipRes = runLocalOfflineCommand('Export zip', ecom, 'en');
  assert.equal(zipRes.functionCalls[0]?.name, 'export_project_zip');

  // Loopback SSRF guard for Ollama URLs
  assert.equal(isLoopbackUrl('http://127.0.0.1:11434'), true);
  assert.equal(isLoopbackUrl('http://localhost:11434'), true);
  assert.equal(isLoopbackUrl('http://evil.example.com:11434'), false);
  assert.equal(normalizeOllamaUrl('http://evil.example.com:11434'), 'http://127.0.0.1:11434');

  // Salted password hash produces deterministic output and isolates salts
  const h1 = await hashLocalPassword('secret123', 'saltA');
  const h2 = await hashLocalPassword('secret123', 'saltA');
  const h3 = await hashLocalPassword('secret123', 'saltB');
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
  assert.ok(!h1.includes('secret123'));
});

test('Speech echo suppression, Tamil greeting intent, Web Speech diagnostics, and Vercel static-host bypass', () => {
  const ecom = createEcommerceStarterProject();

  // 1. Tamil greeting ("ஹலோ டாக்கிங் தமிழ்.") gets concise Tamil greeting instead of long fallback
  const taGreet = runLocalOfflineCommand('ஹலோ டாக்கிங் தமிழ்.', ecom, 'auto');
  assert.equal(taGreet.engine, 'local_offline');
  assert.equal(taGreet.functionCalls.length, 0);
  assert.ok(taGreet.text.includes('வணக்கம்'));
  assert.ok(!taGreet.text.includes('Settings-ல் Ollama'));

  // Empty project Tamil greeting suggests creating Users table
  const emptyProj = { ...ecom, tables: [] };
  const taEmptyGreet = runLocalOfflineCommand('ஹலோ டாக்கிங் தமிழ்.', emptyProj, 'ta');
  assert.ok(taEmptyGreet.text.includes('வணக்கம்'));
  assert.ok(taEmptyGreet.text.includes('Create table Users'));

  // 2. Echo detector catches exact and partial speaker-to-mic echoes in Tamil & English
  const lastSpoken =
    'ஆஃப்லைன் வாய்ஸ் ரெடியாக உள்ளது (0 டேபிள்கள்). "Create table Orders" என்று முயற்சி செய்யுங்கள்.';
  assert.equal(
    isLikelySpeechEcho('ஆஃப்லைன் வாய்ஸ் ரெடியாக உள்ளது. பூஜ்ஜியம் டேபிள்', lastSpoken),
    true
  );
  assert.equal(isLikelySpeechEcho('Create table Orders', 'Creating new table Orders.'), true);
  // Genuine new user command must NOT be suppressed as echo
  assert.equal(isLikelySpeechEcho('Add email column to Users', lastSpoken), false);
  assert.equal(isLikelySpeechEcho('Fix errors and security', 'Creating new table Orders.'), false);

  // 3. runSpeechDiagnostics safely reports capabilities without throwing in Node/non-browser contexts
  const diag = runSpeechDiagnostics('ta');
  assert.equal(diag.recommendedLang, 'ta-IN');
  assert.equal(diag.speechSynthesisSupported, false);
  assert.equal(diag.speechRecognitionSupported, false);
  assert.equal(diag.voiceCount, 0);

  // 4. Static host detection prevents /api/health 404 calls on Vercel / Netlify / Pages
  assert.equal(isStaticHostingHostname('data-x-studio.vercel.app'), true);
  assert.equal(isStaticHostingHostname('preview.netlify.app'), true);
  assert.equal(isStaticHostingHostname('app.pages.dev'), true);
  assert.equal(isStaticHostingHostname('localhost'), false);
  assert.equal(isStaticHostingHostname('127.0.0.1'), false);
  resetBackendCheckCacheForTests();
});

test('Image resolver handles slashes, URL encoding, casing, nested folders, srcset, inline styles, and unsafe protocols', () => {
  // 1. Safe URL checks block script/HTML URIs
  assert.equal(isSafeImageUrl('data:image/png;base64,AAA'), true);
  assert.equal(isSafeImageUrl('https://cdn.example.com/photo?w=400'), true);
  assert.equal(isSafeImageUrl('/assets/aistudio/logo.png'), true);
  assert.equal(isSafeImageUrl('javascript:alert(1)'), false);
  assert.equal(isSafeImageUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(sanitizeAvatarUrl('javascript:alert(1)'), undefined);
  assert.equal(sanitizeAvatarUrl('https://example.com/avatar.png'), 'https://example.com/avatar.png');

  // 2. Fuzzy asset lookup across Windows backslashes, leading ./ or /, URL encoding, casing, and nested roots
  const assets: Record<string, string> = {
    'shop/public/assets/bags/Leather Bag.PNG': 'data:image/png;base64,BAG1',
    'shop/assets/hero.webp': 'data:image/webp;base64,HERO',
  };
  assert.equal(normalizeAssetPath('.\\assets\\bags\\Leather%20Bag.PNG?v=2'), 'assets/bags/Leather Bag.PNG');
  assert.equal(resolveTableImageSrc('assets\\bags\\leather%20bag.png', assets), 'data:image/png;base64,BAG1');
  assert.equal(resolveTableImageSrc('/assets/hero.webp', assets), 'data:image/webp;base64,HERO');
  assert.equal(resolveTableImageSrc('leather bag.png', assets), 'data:image/png;base64,BAG1');
  // Root-relative static path without imageAssets entry resolves cleanly
  assert.equal(resolveTableImageSrc('/assets/aistudio/sample.png', {}), '/assets/aistudio/sample.png');
  // Query-stringed HTTPS URL without file extension renders cleanly
  assert.equal(
    resolveTableImageSrc('https://cdn.example.com/img?id=99', {}),
    'https://cdn.example.com/img?id=99'
  );
  // Unsafe URI rejected
  assert.equal(resolveTableImageSrc('javascript:alert(1)', assets), undefined);

  // 3. inlineHtmlFolderAssets resolves srcset, inline background-image style, URL-encoded spaces, and nested public/ folder
  const html = `
    <div style="background-image: url('/images/hero%20banner.png')">
      <img src="./images/Logo.PNG" srcset="/images/Logo.PNG 1x, images/hero%20banner.png 2x" />
    </div>
  `;
  const files: AnalyzedSourceFile[] = [
    { path: 'site/index.html', content: html, size: html.length },
    { path: 'site/public/images/logo.png', content: '', size: 10, imageDataUrl: 'data:image/png;base64,LOGO' },
    { path: 'site/public/images/hero banner.png', content: '', size: 10, imageDataUrl: 'data:image/png;base64,HERO2' },
  ];
  const inlined = inlineHtmlFolderAssets(html, 'site/index.html', files);
  assert.ok(inlined.includes('data:image/png;base64,LOGO'));
  assert.ok(inlined.includes('data:image/png;base64,HERO2'));
});

test('SpeechSynthesis chunking, safe busy checks, and Web Speech error recovery helpers', () => {
  // 1. Long reply splits into Chromium-safe chunks <= 120 chars
  const longText = 'First sentence is ready. '.repeat(12);
  const chunks = splitSpeechChunks(longText, 120);
  assert.ok(chunks.length >= 3);
  assert.ok(chunks.every((c) => c.length <= 120));

  // 2. Busy check returns false cleanly in Node/non-browser environment
  assert.equal(isSpeechSynthesisBusy(), false);

  // 3. Benign errors stay silent; fatal errors return calm fallback guidance in EN & TA
  assert.equal(getSpeechErrorMessage('aborted', false), null);
  assert.equal(getSpeechErrorMessage('no-speech', true), null);
  assert.ok(getSpeechErrorMessage('not-allowed', false)?.includes('permission denied'));
  assert.ok(getSpeechErrorMessage('network', false)?.includes('Chat + Local Speaker'));
  assert.ok(getSpeechErrorMessage('language-not-supported', true)?.includes('en-US'));
});

test('safeJsonFetch prevents Unexpected end of JSON input on 405 empty bodies, HTML fallbacks, and network errors', async () => {
  const originalFetch = globalThis.fetch;
  try {
    // 1. Simulated Vercel static 405 with empty body (exact bug reported by user)
    globalThis.fetch = async () =>
      new Response('', { status: 405, headers: { 'content-type': 'text/plain' } });
    const r405 = await safeJsonFetch('/api/ai/live-command', { method: 'POST' });
    assert.equal(r405.ok, false);
    assert.equal(r405.status, 405);
    assert.equal(r405.isJson, false);
    assert.ok(r405.error?.includes('405'));

    // 2. Simulated SPA HTML fallback (200 OK with index.html)
    globalThis.fetch = async () =>
      new Response('<!doctype html><html><body>SPA</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    const rHtml = await safeJsonFetch('/api/ai/status');
    assert.equal(rHtml.ok, false);
    assert.equal(rHtml.isJson, false);
    assert.equal(rHtml.data, null);

    // 3. Valid JSON response
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ ok: true, text: 'Vanakkam!' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    const rOk = await safeJsonFetch<{ ok: boolean; text: string }>('/api/ai/live-command', {
      method: 'POST',
    });
    assert.equal(rOk.ok, true);
    assert.equal(rOk.isJson, true);
    assert.equal(rOk.data?.text, 'Vanakkam!');

    // 4. Network throw
    globalThis.fetch = async () => {
      throw new TypeError('Failed to fetch');
    };
    const rErr = await safeJsonFetch('/api/ai/live-command', { method: 'POST' });
    assert.equal(rErr.ok, false);
    assert.equal(rErr.status, 0);
    assert.ok(rErr.error?.includes('Failed to fetch'));

    // 5. Vercel serverless /api/health marks WebSocket backend unavailable while /api/ai/status stays reachable!
    resetBackendCheckCacheForTests();
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.includes('/api/health')) {
        return new Response(
          JSON.stringify({ ok: true, runtime: 'vercel-serverless', websocketLive: false, geminiHttp: true }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          ok: true,
          geminiConfigured: true,
          geminiModel: 'gemini-4-hydrogen',
          runtime: 'vercel-serverless',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    };
    assert.equal(await checkBackendAvailable(), false);
    const geminiStatus = await checkGeminiHttpAvailable(true);
    assert.equal(geminiStatus.reachable, true);
    assert.equal(geminiStatus.geminiConfigured, true);
    assert.equal(geminiStatus.runtime, 'vercel-serverless');
  } finally {
    globalThis.fetch = originalFetch;
    resetBackendCheckCacheForTests();
  }
});

test('Vercel serverless API handlers (/api/health, /api/ai/status, /api/ai/live-command) return valid JSON', async () => {
  const invoke = async (
    handler: (
      req: { method?: string; body?: unknown },
      res: { statusCode: number; setHeader: (k: string, v: string) => void; end: (b?: string) => void }
    ) => void | Promise<void>,
    req: { method?: string; body?: unknown }
  ) => {
    const headers: Record<string, string> = {};
    let body = '';
    const res = {
      statusCode: 200,
      setHeader: (k: string, v: string) => {
        headers[k.toLowerCase()] = v;
      },
      end: (b?: string) => {
        body = b || '';
      },
    };
    await handler(req, res);
    return { status: res.statusCode, headers, json: body ? JSON.parse(body) : null };
  };

  const hGet = await invoke(healthHandler, { method: 'GET' });
  assert.equal(hGet.status, 200);
  assert.equal(hGet.json?.ok, true);
  assert.equal(hGet.json?.runtime, 'vercel-serverless');
  assert.equal(hGet.json?.websocketLive, false);

  const hPost = await invoke(healthHandler, { method: 'POST' });
  assert.equal(hPost.status, 405);
  assert.equal(hPost.json?.ok, false);

  const prevKey = process.env.GEMINI_API_KEY;
  try {
    delete process.env.GEMINI_API_KEY;
    const sRes = await invoke(aiStatusHandler, { method: 'GET' });
    assert.equal(sRes.status, 200);
    assert.equal(sRes.json?.ok, true);
    assert.equal(sRes.json?.geminiConfigured, false);
    assert.equal(sRes.json?.geminiModel, 'gemini-3.5-flash-lite');
    assert.equal(sRes.json?.ttsModel, 'gemini-3.8-flash-lite-tts');

    const lcGet = await invoke(liveCommandHandler, { method: 'GET' });
    assert.equal(lcGet.status, 405);
    assert.equal(lcGet.json?.ok, false);

    const lcEmpty = await invoke(liveCommandHandler, { method: 'POST', body: { prompt: '   ' } });
    assert.equal(lcEmpty.status, 400);
    assert.equal(lcEmpty.json?.ok, false);

    const lcNoKey = await invoke(liveCommandHandler, { method: 'POST', body: { prompt: 'Create table Orders' } });
    assert.equal(lcNoKey.status, 503);
    assert.equal(lcNoKey.json?.ok, false);
    assert.ok(String(lcNoKey.json?.error || '').includes('GEMINI_API_KEY'));

    const ttsGet = await invoke(ttsHandler, { method: 'GET' });
    assert.equal(ttsGet.status, 405);
    assert.equal(ttsGet.json?.ok, false);

    const ttsEmpty = await invoke(ttsHandler, { method: 'POST', body: { text: '   ' } });
    assert.equal(ttsEmpty.status, 400);
    assert.equal(ttsEmpty.json?.ok, false);

    const ttsNoKey = await invoke(ttsHandler, { method: 'POST', body: { text: 'Vanakkam' } });
    assert.equal(ttsNoKey.status, 503);
    assert.equal(ttsNoKey.json?.code, 'MISSING_API_KEY');
  } finally {
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    else delete process.env.GEMINI_API_KEY;
  }
});

test('Voice delete tools clean up previewWires and match fuzzy Tamil/singular-plural table names', () => {
  const base = createEcommerceStarterProject();
  const firstTbl =
    base.tables.find((t) => /^(users|customers)$/i.test(t.name)) ?? base.tables[0];
  const ordersTbl =
    base.tables.find((t) => /^orders$/i.test(t.name)) ?? base.tables[1];
  assert.ok(firstTbl && ordersTbl && firstTbl.id !== ordersTbl.id);
  const emailCol =
    firstTbl.columns.find((c) => /email/i.test(c.name)) ?? firstTbl.columns[1] ?? firstTbl.columns[0];
  const pkCol = firstTbl.columns[0];
  const nowIso = new Date().toISOString();

  const withWires = {
    ...base,
    previewWires: [
      {
        id: 'w_user_email',
        pageRoute: '/login',
        anchorId: 'a_email',
        anchorLabel: 'Email',
        anchorTag: 'input' as const,
        anchorKind: 'input' as const,
        tableId: firstTbl.id,
        columnId: emailCol.id,
        color: '#8b5cf6',
        createdAt: nowIso,
      },
      {
        id: 'w_user_id',
        pageRoute: '/login',
        anchorId: 'a_id',
        anchorLabel: 'User ID',
        anchorTag: 'input' as const,
        anchorKind: 'input' as const,
        tableId: firstTbl.id,
        columnId: pkCol.id,
        color: '#22c55e',
        createdAt: nowIso,
      },
      {
        id: 'w_order_total',
        pageRoute: '/checkout',
        anchorId: 'a_total',
        anchorLabel: 'Total',
        anchorTag: 'input' as const,
        anchorKind: 'input' as const,
        tableId: ordersTbl.id,
        color: '#06b6d4',
        createdAt: nowIso,
      },
    ],
  };

  // 1. delete_column removes only matching column wire (and matches singular + "table" suffix)
  const singularFirst = firstTbl.name.replace(/s$/i, '');
  const colDel = executeVoiceToolAction(withWires, 'delete_column', {
    tableName: `${singularFirst} table`,
    columnName: emailCol.name,
  });
  assert.equal(colDel.ok, true);
  assert.equal(colDel.project?.previewWires?.length, 2);
  assert.ok(!colDel.project?.previewWires?.some((w) => w.id === 'w_user_email'));

  // 2. delete_table matches singular spoken name ("order") and Tamil suffix ("<name> டேபிளை")
  const ordDel = executeVoiceToolAction(colDel.project!, 'delete_table', {
    tableName: ordersTbl.name.replace(/s$/i, ''),
  });
  assert.equal(ordDel.ok, true);
  assert.ok(!ordDel.project?.tables.some((t) => t.id === ordersTbl.id));
  assert.ok(!ordDel.project?.previewWires?.some((w) => w.tableId === ordersTbl.id));

  const firstDel = executeVoiceToolAction(ordDel.project!, 'delete_table', {
    tableName: `${firstTbl.name} டேபிளை`,
  });
  assert.equal(firstDel.ok, true);
  assert.ok(!firstDel.project?.tables.some((t) => t.id === firstTbl.id));
  assert.equal(firstDel.project?.previewWires?.length, 0);

  // 3. clear_all_tables clears all tables, relationships, indexes, and previewWires
  const cleared = executeVoiceToolAction(withWires, 'clear_all_tables', {});
  assert.equal(cleared.ok, true);
  assert.equal(cleared.project?.tables.length, 0);
  assert.equal(cleared.project?.relationships.length, 0);
  assert.equal(cleared.project?.previewWires?.length, 0);
});





