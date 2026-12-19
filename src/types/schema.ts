export type SqlDialect = 'sqlite' | 'mysql' | 'postgresql';

export type ColumnDataType =
  | 'INT'
  | 'BIGINT'
  | 'VARCHAR(255)'
  | 'VARCHAR(100)'
  | 'TEXT'
  | 'BOOLEAN'
  | 'DECIMAL(10,2)'
  | 'FLOAT'
  | 'DATE'
  | 'DATETIME'
  | 'TIMESTAMP'
  | 'JSON';

export const COLUMN_DATA_TYPES: ColumnDataType[] = [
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

export type RelationshipType = 'one-to-one' | 'one-to-many' | 'many-to-many';

export type ReferentialAction = 'CASCADE' | 'SET NULL' | 'RESTRICT' | 'NO ACTION';

export type CodeFormat =
  | 'sql'
  | 'mariadb'
  | 'sqlserver'
  | 'mongodb'
  | 'prisma'
  | 'django'
  | 'excel'
  | 'python'
  | 'html'
  | 'javascript'
  | 'pandas'
  | 'sklearn'
  | 'json'
  | 'csv';

export type TextAlignment = 'left' | 'center' | 'right';

export interface ColumnReference {
  tableId: string;
  columnId: string;
}

export interface ColumnSchema {
  id: string;
  name: string;
  dataType: ColumnDataType;
  isPrimaryKey: boolean;
  isForeignKey: boolean;
  isUnique: boolean;
  isNotNull: boolean;
  isAutoIncrement: boolean;
  isIndexed: boolean;
  defaultValue?: string;
  checkConstraint?: string;
  width?: number;
  isImage?: boolean;
  references?: ColumnReference;
}

export type CellValue = string | number | boolean | null;

export interface TableRow {
  id: string;
  values: Record<string, CellValue>;
}

export interface TableSchema {
  id: string;
  name: string;
  position: { x: number; y: number };
  width: number;
  height?: number;
  bgColor: string;
  borderColor: string;
  accentColor: string;
  textAlign: TextAlignment;
  columns: ColumnSchema[];
  rows: TableRow[];
  showRowsOnCanvas?: boolean;
  imageAssets?: Record<string, string>;
  stepOrder?: number;
  pageRoute?: string;
}

export interface LivePageFieldMapping {
  fieldName: string;
  label: string;
  inputType: 'text' | 'email' | 'password' | 'number' | 'textarea';
  required: boolean;
  columnId: string;
  columnName: string;
}

export interface LivePageLinkConfig {
  id: string;
  pageTitle: string;
  pageSlug: string;
  tableId: string;
  tableName: string;
  fields: LivePageFieldMapping[];
  linkedAt: string;
}

export interface PreviewWireConnection {
  id: string;
  pageRoute: string;
  sourcePath?: string;
  anchorId: string;
  anchorLabel: string;
  anchorTag: 'form' | 'button' | 'section' | 'input';
  fieldKey?: string;
  tableId: string;
  columnId?: string;
  color?: string;
  createdAt: string;
}

export interface SchemaHealthSummary {
  score: number;
  errorCount: number;
  warningCount: number;
  totalIssues: number;
  status: 'healthy' | 'warning' | 'critical';
}

export interface RelationshipSchema {
  id: string;
  sourceTableId: string;
  sourceColumnId: string;
  targetTableId: string;
  targetColumnId: string;
  type: RelationshipType;
  onDelete: ReferentialAction;
  onUpdate: ReferentialAction;
}

export type IndexMethod = 'BTREE' | 'HASH';

export interface TableIndexSchema {
  id: string;
  tableId: string;
  name: string;
  columnIds: string[];
  isUnique: boolean;
  indexType?: IndexMethod;
}

export type ValidationRuleKind =
  | 'dangling_fk'
  | 'unindexed_fk'
  | 'unindexed_pattern'
  | 'missing_pk'
  | 'require_column'
  | 'duplicate_names';

export type ValidationRuleSeverity = 'error' | 'warning' | 'off';

export interface ValidationRuleConfig {
  id: string;
  name: string;
  description: string;
  kind: ValidationRuleKind;
  severity: ValidationRuleSeverity;
  pattern?: string;
  targetTablePattern?: string;
  enabled: boolean;
  builtIn?: boolean;
}

export interface MysqlViewDef {
  id: string;
  name: string;
  selectSql: string;
  description?: string;
}

export interface MysqlTriggerDef {
  id: string;
  name: string;
  tableName: string;
  timing: 'BEFORE' | 'AFTER';
  event: 'INSERT' | 'UPDATE' | 'DELETE';
  bodySql: string;
}

export interface MysqlProcedureDef {
  id: string;
  name: string;
  params: string;
  bodySql: string;
}

export interface MysqlUserAccount {
  id: string;
  username: string;
  host: string;
  privileges: string;
  active: boolean;
}

export interface MysqlObjectsConfig {
  views: MysqlViewDef[];
  triggers: MysqlTriggerDef[];
  procedures: MysqlProcedureDef[];
  users: MysqlUserAccount[];
}

export interface LiveActivityEvent {
  id: string;
  timestamp: string;
  kind: 'import' | 'link' | 'order' | 'insert' | 'code_sync' | 'server_query' | 'ai' | 'voice';
  summary: string;
  tableName?: string;
}

export interface DatabaseProject {
  id: string;
  name: string;
  dialect: SqlDialect;
  tables: TableSchema[];
  relationships: RelationshipSchema[];
  indexes?: TableIndexSchema[];
  validationRules?: ValidationRuleConfig[];
  liveLinks?: LivePageLinkConfig[];
  previewWires?: PreviewWireConnection[];
  isTotalProjectLinked?: boolean;
  mysqlObjects?: MysqlObjectsConfig;
  updatedAt: string;
}

export interface ValidationFixAction {
  type: 'add_index' | 'connect_fk' | 'create_pk' | 'add_column';
  label: string;
  tableId?: string;
  columnId?: string;
  columnName?: string;
}

export interface ValidationIssue {
  id: string;
  ruleId?: string;
  severity: 'error' | 'warning';
  message: string;
  tableId?: string;
  columnId?: string;
  relationshipId?: string;
  fixAction?: ValidationFixAction;
}

export interface DetectedRelationship {
  sourceTableId: string;
  sourceColumnId: string;
  sourceTableName: string;
  sourceColumnName: string;
  targetTableId: string;
  targetColumnId: string;
  targetTableName: string;
  targetColumnName: string;
  suggestedType: RelationshipType;
}

export interface SqlExecutionResult {
  columns: string[];
  rows: CellValue[][];
  rowCount: number;
  executionTimeMs: number;
  message?: string;
  error?: string;
}

export interface TableTemplate {
  id: string;
  name: string;
  description: string;
  table: Omit<TableSchema, 'id' | 'position'>;
}

export interface FolderFileMapping {
  filePath: string;
  folderPath: string;
  tableName: string;
  kind: 'html-form' | 'html-table' | 'csv' | 'sql' | 'json' | 'code-page' | 'image';
}

export interface FolderImportStats {
  rootFolderName: string;
  totalFiles: number;
  totalFolders: number;
  subProjects: string[];
  analyzedFileCount: number;
  imageFilesCount: number;
  generatedTablesCount: number;
  detectedConnectionsCount: number;
  fileMappings: FolderFileMapping[];
}

export interface AiPrimaryKeyRecommendation {
  tableName: string;
  columnName: string;
  reason: string;
}

export interface AiUniqueRecommendation {
  tableName: string;
  columnName: string;
  reason: string;
}

export interface AiRelationshipRecommendation {
  sourceTable: string;
  sourceColumn: string;
  targetTable: string;
  targetColumn: string;
  type: RelationshipType;
  reason: string;
}

export interface AiConnectionsPlan {
  summary: string;
  primaryKeyUpdates: AiPrimaryKeyRecommendation[];
  uniqueUpdates: AiUniqueRecommendation[];
  relationships: AiRelationshipRecommendation[];
}
