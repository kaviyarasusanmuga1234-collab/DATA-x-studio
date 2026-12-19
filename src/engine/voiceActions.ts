import type {
  CellValue,
  ColumnDataType,
  ColumnSchema,
  DatabaseProject,
  ReferentialAction,
  RelationshipSchema,
  RelationshipType,
  SqlDialect,
  TableSchema,
} from '../types/schema';
import { arrangeTablesStepByStep, calculateOptimalTableWidth } from './layoutUtils';
import { linkEntireProjectToDatabase } from './liveLink';
import { TABLE_COLOR_PRESETS } from './schemaPresets';
import { areTypesCompatible, detectRelationships, validateNewRelationship } from './schemaValidator';

export interface VoiceToolParamSchema {
  type: 'OBJECT' | 'STRING' | 'BOOLEAN' | 'NUMBER' | 'ARRAY';
  description?: string;
  enum?: string[];
  properties?: Record<string, VoiceToolParamSchema>;
  items?: VoiceToolParamSchema;
  required?: string[];
}

export interface VoiceToolSpec {
  name: string;
  description: string;
  parameters: VoiceToolParamSchema;
}

export type VoiceLanguageCode = 'auto' | 'en' | 'ta' | 'hi' | 'es' | 'fr' | 'de' | 'ja' | 'ar';

export const VOICE_LANGUAGES: { code: VoiceLanguageCode; label: string; nativeLabel: string }[] = [
  { code: 'auto', label: 'Tamil + English (Auto)', nativeLabel: 'தமிழ் / English' },
  { code: 'en', label: 'English', nativeLabel: 'English (US/UK)' },
  { code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ்' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी' },
  { code: 'es', label: 'Spanish', nativeLabel: 'Español' },
  { code: 'fr', label: 'French', nativeLabel: 'Français' },
  { code: 'de', label: 'German', nativeLabel: 'Deutsch' },
  { code: 'ja', label: 'Japanese', nativeLabel: '日本語' },
  { code: 'ar', label: 'Arabic', nativeLabel: 'العربية' },
];

export interface VoicePreviewAnchorInfo {
  pageRoute: string;
  anchorId: string;
  label: string;
  tag: 'form' | 'button' | 'section' | 'input';
  fieldKey?: string;
}

export interface VoicePreviewContext {
  importedFiles: string[];
  pages: { route: string; title: string }[];
  anchors: VoicePreviewAnchorInfo[];
}

export type VoiceUiEffect =
  | { type: 'select_table'; tableId: string | null; columnId?: string | null }
  | { type: 'open_panel'; panel: string }
  | { type: 'arrange'; action: string }
  | { type: 'theme'; theme: 'light' | 'dark' | 'toggle' }
  | { type: 'voice_language'; language: VoiceLanguageCode }
  | { type: 'export'; format: string }
  | { type: 'link_total_project'; ordersTableId: string; linkedTablesCount: number }
  | {
      type: 'connect_ui_wire';
      tableName: string;
      columnName?: string;
      uiTarget: string;
      pageRoute?: string;
      tableId: string;
      columnId?: string;
      color?: string;
    }
  | { type: 'disconnect_ui_wire'; wireId?: string; tableName?: string; uiTarget?: string }
  | { type: 'test_live_preview'; values: Record<string, string>; pageRoute?: string; submit?: boolean }
  | { type: 'fix_and_harden' }
  | { type: 'export_zip' }
  | { type: 'delete_imported_file'; filePath?: string; clearAll?: boolean };

export interface VoiceToolExecutionResult {
  ok: boolean;
  resultMessage: string;
  project?: DatabaseProject;
  addedRowIds?: string[];
  uiEffects?: VoiceUiEffect[];
}

export const VOICE_TOOL_SPECS: VoiceToolSpec[] = [
  {
    name: 'create_table',
    description:
      'Create a new database table on the visual canvas with optional custom columns or starter structure.',
    parameters: {
      type: 'OBJECT',
      properties: {
        tableName: { type: 'STRING', description: 'Clean identifier name for the table (e.g. Customers, Orders, Invoices).' },
        columns: {
          type: 'ARRAY',
          description: 'Optional list of columns to initialize inside the new table.',
          items: {
            type: 'OBJECT',
            properties: {
              name: { type: 'STRING' },
              dataType: { type: 'STRING' },
              isPrimaryKey: { type: 'BOOLEAN' },
              isUnique: { type: 'BOOLEAN' },
              isNotNull: { type: 'BOOLEAN' },
            },
            required: ['name'],
          },
        },
      },
      required: ['tableName'],
    },
  },
  {
    name: 'rename_table',
    description: 'Rename an existing table on the visual canvas.',
    parameters: {
      type: 'OBJECT',
      properties: {
        currentName: { type: 'STRING', description: 'Existing table name.' },
        newName: { type: 'STRING', description: 'New name for the table.' },
      },
      required: ['currentName', 'newName'],
    },
  },
  {
    name: 'delete_table',
    description: 'Delete an existing table and its connected relationships from the workspace.',
    parameters: {
      type: 'OBJECT',
      properties: {
        tableName: { type: 'STRING', description: 'Name of the table to delete.' },
      },
      required: ['tableName'],
    },
  },
  {
    name: 'clear_all_tables',
    description: 'Remove all tables and relationships from the current workspace tab.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'add_column',
    description: 'Add a new column to an existing table.',
    parameters: {
      type: 'OBJECT',
      properties: {
        tableName: { type: 'STRING', description: 'Target table name.' },
        columnName: { type: 'STRING', description: 'New column name.' },
        dataType: {
          type: 'STRING',
          description: 'SQL data type such as INT, VARCHAR(255), TEXT, BOOLEAN, DECIMAL(10,2), DATE, DATETIME, TIMESTAMP, JSON.',
        },
        isPrimaryKey: { type: 'BOOLEAN' },
        isUnique: { type: 'BOOLEAN' },
        isNotNull: { type: 'BOOLEAN' },
        isAutoIncrement: { type: 'BOOLEAN' },
        isIndexed: { type: 'BOOLEAN' },
      },
      required: ['tableName', 'columnName'],
    },
  },
  {
    name: 'rename_column',
    description: 'Rename an existing column inside a table.',
    parameters: {
      type: 'OBJECT',
      properties: {
        tableName: { type: 'STRING' },
        oldColumnName: { type: 'STRING' },
        newColumnName: { type: 'STRING' },
      },
      required: ['tableName', 'oldColumnName', 'newColumnName'],
    },
  },
  {
    name: 'delete_column',
    description: 'Delete a column from an existing table.',
    parameters: {
      type: 'OBJECT',
      properties: {
        tableName: { type: 'STRING' },
        columnName: { type: 'STRING' },
      },
      required: ['tableName', 'columnName'],
    },
  },
  {
    name: 'set_column_constraint',
    description: 'Enable or disable primary_key, unique, not_null, or indexed constraint on a column.',
    parameters: {
      type: 'OBJECT',
      properties: {
        tableName: { type: 'STRING' },
        columnName: { type: 'STRING' },
        constraint: { type: 'STRING', enum: ['primary_key', 'unique', 'not_null', 'indexed'] },
        enabled: { type: 'BOOLEAN' },
      },
      required: ['tableName', 'columnName', 'constraint', 'enabled'],
    },
  },
  {
    name: 'add_row',
    description: 'Insert a new row of data into an existing table.',
    parameters: {
      type: 'OBJECT',
      properties: {
        tableName: { type: 'STRING' },
        valuesJson: {
          type: 'STRING',
          description: 'Optional JSON object string mapping column names to values (e.g. {"email":"a@b.com"}).',
        },
      },
      required: ['tableName'],
    },
  },
  {
    name: 'delete_row',
    description: 'Delete a row from a table by 1-based row number.',
    parameters: {
      type: 'OBJECT',
      properties: {
        tableName: { type: 'STRING' },
        rowNumber: { type: 'NUMBER', description: '1-based index of the row to delete (defaults to last row).' },
      },
      required: ['tableName'],
    },
  },
  {
    name: 'connect_tables_fk',
    description: 'Link two tables together with a foreign key relationship line.',
    parameters: {
      type: 'OBJECT',
      properties: {
        sourceTable: { type: 'STRING', description: 'Child/source table holding the foreign key column.' },
        sourceColumn: { type: 'STRING', description: 'Column on sourceTable (created automatically if missing).' },
        targetTable: { type: 'STRING', description: 'Parent/target table being referenced.' },
        targetColumn: { type: 'STRING', description: 'Referenced Primary Key or Unique column on targetTable (defaults to target PK).' },
        relationshipType: { type: 'STRING', enum: ['one-to-one', 'one-to-many', 'many-to-many'] },
        onDelete: { type: 'STRING', enum: ['RESTRICT', 'CASCADE', 'SET NULL', 'NO ACTION'] },
      },
      required: ['sourceTable', 'sourceColumn', 'targetTable'],
    },
  },
  {
    name: 'link_total_project',
    description:
      'Link the entire active database project with live app endpoints for real-time e-commerce orders and user logins.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'open_tool_panel',
    description:
      'Open, switch to, or trigger any workspace tool, drawer, sidebar, or view such as components, properties, index, ai_connections, analysis_ai, live_link, mysql_server, erd_legend, live_code, converter, designer, data_flow, project_brain, security_audit, time_machine, perf_lab, mcp_center, projects, minimap, new_tab, new_session, undo, or redo.',
    parameters: {
      type: 'OBJECT',
      properties: {
        tool: {
          type: 'STRING',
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
    name: 'switch_voice_language',
    description:
      'Switch the Voice AI conversation & recognition language immediately when requested by voice (e.g. Tamil, English, Hindi, Spanish, French, German, Japanese, Arabic, or Auto bilingual).',
    parameters: {
      type: 'OBJECT',
      properties: {
        language: {
          type: 'STRING',
          enum: ['auto', 'en', 'ta', 'hi', 'es', 'fr', 'de', 'ja', 'ar'],
          description: 'Target language code.',
        },
      },
      required: ['language'],
    },
  },
  {
    name: 'arrange_workspace',
    description:
      'Arrange tables step-by-step, space tabs, fit diagram to screen, zoom in/out, select all tables, or toggle FK connected filter.',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: {
          type: 'STRING',
          enum: [
            'space_tab',
            'auto_arrange',
            'fit_view',
            'zoom_in',
            'zoom_out',
            'toggle_fk_filter',
            'select_all_tables',
          ],
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'switch_dialect',
    description: 'Switch the active SQL dialect between sqlite, mysql, and postgresql.',
    parameters: {
      type: 'OBJECT',
      properties: {
        dialect: { type: 'STRING', enum: ['sqlite', 'mysql', 'postgresql'] },
      },
      required: ['dialect'],
    },
  },
  {
    name: 'toggle_theme',
    description: 'Switch the UI theme between light and dark mode.',
    parameters: {
      type: 'OBJECT',
      properties: {
        theme: { type: 'STRING', enum: ['light', 'dark', 'toggle'] },
      },
      required: ['theme'],
    },
  },
  {
    name: 'export_workspace',
    description: 'Download/export the current schema or docs as sql, pdf, png, json, csv, docs_md, docs_html, or docs_pdf.',
    parameters: {
      type: 'OBJECT',
      properties: {
        format: { type: 'STRING', enum: ['sql', 'pdf', 'png', 'json', 'csv', 'docs_md', 'docs_html', 'docs_pdf'] },
      },
      required: ['format'],
    },
  },
  {
    name: 'get_schema_summary',
    description: 'Inspect and summarize all tables, columns, relationships, wires, and row counts in the active project.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'connect_ui_to_column',
    description:
      'Connect a database table or specific column directly to a UI input box (like Email, Password) or button (like Sign In, Submit) inside Live Preview.',
    parameters: {
      type: 'OBJECT',
      properties: {
        tableName: { type: 'STRING', description: 'Database table name (created automatically if missing).' },
        columnName: { type: 'STRING', description: 'Optional target column name inside the table (created automatically if missing).' },
        uiTarget: { type: 'STRING', description: 'UI input, field name, placeholder, or button label to wire (e.g. password, email, Sign In, Checkout).' },
        pageRoute: { type: 'STRING', description: 'Optional preview route (e.g. /login, /).' },
      },
      required: ['tableName', 'uiTarget'],
    },
  },
  {
    name: 'disconnect_ui_wire',
    description: 'Disconnect an active Live Preview wire connection between a UI element and a database table/column.',
    parameters: {
      type: 'OBJECT',
      properties: {
        tableName: { type: 'STRING', description: 'Optional table name filter.' },
        uiTarget: { type: 'STRING', description: 'Optional UI element label or field key to disconnect.' },
      },
    },
  },
  {
    name: 'test_live_preview_data',
    description:
      'Fill and submit real test values directly inside the Live Preview UI form inputs so the user sees data flow live into the connected database table rows.',
    parameters: {
      type: 'OBJECT',
      properties: {
        valuesJson: {
          type: 'STRING',
          description: 'JSON object string mapping UI field names or input types to test values (e.g. {"email":"demo@app.com","password":"User@2026"}).',
        },
        pageRoute: { type: 'STRING', description: 'Optional route containing the target form.' },
        submit: { type: 'BOOLEAN', description: 'Whether to submit the form after filling inputs (default true).' },
      },
      required: ['valuesJson'],
    },
  },
  {
    name: 'run_fix_errors_and_security',
    description:
      'Run full post-connection Error Fixer, broken preview wire check, hacker penetration testing, and automatic schema security hardening.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'export_project_zip',
    description:
      'Bundle the connected UI files, Express backend server, db-connections.json, schema.sql, and seed.sql into a downloadable .zip project archive.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'delete_imported_file',
    description: 'Delete an imported HTML/React/CSS file (or clear all imported files) from Live Preview.',
    parameters: {
      type: 'OBJECT',
      properties: {
        filePath: { type: 'STRING', description: 'Exact or partial file path to remove.' },
        clearAll: { type: 'BOOLEAN', description: 'Set true to remove all imported files.' },
      },
    },
  },
];

const VALID_DATA_TYPES: ColumnDataType[] = [
  'INT',
  'BIGINT',
  'VARCHAR(255)',
  'VARCHAR(100)',
  'TEXT',
  'BOOLEAN',
  'DECIMAL(10,2)',
  'FLOAT',
  'DATE',
  'DATETIME',
  'TIMESTAMP',
  'JSON',
];

function normalizeDataType(raw: unknown): ColumnDataType {
  if (typeof raw !== 'string' || !raw.trim()) return 'VARCHAR(255)';
  const upper = raw.trim().toUpperCase();
  const exact = VALID_DATA_TYPES.find((t) => t === upper);
  if (exact) return exact;
  if (upper.includes('BIGINT')) return 'BIGINT';
  if (upper.includes('INT')) return 'INT';
  if (upper.includes('BOOL')) return 'BOOLEAN';
  if (upper.includes('DEC') || upper.includes('NUM') || upper.includes('MONEY')) return 'DECIMAL(10,2)';
  if (upper.includes('FLOAT') || upper.includes('DOUBLE')) return 'FLOAT';
  if (upper.includes('DATETIME')) return 'DATETIME';
  if (upper.includes('TIMESTAMP')) return 'TIMESTAMP';
  if (upper.includes('DATE')) return 'DATE';
  if (upper.includes('JSON')) return 'JSON';
  if (upper === 'TEXT') return 'TEXT';
  if (upper.includes('100')) return 'VARCHAR(100)';
  return 'VARCHAR(255)';
}

function normalizeEntityToken(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\b(the|table|tables|column|columns|col|entity|record|records)\b/gi, ' ')
    .replace(/(டேபிளை|டேபிள்|காலமை|காலம்)/g, ' ')
    .replace(/[_\-\s]+/g, ' ')
    .trim();
}

function singularizeToken(token: string): string {
  if (token.endsWith('ies') && token.length > 4) return `${token.slice(0, -3)}y`;
  if (token.endsWith('sses') && token.length > 5) return token.slice(0, -2);
  if (token.endsWith('es') && token.length > 4 && /(ch|sh|x|z|s)es$/.test(token)) {
    return token.slice(0, -2);
  }
  if (token.endsWith('s') && token.length > 3 && !token.endsWith('ss')) {
    return token.slice(0, -1);
  }
  return token;
}

function findTableByName(tables: TableSchema[], rawName: unknown): TableSchema | undefined {
  if (typeof rawName !== 'string' || !rawName.trim()) return undefined;
  const qRaw = rawName.trim().toLowerCase();
  const qNorm = normalizeEntityToken(qRaw);
  const qCompact = qNorm.replace(/\s+/g, '');
  const qSing = singularizeToken(qCompact);

  return (
    tables.find((t) => t.name.toLowerCase() === qRaw) ??
    tables.find((t) => normalizeEntityToken(t.name).replace(/\s+/g, '') === qCompact) ??
    (qSing
      ? tables.find((t) => singularizeToken(normalizeEntityToken(t.name).replace(/\s+/g, '')) === qSing)
      : undefined) ??
    tables.find((t) => {
      const tLow = t.name.toLowerCase();
      const tCompact = normalizeEntityToken(tLow).replace(/\s+/g, '');
      if (tLow.includes(qRaw) || qRaw.includes(tLow)) return true;
      if (qCompact.length >= 3 && (tCompact.includes(qCompact) || qCompact.includes(tCompact))) return true;
      if (qSing.length >= 3 && (singularizeToken(tCompact).includes(qSing) || qSing.includes(singularizeToken(tCompact)))) return true;
      return false;
    })
  );
}

function findColumnByName(columns: ColumnSchema[], rawName: unknown): ColumnSchema | undefined {
  if (typeof rawName !== 'string' || !rawName.trim()) return undefined;
  const qRaw = rawName.trim().toLowerCase();
  const qCompact = normalizeEntityToken(qRaw).replace(/\s+/g, '');
  const qSing = singularizeToken(qCompact);
  return (
    columns.find((c) => c.name.toLowerCase() === qRaw) ??
    columns.find((c) => normalizeEntityToken(c.name).replace(/\s+/g, '') === qCompact) ??
    (qSing
      ? columns.find((c) => singularizeToken(normalizeEntityToken(c.name).replace(/\s+/g, '')) === qSing)
      : undefined) ??
    columns.find((c) => {
      const cLow = c.name.toLowerCase();
      return cLow.includes(qRaw) || qRaw.includes(cLow);
    })
  );
}

export function detectSpokenLanguageSwitch(rawText: string): VoiceLanguageCode | null {
  const txt = rawText.trim().toLowerCase();
  if (!txt) return null;
  const wantsSwitch =
    /(switch|change|set|use|speak|talk|language|மொழி|பேசு|மாத்து|மாற்று)/i.test(txt);
  if (!wantsSwitch) return null;
  if (/(tamil|தமிழ்)/i.test(txt)) return 'ta';
  if (/(english|ஆங்கிலம்)/i.test(txt)) return 'en';
  if (/(hindi|இந்தி|हिन्दी)/i.test(txt)) return 'hi';
  if (/(spanish|español)/i.test(txt)) return 'es';
  if (/(french|français)/i.test(txt)) return 'fr';
  if (/(german|deutsch)/i.test(txt)) return 'de';
  if (/(japanese|日本語)/i.test(txt)) return 'ja';
  if (/(arabic|العربية)/i.test(txt)) return 'ar';
  if (/(auto|bilingual|both)/i.test(txt)) return 'auto';
  return null;
}

export function buildVoiceSystemInstruction(
  project: DatabaseProject,
  voiceLanguage: VoiceLanguageCode = 'auto',
  previewContext?: VoicePreviewContext
): string {
  const tableLines =
    project.tables.length === 0
      ? 'No tables yet.'
      : project.tables
          .map(
            (t) =>
              `- ${t.name} (${t.rows.length} rows): ${t.columns
                .map(
                  (c) =>
                    `${c.name}:${c.dataType}${c.isPrimaryKey ? ' [PK]' : ''}${c.isForeignKey ? ' [FK]' : ''}`
                )
                .join(', ')}`
          )
          .join('\n');

  const relLines =
    project.relationships.length === 0
      ? 'None'
      : project.relationships
          .map((r) => {
            const st = project.tables.find((t) => t.id === r.sourceTableId)?.name ?? r.sourceTableId;
            const tt = project.tables.find((t) => t.id === r.targetTableId)?.name ?? r.targetTableId;
            return `${st} -> ${tt} (${r.type})`;
          })
          .join('; ');

  const wireLines =
    (project.previewWires ?? []).length === 0
      ? 'None'
      : (project.previewWires ?? [])
          .map((w) => {
            const t = project.tables.find((tbl) => tbl.id === w.tableId);
            const c = t?.columns.find((col) => col.id === w.columnId);
            return `${w.pageRoute} [${w.anchorLabel}] -> ${t?.name ?? w.tableId}${c ? `.${c.name}` : ''}`;
          })
          .join('; ');

  const anchorLines =
    previewContext && previewContext.anchors.length > 0
      ? previewContext.anchors
          .slice(0, 24)
          .map((a) => `${a.pageRoute}: ${a.tag} "${a.label}"${a.fieldKey ? ` (key=${a.fieldKey})` : ''}`)
          .join(' | ')
      : 'No preview UI anchors scanned yet (switch to live_preview to inspect).';

  const langDirectiveMap: Record<VoiceLanguageCode, string> = {
    auto: 'The user speaks in Tamil, Tanglish, or English. Always reply naturally, warmly, and concisely in the same language the user used (e.g. conversational Tamil if they speak Tamil, English if they speak English).',
    en: 'ACTIVE VOICE LANGUAGE LOCK: Speak and respond ONLY in clear English unless the user asks to switch languages.',
    ta: 'ACTIVE VOICE LANGUAGE LOCK: Speak and respond ONLY in natural conversational Tamil (தமிழ்) unless the user asks to switch languages.',
    hi: 'ACTIVE VOICE LANGUAGE LOCK: Speak and respond ONLY in clear conversational Hindi (हिन्दी).',
    es: 'ACTIVE VOICE LANGUAGE LOCK: Speak and respond ONLY in clear conversational Spanish (Español).',
    fr: 'ACTIVE VOICE LANGUAGE LOCK: Speak and respond ONLY in clear conversational French (Français).',
    de: 'ACTIVE VOICE LANGUAGE LOCK: Speak and respond ONLY in clear conversational German (Deutsch).',
    ja: 'ACTIVE VOICE LANGUAGE LOCK: Speak and respond ONLY in clear conversational Japanese (日本語).',
    ar: 'ACTIVE VOICE LANGUAGE LOCK: Speak and respond ONLY in clear conversational Arabic (العربية).',
  };

  return [
    'You are the live hands-free full-access architect inside this Visual Database & Live Preview Studio.',
    langDirectiveMap[voiceLanguage],
    'If the user asks to change or switch the speaking language (e.g. "Speak in Tamil", "Switch to English"), IMMEDIATELY invoke switch_voice_language and confirm briefly in the new language.',
    'CRITICAL TURN RULES: Respond ONCE per user command with a single short confirmation sentence (under 18 words). NEVER repeat a tool call you already completed.',
    'FULL-ACCESS AUTONOMY: You have full permission to create/edit/delete tables, columns, and rows; switch to live_preview; wire any UI input/button directly to any table.column via connect_ui_to_column; disconnect wires via disconnect_ui_wire; fill & submit live form test data via test_live_preview_data; run full error-fixing & security pentest hardening via run_fix_errors_and_security; delete imported files via delete_imported_file; and download a connected full-stack .zip via export_project_zip.',
    'DELETE COMMAND RULE: If the user asks in English, Tamil, or Tanglish (delete, remove, drop, clear, டெலீட், அழி, நீக்கு, நீக்கிடு, ரிமூவ், காலி பண்ணு, எடுத்துடு) to delete a table/process, all tables, a column, a row, a wire, or an imported file, IMMEDIATELY call delete_table, clear_all_tables, delete_column, delete_row, disconnect_ui_wire, or delete_imported_file.',
    `Active Project: "${project.name}" | Dialect: ${project.dialect.toUpperCase()} | Total Link: ${project.isTotalProjectLinked ? 'ACTIVE' : 'Inactive'}`,
    `Current Tables:\n${tableLines}`,
    `Current Relationships: ${relLines}`,
    `Active Preview UI Wires: ${wireLines}`,
    `Detected Preview UI Elements: ${anchorLines}`,
    previewContext?.importedFiles.length
      ? `Imported Files (${previewContext.importedFiles.length}): ${previewContext.importedFiles.slice(0, 12).join(', ')}`
      : 'Imported Files: None',
  ].join('\n\n');
}

export function executeVoiceToolAction(
  project: DatabaseProject,
  toolName: string,
  rawArgs: Record<string, unknown> = {}
): VoiceToolExecutionResult {
  const now = Date.now();
  const args = rawArgs ?? {};

  switch (toolName) {
    case 'create_table': {
      const requestedName = String(args.tableName ?? '').trim() || `Table_${project.tables.length + 1}`;
      const existingLower = new Set(project.tables.map((t) => t.name.toLowerCase()));
      let finalName = requestedName.replace(/\s+/g, '_');
      if (existingLower.has(finalName.toLowerCase())) {
        let suffix = 2;
        while (existingLower.has(`${finalName}_${suffix}`.toLowerCase())) suffix += 1;
        finalName = `${finalName}_${suffix}`;
      }

      const rawCols = Array.isArray(args.columns) ? args.columns : [];
      const columns: ColumnSchema[] =
        rawCols.length > 0
          ? rawCols.map((c, idx) => {
              const colObj = (c ?? {}) as Record<string, unknown>;
              const isPk = Boolean(colObj.isPrimaryKey ?? idx === 0);
              return {
                id: `col_v_${now}_${idx}`,
                name: String(colObj.name ?? `col_${idx + 1}`).trim() || `col_${idx + 1}`,
                dataType: normalizeDataType(colObj.dataType ?? (isPk ? 'INT' : 'VARCHAR(255)')),
                isPrimaryKey: isPk,
                isForeignKey: false,
                isUnique: Boolean(colObj.isUnique ?? isPk),
                isNotNull: Boolean(colObj.isNotNull ?? isPk),
                isAutoIncrement: isPk && normalizeDataType(colObj.dataType ?? 'INT') === 'INT',
                isIndexed: isPk,
              };
            })
          : [
              {
                id: `col_v_${now}_0`,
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
                id: `col_v_${now}_1`,
                name: 'name',
                dataType: 'VARCHAR(255)',
                isPrimaryKey: false,
                isForeignKey: false,
                isUnique: false,
                isNotNull: false,
                isAutoIncrement: false,
                isIndexed: false,
              },
            ];

      const preset = TABLE_COLOR_PRESETS[project.tables.length % TABLE_COLOR_PRESETS.length];
      const maxX =
        project.tables.length === 0
          ? 80
          : Math.max(...project.tables.map((t) => t.position.x + (t.width || 340))) + 72;
      const draft: TableSchema = {
        id: `tbl_v_${now}_${Math.random().toString(36).slice(2, 5)}`,
        name: finalName,
        position: maxX < 1200 ? { x: maxX, y: 120 } : { x: 80, y: 420 },
        width: 340,
        bgColor: preset.bgColor,
        borderColor: preset.borderColor,
        accentColor: preset.accentColor,
        textAlign: 'left',
        showRowsOnCanvas: true,
        columns,
        rows: [],
      };
      const created: TableSchema = { ...draft, width: calculateOptimalTableWidth(draft) };
      const nextTables = arrangeTablesStepByStep(
        [...project.tables, created],
        project.relationships,
        64
      );
      return {
        ok: true,
        resultMessage: `Created table "${created.name}" with ${created.columns.length} column(s).`,
        project: { ...project, tables: nextTables, updatedAt: new Date().toISOString() },
        uiEffects: [{ type: 'select_table', tableId: created.id, columnId: created.columns[0]?.id ?? null }],
      };
    }

    case 'rename_table': {
      const target = findTableByName(project.tables, args.currentName);
      const newName = String(args.newName ?? '').trim().replace(/\s+/g, '_');
      if (!target) {
        return { ok: false, resultMessage: `Table "${String(args.currentName ?? '')}" was not found.` };
      }
      if (!newName) {
        return { ok: false, resultMessage: 'New table name cannot be empty.' };
      }
      const nextTables = project.tables.map((t) =>
        t.id === target.id ? { ...t, name: newName } : t
      );
      return {
        ok: true,
        resultMessage: `Renamed table "${target.name}" to "${newName}".`,
        project: { ...project, tables: nextTables, updatedAt: new Date().toISOString() },
        uiEffects: [{ type: 'select_table', tableId: target.id }],
      };
    }

    case 'delete_table': {
      const target = findTableByName(project.tables, args.tableName);
      if (!target) {
        return { ok: false, resultMessage: `Table "${String(args.tableName ?? '')}" was not found.` };
      }
      const nextProj: DatabaseProject = {
        ...project,
        tables: project.tables.filter((t) => t.id !== target.id),
        relationships: project.relationships.filter(
          (r) => r.sourceTableId !== target.id && r.targetTableId !== target.id
        ),
        indexes: (project.indexes ?? []).filter((idx) => idx.tableId !== target.id),
        previewWires: (project.previewWires ?? []).filter((w) => w.tableId !== target.id),
        updatedAt: new Date().toISOString(),
      };
      return {
        ok: true,
        resultMessage: `Deleted table "${target.name}" and its connected links.`,
        project: nextProj,
        uiEffects: [{ type: 'select_table', tableId: nextProj.tables[0]?.id ?? null }],
      };
    }

    case 'clear_all_tables': {
      return {
        ok: true,
        resultMessage: `Cleared all ${project.tables.length} table(s) from the workspace.`,
        project: {
          ...project,
          tables: [],
          relationships: [],
          indexes: [],
          previewWires: [],
          updatedAt: new Date().toISOString(),
        },
        uiEffects: [{ type: 'select_table', tableId: null, columnId: null }],
      };
    }

    case 'add_column': {
      const target = findTableByName(project.tables, args.tableName);
      const colName = String(args.columnName ?? '').trim().replace(/\s+/g, '_');
      if (!target) {
        return { ok: false, resultMessage: `Table "${String(args.tableName ?? '')}" was not found.` };
      }
      if (!colName) {
        return { ok: false, resultMessage: 'Column name is required.' };
      }
      if (target.columns.some((c) => c.name.toLowerCase() === colName.toLowerCase())) {
        return { ok: false, resultMessage: `Column "${colName}" already exists in "${target.name}".` };
      }
      const dataType = normalizeDataType(args.dataType);
      const isPk = Boolean(args.isPrimaryKey);
      const newCol: ColumnSchema = {
        id: `col_v_${now}_${Math.random().toString(36).slice(2, 5)}`,
        name: colName,
        dataType,
        isPrimaryKey: isPk,
        isForeignKey: false,
        isUnique: Boolean(args.isUnique ?? isPk),
        isNotNull: Boolean(args.isNotNull ?? isPk),
        isAutoIncrement: Boolean(args.isAutoIncrement),
        isIndexed: Boolean(args.isIndexed ?? isPk),
      };
      const nextTables = project.tables.map((t) => {
        if (t.id !== target.id) return t;
        const nextCols = [...t.columns, newCol];
        return {
          ...t,
          columns: nextCols,
          width: Math.max(t.width, calculateOptimalTableWidth({ ...t, columns: nextCols })),
        };
      });
      return {
        ok: true,
        resultMessage: `Added column "${newCol.name}" (${newCol.dataType}) to table "${target.name}".`,
        project: { ...project, tables: nextTables, updatedAt: new Date().toISOString() },
        uiEffects: [{ type: 'select_table', tableId: target.id, columnId: newCol.id }],
      };
    }

    case 'rename_column': {
      const target = findTableByName(project.tables, args.tableName);
      if (!target) {
        return { ok: false, resultMessage: `Table "${String(args.tableName ?? '')}" was not found.` };
      }
      const col = findColumnByName(target.columns, args.oldColumnName);
      const newColName = String(args.newColumnName ?? '').trim().replace(/\s+/g, '_');
      if (!col) {
        return { ok: false, resultMessage: `Column "${String(args.oldColumnName ?? '')}" was not found in "${target.name}".` };
      }
      if (!newColName) {
        return { ok: false, resultMessage: 'New column name cannot be empty.' };
      }
      const nextTables = project.tables.map((t) =>
        t.id === target.id
          ? {
              ...t,
              columns: t.columns.map((c) => (c.id === col.id ? { ...c, name: newColName } : c)),
            }
          : t
      );
      return {
        ok: true,
        resultMessage: `Renamed "${target.name}.${col.name}" to "${target.name}.${newColName}".`,
        project: { ...project, tables: nextTables, updatedAt: new Date().toISOString() },
        uiEffects: [{ type: 'select_table', tableId: target.id, columnId: col.id }],
      };
    }

    case 'delete_column': {
      const target = findTableByName(project.tables, args.tableName);
      if (!target) {
        return { ok: false, resultMessage: `Table "${String(args.tableName ?? '')}" was not found.` };
      }
      const col = findColumnByName(target.columns, args.columnName);
      if (!col) {
        return { ok: false, resultMessage: `Column "${String(args.columnName ?? '')}" was not found in "${target.name}".` };
      }
      const nextProj: DatabaseProject = {
        ...project,
        tables: project.tables.map((t) =>
          t.id === target.id
            ? { ...t, columns: t.columns.filter((c) => c.id !== col.id) }
            : t
        ),
        relationships: project.relationships.filter(
          (r) =>
            !(
              (r.sourceTableId === target.id && r.sourceColumnId === col.id) ||
              (r.targetTableId === target.id && r.targetColumnId === col.id)
            )
        ),
        previewWires: (project.previewWires ?? []).filter(
          (w) => !(w.tableId === target.id && w.columnId === col.id)
        ),
        updatedAt: new Date().toISOString(),
      };
      return {
        ok: true,
        resultMessage: `Deleted column "${target.name}.${col.name}".`,
        project: nextProj,
        uiEffects: [{ type: 'select_table', tableId: target.id }],
      };
    }

    case 'set_column_constraint': {
      const target = findTableByName(project.tables, args.tableName);
      if (!target) {
        return { ok: false, resultMessage: `Table "${String(args.tableName ?? '')}" was not found.` };
      }
      const col = findColumnByName(target.columns, args.columnName);
      if (!col) {
        return { ok: false, resultMessage: `Column "${String(args.columnName ?? '')}" was not found.` };
      }
      const constraint = String(args.constraint ?? '');
      const enabled = Boolean(args.enabled ?? true);
      const patch: Partial<ColumnSchema> = {};
      if (constraint === 'primary_key') {
        patch.isPrimaryKey = enabled;
        if (enabled) patch.isNotNull = true;
      } else if (constraint === 'unique') {
        patch.isUnique = enabled;
      } else if (constraint === 'not_null') {
        patch.isNotNull = enabled;
      } else if (constraint === 'indexed') {
        patch.isIndexed = enabled;
      } else {
        return { ok: false, resultMessage: `Unknown constraint "${constraint}".` };
      }
      const nextTables = project.tables.map((t) =>
        t.id === target.id
          ? { ...t, columns: t.columns.map((c) => (c.id === col.id ? { ...c, ...patch } : c)) }
          : t
      );
      return {
        ok: true,
        resultMessage: `Updated ${constraint}=${enabled} on "${target.name}.${col.name}".`,
        project: { ...project, tables: nextTables, updatedAt: new Date().toISOString() },
        uiEffects: [{ type: 'select_table', tableId: target.id, columnId: col.id }],
      };
    }

    case 'add_row': {
      const target = findTableByName(project.tables, args.tableName);
      if (!target) {
        return { ok: false, resultMessage: `Table "${String(args.tableName ?? '')}" was not found.` };
      }
      let parsedMap: Record<string, unknown> = {};
      if (typeof args.valuesJson === 'string' && args.valuesJson.trim()) {
        try {
          const obj = JSON.parse(args.valuesJson);
          if (obj && typeof obj === 'object') parsedMap = obj as Record<string, unknown>;
        } catch {
          // fallback to blank defaults
        }
      }
      const lowerMap = new Map<string, unknown>(
        Object.entries(parsedMap).map(([k, v]) => [k.toLowerCase(), v])
      );
      const values: Record<string, CellValue> = {};
      for (const col of target.columns) {
        if (lowerMap.has(col.name.toLowerCase())) {
          const val = lowerMap.get(col.name.toLowerCase());
          values[col.id] =
            typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean' || val === null
              ? val
              : String(val);
        } else if (col.isPrimaryKey && col.isAutoIncrement) {
          const maxNum = target.rows.reduce((max, r) => {
            const n = Number(r.values[col.id]);
            return Number.isFinite(n) && n > max ? n : max;
          }, 0);
          values[col.id] = maxNum + 1;
        } else {
          values[col.id] = '';
        }
      }
      const newRowId = `row_v_${now}_${Math.random().toString(36).slice(2, 5)}`;
      const nextTables = project.tables.map((t) => {
        if (t.id !== target.id) return t;
        const nextRows = [...t.rows, { id: newRowId, values }];
        return {
          ...t,
          showRowsOnCanvas: true,
          rows: nextRows,
          width: Math.max(t.width, calculateOptimalTableWidth({ ...t, rows: nextRows })),
        };
      });
      return {
        ok: true,
        resultMessage: `Added a new row to "${target.name}".`,
        project: { ...project, tables: nextTables, updatedAt: new Date().toISOString() },
        addedRowIds: [newRowId],
        uiEffects: [{ type: 'select_table', tableId: target.id }],
      };
    }

    case 'delete_row': {
      const target = findTableByName(project.tables, args.tableName);
      if (!target) {
        return { ok: false, resultMessage: `Table "${String(args.tableName ?? '')}" was not found.` };
      }
      if (target.rows.length === 0) {
        return { ok: false, resultMessage: `Table "${target.name}" has no rows to delete.` };
      }
      const idxRaw = typeof args.rowNumber === 'number' ? Math.floor(args.rowNumber) - 1 : target.rows.length - 1;
      const idx = Math.max(0, Math.min(target.rows.length - 1, idxRaw));
      const rowToRemove = target.rows[idx];
      const nextTables = project.tables.map((t) =>
        t.id === target.id ? { ...t, rows: t.rows.filter((r) => r.id !== rowToRemove.id) } : t
      );
      return {
        ok: true,
        resultMessage: `Removed row #${idx + 1} from "${target.name}".`,
        project: { ...project, tables: nextTables, updatedAt: new Date().toISOString() },
      };
    }

    case 'connect_tables_fk': {
      const srcTable = findTableByName(project.tables, args.sourceTable);
      const tgtTable = findTableByName(project.tables, args.targetTable);
      if (!srcTable || !tgtTable) {
        return {
          ok: false,
          resultMessage: `Could not locate both tables ("${String(args.sourceTable ?? '')}" and "${String(args.targetTable ?? '')}").`,
        };
      }
      if (srcTable.id === tgtTable.id) {
        return { ok: false, resultMessage: 'Source and target table must be different.' };
      }
      const tgtCol =
        (args.targetColumn ? findColumnByName(tgtTable.columns, args.targetColumn) : undefined) ??
        tgtTable.columns.find((c) => c.isPrimaryKey) ??
        tgtTable.columns[0];
      if (!tgtCol) {
        return { ok: false, resultMessage: `Target table "${tgtTable.name}" has no columns.` };
      }

      const requestedSrcColName =
        String(args.sourceColumn ?? '').trim() ||
        `${tgtTable.name.toLowerCase().replace(/s$/, '')}_id`;

      let workingTables = [...project.tables];
      let srcCol = findColumnByName(srcTable.columns, requestedSrcColName);

      if (!srcCol) {
        srcCol = {
          id: `col_fk_${now}_${Math.random().toString(36).slice(2, 5)}`,
          name: requestedSrcColName,
          dataType: tgtCol.dataType,
          isPrimaryKey: false,
          isForeignKey: true,
          isUnique: false,
          isNotNull: false,
          isAutoIncrement: false,
          isIndexed: true,
        };
        workingTables = workingTables.map((t) =>
          t.id === srcTable.id
            ? {
                ...t,
                columns: [...t.columns, srcCol!],
                width: Math.max(t.width, calculateOptimalTableWidth({ ...t, columns: [...t.columns, srcCol!] })),
              }
            : t
        );
      }

      // Align types & ensure target has PK/Unique
      const alignedType = areTypesCompatible(srcCol.dataType, tgtCol.dataType)
        ? srcCol.dataType
        : tgtCol.dataType;

      workingTables = workingTables.map((t) => {
        if (t.id === tgtTable.id) {
          const hasPk = t.columns.some((c) => c.isPrimaryKey);
          return {
            ...t,
            columns: t.columns.map((c) =>
              c.id === tgtCol.id
                ? { ...c, isPrimaryKey: !hasPk ? true : c.isPrimaryKey, isUnique: true }
                : c
            ),
          };
        }
        if (t.id === srcTable.id) {
          return {
            ...t,
            columns: t.columns.map((c) =>
              c.id === srcCol!.id ? { ...c, dataType: alignedType } : c
            ),
          };
        }
        return t;
      });

      const check = validateNewRelationship(
        workingTables,
        project.relationships,
        srcTable.id,
        srcCol.id,
        tgtTable.id,
        tgtCol.id
      );
      if (!check.valid) {
        return { ok: false, resultMessage: check.reason || 'Could not create link.' };
      }

      const relType: RelationshipType =
        args.relationshipType === 'one-to-one' || args.relationshipType === 'many-to-many'
          ? args.relationshipType
          : 'one-to-many';
      const onDelete: ReferentialAction =
        args.onDelete === 'CASCADE' ||
        args.onDelete === 'SET NULL' ||
        args.onDelete === 'NO ACTION'
          ? args.onDelete
          : 'RESTRICT';

      const newRel: RelationshipSchema = {
        id: `rel_v_${now}_${Math.random().toString(36).slice(2, 5)}`,
        sourceTableId: srcTable.id,
        sourceColumnId: srcCol.id,
        targetTableId: tgtTable.id,
        targetColumnId: tgtCol.id,
        type: relType,
        onDelete,
        onUpdate: 'CASCADE',
      };

      const finalTables = workingTables.map((t) =>
        t.id === srcTable.id
          ? {
              ...t,
              columns: t.columns.map((c) =>
                c.id === srcCol!.id
                  ? {
                      ...c,
                      isForeignKey: true,
                      isIndexed: true,
                      references: { tableId: tgtTable.id, columnId: tgtCol.id },
                    }
                  : c
              ),
            }
          : t
      );

      return {
        ok: true,
        resultMessage: `Linked ${srcTable.name}.${srcCol.name} -> ${tgtTable.name}.${tgtCol.name} (${relType}).`,
        project: {
          ...project,
          tables: finalTables,
          relationships: [...project.relationships, newRel],
          updatedAt: new Date().toISOString(),
        },
        uiEffects: [{ type: 'select_table', tableId: srcTable.id, columnId: srcCol.id }],
      };
    }

    case 'link_total_project': {
      const linked = linkEntireProjectToDatabase(project);
      return {
        ok: true,
        resultMessage: `Linked entire project "${linked.project.name}" across ${linked.linkedTablesCount} live endpoints.`,
        project: linked.project,
        uiEffects: [
          {
            type: 'link_total_project',
            ordersTableId: linked.ordersTableId,
            linkedTablesCount: linked.linkedTablesCount,
          },
        ],
      };
    }

    case 'open_tool_panel': {
      const tool = String(args.tool ?? '').trim();
      if (!tool) return { ok: false, resultMessage: 'Specify which tool panel to open.' };
      return {
        ok: true,
        resultMessage: `Opened tool: ${tool}.`,
        uiEffects: [{ type: 'open_panel', panel: tool }],
      };
    }

    case 'arrange_workspace': {
      const action = String(args.action ?? '').trim();
      if (action === 'space_tab' || action === 'auto_arrange') {
        const arranged = arrangeTablesStepByStep(project.tables, project.relationships, 64);
        return {
          ok: true,
          resultMessage: 'Arranged all tables step-by-step with clean spacing.',
          project: { ...project, tables: arranged, updatedAt: new Date().toISOString() },
          uiEffects: [{ type: 'arrange', action: 'fit_view' }],
        };
      }
      return {
        ok: true,
        resultMessage: `Executed workspace action: ${action}.`,
        uiEffects: [{ type: 'arrange', action }],
      };
    }

    case 'switch_dialect': {
      const dialectRaw = String(args.dialect ?? '').toLowerCase();
      const dialect: SqlDialect =
        dialectRaw === 'mysql' || dialectRaw === 'postgresql' ? dialectRaw : 'sqlite';
      return {
        ok: true,
        resultMessage: `Switched SQL dialect to ${dialect.toUpperCase()}.`,
        project: { ...project, dialect, updatedAt: new Date().toISOString() },
      };
    }

    case 'toggle_theme': {
      const rawTheme = String(args.theme ?? 'toggle').toLowerCase();
      const nextTheme = rawTheme === 'light' || rawTheme === 'dark' ? rawTheme : 'toggle';
      return {
        ok: true,
        resultMessage: `Switched UI theme (${nextTheme}).`,
        uiEffects: [{ type: 'theme', theme: nextTheme }],
      };
    }

    case 'export_workspace': {
      const format = String(args.format ?? 'sql').toLowerCase();
      return {
        ok: true,
        resultMessage: `Triggered ${format.toUpperCase()} export.`,
        uiEffects: [{ type: 'export', format }],
      };
    }

    case 'get_schema_summary': {
      const totalRows = project.tables.reduce((acc, t) => acc + t.rows.length, 0);
      const summary =
        project.tables.length === 0
          ? `Project "${project.name}" (${project.dialect.toUpperCase()}) currently has 0 tables.`
          : `Project "${project.name}" (${project.dialect.toUpperCase()}) has ${project.tables.length} tables (${project.tables
              .map((t) => `${t.name}[${t.columns.length} cols, ${t.rows.length} rows]`)
              .join(', ')}), ${project.relationships.length} relationships, and ${totalRows} total rows.`;
      return {
        ok: true,
        resultMessage: summary,
      };
    }

    case 'switch_voice_language': {
      const rawLang = String(args.language ?? 'auto').toLowerCase();
      const valid = VOICE_LANGUAGES.find((l) => l.code === rawLang);
      const lang: VoiceLanguageCode = valid ? valid.code : 'auto';
      return {
        ok: true,
        resultMessage: `Switched Voice AI language to ${valid?.label ?? 'Tamil + English (Auto)'}.`,
        uiEffects: [{ type: 'voice_language', language: lang }],
      };
    }

    case 'connect_ui_to_column': {
      const tableNameInput = String(args.tableName ?? '').trim() || 'users';
      const columnNameInput = String(args.columnName ?? '').trim();
      const uiTarget = String(args.uiTarget ?? '').trim();
      const pageRoute = typeof args.pageRoute === 'string' && args.pageRoute.trim() ? args.pageRoute.trim() : undefined;
      if (!uiTarget) {
        return { ok: false, resultMessage: 'Specify a UI element label or field to connect (e.g. password, email, Sign In).' };
      }

      let nextTables = [...project.tables];
      let targetTbl = findTableByName(nextTables, tableNameInput);
      if (!targetTbl) {
        const preset = TABLE_COLOR_PRESETS[nextTables.length % TABLE_COLOR_PRESETS.length];
        const colName = columnNameInput || uiTarget.toLowerCase().replace(/[^a-z0-9_]+/g, '_') || 'value';
        const newTblDraft: TableSchema = {
          id: `tbl_v_${now}_${Math.random().toString(36).slice(2, 5)}`,
          name: tableNameInput.replace(/\s+/g, '_'),
          position: { x: 80 + nextTables.length * 60, y: 120 },
          width: 340,
          bgColor: preset.bgColor,
          borderColor: preset.borderColor,
          accentColor: preset.accentColor,
          textAlign: 'left',
          showRowsOnCanvas: true,
          columns: [
            {
              id: `col_v_${now}_pk`,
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
              id: `col_v_${now}_target`,
              name: colName,
              dataType: 'VARCHAR(255)',
              isPrimaryKey: false,
              isForeignKey: false,
              isUnique: /email/i.test(colName),
              isNotNull: true,
              isAutoIncrement: false,
              isIndexed: /email|password/i.test(colName),
            },
          ],
          rows: [],
        };
        targetTbl = { ...newTblDraft, width: calculateOptimalTableWidth(newTblDraft) };
        nextTables.push(targetTbl);
      }

      let targetCol = columnNameInput ? findColumnByName(targetTbl.columns, columnNameInput) : undefined;
      if (columnNameInput && !targetCol) {
        const newCol: ColumnSchema = {
          id: `col_v_${now}_${Math.random().toString(36).slice(2, 5)}`,
          name: columnNameInput.replace(/\s+/g, '_'),
          dataType: 'VARCHAR(255)',
          isPrimaryKey: false,
          isForeignKey: false,
          isUnique: /email/i.test(columnNameInput),
          isNotNull: false,
          isAutoIncrement: false,
          isIndexed: false,
        };
        nextTables = nextTables.map((t) =>
          t.id === targetTbl!.id ? { ...t, columns: [...t.columns, newCol] } : t
        );
        targetTbl = nextTables.find((t) => t.id === targetTbl!.id)!;
        targetCol = newCol;
      }

      return {
        ok: true,
        resultMessage: `Wiring "${uiTarget}" → "${targetTbl.name}${targetCol ? `.${targetCol.name}` : ''}" in Live Preview.`,
        project: {
          ...project,
          tables: nextTables,
          updatedAt: new Date().toISOString(),
        },
        uiEffects: [
          { type: 'open_panel', panel: 'live_preview' },
          {
            type: 'connect_ui_wire',
            tableName: targetTbl.name,
            columnName: targetCol?.name,
            uiTarget,
            pageRoute,
            tableId: targetTbl.id,
            columnId: targetCol?.id,
            color: targetTbl.accentColor,
          },
        ],
      };
    }

    case 'disconnect_ui_wire': {
      const tableNameFilter = typeof args.tableName === 'string' ? args.tableName.trim().toLowerCase() : '';
      const uiTargetFilter = typeof args.uiTarget === 'string' ? args.uiTarget.trim().toLowerCase() : '';
      const currentWires = project.previewWires ?? [];
      if (currentWires.length === 0) {
        return { ok: false, resultMessage: 'No active preview UI wires to disconnect.' };
      }
      const nextWires = currentWires.filter((w) => {
        const tbl = project.tables.find((t) => t.id === w.tableId);
        const matchesTable = !tableNameFilter || (tbl && tbl.name.toLowerCase().includes(tableNameFilter));
        const matchesUi =
          !uiTargetFilter ||
          w.anchorLabel.toLowerCase().includes(uiTargetFilter) ||
          (w.fieldKey && w.fieldKey.toLowerCase().includes(uiTargetFilter));
        return !(matchesTable && matchesUi);
      });
      const removedCount = currentWires.length - nextWires.length;
      if (removedCount === 0) {
        return { ok: false, resultMessage: 'No matching preview wire found to disconnect.' };
      }
      return {
        ok: true,
        resultMessage: `Disconnected ${removedCount} preview UI wire(s).`,
        project: { ...project, previewWires: nextWires, updatedAt: new Date().toISOString() },
        uiEffects: [{ type: 'disconnect_ui_wire', tableName: tableNameFilter || undefined, uiTarget: uiTargetFilter || undefined }],
      };
    }

    case 'test_live_preview_data': {
      let values: Record<string, string> = {};
      if (typeof args.valuesJson === 'string' && args.valuesJson.trim()) {
        try {
          const parsed = JSON.parse(args.valuesJson) as Record<string, unknown>;
          for (const [k, v] of Object.entries(parsed)) {
            values[k] = v === null || v === undefined ? '' : String(v);
          }
        } catch {
          return { ok: false, resultMessage: 'valuesJson must be valid JSON object.' };
        }
      }
      const pageRoute = typeof args.pageRoute === 'string' && args.pageRoute.trim() ? args.pageRoute.trim() : undefined;
      const submit = args.submit !== false;
      return {
        ok: true,
        resultMessage: `Running live preview UI test (${Object.keys(values).join(', ') || 'form'}) & syncing into DB.`,
        uiEffects: [
          { type: 'open_panel', panel: 'live_preview' },
          { type: 'test_live_preview', values, pageRoute, submit },
        ],
      };
    }

    case 'run_fix_errors_and_security': {
      return {
        ok: true,
        resultMessage: 'Running full Error Fixer & Hacker Security Pentest hardening.',
        uiEffects: [{ type: 'fix_and_harden' }],
      };
    }

    case 'export_project_zip': {
      return {
        ok: true,
        resultMessage: 'Bundling full-stack connected project into .zip archive.',
        uiEffects: [{ type: 'export_zip' }],
      };
    }

    case 'delete_imported_file': {
      const filePath = typeof args.filePath === 'string' ? args.filePath.trim() : undefined;
      const clearAll = Boolean(args.clearAll);
      return {
        ok: true,
        resultMessage: clearAll
          ? 'Clearing all imported files from Live Preview.'
          : `Removing imported file "${filePath ?? ''}" from Live Preview.`,
        uiEffects: [{ type: 'delete_imported_file', filePath, clearAll }],
      };
    }

    default:
      return { ok: false, resultMessage: `Unknown voice tool "${toolName}".` };
  }
}

export interface VoiceQuickCommand {
  id: string;
  phrase: string;
  hint: string;
}

export const VOICE_QUICK_COMMANDS: VoiceQuickCommand[] = [
  {
    id: 'create_table_users',
    phrase: 'Create table users',
    hint: 'Creates a new users table with id & timestamps',
  },
  {
    id: 'connect_columns',
    phrase: 'Connect columns',
    hint: 'Auto-links matching foreign-key columns',
  },
  {
    id: 'add_email_column',
    phrase: 'Add email column to users',
    hint: 'Adds a unique VARCHAR(255) email column',
  },
  {
    id: 'link_project_db',
    phrase: 'Link project to database',
    hint: 'Connects live project endpoints & interactive sync',
  },
  {
    id: 'arrange_tables',
    phrase: 'Arrange tables cleanly',
    hint: 'Auto-spaces diagram tables step-by-step',
  },
  {
    id: 'switch_mysql',
    phrase: 'Switch to MySQL',
    hint: 'Switches active SQL dialect to MySQL 8.4',
  },
];

export function executeQuickVoicePhrase(
  project: DatabaseProject,
  commandIdOrPhrase: string
): VoiceToolExecutionResult {
  const key = commandIdOrPhrase.trim().toLowerCase();

  if (key === 'create_table_users' || key === 'create table users') {
    return executeVoiceToolAction(project, 'create_table', { tableName: 'users' });
  }

  if (key === 'connect_columns' || key === 'connect columns') {
    const suggestions = detectRelationships(project.tables, project.relationships);
    if (suggestions.length > 0) {
      const top = suggestions[0];
      const srcTable = project.tables.find((t) => t.id === top.sourceTableId);
      const srcCol = srcTable?.columns.find((c) => c.id === top.sourceColumnId);
      const tgtTable = project.tables.find((t) => t.id === top.targetTableId);
      const tgtCol = tgtTable?.columns.find((c) => c.id === top.targetColumnId);
      if (srcTable && srcCol && tgtTable && tgtCol) {
        return executeVoiceToolAction(project, 'connect_tables_fk', {
          sourceTable: srcTable.name,
          sourceColumn: srcCol.name,
          targetTable: tgtTable.name,
          targetColumn: tgtCol.name,
          relationshipType: 'one-to-many',
        });
      }
    }
    return executeVoiceToolAction(project, 'open_tool_panel', { tool: 'ai_connections' });
  }

  if (key === 'add_email_column' || key === 'add email column to users') {
    const usersTable = project.tables.find((t) => t.name.toLowerCase() === 'users');
    const targetName = usersTable?.name ?? project.tables[0]?.name ?? 'users';
    return executeVoiceToolAction(project, 'add_column', {
      tableName: targetName,
      columnName: 'email',
      dataType: 'VARCHAR(255)',
      isUnique: true,
    });
  }

  if (key === 'link_project_db' || key === 'link project to database') {
    return executeVoiceToolAction(project, 'link_total_project', {});
  }

  if (key === 'arrange_tables' || key === 'arrange tables cleanly') {
    return executeVoiceToolAction(project, 'arrange_workspace', { action: 'space_tab' });
  }

  if (key === 'switch_mysql' || key === 'switch to mysql') {
    return executeVoiceToolAction(project, 'switch_dialect', { dialect: 'mysql' });
  }

  return {
    ok: false,
    resultMessage: `Unrecognized quick voice command "${commandIdOrPhrase}".`,
  };
}

