import {
  CellValue,
  DatabaseProject,
  MysqlObjectsConfig,
  MysqlUserAccount,
  SqlExecutionResult,
} from '../types/schema';

export function buildDefaultMysqlObjects(project: DatabaseProject): MysqlObjectsConfig {
  if (project.mysqlObjects) {
    return project.mysqlObjects;
  }

  const primaryRel = project.relationships[0];
  const srcTable = primaryRel
    ? project.tables.find((t) => t.id === primaryRel.sourceTableId)
    : project.tables[0];
  const tgtTable = primaryRel
    ? project.tables.find((t) => t.id === primaryRel.targetTableId)
    : project.tables[1];
  const srcCol = srcTable?.columns.find((c) => c.id === primaryRel?.sourceColumnId);
  const tgtCol = tgtTable?.columns.find((c) => c.id === primaryRel?.targetColumnId);

  const defaultViewSql =
    srcTable && tgtTable && srcCol && tgtCol
      ? `SELECT s.*, t.*\nFROM ${srcTable.name} s\nINNER JOIN ${tgtTable.name} t ON s.${srcCol.name} = t.${tgtCol.name};`
      : srcTable
        ? `SELECT * FROM ${srcTable.name};`
        : 'SELECT 1;';

  const triggerTable =
    project.tables.find((t) => /order|login|student/i.test(t.name)) ?? project.tables[0];

  const defaultUsers: MysqlUserAccount[] = [
    {
      id: 'mysql_usr_root',
      username: 'root',
      host: 'localhost',
      privileges: 'ALL PRIVILEGES ON *.* WITH GRANT OPTION',
      active: true,
    },
    {
      id: 'mysql_usr_app',
      username: 'jarvis_app',
      host: '%',
      privileges: 'SELECT, INSERT, UPDATE, DELETE ON *.*',
      active: true,
    },
    {
      id: 'mysql_usr_ro',
      username: 'analytics_ro',
      host: '%',
      privileges: 'SELECT, SHOW VIEW ON *.*',
      active: true,
    },
  ];

  return {
    views: srcTable
      ? [
          {
            id: 'view_default_1',
            name: `v_${srcTable.name.toLowerCase()}_summary`,
            selectSql: defaultViewSql,
            description: `Joined live view over ${srcTable.name}${tgtTable ? ` and ${tgtTable.name}` : ''}`,
          },
        ]
      : [],
    triggers: triggerTable
      ? [
          {
            id: 'trg_default_1',
            name: `trg_after_${triggerTable.name.toLowerCase()}_insert`,
            tableName: triggerTable.name,
            timing: 'AFTER',
            event: 'INSERT',
            bodySql: `SET @last_inserted_table = '${triggerTable.name}';`,
          },
        ]
      : [],
    procedures: project.tables[0]
      ? [
          {
            id: 'proc_default_1',
            name: `sp_get_${project.tables[0].name.toLowerCase()}_records`,
            params: 'IN row_limit INT',
            bodySql: `SELECT * FROM ${project.tables[0].name} LIMIT row_limit;`,
          },
        ]
      : [],
    users: defaultUsers,
  };
}

export function generateMysqlUserGrantsSql(users: MysqlUserAccount[]): string {
  if (users.length === 0) return '-- No MySQL server user accounts configured.';
  return users
    .map((u) => {
      const status = u.active ? '' : ' ACCOUNT LOCK';
      return [
        `CREATE USER IF NOT EXISTS '${u.username}'@'${u.host}' IDENTIFIED BY '********'${status};`,
        `GRANT ${u.privileges} TO '${u.username}'@'${u.host}';`,
      ].join('\n');
    })
    .concat('FLUSH PRIVILEGES;')
    .join('\n\n');
}

export function tryExecuteMysqlAdminCommand(
  project: DatabaseProject,
  rawQuery: string
): SqlExecutionResult | null {
  const trimmed = rawQuery.trim().replace(/;+\s*$/, '');
  const upper = trimmed.toUpperCase();
  const mysqlObjs = buildDefaultMysqlObjects(project);
  const dbName = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'jarvis_db';

  if (/^SHOW\s+DATABASES$/i.test(upper)) {
    return {
      columns: ['Database'],
      rows: [['information_schema'], ['mysql'], ['performance_schema'], [dbName]],
      rowCount: 4,
      executionTimeMs: 0.4,
      message: '4 rows in set (MySQL Server)',
    };
  }

  if (/^SHOW\s+(?:FULL\s+)?TABLES$/i.test(upper)) {
    const rows: CellValue[][] = project.tables.map((t) => [t.name, 'BASE TABLE']);
    for (const v of mysqlObjs.views) {
      rows.push([v.name, 'VIEW']);
    }
    return {
      columns: [`Tables_in_${dbName}`, 'Table_type'],
      rows,
      rowCount: rows.length,
      executionTimeMs: 0.5,
      message: `${rows.length} row${rows.length === 1 ? '' : 's'} in set`,
    };
  }

  if (/^SHOW\s+TABLE\s+STATUS$/i.test(upper)) {
    const rows: CellValue[][] = project.tables.map((t) => [
      t.name,
      'InnoDB',
      10,
      'Dynamic',
      t.rows.length,
      Math.max(16384, t.rows.length * 512),
      'utf8mb4_unicode_ci',
      project.updatedAt.slice(0, 19).replace('T', ' '),
    ]);
    return {
      columns: ['Name', 'Engine', 'Version', 'Row_format', 'Rows', 'Data_length', 'Collation', 'Update_time'],
      rows,
      rowCount: rows.length,
      executionTimeMs: 0.6,
      message: `${rows.length} table status row${rows.length === 1 ? '' : 's'} returned`,
    };
  }

  if (/^SHOW\s+VARIABLES/i.test(upper)) {
    const rows: CellValue[][] = [
      ['version', '8.4.0-JARVIS-MySQL'],
      ['default_storage_engine', 'InnoDB'],
      ['character_set_server', 'utf8mb4'],
      ['collation_server', 'utf8mb4_unicode_ci'],
      ['max_connections', 151],
      ['autocommit', 'ON'],
      ['sql_mode', 'STRICT_TRANS_TABLES,NO_ENGINE_SUBSTITUTION'],
      ['innodb_buffer_pool_size', '134217728'],
    ];
    return {
      columns: ['Variable_name', 'Value'],
      rows,
      rowCount: rows.length,
      executionTimeMs: 0.3,
      message: `${rows.length} MySQL server variables`,
    };
  }

  if (/^SHOW\s+PROCESSLIST$/i.test(upper)) {
    const rows: CellValue[][] = [
      [1, 'root', 'localhost:3306', dbName, 'Query', 0, 'executing', rawQuery.slice(0, 48)],
      [
        2,
        'jarvis_app',
        '127.0.0.1:51420',
        dbName,
        project.isTotalProjectLinked ? 'LiveSync' : 'Sleep',
        0,
        project.isTotalProjectLinked ? 'Waiting for live form/order events' : 'Idle',
        null,
      ],
    ];
    return {
      columns: ['Id', 'User', 'Host', 'db', 'Command', 'Time', 'State', 'Info'],
      rows,
      rowCount: rows.length,
      executionTimeMs: 0.3,
      message: '2 active server threads',
    };
  }

  const descMatch = trimmed.match(/^(?:DESCRIBE|DESC|SHOW\s+COLUMNS\s+FROM)\s+[`"]?([a-zA-Z0-9_]+)[`"]?$/i);
  if (descMatch) {
    const tbl = project.tables.find((t) => t.name.toLowerCase() === descMatch[1].toLowerCase());
    if (!tbl) {
      return {
        columns: [],
        rows: [],
        rowCount: 0,
        executionTimeMs: 0.2,
        error: `ERROR 1146 (42S02): Table '${dbName}.${descMatch[1]}' doesn't exist`,
      };
    }
    const rows: CellValue[][] = tbl.columns.map((c) => [
      c.name,
      c.dataType.toLowerCase(),
      c.isNotNull || c.isPrimaryKey ? 'NO' : 'YES',
      c.isPrimaryKey ? 'PRI' : c.isUnique ? 'UNI' : c.isForeignKey || c.isIndexed ? 'MUL' : '',
      c.defaultValue ?? null,
      c.isAutoIncrement ? 'auto_increment' : '',
    ]);
    return {
      columns: ['Field', 'Type', 'Null', 'Key', 'Default', 'Extra'],
      rows,
      rowCount: rows.length,
      executionTimeMs: 0.4,
      message: `${rows.length} columns in ${tbl.name}`,
    };
  }

  const idxMatch = trimmed.match(/^SHOW\s+(?:INDEX|INDEXES|KEYS)\s+FROM\s+[`"]?([a-zA-Z0-9_]+)[`"]?$/i);
  if (idxMatch) {
    const tbl = project.tables.find((t) => t.name.toLowerCase() === idxMatch[1].toLowerCase());
    if (!tbl) {
      return {
        columns: [],
        rows: [],
        rowCount: 0,
        executionTimeMs: 0.2,
        error: `ERROR 1146 (42S02): Table '${dbName}.${idxMatch[1]}' doesn't exist`,
      };
    }
    const rows: CellValue[][] = [];
    tbl.columns.forEach((c) => {
      if (c.isPrimaryKey) {
        rows.push([tbl.name, 0, 'PRIMARY', 1, c.name, 'BTREE']);
      } else if (c.isUnique || c.isIndexed || c.isForeignKey) {
        rows.push([
          tbl.name,
          c.isUnique ? 0 : 1,
          c.isUnique ? `uq_${tbl.name.toLowerCase()}_${c.name}` : `idx_${tbl.name.toLowerCase()}_${c.name}`,
          1,
          c.name,
          'BTREE',
        ]);
      }
    });
    for (const comp of (project.indexes ?? []).filter((ix) => ix.tableId === tbl.id)) {
      comp.columnIds.forEach((cid, seq) => {
        const col = tbl.columns.find((c) => c.id === cid);
        if (col) {
          rows.push([tbl.name, comp.isUnique ? 0 : 1, comp.name, seq + 1, col.name, comp.indexType ?? 'BTREE']);
        }
      });
    }
    return {
      columns: ['Table', 'Non_unique', 'Key_name', 'Seq_in_index', 'Column_name', 'Index_type'],
      rows,
      rowCount: rows.length,
      executionTimeMs: 0.4,
      message: `${rows.length} index entries for ${tbl.name}`,
    };
  }

  const showTriggersMatch = /^SHOW\s+TRIGGERS$/i.test(upper);
  if (showTriggersMatch) {
    const rows: CellValue[][] = mysqlObjs.triggers.map((tr) => [
      tr.name,
      tr.event,
      tr.tableName,
      tr.bodySql,
      tr.timing,
    ]);
    return {
      columns: ['Trigger', 'Event', 'Table', 'Statement', 'Timing'],
      rows,
      rowCount: rows.length,
      executionTimeMs: 0.3,
      message: `${rows.length} trigger(s) defined`,
    };
  }

  return null;
}
