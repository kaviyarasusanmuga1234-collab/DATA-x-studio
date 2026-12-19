import { GoogleGenAI } from '@google/genai';

export interface ApiRequestLike {
  method?: string;
  body?: unknown;
  on?: (event: string, listener: (chunk?: unknown) => void) => void;
}

export interface ApiResponseLike {
  statusCode: number;
  setHeader: (name: string, value: string) => void;
  end: (body?: string) => void;
}

interface JsonToolSchema {
  type: 'function';
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

const VOICE_INTERACTION_TOOLS: JsonToolSchema[] = [
  {
    type: 'function',
    name: 'create_table',
    description: 'Create a new database table on the visual canvas with optional custom columns or starter structure.',
    parameters: {
      type: 'object',
      properties: {
        tableName: { type: 'string', description: 'Clean identifier name for the table (e.g. Customers, Orders, Invoices).' },
        columns: {
          type: 'array',
          description: 'Optional list of columns to initialize inside the new table.',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              dataType: { type: 'string' },
              isPrimaryKey: { type: 'boolean' },
              isUnique: { type: 'boolean' },
              isNotNull: { type: 'boolean' },
            },
            required: ['name'],
          },
        },
      },
      required: ['tableName'],
    },
  },
  {
    type: 'function',
    name: 'rename_table',
    description: 'Rename an existing table on the visual canvas.',
    parameters: {
      type: 'object',
      properties: {
        currentName: { type: 'string', description: 'Existing table name.' },
        newName: { type: 'string', description: 'New name for the table.' },
      },
      required: ['currentName', 'newName'],
    },
  },
  {
    type: 'function',
    name: 'delete_table',
    description: 'Delete an existing table and its connected relationships from the workspace.',
    parameters: {
      type: 'object',
      properties: {
        tableName: { type: 'string', description: 'Name of the table to delete.' },
      },
      required: ['tableName'],
    },
  },
  {
    type: 'function',
    name: 'clear_all_tables',
    description: 'Remove all tables and relationships from the current workspace tab.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function',
    name: 'add_column',
    description: 'Add a new column to an existing table.',
    parameters: {
      type: 'object',
      properties: {
        tableName: { type: 'string', description: 'Target table name.' },
        columnName: { type: 'string', description: 'New column name.' },
        dataType: { type: 'string', description: 'SQL data type such as INT, VARCHAR(255), TEXT, BOOLEAN, DECIMAL(10,2), DATE, DATETIME, TIMESTAMP, JSON.' },
        isPrimaryKey: { type: 'boolean' },
        isUnique: { type: 'boolean' },
        isNotNull: { type: 'boolean' },
        isAutoIncrement: { type: 'boolean' },
        isIndexed: { type: 'boolean' },
      },
      required: ['tableName', 'columnName'],
    },
  },
  {
    type: 'function',
    name: 'rename_column',
    description: 'Rename an existing column inside a table.',
    parameters: {
      type: 'object',
      properties: {
        tableName: { type: 'string' },
        oldColumnName: { type: 'string' },
        newColumnName: { type: 'string' },
      },
      required: ['tableName', 'oldColumnName', 'newColumnName'],
    },
  },
  {
    type: 'function',
    name: 'delete_column',
    description: 'Delete a column from an existing table.',
    parameters: {
      type: 'object',
      properties: {
        tableName: { type: 'string' },
        columnName: { type: 'string' },
      },
      required: ['tableName', 'columnName'],
    },
  },
  {
    type: 'function',
    name: 'set_column_constraint',
    description: 'Enable or disable primary_key, unique, not_null, or indexed constraint on a column.',
    parameters: {
      type: 'object',
      properties: {
        tableName: { type: 'string' },
        columnName: { type: 'string' },
        constraint: { type: 'string', enum: ['primary_key', 'unique', 'not_null', 'indexed'] },
        enabled: { type: 'boolean' },
      },
      required: ['tableName', 'columnName', 'constraint', 'enabled'],
    },
  },
  {
    type: 'function',
    name: 'add_row',
    description: 'Insert a new row of data into an existing table.',
    parameters: {
      type: 'object',
      properties: {
        tableName: { type: 'string' },
        valuesJson: { type: 'string', description: 'Optional JSON object string mapping column names to values.' },
      },
      required: ['tableName'],
    },
  },
  {
    type: 'function',
    name: 'delete_row',
    description: 'Delete a row from a table by 1-based row number.',
    parameters: {
      type: 'object',
      properties: {
        tableName: { type: 'string' },
        rowNumber: { type: 'number', description: '1-based index of the row to delete (defaults to last row).' },
      },
      required: ['tableName'],
    },
  },
  {
    type: 'function',
    name: 'connect_tables_fk',
    description: 'Link two tables together with a foreign key relationship line.',
    parameters: {
      type: 'object',
      properties: {
        sourceTable: { type: 'string' },
        sourceColumn: { type: 'string' },
        targetTable: { type: 'string' },
        targetColumn: { type: 'string' },
        relationshipType: { type: 'string', enum: ['one-to-one', 'one-to-many', 'many-to-many'] },
        onDelete: { type: 'string', enum: ['RESTRICT', 'CASCADE', 'SET NULL', 'NO ACTION'] },
      },
      required: ['sourceTable', 'sourceColumn', 'targetTable'],
    },
  },
  {
    type: 'function',
    name: 'link_total_project',
    description: 'Link the entire active database project with live app endpoints for real-time orders and user logins.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function',
    name: 'open_tool_panel',
    description: 'Open or switch to any workspace tool, drawer, sidebar, or view.',
    parameters: {
      type: 'object',
      properties: {
        tool: {
          type: 'string',
          enum: [
            'components',
            'properties',
            'index',
            'ai_connections',
            'analysis_ai',
            'live_link',
            'mysql_server',
            'erd_legend',
            'live_code',
            'converter',
            'designer',
            'data_flow',
            'project_brain',
            'security_audit',
            'time_machine',
            'perf_lab',
            'mcp_center',
            'projects',
            'minimap',
            'live_preview',
            'ai_agent',
            'qr_download',
            'hacker_pentest',
            'ai_settings',
            'new_tab',
            'new_session',
            'undo',
            'redo',
          ],
        },
      },
      required: ['tool'],
    },
  },
  {
    type: 'function',
    name: 'switch_voice_language',
    description: 'Switch the Voice AI conversation & recognition language immediately when requested.',
    parameters: {
      type: 'object',
      properties: {
        language: { type: 'string', enum: ['auto', 'en', 'ta', 'hi', 'es', 'fr', 'de', 'ja', 'ar'] },
      },
      required: ['language'],
    },
  },
  {
    type: 'function',
    name: 'arrange_workspace',
    description: 'Arrange tables step-by-step, space tabs, fit diagram to screen, zoom in/out, select all tables, or toggle FK filter.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['space_tab', 'auto_arrange', 'fit_view', 'zoom_in', 'zoom_out', 'toggle_fk_filter', 'select_all_tables'],
        },
      },
      required: ['action'],
    },
  },
  {
    type: 'function',
    name: 'switch_dialect',
    description: 'Switch the active SQL dialect between sqlite, mysql, and postgresql.',
    parameters: {
      type: 'object',
      properties: {
        dialect: { type: 'string', enum: ['sqlite', 'mysql', 'postgresql'] },
      },
      required: ['dialect'],
    },
  },
  {
    type: 'function',
    name: 'toggle_theme',
    description: 'Switch the UI theme between light and dark mode.',
    parameters: {
      type: 'object',
      properties: {
        theme: { type: 'string', enum: ['light', 'dark', 'toggle'] },
      },
      required: ['theme'],
    },
  },
  {
    type: 'function',
    name: 'export_workspace',
    description: 'Download/export the current schema or docs.',
    parameters: {
      type: 'object',
      properties: {
        format: { type: 'string', enum: ['sql', 'pdf', 'png', 'json', 'csv', 'docs_md', 'docs_html', 'docs_pdf'] },
      },
      required: ['format'],
    },
  },
  {
    type: 'function',
    name: 'get_schema_summary',
    description: 'Inspect and summarize all tables, columns, relationships, wires, and row counts.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function',
    name: 'connect_ui_to_column',
    description: 'Connect a database table or column directly to a UI input or button inside Live Preview.',
    parameters: {
      type: 'object',
      properties: {
        tableName: { type: 'string' },
        columnName: { type: 'string' },
        uiTarget: { type: 'string' },
        pageRoute: { type: 'string' },
      },
      required: ['tableName', 'uiTarget'],
    },
  },
  {
    type: 'function',
    name: 'disconnect_ui_wire',
    description: 'Disconnect an active Live Preview wire connection.',
    parameters: {
      type: 'object',
      properties: {
        tableName: { type: 'string' },
        uiTarget: { type: 'string' },
      },
    },
  },
  {
    type: 'function',
    name: 'test_live_preview_data',
    description: 'Fill and submit test values directly inside Live Preview form inputs.',
    parameters: {
      type: 'object',
      properties: {
        valuesJson: { type: 'string' },
        pageRoute: { type: 'string' },
        submit: { type: 'boolean' },
      },
      required: ['valuesJson'],
    },
  },
  {
    type: 'function',
    name: 'run_fix_errors_and_security',
    description: 'Run post-connection Error Fixer, broken preview wire check, and security hardening.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function',
    name: 'export_project_zip',
    description: 'Bundle the connected UI files, Express backend server, and SQL files into a .zip download.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function',
    name: 'delete_imported_file',
    description: 'Delete an imported HTML/React/CSS file (or clear all imported files) from Live Preview.',
    parameters: {
      type: 'object',
      properties: {
        filePath: { type: 'string' },
        clearAll: { type: 'boolean' },
      },
    },
  },
];

function sendJson(res: ApiResponseLike, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: ApiRequestLike): Promise<Record<string, unknown> | null> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      if (!req.body.trim()) return {};
      try {
        const parsed = JSON.parse(req.body);
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
      } catch {
        return null;
      }
    }
    if (req.body && typeof req.body === 'object') {
      return req.body as Record<string, unknown>;
    }
    return null;
  }

  if (typeof req.on !== 'function') return {};

  return new Promise((resolve) => {
    const chunks: string[] = [];
    req.on?.('data', (chunk) => {
      chunks.push(typeof chunk === 'string' ? chunk : Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk ?? ''));
    });
    req.on?.('end', () => {
      const raw = chunks.join('').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        resolve(parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null);
      } catch {
        resolve(null);
      }
    });
    req.on?.('error', () => resolve(null));
  });
}

export default async function handler(req: ApiRequestLike, res: ApiResponseLike): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Allow', 'POST, OPTIONS');
    res.end('');
    return;
  }
  if (method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    sendJson(res, 405, { ok: false, error: 'Method not allowed. Use POST.' });
    return;
  }

  const body = await readJsonBody(req);
  if (!body) {
    sendJson(res, 400, { ok: false, error: 'Invalid JSON request body.' });
    return;
  }

  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  const systemInstruction =
    typeof body.systemInstruction === 'string' ? body.systemInstruction : undefined;

  if (!prompt) {
    sendJson(res, 400, { ok: false, error: 'Prompt is required.' });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    sendJson(res, 503, {
      ok: false,
      error: 'GEMINI_API_KEY is not configured in Vercel Environment Variables.',
    });
    return;
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const runModel = async (model: string) =>
      ai.interactions.create({
        model,
        input: prompt,
        store: false,
        ...(systemInstruction ? { system_instruction: systemInstruction } : {}),
        tools: VOICE_INTERACTION_TOOLS,
      });

    let modelUsed = 'gemini-4-hydrogen';
    let interaction;
    try {
      interaction = await runModel(modelUsed);
    } catch (primaryErr) {
      const msg = primaryErr instanceof Error ? primaryErr.message : '';
      const isTransient = /\b(503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded)\b/i.test(msg);
      if (!isTransient) throw primaryErr;
      modelUsed = 'gemini-3.5-flash-lite';
      interaction = await runModel(modelUsed);
    }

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

    sendJson(res, 200, {
      ok: true,
      text: (interaction.output_text ?? '').trim(),
      functionCalls,
      engine: 'gemini',
      modelUsed,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gemini live command failed.';
    const isTransient = /\b(503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded)\b/i.test(message);
    sendJson(res, isTransient ? 503 : 500, { ok: false, error: message });
  }
}
