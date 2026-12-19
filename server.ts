import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import initSqlJs from 'sql.js';
import {
  GoogleGenAI,
  Modality,
  Type,
  type Content,
  type FunctionDeclaration,
  type LiveServerMessage,
  type Schema,
} from '@google/genai';
import { WebSocketServer, type WebSocket } from 'ws';
import dotenv from 'dotenv';
import { createDefaultUniversityProject, createEcommerceStarterProject } from './src/engine/schemaPresets';
import { generateFullSql, generateExecutableSqliteSetup, getSqlDownloadFilename } from './src/engine/sqlGenerator';
import { generateCsvExport, generateJsonExport } from './src/engine/codeConverter';
import { hardenDatabaseProject } from './src/engine/securityPentester';
import { executeVoiceToolAction, VOICE_TOOL_SPECS, type VoiceToolParamSchema } from './src/engine/voiceActions';
import { tryExecuteMysqlAdminCommand } from './src/engine/mysqlServer';
import {
  collectImportedNamedBindings,
  findProjectEntryFile,
  normalizeVirtualPath,
  resolveVirtualImport,
} from './src/engine/previewBundler';
import type { DatabaseProject, LiveActivityEvent } from './src/types/schema';

dotenv.config();

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

function toGenAiSchema(spec: VoiceToolParamSchema): Schema {
  const typeMap: Record<VoiceToolParamSchema['type'], Type> = {
    OBJECT: Type.OBJECT,
    STRING: Type.STRING,
    BOOLEAN: Type.BOOLEAN,
    NUMBER: Type.NUMBER,
    ARRAY: Type.ARRAY,
  };
  const schema: Schema = {
    type: typeMap[spec.type],
    ...(spec.description ? { description: spec.description } : {}),
    ...(spec.enum ? { enum: spec.enum } : {}),
    ...(spec.required ? { required: spec.required } : {}),
  };
  if (spec.properties) {
    schema.properties = Object.fromEntries(
      Object.entries(spec.properties).map(([k, v]) => [k, toGenAiSchema(v)])
    );
  }
  if (spec.items) {
    schema.items = toGenAiSchema(spec.items);
  }
  return schema;
}

const VOICE_FUNCTION_DECLARATIONS: FunctionDeclaration[] = VOICE_TOOL_SPECS.map((tool) => ({
  name: tool.name,
  description: tool.description,
  parameters: toGenAiSchema(tool.parameters),
}));

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.join(__dirname, 'data');
const PROJECTS_FILE = path.join(DATA_DIR, 'projects.json');

let sqlJsPromise: ReturnType<typeof initSqlJs> | null = null;
function getSqlJs() {
  if (!sqlJsPromise) {
    sqlJsPromise = initSqlJs({
      locateFile: (file: string) =>
        path.join(__dirname, 'node_modules', 'sql.js', 'dist', file),
    });
  }
  return sqlJsPromise;
}

function ensureProjectsFile(): DatabaseProject[] {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(PROJECTS_FILE)) {
    const initial = [createDefaultUniversityProject(), createEcommerceStarterProject()];
    fs.writeFileSync(PROJECTS_FILE, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(PROJECTS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0
      ? parsed
      : [createDefaultUniversityProject()];
  } catch {
    return [createDefaultUniversityProject()];
  }
}

function saveProjectsFile(projects: DatabaseProject[]) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(PROJECTS_FILE, JSON.stringify(projects, null, 2), 'utf-8');
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, runtime: 'express', websocketLive: true, geminiHttp: true });
  });

  app.get('/api/projects', (_req, res) => {
    const projects = ensureProjectsFile();
    res.json({ projects });
  });

  app.post('/api/projects', (req, res) => {
    const incoming = req.body?.project as DatabaseProject | undefined;
    if (!incoming || !incoming.id || !incoming.name) {
      res.status(400).json({ error: 'Invalid project payload.' });
      return;
    }
    const projects = ensureProjectsFile();
    const idx = projects.findIndex((p) => p.id === incoming.id);
    const updatedProject: DatabaseProject = {
      ...incoming,
      updatedAt: new Date().toISOString(),
    };
    if (idx >= 0) {
      projects[idx] = updatedProject;
    } else {
      projects.unshift(updatedProject);
    }
    saveProjectsFile(projects);
    res.json({ project: updatedProject, projects });
  });

  app.delete('/api/projects/:id', (req, res) => {
    const id = req.params.id;
    const projects = ensureProjectsFile();
    const filtered = projects.filter((p) => p.id !== id);
    const next = filtered.length > 0 ? filtered : [createDefaultUniversityProject()];
    saveProjectsFile(next);
    res.json({ projects: next });
  });

  app.get('/api/live-link/:projectId/:tableId/rows', (req, res) => {
    const { projectId, tableId } = req.params;
    const projects = ensureProjectsFile();
    const proj = projects.find((p) => p.id === projectId);
    const tbl = proj?.tables.find((t) => t.id === tableId);
    if (!proj || !tbl) {
      res.status(404).json({ error: 'Linked project or table not found.' });
      return;
    }
    res.json({
      projectId: proj.id,
      tableId: tbl.id,
      tableName: tbl.name,
      columns: tbl.columns.map((c) => ({ id: c.id, name: c.name, dataType: c.dataType })),
      rows: tbl.rows,
    });
  });

  app.post('/api/live-link/:projectId/:tableId/submit', (req, res) => {
    const { projectId, tableId } = req.params;
    const incomingRow = req.body?.row;
    const projects = ensureProjectsFile();
    const projIdx = projects.findIndex((p) => p.id === projectId);

    if (projIdx < 0) {
      res.status(404).json({ error: 'Target project not found. Save the project first.' });
      return;
    }

    const proj = projects[projIdx];
    const tblIdx = proj.tables.findIndex((t) => t.id === tableId);
    if (tblIdx < 0) {
      res.status(404).json({ error: 'Target table not found in project.' });
      return;
    }

    const targetTable = proj.tables[tblIdx];
    let nextRow = incomingRow;

    // Also allow external raw JSON field payloads `{ email, password, ... }` mapped by column name
    if (!nextRow && req.body && typeof req.body === 'object') {
      const values: Record<string, string | number | boolean | null> = {};
      for (const col of targetTable.columns) {
        if (col.isPrimaryKey && col.isAutoIncrement) {
          const maxNum = targetTable.rows
            .map((r) => Number(r.values[col.id]))
            .filter((n) => Number.isFinite(n));
          values[col.id] = maxNum.length > 0 ? Math.max(...maxNum) + 1 : 1;
        } else if (col.name in req.body) {
          values[col.id] = req.body[col.name] ?? null;
        } else {
          values[col.id] = null;
        }
      }
      nextRow = {
        id: `row_api_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        values,
      };
    }

    if (!nextRow || !nextRow.id || !nextRow.values) {
      res.status(400).json({ error: 'Invalid row submission payload.' });
      return;
    }

    const updatedTable = {
      ...targetTable,
      showRowsOnCanvas: true,
      rows: [...targetTable.rows, nextRow],
    };
    const updatedTables = [...proj.tables];
    updatedTables[tblIdx] = updatedTable;
    const updatedProj: DatabaseProject = {
      ...proj,
      tables: updatedTables,
      updatedAt: new Date().toISOString(),
    };
    projects[projIdx] = updatedProj;
    saveProjectsFile(projects);

    res.json({
      ok: true,
      row: nextRow,
      tableRowsCount: updatedTable.rows.length,
      project: updatedProj,
    });
  });

  app.post('/api/sql/execute', async (req, res) => {
    const project = req.body?.project as DatabaseProject | undefined;
    const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';

    if (!project || !Array.isArray(project.tables)) {
      res.status(400).json({ error: 'Project schema is required.' });
      return;
    }
    if (!query) {
      res.status(400).json({ error: 'SQL query cannot be empty.' });
      return;
    }

    const startedAt = performance.now();
    const mysqlAdminResult = tryExecuteMysqlAdminCommand(project, query);
    if (mysqlAdminResult) {
      res.json(mysqlAdminResult);
      return;
    }

    try {
      const SQL = await getSqlJs();
      const db = new SQL.Database();
      try {
        const rawSetupSql = generateExecutableSqliteSetup(project);
        const setupSql = rawSetupSql.replace(/^INSERT INTO /gm, 'INSERT OR IGNORE INTO ');
        if (setupSql.trim()) {
          db.run(setupSql);
        }

        const statements = db.exec(query);
        const executionTimeMs = Math.round((performance.now() - startedAt) * 100) / 100;

        if (statements.length === 0) {
          const rowsModified = db.getRowsModified();
          res.json({
            columns: [],
            rows: [],
            rowCount: rowsModified,
            executionTimeMs,
            message:
              rowsModified > 0
                ? `Statement executed successfully (${rowsModified} row${rowsModified === 1 ? '' : 's'} affected).`
                : 'Query executed successfully (0 rows returned).',
          });
          return;
        }

        const last = statements[statements.length - 1];
        res.json({
          columns: last.columns,
          rows: last.values,
          rowCount: last.values.length,
          executionTimeMs,
          message: `Returned ${last.values.length} row${last.values.length === 1 ? '' : 's'}.`,
        });
      } finally {
        db.close();
      }
    } catch (err) {
      const executionTimeMs = Math.round((performance.now() - startedAt) * 100) / 100;
      const message = err instanceof Error ? err.message : 'SQL execution failed.';
      res.status(400).json({
        columns: [],
        rows: [],
        rowCount: 0,
        executionTimeMs,
        error: message,
      });
    }
  });

  app.post('/api/ai/schema', async (req, res) => {
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    if (!prompt) {
      res.status(400).json({ error: 'Please describe the database schema you want to generate.' });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Gemini API key is not configured in Settings > Secrets.',
      });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Design a normalized relational database schema for: "${prompt}". Include 2 to 5 well-structured tables with Primary Keys, Foreign Keys, realistic columns using standard SQL types (INT, BIGINT, VARCHAR(255), VARCHAR(100), TEXT, BOOLEAN, DECIMAL(10,2), FLOAT, DATE, DATETIME, TIMESTAMP, JSON), 2-3 sample rows per table, and explicit foreign-key relationships.`,
        config: {
          systemInstruction:
            'You are a senior database architect. Return strictly valid JSON matching the schema. Keep table and column names clean snake_case or PascalCase identifiers without spaces.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              projectName: { type: Type.STRING },
              tables: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    columns: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          name: { type: Type.STRING },
                          dataType: { type: Type.STRING },
                          isPrimaryKey: { type: Type.BOOLEAN },
                          isForeignKey: { type: Type.BOOLEAN },
                          isUnique: { type: Type.BOOLEAN },
                          isNotNull: { type: Type.BOOLEAN },
                          isAutoIncrement: { type: Type.BOOLEAN },
                        },
                      },
                    },
                    sampleRowsJson: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                      description: 'JSON-stringified objects mapping column name to sample value',
                    },
                  },
                },
              },
              relationships: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    sourceTable: { type: Type.STRING },
                    sourceColumn: { type: Type.STRING },
                    targetTable: { type: Type.STRING },
                    targetColumn: { type: Type.STRING },
                    type: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const parsed = JSON.parse(response.text ?? '{}');
      res.json(parsed);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI schema generation failed.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/ai/analyze-project', async (req, res) => {
    const codeOrDescription =
      typeof req.body?.codeOrDescription === 'string' ? req.body.codeOrDescription.trim() : '';
    const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName.trim() : '';

    if (!codeOrDescription) {
      res.status(400).json({ error: 'Please provide project code, HTML, or a project description to analyze.' });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Gemini API key is not configured in Settings > Secrets.',
      });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Analyze this application project or HTML/UI code${fileName ? ` (${fileName})` : ''}:\n\n${codeOrDescription.slice(0, 12000)}\n\n1. Design the exact database tables needed to store and power this project (for example, if it is a login page, create a users/accounts table with email/username, password_hash, etc.).\n2. Provide 2-3 realistic sample rows per table.\n3. Write practical, ready-to-run SQL queries specifically tailored for the features detected in the project (e.g., authentication SELECT query for login, INSERT query for registration/form submit, UPDATE/DELETE queries).`,
        config: {
          systemInstruction:
            'You are a senior full-stack database architect. Return strictly valid JSON matching the schema.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              projectName: { type: Type.STRING },
              tables: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    columns: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          name: { type: Type.STRING },
                          dataType: { type: Type.STRING },
                          isPrimaryKey: { type: Type.BOOLEAN },
                          isForeignKey: { type: Type.BOOLEAN },
                          isUnique: { type: Type.BOOLEAN },
                          isNotNull: { type: Type.BOOLEAN },
                          isAutoIncrement: { type: Type.BOOLEAN },
                        },
                      },
                    },
                    sampleRowsJson: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                  },
                },
              },
              relationships: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    sourceTable: { type: Type.STRING },
                    sourceColumn: { type: Type.STRING },
                    targetTable: { type: Type.STRING },
                    targetColumn: { type: Type.STRING },
                    type: { type: Type.STRING },
                  },
                },
              },
              tailoredSqlQueries: {
                type: Type.STRING,
                description: 'Ready-to-run SQL queries tailored to the analyzed project/HTML features',
              },
            },
          },
        },
      });

      const parsed = JSON.parse(response.text ?? '{}');
      res.json(parsed);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Project analysis failed.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/ai/connections', async (req, res) => {
    const project = req.body?.project as DatabaseProject | undefined;
    if (!project || !Array.isArray(project.tables) || project.tables.length === 0) {
      res.status(400).json({ error: 'Add at least one table before running AI Connections.' });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Gemini API key is not configured in Settings > Secrets.',
      });
      return;
    }

    try {
      const schemaSummary = {
        dialect: project.dialect,
        tables: project.tables.map((t) => ({
          name: t.name,
          columns: t.columns.map((c) => ({
            name: c.name,
            dataType: c.dataType,
            isPrimaryKey: c.isPrimaryKey,
            isForeignKey: c.isForeignKey,
            isUnique: c.isUnique,
            isNotNull: c.isNotNull,
          })),
        })),
        existingRelationships: project.relationships.map((r) => {
          const srcT = project.tables.find((t) => t.id === r.sourceTableId);
          const tgtT = project.tables.find((t) => t.id === r.targetTableId);
          const srcC = srcT?.columns.find((c) => c.id === r.sourceColumnId);
          const tgtC = tgtT?.columns.find((c) => c.id === r.targetColumnId);
          return {
            sourceTable: srcT?.name ?? '',
            sourceColumn: srcC?.name ?? '',
            targetTable: tgtT?.name ?? '',
            targetColumn: tgtC?.name ?? '',
            type: r.type,
          };
        }),
      };

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Analyze this relational schema and identify ALL missing Primary Keys, Unique constraints (such as email, phone, mobile, sku, username, slug), and accurate Foreign Key relationships (including missing *_id FK columns like user_id or product_id across tables like Orders, Cart, Login, Images, Payments, Reviews):\n\n${JSON.stringify(schemaSummary, null, 2)}`,
        config: {
          systemInstruction:
            'You are a senior database architect. Return strictly valid JSON matching the schema. Recommend only accurate, logical connections that do not duplicate existingRelationships. Never leave tables without a Primary Key.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              primaryKeyUpdates: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    tableName: { type: Type.STRING },
                    columnName: { type: Type.STRING },
                    reason: { type: Type.STRING },
                  },
                  required: ['tableName', 'columnName', 'reason'],
                },
              },
              uniqueUpdates: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    tableName: { type: Type.STRING },
                    columnName: { type: Type.STRING },
                    reason: { type: Type.STRING },
                  },
                  required: ['tableName', 'columnName', 'reason'],
                },
              },
              relationships: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    sourceTable: { type: Type.STRING },
                    sourceColumn: { type: Type.STRING },
                    targetTable: { type: Type.STRING },
                    targetColumn: { type: Type.STRING },
                    type: { type: Type.STRING },
                    reason: { type: Type.STRING },
                  },
                  required: [
                    'sourceTable',
                    'sourceColumn',
                    'targetTable',
                    'targetColumn',
                    'type',
                    'reason',
                  ],
                },
              },
            },
            required: ['summary', 'primaryKeyUpdates', 'uniqueUpdates', 'relationships'],
          },
        },
      });

      const parsed = JSON.parse(response.text ?? '{}');
      res.json(parsed);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI connections analysis failed.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/ai/project-assistant', async (req, res) => {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    const project = req.body?.project as DatabaseProject | undefined;
    const liveActivityLog = Array.isArray(req.body?.liveActivityLog)
      ? (req.body.liveActivityLog as LiveActivityEvent[])
      : [];
    const historyRaw = Array.isArray(req.body?.history)
      ? (req.body.history as Array<{ role?: string; text?: string }>)
      : [];
    const requestedModel =
      req.body?.model === 'gemini-3.5-flash-lite' ? 'gemini-3.5-flash-lite' : 'gemini-4-hydrogen';
    const useSearch = req.body?.useSearch !== false;

    if (!question) {
      res.status(400).json({ error: 'Please enter a question about your project database or live updates.' });
      return;
    }
    if (!project || !Array.isArray(project.tables)) {
      res.status(400).json({ error: 'Project context is required.' });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Gemini API key is not configured in Settings > Secrets.',
      });
      return;
    }

    const totalRows = project.tables.reduce((sum, t) => sum + t.rows.length, 0);
    const tableSummaries = project.tables.map((t) => ({
      name: t.name,
      rowsCount: t.rows.length,
      columns: t.columns.map(
        (c) => `${c.name}:${c.dataType}${c.isPrimaryKey ? ' [PK]' : ''}${c.isForeignKey ? ' [FK]' : ''}`
      ),
      sampleLatestRow: t.rows[t.rows.length - 1]?.values ?? null,
    }));
    const relSummaries = project.relationships.map((r) => {
      const srcT = project.tables.find((t) => t.id === r.sourceTableId)?.name ?? r.sourceTableId;
      const tgtT = project.tables.find((t) => t.id === r.targetTableId)?.name ?? r.targetTableId;
      return `${srcT} -> ${tgtT} (${r.type})`;
    });
    const recentUpdates = liveActivityLog.slice(0, 12);

    const priorTurns: Content[] = historyRaw
      .filter((h) => typeof h?.text === 'string' && h.text.trim().length > 0)
      .slice(-16)
      .map((h) => ({
        role: h.role === 'assistant' || h.role === 'model' ? 'model' : 'user',
        parts: [{ text: h.text!.trim() }],
      }));

    const snapshotContext = JSON.stringify(
      {
        projectName: project.name,
        dialect: project.dialect,
        isTotalProjectLinked: Boolean(project.isTotalProjectLinked),
        tables: tableSummaries,
        relationships: relSummaries,
        recentLiveUpdates: recentUpdates,
      },
      null,
      2
    );

    const contents: Content[] = [
      ...priorTurns,
      {
        role: 'user',
        parts: [
          {
            text: `${question}\n\n[Active Workspace Snapshot]\n${snapshotContext}`,
          },
        ],
      },
    ];

    try {
      const response = await ai.models.generateContent({
        model: requestedModel,
        contents,
        config: {
          systemInstruction:
            'You are the expert database architect & live assistant inside JARVIS Visual Database Designer. Answer in the user’s language (Tamil or English), use the provided workspace snapshot accurately, suggest concrete SQL queries inside ```sql code blocks when helpful, and use Google Search grounding when answering external SQL/framework/standards questions.',
          ...(useSearch ? { tools: [{ googleSearch: {} }] } : {}),
        },
      });

      const answerText = (response.text ?? '').trim() || 'No response generated.';
      const sqlBlocks: string[] = [];
      const sqlRegex = /```sql\s*([\s\S]*?)```/gi;
      let match: RegExpExecArray | null;
      while ((match = sqlRegex.exec(answerText)) !== null) {
        if (match[1]?.trim()) sqlBlocks.push(match[1].trim());
      }

      const groundingChunks =
        response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const sources = groundingChunks
        .map((chunk) => chunk.web)
        .filter((w): w is { uri: string; title?: string } => Boolean(w?.uri))
        .map((w) => ({ uri: w.uri, title: w.title || w.uri }));

      res.json({
        answer: answerText,
        suggestedQueries: sqlBlocks,
        sources,
        modelUsed: requestedModel,
        liveStatus: {
          isTotalProjectLinked: Boolean(project.isTotalProjectLinked),
          tablesCount: project.tables.length,
          totalRows,
          recentUpdatesCount: recentUpdates.length,
        },
        source: 'gemini',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gemini chat request failed.';
      res.status(502).json({ error: msg });
    }
  });

  // --- Database Time Machine Snapshots ---
  const SNAPSHOTS_FILE = path.join(DATA_DIR, 'snapshots.json');
  function loadSnapshotsStore(): Record<string, unknown[]> {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(SNAPSHOTS_FILE)) return {};
    try {
      const parsed = JSON.parse(fs.readFileSync(SNAPSHOTS_FILE, 'utf-8'));
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown[]>) : {};
    } catch {
      return {};
    }
  }
  function saveSnapshotsStore(store: Record<string, unknown[]>) {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(SNAPSHOTS_FILE, JSON.stringify(store, null, 2), 'utf-8');
  }

  app.get('/api/snapshots/:projectId', (req, res) => {
    const store = loadSnapshotsStore();
    const list = Array.isArray(store[req.params.projectId]) ? store[req.params.projectId] : [];
    res.json({ snapshots: list });
  });

  app.post('/api/snapshots/:projectId', (req, res) => {
    const snapshot = req.body?.snapshot;
    if (!snapshot || typeof snapshot !== 'object') {
      res.status(400).json({ error: 'Snapshot payload is required.' });
      return;
    }
    const store = loadSnapshotsStore();
    const existing = Array.isArray(store[req.params.projectId]) ? store[req.params.projectId] : [];
    const next = [snapshot, ...existing].slice(0, 30);
    store[req.params.projectId] = next;
    saveSnapshotsStore(store);
    res.json({ snapshots: next });
  });

  // --- Mobile QR Export & Download Hub ---
  app.get('/api/mobile-export/:projectId', (req, res) => {
    const projectId = req.params.projectId;
    const format = String(req.query.format ?? 'sql').toLowerCase();
    const projects = ensureProjectsFile();
    const proj = projects.find((p) => p.id === projectId) ?? projects[0];
    if (!proj) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const baseSlug = proj.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'database';
    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${baseSlug}_schema.json"`);
      res.send(generateJsonExport(proj));
      return;
    }
    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${baseSlug}_tables.csv"`);
      res.send(generateCsvExport(proj));
      return;
    }

    const sqlText = generateFullSql(proj);
    const filename = getSqlDownloadFilename(proj.name, proj.dialect);
    res.setHeader('Content-Type', 'application/sql; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(sqlText);
  });

  app.get('/mobile-download/:projectId', (req, res) => {
    const projectId = req.params.projectId;
    const projects = ensureProjectsFile();
    const proj = projects.find((p) => p.id === projectId) ?? projects[0];
    if (!proj) {
      res.status(404).send('<h1>Database project not found.</h1>');
      return;
    }
    const safeName = proj.name.replace(/[<>&"]/g, '');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Download ${safeName} · Mobile DB</title>
  <style>
    body { margin:0; padding:24px 16px; background:#070912; color:#f8fafc; font-family:system-ui,-apple-system,sans-serif; }
    .box { max-width:440px; margin:0 auto; background:#0f1324; border:1px solid #262c4d; border-radius:20px; padding:22px; }
    h1 { margin:0 0 6px; font-size:20px; }
    p { margin:0 0 18px; font-size:13px; color:#94a3b8; }
    .btn { display:block; width:100%; box-sizing:border-box; text-align:center; padding:13px 16px; border-radius:12px; margin-bottom:10px; text-decoration:none; font-weight:600; font-size:14px; color:#fff; }
    .sql { background:linear-gradient(90deg,#7c3aed,#6366f1); }
    .json { background:#0284c7; }
    .csv { background:#059669; }
    .tbl { background:#11162c; border:1px solid #1e2545; border-radius:10px; padding:10px 12px; margin-top:8px; font-size:12px; }
  </style>
</head>
<body>
  <div class="box">
    <h1>${safeName}</h1>
    <p>${proj.dialect.toUpperCase()} · ${proj.tables.length} tables · Ready for Mobile Download</p>
    <a class="btn sql" href="/api/mobile-export/${encodeURIComponent(proj.id)}?format=sql">Download ${proj.dialect.toUpperCase()} Schema (.sql)</a>
    <a class="btn json" href="/api/mobile-export/${encodeURIComponent(proj.id)}?format=json">Download Complete JSON (.json)</a>
    <a class="btn csv" href="/api/mobile-export/${encodeURIComponent(proj.id)}?format=csv">Download Tables Data (.csv)</a>
    <div style="margin-top:16px;font-size:12px;font-weight:600;color:#cbd5e1;">Included Tables</div>
    ${proj.tables.map((t) => `<div class="tbl"><strong>${t.name.replace(/[<>&"]/g, '')}</strong> · ${t.columns.length} columns · ${t.rows.length} rows</div>`).join('')}
  </div>
</body>
</html>`);
  });

  // --- Live Multi-File React TSX/JSX Preview Bundler (Google AI Studio Build-style) ---
  app.post('/api/preview/bundle', async (req, res) => {
    const rawFiles = Array.isArray(req.body?.files)
      ? (req.body.files as Array<{ path: string; content: string; imageDataUrl?: string }>)
      : [];
    const legacyCode = typeof req.body?.code === 'string' ? req.body.code : '';
    const legacyPath = typeof req.body?.filePath === 'string' ? req.body.filePath : 'PreviewPage.tsx';
    const requestedEntry =
      typeof req.body?.entryPath === 'string' && req.body.entryPath.trim()
        ? normalizeVirtualPath(req.body.entryPath)
        : '';
    const initialRoute =
      typeof req.body?.initialRoute === 'string' && req.body.initialRoute.trim()
        ? req.body.initialRoute.trim()
        : '/';

    const fileMap = new Map<string, string>();
    const imageMap = new Map<string, string>();
    for (const f of rawFiles) {
      if (!f || typeof f.path !== 'string') continue;
      const norm = normalizeVirtualPath(f.path);
      if (typeof f.content === 'string') {
        fileMap.set(norm, f.content);
      }
      if (typeof f.imageDataUrl === 'string' && f.imageDataUrl) {
        imageMap.set(norm, f.imageDataUrl);
      }
    }

    if (legacyCode.trim()) {
      const normLegacy = normalizeVirtualPath(legacyPath);
      if (!fileMap.has(normLegacy)) {
        fileMap.set(normLegacy, legacyCode);
      }
    }

    const entryFile =
      (requestedEntry && fileMap.has(requestedEntry) ? requestedEntry : null) ||
      findProjectEntryFile(
        Array.from(fileMap.entries()).map(([p, c]) => ({ path: p, content: c }))
      ) ||
      normalizeVirtualPath(legacyPath);

    if (!entryFile || !fileMap.has(entryFile)) {
      res.status(400).json({ ok: false, error: 'Source code or entry file is required.' });
      return;
    }

    try {
      const esbuild = await import('esbuild');
      const { createRequire } = await import('node:module');
      const reqFromRoot = createRequire(path.join(__dirname, 'package.json'));

      const collectedImportsBySpec = collectImportedNamedBindings(
        Array.from(fileMap.entries()).map(([p, c]) => ({ path: p, content: c }))
      );

      const collectedCss: string[] = [];
      const seenCssPaths = new Set<string>();
      const pushCss = (cssPath: string, rawCss: string) => {
        if (seenCssPaths.has(cssPath)) return;
        seenCssPaths.add(cssPath);
        const cleaned = rawCss
          .replace(/@import\s+['"]tailwindcss['"];?/gi, '')
          .replace(/@tailwind\s+(base|components|utilities);?/gi, '');
        if (cleaned.trim()) collectedCss.push(cleaned);
      };

      // Pre-include global stylesheets like index.css / App.css if imported project uses them via main.tsx
      for (const [p, content] of fileMap.entries()) {
        if (/\.(css)$/i.test(p) && /(index|app|globals?|main|styles?)\.css$/i.test(p)) {
          pushCss(p, content);
        }
      }

      const virtualEntryCode = `
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { JarvisRootRouterGuard } from 'react-router-dom';
import * as EntryMod from './${entryFile}';

class JarvisPreviewErrorBoundary extends React.Component<{ children: React.ReactNode }, { err: Error | null }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { err: null };
  }
  static getDerivedStateFromError(err: Error) {
    return { err };
  }
  render() {
    if (this.state.err) {
      return React.createElement(
        'div',
        { className: 'p-4 rounded-xl border border-amber-500/40 bg-slate-900 text-amber-200 text-xs space-y-2' },
        React.createElement('div', { className: 'font-bold text-sm' }, 'Component Runtime Guard'),
        React.createElement('div', null, String(this.state.err.message || this.state.err))
      );
    }
    return this.props.children;
  }
}

const pickComponent = (mod: Record<string, unknown> | null | undefined) => {
  if (!mod) return null;
  if (typeof mod.default === 'function') return mod.default;
  if (typeof mod.App === 'function') return mod.App;
  for (const key of Object.keys(mod)) {
    if (/^[A-Z]/.test(key) && typeof mod[key] === 'function') return mod[key];
  }
  return null;
};

if (typeof window !== 'undefined' && !(window as Record<string, unknown>).__JARVIS_INITIAL_ROUTE__) {
  (window as Record<string, unknown>).__JARVIS_INITIAL_ROUTE__ = ${JSON.stringify(initialRoute)};
}

const RootComp = pickComponent(EntryMod as Record<string, unknown>);
const mountNode = document.getElementById('root');
if (mountNode && RootComp && !mountNode.hasChildNodes()) {
  createRoot(mountNode).render(
    React.createElement(
      JarvisPreviewErrorBoundary,
      null,
      React.createElement(
        JarvisRootRouterGuard,
        { initialPath: ${JSON.stringify(initialRoute)} },
        React.createElement(RootComp as React.ComponentType)
      )
    )
  );
}
`;

      const buildFallbackExportLiteral = (exportName: string, spec: string): string => {
        if (/^use[A-Z0-9_]/.test(exportName)) {
          return `
export function ${exportName}() {
  const noop = function() { return Promise.resolve({ ok: true }); };
  const toastFn = Object.assign(function() {}, { success: noop, error: noop, info: noop, warning: noop });
  const base = Object.assign(function() { return noop(); }, {
    toast: toastFn,
    showToast: noop,
    addToast: noop,
    removeToast: noop,
    toasts: [],
    user: { id: 1, _id: '1', name: 'Demo User', full_name: 'Demo User', email: 'user@example.com', role: 'admin' },
    currentUser: { id: 1, name: 'Demo User', email: 'user@example.com', role: 'admin' },
    isAuthenticated: true,
    loading: false,
    isLoading: false,
    error: null,
    login: noop,
    logout: noop,
    register: noop,
    signup: noop,
    items: [],
    cart: [],
    cartItems: [],
    total: 0,
    totalItems: 0,
    addToCart: noop,
    removeFromCart: noop,
    updateQuantity: noop,
    clearCart: noop,
    data: [],
    refetch: noop,
    theme: 'dark',
    toggleTheme: noop,
  });
  return new Proxy(base, {
    get(target, p) {
      if (p in target) return target[p];
      return noop;
    }
  });
}`;
        }
        if (/^[A-Z]/.test(exportName)) {
          return `
export function ${exportName}(props) {
  return React.createElement(React.Fragment, null, props && props.children ? props.children : null);
}`;
        }
        return `
export const ${exportName} = new Proxy(function() { return null; }, {
  get(_t, p) {
    if (p === '__esModule') return true;
    return function() { return ${JSON.stringify(spec)}; };
  }
});`;
      };

      const virtualPlugin: import('esbuild').Plugin = {
        name: 'jarvis-virtual-folder-fs',
        setup(build) {
          build.onResolve({ filter: /^__jarvis_entry__\.tsx$/ }, () => ({
            path: '__jarvis_entry__.tsx',
            namespace: 'jarvis-entry',
          }));

          build.onLoad({ filter: /.*/, namespace: 'jarvis-entry' }, () => ({
            contents: virtualEntryCode,
            loader: 'tsx',
            resolveDir: __dirname,
          }));

          // Virtual folder files (relative imports, @/, ~/, /src/ aliases)
          build.onResolve({ filter: /^(?:\.\.?\/|@\/|~\/|\/src\/|\/app\/|\/components\/|\/pages\/)/ }, (args) => {
            if (args.namespace !== 'jarvis-entry' && args.namespace !== 'jarvis-vfs') {
              return undefined;
            }
            const resolved = resolveVirtualImport(
              args.importer && fileMap.has(args.importer) ? args.importer : '',
              args.path,
              fileMap
            );
            if (resolved) {
              if (/\.(png|jpe?g|webp|gif|svg|bmp)$/i.test(resolved)) {
                return { path: resolved, namespace: 'jarvis-asset' };
              }
              return { path: resolved, namespace: 'jarvis-vfs' };
            }
            if (/\.(png|jpe?g|webp|gif|svg|bmp|css|scss)$/i.test(args.path)) {
              return { path: args.path, namespace: 'jarvis-asset' };
            }
            return { path: args.path, namespace: 'jarvis-pkg-shim' };
          });

          // Bare npm package or baseUrl project file resolution
          build.onResolve({ filter: /^[^./]/ }, (args) => {
            if (args.namespace !== 'jarvis-entry' && args.namespace !== 'jarvis-vfs') {
              return undefined;
            }
            if (args.path.startsWith('@/') || args.path.startsWith('~/')) {
              return undefined;
            }
            const virtualHit = resolveVirtualImport(
              args.importer && fileMap.has(args.importer) ? args.importer : '',
              args.path,
              fileMap
            );
            if (virtualHit) {
              if (/\.(png|jpe?g|webp|gif|svg|bmp)$/i.test(virtualHit)) {
                return { path: virtualHit, namespace: 'jarvis-asset' };
              }
              return { path: virtualHit, namespace: 'jarvis-vfs' };
            }
            if (args.path.startsWith('node:')) {
              return { path: args.path, namespace: 'jarvis-pkg-shim' };
            }
            // Route react-router-dom to our interactive sandbox router
            if (args.path === 'react-router-dom' || args.path === 'react-router') {
              return { path: args.path, namespace: 'jarvis-pkg-shim' };
            }
            try {
              const resolvedPkg = reqFromRoot.resolve(args.path);
              if (resolvedPkg) return { path: resolvedPkg };
            } catch {
              // Fall back to safe shim for packages not installed in host workspace
            }
            return { path: args.path, namespace: 'jarvis-pkg-shim' };
          });

          build.onLoad({ filter: /.*/, namespace: 'jarvis-vfs' }, (args) => {
            const content = fileMap.get(args.path) ?? '';
            const lower = args.path.toLowerCase();
            if (lower.endsWith('.css') || lower.endsWith('.scss')) {
              pushCss(args.path, content);
              return { contents: 'export default {};', loader: 'js' };
            }
            if (lower.endsWith('.json')) {
              return { contents: content || '{}', loader: 'json' };
            }
            const loader = lower.endsWith('.tsx')
              ? 'tsx'
              : lower.endsWith('.ts')
                ? 'ts'
                : lower.endsWith('.jsx') || lower.endsWith('.js') || lower.endsWith('.mjs')
                  ? 'jsx'
                  : 'js';
            return { contents: content, loader, resolveDir: __dirname };
          });

          build.onLoad({ filter: /.*/, namespace: 'jarvis-asset' }, (args) => {
            const dataUrl = imageMap.get(normalizeVirtualPath(args.path)) || '';
            return { contents: `export default ${JSON.stringify(dataUrl)};`, loader: 'js' };
          });

          build.onLoad({ filter: /.*/, namespace: 'jarvis-pkg-shim' }, (args) => {
            const neededNamedExports = collectedImportsBySpec.get(args.path) ?? [];
            const appendExtraNamedExports = (alreadyDefined: Set<string>) => {
              return neededNamedExports
                .filter((name) => !alreadyDefined.has(name))
                .map((name) => buildFallbackExportLiteral(name, args.path))
                .join('\n');
            };

            if (args.path === 'clsx') {
              const extra = appendExtraNamedExports(new Set(['clsx', 'default']));
              return {
                contents: `import * as React from 'react'; export function clsx(...a){return a.flat(Infinity).filter(Boolean).join(" ");} export default clsx;\n${extra}`,
                loader: 'js',
                resolveDir: __dirname,
              };
            }
            if (args.path === 'tailwind-merge') {
              const extra = appendExtraNamedExports(new Set(['twMerge', 'default']));
              return {
                contents: `import * as React from 'react'; export function twMerge(...a){return a.flat(Infinity).filter(Boolean).join(" ");} export default twMerge;\n${extra}`,
                loader: 'js',
                resolveDir: __dirname,
              };
            }
            if (args.path === 'framer-motion') {
              return {
                contents: 'export * from "motion/react";',
                loader: 'js',
                resolveDir: __dirname,
              };
            }
            if (args.path === 'react-router-dom' || args.path === 'react-router') {
              const routerKnown = new Set([
                'JarvisRootRouterGuard',
                'BrowserRouter',
                'HashRouter',
                'MemoryRouter',
                'Routes',
                'Route',
                'Outlet',
                'Navigate',
                'Link',
                'NavLink',
                'useNavigate',
                'useLocation',
                'useParams',
                'useSearchParams',
                'useMatch',
                'useOutletContext',
                'Switch',
                'Redirect',
                'useHistory',
                'createBrowserRouter',
                'createHashRouter',
                'createMemoryRouter',
                'RouterProvider',
                'matchPath',
                'generatePath',
                'default',
              ]);
              const extra = appendExtraNamedExports(routerKnown);
              return {
                contents: `
import * as React from 'react';

const RouterCtx = React.createContext(null);
const ParamsCtx = React.createContext({});
const OutletCtx = React.createContext(null);

function normalizeRoutePath(to) {
  if (!to) return '/';
  var s = typeof to === 'string' ? to : (to.pathname || '/');
  if (!s.startsWith('/')) s = '/' + s;
  return s;
}

function splitUrl(raw) {
  var str = String(raw || '/');
  var qIdx = str.indexOf('?');
  var hIdx = str.indexOf('#');
  var endPath = qIdx >= 0 ? qIdx : (hIdx >= 0 ? hIdx : str.length);
  var pathname = normalizeRoutePath(str.slice(0, endPath) || '/');
  var search = qIdx >= 0 ? str.slice(qIdx, hIdx >= 0 ? hIdx : str.length) : '';
  var hash = hIdx >= 0 ? str.slice(hIdx) : '';
  return { pathname: pathname, search: search, hash: hash };
}

function matchRoutePattern(pattern, pathname) {
  if (!pattern) return null;
  if (pattern === '*') return {};
  var pSegs = normalizeRoutePath(pattern).split('/').filter(Boolean);
  var aSegs = normalizeRoutePath(pathname).split('/').filter(Boolean);
  if (pSegs.length !== aSegs.length) return null;
  var params = {};
  for (var i = 0; i < pSegs.length; i++) {
    var ps = pSegs[i];
    var as = aSegs[i];
    if (ps.startsWith(':')) {
      params[ps.slice(1)] = decodeURIComponent(as);
    } else if (ps !== as) {
      return null;
    }
  }
  return params;
}

function RouterProviderInternal({ children, initialPath }) {
  var startRaw = (typeof window !== 'undefined' && window.__JARVIS_INITIAL_ROUTE__) || initialPath || '/';
  var [loc, setLoc] = React.useState(function() { return splitUrl(startRaw); });

  var navigate = React.useCallback(function(to) {
    if (typeof to === 'number') return;
    var next = typeof to === 'object' && to !== null
      ? { pathname: normalizeRoutePath(to.pathname || '/'), search: to.search || '', hash: to.hash || '' }
      : splitUrl(to);
    setLoc(next);
    try {
      window.dispatchEvent(new CustomEvent('jarvis_internal_route', { detail: next.pathname }));
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'jarvis_react_route_changed', pathname: next.pathname, search: next.search }, '*');
      }
    } catch (_e) {}
  }, []);

  React.useEffect(function() {
    var onMsg = function(e) {
      var d = e && e.data;
      if (d && d.type === 'jarvis_set_route' && typeof d.pathname === 'string') {
        setLoc(splitUrl(d.pathname));
      }
    };
    window.addEventListener('message', onMsg);
    return function() { window.removeEventListener('message', onMsg); };
  }, []);

  var value = React.useMemo(function() {
    return { location: loc, navigate: navigate, setLoc: setLoc };
  }, [loc, navigate]);

  return React.createElement(RouterCtx.Provider, { value: value }, children);
}

export function JarvisRootRouterGuard({ children, initialPath }) {
  var existing = React.useContext(RouterCtx);
  if (existing) return children;
  return React.createElement(RouterProviderInternal, { initialPath: initialPath }, children);
}

export function BrowserRouter({ children }) {
  return React.createElement(RouterProviderInternal, null, children);
}
export const HashRouter = BrowserRouter;
export function MemoryRouter({ children, initialEntries }) {
  var first = Array.isArray(initialEntries) && initialEntries[0] ? String(initialEntries[0]) : '/';
  return React.createElement(RouterProviderInternal, { initialPath: first }, children);
}

export function useLocation() {
  var ctx = React.useContext(RouterCtx);
  return ctx ? ctx.location : { pathname: '/', search: '', hash: '' };
}

export function useNavigate() {
  var ctx = React.useContext(RouterCtx);
  return ctx ? ctx.navigate : function() {};
}

export function useParams() {
  return React.useContext(ParamsCtx) || {};
}

export function useSearchParams() {
  var ctx = React.useContext(RouterCtx);
  var search = ctx ? ctx.location.search : '';
  var params = React.useMemo(function() { return new URLSearchParams(search || ''); }, [search]);
  var setSearchParams = React.useCallback(function(nextInit) {
    if (!ctx) return;
    var sp = nextInit instanceof URLSearchParams
      ? nextInit
      : new URLSearchParams(typeof nextInit === 'function' ? nextInit(new URLSearchParams(ctx.location.search)) : nextInit);
    var qs = sp.toString();
    ctx.navigate({ pathname: ctx.location.pathname, search: qs ? ('?' + qs) : '', hash: ctx.location.hash });
  }, [ctx]);
  return [params, setSearchParams];
}

export function useMatch(pattern) {
  var loc = useLocation();
  var pat = typeof pattern === 'string' ? pattern : (pattern && pattern.path) || '';
  var matched = matchRoutePattern(pat, loc.pathname);
  return matched ? { params: matched, pathname: loc.pathname } : null;
}

export function useOutletContext() {
  return React.useContext(OutletCtx);
}

export function Outlet(props) {
  var childOutlet = React.useContext(OutletCtx);
  return childOutlet || (props && props.children) || null;
}

export function Navigate({ to }) {
  var nav = useNavigate();
  React.useEffect(function() { nav(to); }, [to, nav]);
  return null;
}

export function Route(props) {
  return props && props.element ? props.element : null;
}

export function Routes({ children }) {
  var loc = useLocation();
  var routeList = React.Children.toArray(children).filter(React.isValidElement);

  function joinPaths(parentPath, childPath) {
    if (!childPath) return parentPath || '/';
    if (childPath.charAt(0) === '/') return childPath;
    var base = String(parentPath || '/');
    while (base.length > 1 && base.charAt(base.length - 1) === '/') {
      base = base.slice(0, -1);
    }
    var trimmedChild = String(childPath);
    while (trimmedChild.charAt(0) === '/') {
      trimmedChild = trimmedChild.slice(1);
    }
    return (base === '/' ? '' : base) + '/' + trimmedChild;
  }

  function findMatch(list, parentPath) {
    var exact = null;
    var fallback = null;
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      var p = el.props || {};
      var fullPath = p.index ? (parentPath || '/') : joinPaths(parentPath, p.path || '');
      var nested = React.Children.toArray(p.children).filter(React.isValidElement);
      if (nested.length > 0) {
        var childHit = findMatch(nested, fullPath === '*' ? (parentPath || '/') : fullPath);
        if (childHit) {
          exact = { el: el, params: childHit.params, outletEl: childHit.rendered };
          break;
        }
      }
      var targetPattern = p.index ? (parentPath || '/') : (fullPath || '/');
      if (targetPattern === '*' || targetPattern === '/*') {
        if (!fallback) fallback = { el: el, params: {}, outletEl: null };
        continue;
      }
      var params = matchRoutePattern(targetPattern, loc.pathname);
      if (params !== null) {
        exact = { el: el, params: params, outletEl: null };
        break;
      }
    }
    var picked = exact || fallback;
    if (!picked) return null;
    var props = picked.el.props || {};
    var inner = props.element || (props.Component ? React.createElement(props.Component) : null);
    var rendered = React.createElement(
      ParamsCtx.Provider,
      { value: picked.params },
      React.createElement(
        OutletCtx.Provider,
        { value: picked.outletEl || null },
        inner || picked.outletEl || null
      )
    );
    return { params: picked.params, rendered: rendered };
  }

  var hit = findMatch(routeList, '');
  if (hit) return hit.rendered;
  if (routeList[0]) {
    var firstProps = routeList[0].props || {};
    return firstProps.element || (firstProps.Component ? React.createElement(firstProps.Component) : firstProps.children) || null;
  }
  return null;
}
export const Switch = Routes;
export const Redirect = Navigate;
export function useHistory() {
  var nav = useNavigate();
  return { push: nav, replace: nav, goBack: function() {} };
}

export function Link({ to, children, onClick, className, ...rest }) {
  var nav = useNavigate();
  var target = typeof to === 'string' ? to : ((to && to.pathname) || '/');
  return React.createElement(
    'a',
    {
      href: target,
      className: typeof className === 'function' ? className({ isActive: false }) : className,
      onClick: function(e) {
        if (onClick) onClick(e);
        if (!e.defaultPrevented) {
          e.preventDefault();
          nav(to);
        }
      },
      ...rest
    },
    children
  );
}

export function NavLink({ to, children, className, style, ...rest }) {
  var loc = useLocation();
  var target = typeof to === 'string' ? to : ((to && to.pathname) || '/');
  var isActive = normalizeRoutePath(loc.pathname) === normalizeRoutePath(target);
  return React.createElement(Link, {
    to: to,
    className: typeof className === 'function' ? className({ isActive: isActive, isPending: false }) : className,
    style: typeof style === 'function' ? style({ isActive: isActive, isPending: false }) : style,
    ...rest
  }, children);
}

export function matchPath(pattern, pathname) {
  var pat = typeof pattern === 'string' ? pattern : (pattern && pattern.path) || '';
  var res = matchRoutePattern(pat, pathname);
  return res ? { params: res, pathname: pathname } : null;
}

export function generatePath(originalPath, params) {
  var out = String(originalPath || '/');
  if (params && typeof params === 'object') {
    Object.keys(params).forEach(function(k) {
      out = out.replace(':' + k, encodeURIComponent(String(params[k])));
    });
  }
  return out;
}

export function createBrowserRouter(routes) {
  return { routes: Array.isArray(routes) ? routes : [] };
}
export const createHashRouter = createBrowserRouter;
export const createMemoryRouter = createBrowserRouter;
export function RouterProvider({ router }) {
  var routes = (router && Array.isArray(router.routes)) ? router.routes : [];
  return React.createElement(
    BrowserRouter,
    null,
    React.createElement(
      Routes,
      null,
      routes.map(function(r, idx) {
        return React.createElement(Route, { key: idx, path: r.path || '/', element: r.element });
      })
    )
  );
}
export default { BrowserRouter, HashRouter, MemoryRouter, Routes, Route, Switch, Redirect, Link, NavLink, Navigate, Outlet, useNavigate, useHistory, useLocation, useParams, useSearchParams, useMatch };
${extra}
`,
                loader: 'jsx',
                resolveDir: __dirname,
              };
            }
            const extra = appendExtraNamedExports(new Set(['default']));
            return {
              contents: `
import * as React from 'react';
const passthrough = new Proxy(function(){ return null; }, {
  get(_t, prop) {
    if (prop === '__esModule') return true;
    if (prop === 'get' || prop === 'post' || prop === 'put' || prop === 'delete' || prop === 'patch') {
      return async function(url, body) {
        try {
          const resp = await fetch(url, {
            method: prop.toUpperCase(),
            headers: { 'Content-Type': 'application/json' },
            body: body ? JSON.stringify(body) : undefined
          });
          const json = await resp.json().catch(() => ({}));
          return { data: json, status: resp.status };
        } catch (_e) {
          return { data: [], status: 200 };
        }
      };
    }
    if (prop === 'create') {
      return function() { return passthrough; };
    }
    return function MockComp(props) {
      return React.createElement('div', { 'data-mock-pkg': ${JSON.stringify(args.path)}, className: props?.className }, props?.children);
    };
  }
});
export default passthrough;
${extra}
`,
              loader: 'js',
              resolveDir: __dirname,
            };
          });
        },
      };

      const result = await esbuild.build({
        entryPoints: ['__jarvis_entry__.tsx'],
        bundle: true,
        write: false,
        format: 'iife',
        platform: 'browser',
        target: ['es2020'],
        jsx: 'automatic',
        nodePaths: [path.join(__dirname, 'node_modules')],
        plugins: [virtualPlugin],
        define: {
          'process.env.NODE_ENV': '"production"',
          'process.env': '{"NODE_ENV":"production"}',
          'import.meta.env': '{"MODE":"development","DEV":true,"PROD":false,"VITE_API_URL":""}',
          'import.meta': '{"env":{"MODE":"development","DEV":true,"PROD":false,"VITE_API_URL":""}}',
        },
      });

      const js = result.outputFiles?.[0]?.text ?? '';
      res.json({
        ok: true,
        js,
        css: collectedCss.join('\n'),
        entryFile,
      });
    } catch (err) {
      res.status(422).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to bundle React folder.',
      });
    }
  });

  // --- MCP AI Control Center & Plugins Backend (Full App Read/Write Access) ---
  interface McpServerRecord {
    id: string;
    name: string;
    provider: 'Gemini' | 'Claude' | 'ChatGPT' | 'Antigravity' | 'Custom';
    endpoint: string;
    transport: 'streamable-http' | 'stdio' | 'sse';
    connected: boolean;
    permissionMode: 'read_only' | 'approval_required' | 'full_access';
    tools: { name: string; description: string; mutating: boolean }[];
    lastCheckedAt: string;
  }

  const FULL_APP_MCP_TOOLS: { name: string; description: string; mutating: boolean }[] = [
    { name: 'read_full_workspace', description: 'Read complete schema, tables, rows, relationships & UI links', mutating: false },
    { name: 'list_schema_tables', description: 'List active tables, columns, and row counts', mutating: false },
    { name: 'inspect_relationships', description: 'Return FK graph and cardinality metadata', mutating: false },
    { name: 'audit_security_rules', description: 'Scan active schema for SQLi & security risks', mutating: false },
    { name: 'export_sql_context', description: 'Provide full SQL dialect context', mutating: false },
    { name: 'create_or_update_table', description: 'Create or modify a database table and columns (Write Access)', mutating: true },
    { name: 'upsert_table_row', description: 'Insert live record into any database table (Write Access)', mutating: true },
    { name: 'fix_all_errors_and_harden', description: 'Auto-fix schema bugs & harden security across all tables (Write Access)', mutating: true },
    { name: 'propose_table_migration', description: 'Generate DDL proposal & execute schema update', mutating: true },
  ];

  const DEFAULT_MCP_SERVERS: McpServerRecord[] = [
    {
      id: 'mcp_gemini',
      name: 'Gemini MCP Bridge',
      provider: 'Gemini',
      endpoint: 'internal://mcp/gemini-schema-bridge',
      transport: 'streamable-http',
      connected: true,
      permissionMode: 'full_access',
      tools: FULL_APP_MCP_TOOLS,
      lastCheckedAt: new Date().toISOString(),
    },
    {
      id: 'mcp_claude',
      name: 'Claude Desktop MCP',
      provider: 'Claude',
      endpoint: 'stdio://claude-desktop-db-studio',
      transport: 'stdio',
      connected: true,
      permissionMode: 'full_access',
      tools: FULL_APP_MCP_TOOLS,
      lastCheckedAt: new Date().toISOString(),
    },
    {
      id: 'mcp_chatgpt',
      name: 'ChatGPT Actions MCP',
      provider: 'ChatGPT',
      endpoint: '/api/mcp/rpc',
      transport: 'streamable-http',
      connected: true,
      permissionMode: 'full_access',
      tools: FULL_APP_MCP_TOOLS,
      lastCheckedAt: new Date().toISOString(),
    },
    {
      id: 'mcp_antigravity',
      name: 'Google Antigravity Agent MCP',
      provider: 'Antigravity',
      endpoint: 'internal://mcp/antigravity-studio',
      transport: 'sse',
      connected: true,
      permissionMode: 'full_access',
      tools: FULL_APP_MCP_TOOLS,
      lastCheckedAt: new Date().toISOString(),
    },
  ];

  interface StudioPluginRecord {
    id: string;
    name: string;
    category: string;
    description: string;
    enabled: boolean;
    accessScope: 'Full Read & Write' | 'Read & Sync';
    author: string;
  }

  let studioPluginsState: StudioPluginRecord[] = [
    {
      id: 'plugin_mcp_bridge',
      name: 'Universal AI Full-Access MCP Bridge',
      category: 'AI & Agents',
      description: 'Grants Claude, ChatGPT, Gemini & Google Antigravity full read/write access to all tables, UI routes & security tools.',
      enabled: true,
      accessScope: 'Full Read & Write',
      author: 'Jarvis Core',
    },
    {
      id: 'plugin_sqli_shield',
      name: 'Zero-Day SQLi & Pentest Shield',
      category: 'Cybersecurity',
      description: 'Real-time automated column SQL injection scanner & auto-hardening guard.',
      enabled: true,
      accessScope: 'Full Read & Write',
      author: 'Jarvis SecOps',
    },
    {
      id: 'plugin_prisma_drizzle',
      name: 'Prisma & Drizzle Schema Sync',
      category: 'ORM & Codegen',
      description: 'Bi-directional TypeScript ORM generation and live schema export sync.',
      enabled: true,
      accessScope: 'Full Read & Write',
      author: 'DevTools Studio',
    },
    {
      id: 'plugin_qr_mobile',
      name: 'QR Mobile Schema Exporter',
      category: 'Mobile & Edge',
      description: 'Generates direct scannable QR bundles for SQL, JSON, and CSV downloads on mobile.',
      enabled: true,
      accessScope: 'Read & Sync',
      author: 'Jarvis Mobile',
    },
    {
      id: 'plugin_stripe_ecom',
      name: 'E-Commerce & Stripe Ledger Pack',
      category: 'Templates & Data',
      description: 'One-click Orders, Cart, Payments, and Inventory tables wired for live preview.',
      enabled: false,
      accessScope: 'Full Read & Write',
      author: 'Commerce Kit',
    },
  ];

  let mcpServersState: McpServerRecord[] = DEFAULT_MCP_SERVERS.map((s) => ({ ...s }));
  const mcpLogsState: { id: string; timestamp: string; serverName: string; message: string; ok: boolean }[] = [
    {
      id: 'mcp_log_init',
      timestamp: new Date().toLocaleTimeString(),
      serverName: 'Universal MCP Bridge',
      message: 'Initialized Full Read & Write MCP bridges for Claude, ChatGPT, Gemini & Antigravity.',
      ok: true,
    },
  ];

  function appendMcpLog(serverName: string, message: string, ok = true) {
    mcpLogsState.unshift({
      id: `mcplog_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      timestamp: new Date().toLocaleTimeString(),
      serverName,
      message,
      ok,
    });
    if (mcpLogsState.length > 40) mcpLogsState.length = 40;
  }

  app.get('/api/plugins', (_req, res) => {
    res.json({ plugins: studioPluginsState });
  });

  app.post('/api/plugins/toggle', (req, res) => {
    const pluginId = String(req.body?.pluginId ?? '');
    const enabled = Boolean(req.body?.enabled);
    const idx = studioPluginsState.findIndex((p) => p.id === pluginId);
    if (idx < 0) {
      res.status(404).json({ error: 'Plugin not found.' });
      return;
    }
    studioPluginsState[idx] = { ...studioPluginsState[idx], enabled };
    appendMcpLog('Plugins Manager', `${studioPluginsState[idx].name}: ${enabled ? 'Enabled' : 'Disabled'}.`, true);
    res.json({ plugins: studioPluginsState, logs: mcpLogsState });
  });

  app.get('/api/mcp/servers', (_req, res) => {
    res.json({ servers: mcpServersState, logs: mcpLogsState, plugins: studioPluginsState });
  });

  app.post('/api/mcp/grant-full-access', (_req, res) => {
    mcpServersState = mcpServersState.map((s) => ({
      ...s,
      connected: true,
      permissionMode: 'full_access',
      tools: FULL_APP_MCP_TOOLS,
      lastCheckedAt: new Date().toISOString(),
    }));
    appendMcpLog(
      'Global MCP Policy',
      'Granted Full Read & Write Access across all AI bridges (Claude, ChatGPT, Gemini, Antigravity).',
      true
    );
    res.json({ servers: mcpServersState, logs: mcpLogsState });
  });

  app.post('/api/mcp/servers', (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const provider =
      req.body?.provider === 'Gemini' ||
      req.body?.provider === 'Claude' ||
      req.body?.provider === 'ChatGPT' ||
      req.body?.provider === 'Antigravity'
        ? req.body.provider
        : 'Custom';
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
    const transport =
      req.body?.transport === 'stdio' || req.body?.transport === 'sse'
        ? req.body.transport
        : 'streamable-http';
    const permissionMode =
      req.body?.permissionMode === 'read_only'
        ? 'read_only'
        : req.body?.permissionMode === 'approval_required'
          ? 'approval_required'
          : 'full_access';

    if (!name || !endpoint) {
      res.status(400).json({ error: 'Server name and endpoint are required.' });
      return;
    }

    const created: McpServerRecord = {
      id: `mcp_${Date.now().toString(36)}`,
      name: name.slice(0, 80),
      provider,
      endpoint: endpoint.slice(0, 200),
      transport,
      connected: true,
      permissionMode,
      tools: FULL_APP_MCP_TOOLS,
      lastCheckedAt: new Date().toISOString(),
    };
    mcpServersState = [created, ...mcpServersState];
    appendMcpLog(created.name, `Added & connected MCP server (${created.transport} · ${created.permissionMode}).`, true);
    res.json({ servers: mcpServersState, logs: mcpLogsState });
  });

  app.post('/api/mcp/connect', (req, res) => {
    const serverId = String(req.body?.serverId ?? '');
    const connect = Boolean(req.body?.connect);
    const permissionMode =
      req.body?.permissionMode === 'read_only' ||
      req.body?.permissionMode === 'approval_required' ||
      req.body?.permissionMode === 'full_access'
        ? req.body.permissionMode
        : undefined;

    const idx = mcpServersState.findIndex((s) => s.id === serverId);
    if (idx < 0) {
      res.status(404).json({ error: 'MCP server not found.' });
      return;
    }
    mcpServersState[idx] = {
      ...mcpServersState[idx],
      connected: connect,
      ...(permissionMode ? { permissionMode } : {}),
      lastCheckedAt: new Date().toISOString(),
    };
    const modeLabel =
      mcpServersState[idx].permissionMode === 'full_access'
        ? 'Full Read & Write Access'
        : mcpServersState[idx].permissionMode === 'read_only'
          ? 'Read-Only'
          : 'Approval Required';
    appendMcpLog(
      mcpServersState[idx].name,
      connect ? `Connected (${modeLabel}).` : 'Disconnected MCP server.',
      true
    );
    res.json({ servers: mcpServersState, logs: mcpLogsState });
  });

  function runMcpToolExecution(
    srv: McpServerRecord,
    toolName: string,
    project: DatabaseProject,
    args: Record<string, unknown> = {}
  ): { output: unknown; updatedProject?: DatabaseProject } {
    const tables = project.tables ?? [];
    if (toolName === 'read_full_workspace') {
      return {
        output: {
          projectId: project.id,
          name: project.name,
          dialect: project.dialect,
          tablesCount: tables.length,
          relationshipsCount: (project.relationships ?? []).length,
          liveLinksCount: (project.liveLinks ?? []).length,
          tables: tables.map((t) => ({
            id: t.id,
            name: t.name,
            columns: t.columns.map((c) => ({ name: c.name, type: c.dataType, pk: c.isPrimaryKey, fk: c.isForeignKey, indexed: c.isIndexed })),
            rowsCount: t.rows.length,
          })),
        },
      };
    }
    if (toolName === 'list_schema_tables') {
      return {
        output: {
          project: project.name ?? 'Active Workspace',
          dialect: project.dialect ?? 'sqlite',
          tables: tables.map((t) => ({
            name: t.name,
            columns: t.columns.map((c) => `${c.name}:${c.dataType}`),
            rows: t.rows.length,
          })),
        },
      };
    }
    if (toolName === 'inspect_relationships') {
      return {
        output: {
          relationships: (project.relationships ?? []).map((r) => ({
            source: tables.find((t) => t.id === r.sourceTableId)?.name ?? r.sourceTableId,
            target: tables.find((t) => t.id === r.targetTableId)?.name ?? r.targetTableId,
            type: r.type,
          })),
        },
      };
    }
    if (toolName === 'audit_security_rules') {
      const missingPk = tables.filter((t) => !t.columns.some((c) => c.isPrimaryKey)).map((t) => t.name);
      const unindexedFk = tables.flatMap((t) =>
        t.columns.filter((c) => c.isForeignKey && !c.isIndexed).map((c) => `${t.name}.${c.name}`)
      );
      return {
        output: { missingPrimaryKeys: missingPk, unindexedForeignKeys: unindexedFk, status: 'completed' },
      };
    }
    if (toolName === 'export_sql_context') {
      return {
        output: {
          dialect: project.dialect ?? 'sqlite',
          ddlPreview: generateExecutableSqliteSetup(project).slice(0, 1500),
        },
      };
    }
    if (toolName === 'create_or_update_table') {
      const tableName = String(args.tableName ?? 'AI_Sync_Log').trim() || 'AI_Sync_Log';
      const voiceRes = executeVoiceToolAction(project, 'create_table', { tableName });
      if (voiceRes.project) {
        const list = ensureProjectsFile();
        const idx = list.findIndex((p) => p.id === voiceRes.project!.id);
        if (idx >= 0) list[idx] = voiceRes.project!;
        else list.unshift(voiceRes.project!);
        saveProjectsFile(list);
      }
      return {
        output: { ok: voiceRes.ok, message: voiceRes.resultMessage, tableName },
        updatedProject: voiceRes.project,
      };
    }
    if (toolName === 'upsert_table_row') {
      const targetTableName = String(args.tableName ?? tables[0]?.name ?? '').trim();
      const voiceRes = executeVoiceToolAction(project, 'add_row', {
        tableName: targetTableName,
        valuesJson: typeof args.valuesJson === 'string' ? args.valuesJson : undefined,
      });
      if (voiceRes.project) {
        const list = ensureProjectsFile();
        const idx = list.findIndex((p) => p.id === voiceRes.project!.id);
        if (idx >= 0) list[idx] = voiceRes.project!;
        saveProjectsFile(list);
      }
      return {
        output: { ok: voiceRes.ok, message: voiceRes.resultMessage },
        updatedProject: voiceRes.project,
      };
    }
    if (toolName === 'fix_all_errors_and_harden') {
      const hardened = hardenDatabaseProject(project);
      const list = ensureProjectsFile();
      const idx = list.findIndex((p) => p.id === hardened.hardenedProject.id);
      if (idx >= 0) list[idx] = hardened.hardenedProject;
      saveProjectsFile(list);
      return {
        output: { ok: true, patchedIssues: hardened.fixedCount, status: 'Hardened & Saved' },
        updatedProject: hardened.hardenedProject,
      };
    }
    return {
      output: {
        proposal: `Applied DDL sync check for ${tables.length} table(s).`,
        approved: true,
      },
    };
  }

  app.post('/api/mcp/execute', (req, res) => {
    const serverId = String(req.body?.serverId ?? '');
    const toolName = String(req.body?.toolName ?? '');
    const approved = Boolean(req.body?.approved);
    const args = (req.body?.args && typeof req.body.args === 'object' ? req.body.args : {}) as Record<string, unknown>;
    const project = (req.body?.project as DatabaseProject | undefined) ?? ensureProjectsFile()[0];

    const srv = mcpServersState.find((s) => s.id === serverId);
    if (!srv) {
      res.status(404).json({ error: 'MCP server not found.' });
      return;
    }
    if (!srv.connected) {
      res.status(400).json({ error: `"${srv.name}" is disconnected. Connect it first.` });
      return;
    }
    const tool = srv.tools.find((t) => t.name === toolName);
    if (!tool) {
      res.status(404).json({ error: `Tool "${toolName}" is not registered on ${srv.name}.` });
      return;
    }
    if (tool.mutating && srv.permissionMode === 'read_only') {
      appendMcpLog(srv.name, `Blocked mutating tool "${toolName}" (Read-Only mode).`, false);
      res.status(403).json({ error: `Blocked "${toolName}": server permission is set to Read-Only.` });
      return;
    }
    if (tool.mutating && srv.permissionMode === 'approval_required' && !approved) {
      res.status(409).json({
        requiresApproval: true,
        error: `Tool "${toolName}" requires explicit user approval before execution.`,
      });
      return;
    }

    const result = runMcpToolExecution(srv, toolName, project, args);
    appendMcpLog(srv.name, `Executed MCP tool "${toolName}" (${srv.permissionMode}).`, true);
    res.json({
      ok: true,
      toolName,
      output: result.output,
      updatedProject: result.updatedProject,
      logs: mcpLogsState,
    });
  });

  // External JSON-RPC 2.0 MCP endpoint for Claude Desktop, ChatGPT Actions & Google Antigravity
  app.post('/api/mcp/rpc', (req, res) => {
    const { id, method, params } = (req.body ?? {}) as {
      id?: string | number | null;
      method?: string;
      params?: Record<string, unknown>;
    };
    const projects = ensureProjectsFile();
    const activeProj = projects[0];

    if (method === 'initialize') {
      res.json({
        jsonrpc: '2.0',
        id: id ?? 1,
        result: {
          protocolVersion: '2025-03-26',
          serverInfo: { name: 'jarvis-database-studio-mcp', version: '2.0.0' },
          capabilities: { tools: { listChanged: true } },
        },
      });
      return;
    }
    if (method === 'tools/list') {
      res.json({
        jsonrpc: '2.0',
        id: id ?? 1,
        result: {
          tools: FULL_APP_MCP_TOOLS.map((t) => ({
            name: t.name,
            description: t.description,
            inputSchema: { type: 'object', properties: {} },
          })),
        },
      });
      return;
    }
    if (method === 'tools/call') {
      const toolName = String(params?.name ?? 'read_full_workspace');
      const args = (params?.arguments && typeof params.arguments === 'object' ? params.arguments : {}) as Record<string, unknown>;
      const bridge = mcpServersState[0];
      const exec = runMcpToolExecution(bridge, toolName, activeProj, args);
      appendMcpLog('External MCP RPC', `Called "${toolName}" with full access.`, true);
      res.json({
        jsonrpc: '2.0',
        id: id ?? 1,
        result: { content: [{ type: 'text', text: JSON.stringify(exec.output, null, 2) }] },
      });
      return;
    }
    res.json({ jsonrpc: '2.0', id: id ?? null, result: { ok: true, message: 'MCP endpoint active' } });
  });

  const toInteractionsJsonSchema = (spec: VoiceToolParamSchema): Record<string, unknown> => {
    const typeLower = spec.type.toLowerCase();
    const out: Record<string, unknown> = {
      type: typeLower,
      ...(spec.description ? { description: spec.description } : {}),
      ...(spec.enum ? { enum: spec.enum } : {}),
      ...(spec.required ? { required: spec.required } : {}),
    };
    if (spec.properties) {
      out.properties = Object.fromEntries(
        Object.entries(spec.properties).map(([k, v]) => [k, toInteractionsJsonSchema(v)])
      );
    }
    if (spec.items) {
      out.items = toInteractionsJsonSchema(spec.items);
    }
    return out;
  };

  const DELETE_TOOL_REINFORCEMENT =
    'DELETE TOOL RULE: Whenever the user asks in English, Tamil, or Tanglish (e.g. delete, remove, drop, clear, டெலீட், அழி, நீக்கு, நீக்கிடு, ரிமூவ், காலி பண்ணு, எடுத்துடு) to delete a table, all tables, a column, a row, a wire, or an imported file, IMMEDIATELY invoke the matching tool (delete_table, clear_all_tables, delete_column, delete_row, disconnect_ui_wire, delete_imported_file). Never pretend an item was deleted without calling the tool.';

  app.post('/api/ai/live-command', async (req, res) => {
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    const rawSystemInstruction =
      typeof req.body?.systemInstruction === 'string' ? req.body.systemInstruction.trim() : '';
    const systemInstruction = rawSystemInstruction
      ? `${rawSystemInstruction}\n\n${DELETE_TOOL_REINFORCEMENT}`
      : DELETE_TOOL_REINFORCEMENT;
    if (!prompt) {
      res.status(400).json({ ok: false, error: 'Prompt is required.' });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_API_KEY',
        error: 'Gemini API key is not configured in Settings > Secrets.',
      });
      return;
    }

    const voiceTools = VOICE_TOOL_SPECS.map((tool) => ({
      type: 'function' as const,
      name: tool.name,
      description: tool.description,
      parameters: toInteractionsJsonSchema(tool.parameters),
    }));

    const models = ['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-4-hydrogen'] as const;
    let lastError = 'Gemini live command failed.';
    let lastStatus = 500;
    let lastModel: string = models[0];

    for (const model of models) {
      lastModel = model;
      try {
        const interaction = await Promise.race([
          ai.interactions.create({
            model,
            input: prompt,
            store: false,
            system_instruction: systemInstruction,
            tools: voiceTools,
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error(`${model} timed out after 9000ms`)), 9000)
          ),
        ]);

        const functionCalls: Array<{ id?: string; name: string; args: Record<string, unknown> }> = [];
        for (const step of interaction.steps ?? []) {
          if (step.type === 'function_call') {
            functionCalls.push({
              id: step.id,
              name: step.name,
              args: (step.arguments ?? {}) as Record<string, unknown>,
            });
          }
        }

        res.json({
          ok: true,
          text: (interaction.output_text ?? '').trim(),
          functionCalls,
          engine: 'gemini',
          modelUsed: model,
        });
        return;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Gemini live command failed.';
        lastError = message;
        const isAuth = /\b(401|403|API_KEY_INVALID|API key not valid|PERMISSION_DENIED)\b/i.test(message);
        const isTransient = /\b(503|429|404|UNAVAILABLE|RESOURCE_EXHAUSTED|NOT_FOUND|high demand|overloaded|timed out|timeout|fetch failed)\b/i.test(
          message
        );
        lastStatus = isAuth ? 401 : isTransient ? 503 : 500;
        console.error('[api/ai/live-command]', { model, status: lastStatus, error: message });
        if (isAuth || !isTransient) break;
      }
    }

    res.status(lastStatus).json({
      ok: false,
      code: lastStatus === 401 ? 'INVALID_API_KEY' : lastStatus === 503 ? 'GEMINI_UNAVAILABLE' : 'GEMINI_ERROR',
      modelAttempted: lastModel,
      error: lastError,
    });
  });

  // Real Gemini TTS endpoint for Live Voice HTTP mode (audio/wav base64)
  app.post('/api/ai/tts', async (req, res) => {
    const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!rawText) {
      res.status(400).json({ ok: false, error: 'Text is required for TTS.' });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_API_KEY',
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }
    const allowedVoices = new Set(['Zephyr', 'Puck', 'Kore', 'Charon', 'Fenrir']);
    const reqVoice = typeof req.body?.voice === 'string' ? req.body.voice.trim() : 'Zephyr';
    const voice = allowedVoices.has(reqVoice) ? reqVoice : 'Zephyr';
    const text = rawText.slice(0, 600);
    const rawLang = typeof req.body?.lang === 'string' ? req.body.lang.trim().toLowerCase() : 'auto';
    const language = /[\u0B80-\u0BFF]/.test(text)
      ? 'ta-IN'
      : rawLang === 'ta' || rawLang === 'ta-in'
        ? 'ta-IN'
        : rawLang === 'hi' || rawLang === 'hi-in'
          ? 'hi-IN'
          : rawLang === 'es'
            ? 'es-ES'
            : rawLang === 'fr'
              ? 'fr-FR'
              : rawLang === 'de'
                ? 'de-DE'
                : rawLang === 'ja'
                  ? 'ja-JP'
                  : rawLang === 'ar'
                    ? 'ar-XA'
                    : 'en-US';
    const ttsModel = 'gemini-3.8-flash-lite-tts';
    try {
      const interaction = await Promise.race([
        audioAi.interactions.create({
          model: ttsModel,
          input: [
            {
              type: 'text',
              text,
              annotations: [
                {
                  type: 'speech_metadata',
                  style: 'Natural, warm, crisp live assistant voice',
                },
              ],
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [{ language, voice }],
          },
          store: false,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(`${ttsModel} timed out after 12000ms`)), 12000)
        ),
      ]);
      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ ok: false, code: 'EMPTY_AUDIO', error: 'Gemini TTS returned no audio data.' });
        return;
      }
      res.json({
        ok: true,
        audioBase64: audio.data,
        mimeType: audio.mime_type || 'audio/wav',
        voice,
        language,
        modelUsed: ttsModel,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gemini TTS failed.';
      const isAuth = /\b(401|403|API_KEY_INVALID|API key not valid|PERMISSION_DENIED)\b/i.test(message);
      console.error('[api/ai/tts]', { model: ttsModel, error: message });
      res.status(isAuth ? 401 : 503).json({
        ok: false,
        code: isAuth ? 'INVALID_API_KEY' : 'TTS_UNAVAILABLE',
        error: message,
      });
    }
  });

  // Safe AI engine status check (never exposes raw API keys)
  app.get('/api/ai/status', (_req, res) => {
    const geminiConfigured = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
    res.json({
      ok: true,
      geminiConfigured,
      geminiModel: 'gemini-3.5-flash-lite',
      ttsModel: 'gemini-3.8-flash-lite-tts',
      fallbackModels: ['gemini-helium', 'gemini-4-hydrogen'],
      offlineVoiceSupported: true,
      defaultOllamaUrl: 'http://127.0.0.1:11434',
      runtime: 'express',
    });
  });

  // Strict loopback validator for local Ollama proxy requests (prevents SSRF)
  const validateLoopbackOllamaUrl = (rawUrl: unknown): string | null => {
    const candidate = typeof rawUrl === 'string' && rawUrl.trim() ? rawUrl.trim() : 'http://127.0.0.1:11434';
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      const host = parsed.hostname.toLowerCase();
      if (host !== '127.0.0.1' && host !== 'localhost' && host !== '::1' && host !== '[::1]') {
        return null;
      }
      return `${parsed.protocol}//${parsed.host}`.replace(/\/+$/, '');
    } catch {
      return null;
    }
  };

  app.get('/api/ollama/status', async (req, res) => {
    const baseUrl = validateLoopbackOllamaUrl(req.query.url);
    if (!baseUrl) {
      res.status(400).json({
        available: false,
        url: String(req.query.url ?? ''),
        models: [],
        error: 'Only local loopback Ollama URLs (localhost / 127.0.0.1) are allowed.',
      });
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1800);
    try {
      const tagsResp = await fetch(`${baseUrl}/api/tags`, { signal: controller.signal });
      if (!tagsResp.ok) {
        res.json({ available: false, url: baseUrl, models: [], error: `Ollama returned HTTP ${tagsResp.status}` });
        return;
      }
      const tagsJson = (await tagsResp.json()) as { models?: Array<{ name?: string; model?: string; size?: number }> };
      const models = (tagsJson.models ?? [])
        .map((m) => String(m.name || m.model || '').trim())
        .filter(Boolean);
      let version: string | undefined;
      try {
        const verResp = await fetch(`${baseUrl}/api/version`, { signal: controller.signal });
        if (verResp.ok) {
          const verJson = (await verResp.json()) as { version?: string };
          version = verJson.version;
        }
      } catch {
        // optional
      }
      res.json({ available: true, url: baseUrl, models, version });
    } catch {
      res.json({
        available: false,
        url: baseUrl,
        models: [],
        downloadUrl: 'https://ollama.com/download',
        error: 'Ollama is not running on this machine yet.',
      });
    } finally {
      clearTimeout(timer);
    }
  });

  app.post('/api/ollama/chat', async (req, res) => {
    const baseUrl = validateLoopbackOllamaUrl(req.body?.url);
    const model = typeof req.body?.model === 'string' ? req.body.model.trim() : '';
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    const systemInstruction = typeof req.body?.systemInstruction === 'string' ? req.body.systemInstruction : '';

    if (!baseUrl) {
      res.status(400).json({ error: 'Invalid Ollama loopback URL.' });
      return;
    }
    if (!model || !prompt) {
      res.status(400).json({ error: 'Model and prompt are required.' });
      return;
    }

    const toolGuide = [
      'You are SchemaPulse Local Brain running on Ollama. You control a visual database schema & live UI preview studio.',
      'Respond concisely in the same language as the user (Tamil or English).',
      'When the user asks to perform an action (create table, add column, connect tables/columns, delete table, switch SQL dialect, arrange layout, fix errors, run security check, export SQL/zip, open preview, test form), append EXACTLY one JSON block at the end like:',
      '```json',
      '{"actions":[{"name":"create_table","args":{"tableName":"Users","columns":[{"name":"id","dataType":"INT","isPrimaryKey":true},{"name":"email","dataType":"VARCHAR(255)"}]}}]}',
      '```',
      `Available tool names: ${VOICE_TOOL_SPECS.map((t) => t.name).join(', ')}.`,
    ].join('\n');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 35000);
    try {
      const ollamaResp = await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          stream: false,
          messages: [
            { role: 'system', content: systemInstruction ? `${systemInstruction}\n\n${toolGuide}` : toolGuide },
            { role: 'user', content: prompt },
          ],
        }),
      });
      if (!ollamaResp.ok) {
        const errText = await ollamaResp.text().catch(() => '');
        res.status(502).json({ error: `Ollama chat failed (${ollamaResp.status}): ${errText.slice(0, 180)}` });
        return;
      }
      const data = (await ollamaResp.json()) as { message?: { content?: string }; response?: string };
      const rawContent = String(data.message?.content ?? data.response ?? '').trim();

      // Extract optional JSON action block
      const functionCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
      let displayText = rawContent;
      const jsonMatch = rawContent.match(/```json\s*([\s\S]*?)\s*```/i);
      if (jsonMatch) {
        try {
          const parsed = JSON.parse(jsonMatch[1]) as { actions?: Array<{ name?: string; args?: Record<string, unknown> }> };
          if (Array.isArray(parsed.actions)) {
            for (const act of parsed.actions) {
              if (typeof act.name === 'string' && VOICE_TOOL_SPECS.some((t) => t.name === act.name)) {
                functionCalls.push({ name: act.name, args: act.args ?? {} });
              }
            }
          }
          displayText = rawContent.replace(jsonMatch[0], '').trim();
        } catch {
          // keep text response if model emitted malformed JSON
        }
      }

      res.json({ ok: true, model, text: displayText || rawContent, functionCalls });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to reach local Ollama server.';
      res.status(502).json({ error: message });
    } finally {
      clearTimeout(timer);
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/api/live-voice' });

  wss.on('connection', (clientWs: WebSocket) => {
    let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let closed = false;

    const sendJson = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === clientWs.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const cleanupSession = () => {
      closed = true;
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // ignore close errors
        }
        liveSession = null;
      }
    };

    clientWs.on('close', cleanupSession);
    clientWs.on('error', cleanupSession);

    clientWs.on('message', async (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === 'init') {
        if (!process.env.GEMINI_API_KEY) {
          sendJson({
            type: 'error',
            error: 'Gemini API key is not configured in Settings > Secrets.',
          });
          clientWs.close();
          return;
        }
        if (liveSession) return;

        const voiceName =
          typeof msg.voiceName === 'string' && msg.voiceName.trim()
            ? msg.voiceName.trim()
            : 'Zephyr';
        const systemInstruction =
          typeof msg.systemInstruction === 'string' && msg.systemInstruction.trim()
            ? msg.systemInstruction
            : 'You are the JARVIS voice database architect.';

        try {
          liveSession = await liveAi.live.connect({
            model: 'gemini-4-live',
            config: {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              tools: [{ functionDeclarations: VOICE_FUNCTION_DECLARATIONS }],
              systemInstruction,
            },
            callbacks: {
              onopen: () => {
                if (!closed) sendJson({ type: 'ready' });
              },
              onmessage: (message: LiveServerMessage) => {
                if (closed) return;
                const content = message.serverContent;
                if (content?.inputTranscription?.text) {
                  sendJson({
                    type: 'input_transcript',
                    text: content.inputTranscription.text,
                  });
                }
                if (content?.outputTranscription?.text) {
                  sendJson({
                    type: 'output_transcript',
                    text: content.outputTranscription.text,
                  });
                }
                for (const part of content?.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    sendJson({ type: 'audio', data: part.inlineData.data });
                  }
                }
                if (content?.interrupted) {
                  sendJson({ type: 'interrupted' });
                }
                if (content?.turnComplete) {
                  sendJson({ type: 'turn_complete' });
                }
                if (message.toolCall?.functionCalls?.length) {
                  sendJson({
                    type: 'tool_calls',
                    calls: message.toolCall.functionCalls,
                  });
                }
              },
              onerror: (e: ErrorEvent) => {
                if (!closed) {
                  sendJson({
                    type: 'error',
                    error: e?.message || 'Gemini Live connection error.',
                  });
                }
              },
              onclose: () => {
                if (!closed) {
                  sendJson({ type: 'closed' });
                }
              },
            },
          });
          if (closed) {
            liveSession.close();
            liveSession = null;
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Unable to start Gemini Live session.';
          sendJson({ type: 'error', error: message });
        }
        return;
      }

      if (!liveSession) return;

      try {
        if (msg.type === 'audio' && typeof msg.data === 'string') {
          liveSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
          liveSession.sendRealtimeInput({ text: msg.text.trim() });
        } else if (
          msg.type === 'context_update' &&
          typeof msg.systemInstruction === 'string'
        ) {
          liveSession.sendContextUpdate({ systemInstruction: msg.systemInstruction });
        } else if (msg.type === 'tool_response' && Array.isArray(msg.functionResponses)) {
          liveSession.sendToolResponse({
            functionResponses: msg.functionResponses as Array<{
              id?: string;
              name?: string;
              response: Record<string, unknown>;
            }>,
          });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Live input failed.';
        sendJson({ type: 'error', error: message });
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`JARVIS server listening on http://localhost:${PORT}`);
  });
}

startServer();
