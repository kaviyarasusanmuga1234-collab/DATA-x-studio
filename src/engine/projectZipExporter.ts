import JSZip from 'jszip';
import type { DatabaseProject } from '../types/schema';
import type { AnalyzedSourceFile } from './projectAuditor';
import { generateHtmlPreview } from './codeConverter';
import { generateFullSql } from './sqlGenerator';

function slugifyTable(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'table';
}

function escapeSqlLiteral(val: unknown): string {
  if (val === null || val === undefined || val === '') return 'NULL';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : 'NULL';
  if (typeof val === 'boolean') return val ? '1' : '0';
  return `'${String(val).replace(/'/g, "''")}'`;
}

export function generateSeedSql(project: DatabaseProject): string {
  const lines: string[] = [
    `-- Seed Data for ${project.name} (${project.dialect.toUpperCase()})`,
    `-- Generated at ${new Date().toISOString()}`,
    '',
  ];

  for (const tbl of project.tables) {
    if (tbl.rows.length === 0 || tbl.columns.length === 0) continue;
    lines.push(`-- Rows for ${tbl.name}`);
    const colNames = tbl.columns.map((c) => c.name).join(', ');
    for (const row of tbl.rows) {
      const vals = tbl.columns.map((c) => escapeSqlLiteral(row.values[c.id])).join(', ');
      lines.push(`INSERT INTO ${tbl.name} (${colNames}) VALUES (${vals});`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

function buildDbClientBridgeJs(project: DatabaseProject): string {
  const wireMap = (project.previewWires ?? []).map((w) => {
    const tbl = project.tables.find((t) => t.id === w.tableId);
    const col = tbl?.columns.find((c) => c.id === w.columnId);
    return {
      route: w.pageRoute,
      anchorId: w.anchorId,
      anchorLabel: w.anchorLabel,
      fieldKey: w.fieldKey,
      tableName: tbl?.name ?? '',
      columnName: col?.name ?? '',
    };
  });

  return `(function () {
  var WIRE_MAPPINGS = ${JSON.stringify(wireMap, null, 2)};
  var DEFAULT_TABLE = ${JSON.stringify(project.tables[0]?.name ?? '')};

  function resolveTableForForm(form) {
    var attr = form.getAttribute('data-db-table');
    if (attr) return attr;
    var path = (window.location.pathname || '/').toLowerCase();
    var wire = WIRE_MAPPINGS.find(function (w) { return w.route.toLowerCase() === path && w.tableName; });
    return wire ? wire.tableName : DEFAULT_TABLE;
  }

  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || form.tagName !== 'FORM') return;
    e.preventDefault();
    var tableName = resolveTableForForm(form);
    if (!tableName) return;

    var payload = {};
    var fd = new FormData(form);
    fd.forEach(function (val, key) {
      var wire = WIRE_MAPPINGS.find(function (w) {
        return w.fieldKey && w.fieldKey.toLowerCase() === String(key).toLowerCase() && w.columnName;
      });
      payload[wire ? wire.columnName : key] = String(val);
    });

    fetch('/api/tables/' + encodeURIComponent(tableName), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        window.dispatchEvent(new CustomEvent('db-row-saved', { detail: { tableName: tableName, data: data } }));
      })
      .catch(function (err) {
        console.error('Database save failed:', err);
      });
  });
})();
`;
}

function buildGeneratedExpressServer(project: DatabaseProject): string {
  const initialData = project.tables.map((t) => ({
    name: t.name,
    columns: t.columns.map((c) => c.name),
    rows: t.rows.map((r) => {
      const obj: Record<string, unknown> = { id: r.id };
      t.columns.forEach((c) => {
        obj[c.name] = r.values[c.id] ?? '';
      });
      return obj;
    }),
  }));

  return `import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const STORE_FILE = path.join(__dirname, 'database', 'live-data.json');
const INITIAL_TABLES = ${JSON.stringify(initialData, null, 2)};

function readStore() {
  if (!fs.existsSync(STORE_FILE)) {
    fs.writeFileSync(STORE_FILE, JSON.stringify(INITIAL_TABLES, null, 2));
  }
  return JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'));
}

function writeStore(tables) {
  fs.writeFileSync(STORE_FILE, JSON.stringify(tables, null, 2));
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, dialect: ${JSON.stringify(project.dialect)}, project: ${JSON.stringify(project.name)} });
});

app.get('/api/tables/:tableName', (req, res) => {
  const tables = readStore();
  const tbl = tables.find((t) => t.name.toLowerCase() === String(req.params.tableName).toLowerCase());
  if (!tbl) return res.status(404).json({ error: 'Table not found' });
  res.json({ table: tbl.name, rows: tbl.rows });
});

app.post('/api/tables/:tableName', (req, res) => {
  const tables = readStore();
  const tbl = tables.find((t) => t.name.toLowerCase() === String(req.params.tableName).toLowerCase());
  if (!tbl) return res.status(404).json({ error: 'Table not found' });
  const row = { id: 'row_' + Date.now(), ...(req.body || {}) };
  tbl.rows.push(row);
  writeStore(tables);
  res.status(201).json({ ok: true, table: tbl.name, row });
});

app.listen(PORT, () => {
  console.log(\`Connected full-stack server running at http://localhost:\${PORT}\`);
});
`;
}

export function buildConnectedZipEntries(
  project: DatabaseProject,
  analyzedFiles: AnalyzedSourceFile[] = []
): Record<string, string> {
  const slug = slugifyTable(project.name);
  const files: Record<string, string> = {};

  files['package.json'] = JSON.stringify(
    {
      name: `${slug}-connected-app`,
      version: '1.0.0',
      private: true,
      type: 'module',
      scripts: {
        start: 'node server.js',
      },
      dependencies: {
        express: '^4.21.2',
      },
    },
    null,
    2
  );

  files['.env.example'] = [
    'PORT=3000',
    `DB_DIALECT=${project.dialect}`,
    `DATABASE_URL=./database/${slug}.sqlite`,
    '',
  ].join('\n');

  files['database/schema.sql'] = generateFullSql(project);
  files['database/seed.sql'] = generateSeedSql(project);
  files['db-connections.json'] = JSON.stringify(
    {
      projectName: project.name,
      dialect: project.dialect,
      exportedAt: new Date().toISOString(),
      tables: project.tables.map((t) => ({
        id: t.id,
        name: t.name,
        pageRoute: t.pageRoute ?? '/',
        columns: t.columns.map((c) => ({
          id: c.id,
          name: c.name,
          dataType: c.dataType,
          isPrimaryKey: c.isPrimaryKey,
          isForeignKey: c.isForeignKey,
          isUnique: c.isUnique,
          isNotNull: c.isNotNull,
          isIndexed: c.isIndexed,
        })),
        rowCount: t.rows.length,
      })),
      relationships: project.relationships,
      previewWires: (project.previewWires ?? []).map((w) => {
        const tbl = project.tables.find((t) => t.id === w.tableId);
        const col = tbl?.columns.find((c) => c.id === w.columnId);
        return {
          ...w,
          tableName: tbl?.name ?? '',
          columnName: col?.name ?? '',
        };
      }),
    },
    null,
    2
  );

  files['server.js'] = buildGeneratedExpressServer(project);
  files['public/db-client-bridge.js'] = buildDbClientBridgeJs(project);

  if (analyzedFiles.length > 0) {
    for (const src of analyzedFiles) {
      const cleanPath = src.path.replace(/^\/+/, '');
      const destPath = cleanPath.startsWith('public/') ? cleanPath : `public/${cleanPath}`;
      if (/\.html?$/i.test(cleanPath)) {
        const bridgeTag = '<script src="/db-client-bridge.js"></script>';
        files[destPath] = /<\/body>/i.test(src.content)
          ? src.content.replace(/<\/body>/i, `  ${bridgeTag}\n</body>`)
          : `${src.content}\n${bridgeTag}`;
      } else {
        files[destPath] = src.content;
      }
    }
  } else {
    const rawHtml = generateHtmlPreview(project);
    const bridgeTag = '<script src="/db-client-bridge.js"></script>';
    files['public/index.html'] = /<\/body>/i.test(rawHtml)
      ? rawHtml.replace(/<\/body>/i, `  ${bridgeTag}\n</body>`)
      : `${rawHtml}\n${bridgeTag}`;
  }

  files['README.md'] = `# ${project.name} — Connected Full-Stack Export

## Included Artifacts
- \`database/schema.sql\` — Full ${project.dialect.toUpperCase()} DDL script (${project.tables.length} tables)
- \`database/seed.sql\` — Initial data rows exported from Live Preview
- \`db-connections.json\` — UI Input/Button ↔ Table.Column live wire connections (${(project.previewWires ?? []).length} custom wires)
- \`server.js\` — Express REST backend connecting UI forms to \`/api/tables/:tableName\`
- \`public/\` — Imported & live-wired UI files ready to serve

## Quick Start
\`\`\`bash
npm install
npm start
\`\`\`
`;

  return files;
}

export async function buildConnectedProjectZipBlob(
  project: DatabaseProject,
  analyzedFiles: AnalyzedSourceFile[] = []
): Promise<{ blob: Blob; filename: string; fileCount: number; paths: string[] }> {
  const zip = new JSZip();
  const entries = buildConnectedZipEntries(project, analyzedFiles);
  const paths = Object.keys(entries);

  for (const [filePath, content] of Object.entries(entries)) {
    zip.file(filePath, content);
  }

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  const slug = slugifyTable(project.name);
  return {
    blob,
    filename: `${slug}_fullstack_connected.zip`,
    fileCount: paths.length,
    paths,
  };
}

export function triggerZipBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
