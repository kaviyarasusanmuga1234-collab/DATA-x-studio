import { RelationshipSchema, RelationshipType, TableSchema } from '../types/schema';

export interface TableBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function calculateOptimalTableWidth(table: TableSchema): number {
  const nameWidth = (table.name?.length || 8) * 8.5 + 245;

  const columnsGridWidth = table.columns.reduce((total, col) => {
    const headerLen = col.name?.length || 6;
    const isImageCol =
      Boolean(col.isImage) || /^(image|photo|img|pic|thumbnail)/i.test(col.name.trim());
    const headerWidth = headerLen * 8.2 + (col.isPrimaryKey || col.isForeignKey ? 44 : 26);

    let maxCellWidth = isImageCol ? 185 : 132;
    for (const row of table.rows) {
      const val = row.values[col.id];
      if (val !== null && val !== undefined && String(val).trim() !== '') {
        const strLen = String(val).length;
        const estimated = Math.min(260, strLen * 7.4 + (isImageCol ? 68 : 26));
        if (estimated > maxCellWidth) maxCellWidth = estimated;
      }
    }

    const colWidth = Math.max(132, headerWidth, maxCellWidth, col.width ?? 0);
    return total + colWidth;
  }, 34); // +34px for trailing delete-row action column

  return Math.min(1800, Math.max(280, Math.ceil(Math.max(nameWidth, columnsGridWidth))));
}

export function applyOptimalTableSizes(tables: TableSchema[]): TableSchema[] {
  return tables.map((t) => ({
    ...t,
    width: Math.max(t.width || 0, calculateOptimalTableWidth(t)),
  }));
}

export function getTableDimensions(table: TableSchema): { width: number; height: number } {
  const width = Math.max(240, table.width || calculateOptimalTableWidth(table));
  const estimatedRowsHeight = Math.max(1, table.rows.length) * 38 + 104;
  const height = Math.max(115, table.height ?? estimatedRowsHeight);
  return { width, height };
}

export function getTableBounds(table: TableSchema): TableBounds {
  const { width, height } = getTableDimensions(table);
  return {
    x: table.position.x,
    y: table.position.y,
    width,
    height,
  };
}

export function tablesOverlapWithGap(a: TableBounds, b: TableBounds, gap = 56): boolean {
  return !(
    a.x + a.width + gap <= b.x ||
    b.x + b.width + gap <= a.x ||
    a.y + a.height + gap <= b.y ||
    b.y + b.height + gap <= a.y
  );
}

/**
 * Separates any overlapping or flush-touching tables so that every pair maintains
 * at least `gap` px of horizontal or vertical breathing room.
 * If `anchorTableId` is provided, that table keeps its user-placed position while
 * colliding neighbors move out of the way cleanly.
 */
export function resolveTableOverlaps(
  tables: TableSchema[],
  anchorTableId?: string,
  gap = 56
): TableSchema[] {
  if (tables.length < 2) return tables;

  const working = tables.map((t) => ({
    ...t,
    position: { ...t.position },
  }));

  const maxIterations = 24;
  for (let iter = 0; iter < maxIterations; iter++) {
    let movedAny = false;

    for (let i = 0; i < working.length; i++) {
      for (let j = i + 1; j < working.length; j++) {
        const tA = working[i];
        const tB = working[j];
        const bA = getTableBounds(tA);
        const bB = getTableBounds(tB);

        if (!tablesOverlapWithGap(bA, bB, gap)) continue;

        movedAny = true;

        // Compute required push distance along each axis to satisfy `gap`
        const pushRight = bA.x + bA.width + gap - bB.x; // move B right
        const pushLeft = bB.x + bB.width + gap - bA.x; // move B left (or A right)
        const pushDown = bA.y + bA.height + gap - bB.y; // move B down
        const pushUp = bB.y + bB.height + gap - bA.y; // move B up (or A down)

        const centerAx = bA.x + bA.width / 2;
        const centerBx = bB.x + bB.width / 2;
        const centerAy = bA.y + bA.height / 2;
        const centerBy = bB.y + bB.height / 2;

        const horizShift = centerBx >= centerAx ? pushRight : -pushLeft;
        const vertShift = centerBy >= centerAy ? pushDown : -pushUp;

        const useHorizontal = Math.abs(horizShift) <= Math.abs(vertShift);

        const aIsAnchor = anchorTableId && tA.id === anchorTableId;
        const bIsAnchor = anchorTableId && tB.id === anchorTableId;

        if (aIsAnchor && !bIsAnchor) {
          if (useHorizontal) {
            tB.position.x = Math.max(20, tB.position.x + horizShift);
            if (horizShift < 0 && tB.position.x === 20 && bB.x + bB.width + gap > bA.x) {
              tB.position.x = bA.x + bA.width + gap;
            }
          } else {
            tB.position.y = Math.max(20, tB.position.y + vertShift);
            if (vertShift < 0 && tB.position.y === 20 && bB.y + bB.height + gap > bA.y) {
              tB.position.y = bA.y + bA.height + gap;
            }
          }
        } else if (bIsAnchor && !aIsAnchor) {
          if (useHorizontal) {
            tA.position.x = Math.max(20, tA.position.x - horizShift);
            if (horizShift > 0 && tA.position.x === 20 && bA.x + bA.width + gap > bB.x) {
              tA.position.x = bB.x + bB.width + gap;
            }
          } else {
            tA.position.y = Math.max(20, tA.position.y - vertShift);
            if (vertShift > 0 && tA.position.y === 20 && bA.y + bA.height + gap > bB.y) {
              tA.position.y = bB.y + bB.height + gap;
            }
          }
        } else {
          if (useHorizontal) {
            const half = horizShift / 2;
            const nextAx = tA.position.x - half;
            const nextBx = tB.position.x + half;
            if (nextAx < 20) {
              tA.position.x = 20;
              tB.position.x = Math.max(tB.position.x, 20 + bA.width + gap);
            } else if (nextBx < 20) {
              tB.position.x = 20;
              tA.position.x = Math.max(tA.position.x, 20 + bB.width + gap);
            } else {
              tA.position.x = Math.round(nextAx);
              tB.position.x = Math.round(nextBx);
            }
          } else {
            const half = vertShift / 2;
            const nextAy = tA.position.y - half;
            const nextBy = tB.position.y + half;
            if (nextAy < 20) {
              tA.position.y = 20;
              tB.position.y = Math.max(tB.position.y, 20 + bA.height + gap);
            } else if (nextBy < 20) {
              tB.position.y = 20;
              tA.position.y = Math.max(tA.position.y, 20 + bB.height + gap);
            } else {
              tA.position.y = Math.round(nextAy);
              tB.position.y = Math.round(nextBy);
            }
          }
        }
      }
    }

    if (!movedAny) break;
  }

  return working;
}

/**
 * Arranges all tables into a neat non-overlapping grid with guaranteed `gap` px spacing.
 */
export function autoArrangeTablesWithGap(tables: TableSchema[], gap = 64): TableSchema[] {
  if (tables.length === 0) return tables;

  const maxRowWidth = 1620;
  let cursorX = 80;
  let cursorY = 110;
  let rowMaxHeight = 0;

  const arranged = tables.map((t) => {
    const { width, height } = getTableDimensions(t);
    if (cursorX > 80 && cursorX + width > maxRowWidth) {
      cursorX = 80;
      cursorY += rowMaxHeight + gap;
      rowMaxHeight = 0;
    }

    const updated: TableSchema = {
      ...t,
      width,
      position: { x: cursorX, y: cursorY },
    };

    cursorX += width + gap;
    rowMaxHeight = Math.max(rowMaxHeight, height);
    return updated;
  });

  return resolveTableOverlaps(arranged, undefined, gap);
}

const WORKFLOW_STAGE_PATTERNS: Array<{ pattern: RegExp; rank: number }> = [
  { pattern: /(login|signin|sign_in|auth|otp|session)/i, rank: 10 },
  { pattern: /(register|signup|sign_up|onboarding)/i, rank: 20 },
  { pattern: /(user|customer|account|profile|member|student|staff)/i, rank: 30 },
  { pattern: /(department|category|brand|collection|vendor|supplier)/i, rank: 40 },
  { pattern: /(product|catalog|bag|item|menu|course|inventory|stock)/i, rank: 50 },
  { pattern: /(image|media|gallery|photo|asset)/i, rank: 55 },
  { pattern: /(cart|wishlist|bag_item|basket)/i, rank: 60 },
  { pattern: /(checkout|order|booking|enrollment|purchase|ticket)/i, rank: 70 },
  { pattern: /(payment|invoice|billing|transaction|receipt)/i, rank: 80 },
  { pattern: /(shipping|delivery|track|review|feedback|audit|log)/i, rank: 90 },
];

export function getWorkflowStepRank(tableName: string): number {
  const clean = tableName.trim().toLowerCase();
  for (const entry of WORKFLOW_STAGE_PATTERNS) {
    if (entry.pattern.test(clean)) return entry.rank;
  }
  return 100;
}

/**
 * Orders and positions tables step-by-step in logical application flow order
 * (e.g. Login -> Users -> Products -> Cart -> Orders -> Payments) with clean horizontal progression.
 */
export function arrangeTablesStepByStep(
  tables: TableSchema[],
  relationships: { sourceTableId: string; targetTableId: string }[] = [],
  gap = 64
): TableSchema[] {
  if (tables.length === 0) return tables;

  // Build quick dependency bonus so parent targets appear before or alongside dependents
  const incomingCount = new Map<string, number>();
  for (const rel of relationships) {
    incomingCount.set(rel.targetTableId, (incomingCount.get(rel.targetTableId) ?? 0) + 1);
  }

  const ordered = [...tables]
    .map((t, originalIndex) => ({
      table: t,
      rank: getWorkflowStepRank(t.name),
      explicitStep: typeof t.stepOrder === 'number' ? t.stepOrder : undefined,
      isReferenced: (incomingCount.get(t.id) ?? 0) > 0,
      originalIndex,
    }))
    .sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      if (a.explicitStep !== undefined && b.explicitStep !== undefined && a.explicitStep !== b.explicitStep) {
        return a.explicitStep - b.explicitStep;
      }
      if (a.isReferenced !== b.isReferenced) return a.isReferenced ? -1 : 1;
      return a.originalIndex - b.originalIndex;
    });

  // Lay out step-by-step horizontally (up to 3 steps per row so user sees progression clearly)
  const maxPerRow = Math.min(3, Math.max(2, Math.ceil(Math.sqrt(ordered.length))));
  let cursorX = 80;
  let cursorY = 110;
  let rowMaxHeight = 0;

  const placed: TableSchema[] = ordered.map((entry, idx) => {
    const { width, height } = getTableDimensions(entry.table);
    if (idx > 0 && idx % maxPerRow === 0) {
      cursorX = 80;
      cursorY += rowMaxHeight + gap + 24;
      rowMaxHeight = 0;
    }

    const updated: TableSchema = {
      ...entry.table,
      width,
      stepOrder: idx + 1,
      position: { x: cursorX, y: cursorY },
    };

    cursorX += width + gap;
    rowMaxHeight = Math.max(rowMaxHeight, height);
    return updated;
  });

  return resolveTableOverlaps(placed, undefined, gap);
}

export type PanelDensityMode = 'compact' | 'standard' | 'wide';
export type TabStripLayoutMode = 'compact' | 'comfortable' | 'expanded';

export function getSidebarDensityMode(width: number): PanelDensityMode {
  if (width < 255) return 'compact';
  if (width >= 330) return 'wide';
  return 'standard';
}

export function getPropertiesDensityMode(width: number): PanelDensityMode {
  if (width < 275) return 'compact';
  if (width >= 380) return 'wide';
  return 'standard';
}

export function getTabStripLayoutMode(height: number): TabStripLayoutMode {
  if (height >= 96) return 'expanded';
  if (height >= 58) return 'comfortable';
  return 'compact';
}

export interface RelationshipColorPalette {
  type: RelationshipType;
  label: string;
  strokeStart: string;
  strokeMid: string;
  strokeEnd: string;
  pulse: string;
  marker: string;
  badgeClass: string;
}

export function getRelationshipColorPalette(type: RelationshipType): RelationshipColorPalette {
  switch (type) {
    case 'one-to-one':
      return {
        type,
        label: '1 : 1',
        strokeStart: '#10b981',
        strokeMid: '#34d399',
        strokeEnd: '#059669',
        pulse: '#6ee7b7',
        marker: '#10b981',
        badgeClass:
          'bg-emerald-50 dark:bg-emerald-950/90 text-emerald-700 dark:text-emerald-300 border-emerald-500/60 hover:border-emerald-400',
      };
    case 'many-to-many':
      return {
        type,
        label: 'M : N',
        strokeStart: '#f59e0b',
        strokeMid: '#fb923c',
        strokeEnd: '#d97706',
        pulse: '#fcd34d',
        marker: '#f59e0b',
        badgeClass:
          'bg-amber-50 dark:bg-amber-950/90 text-amber-700 dark:text-amber-300 border-amber-500/60 hover:border-amber-400',
      };
    case 'one-to-many':
    default:
      return {
        type: 'one-to-many',
        label: '1 : N',
        strokeStart: '#0ea5e9',
        strokeMid: '#38bdf8',
        strokeEnd: '#0284c7',
        pulse: '#7dd3fc',
        marker: '#0ea5e9',
        badgeClass:
          'bg-sky-50 dark:bg-sky-950/90 text-sky-700 dark:text-sky-300 border-sky-500/60 hover:border-sky-400',
      };
  }
}

/**
 * Returns IDs of tables participating in at least one foreign-key connection
 * (either via explicit RelationshipSchema edges or column FK references).
 */
export function getFkConnectedTableIds(
  tables: TableSchema[],
  relationships: RelationshipSchema[]
): Set<string> {
  const validIds = new Set(tables.map((t) => t.id));
  const connected = new Set<string>();

  for (const rel of relationships) {
    if (validIds.has(rel.sourceTableId) && validIds.has(rel.targetTableId)) {
      connected.add(rel.sourceTableId);
      connected.add(rel.targetTableId);
    }
  }

  for (const tbl of tables) {
    for (const col of tbl.columns) {
      if (col.isForeignKey || col.references?.tableId) {
        if (col.references?.tableId && validIds.has(col.references.tableId)) {
          connected.add(tbl.id);
          connected.add(col.references.tableId);
        } else if (col.isForeignKey) {
          connected.add(tbl.id);
        }
      }
    }
  }

  return connected;
}

export function filterFkConnectedTablesAndRelationships(
  tables: TableSchema[],
  relationships: RelationshipSchema[],
  fkConnectedOnly: boolean
): { tables: TableSchema[]; relationships: RelationshipSchema[] } {
  if (!fkConnectedOnly) {
    return { tables, relationships };
  }
  const connectedIds = getFkConnectedTableIds(tables, relationships);
  return {
    tables: tables.filter((t) => connectedIds.has(t.id)),
    relationships: relationships.filter(
      (r) => connectedIds.has(r.sourceTableId) && connectedIds.has(r.targetTableId)
    ),
  };
}

export type UiComponentScale = 'compact' | 'standard' | 'large';

export interface AdjustableUiPreferences {
  leftSidebarWidth: number;
  rightSidebarWidth: number;
  workbenchHeight: number;
  componentScale: UiComponentScale;
  showModuleBar: boolean;
}

export function getDefaultUiPreferences(): AdjustableUiPreferences {
  return {
    leftSidebarWidth: 316,
    rightSidebarWidth: 320,
    workbenchHeight: 196,
    componentScale: 'standard',
    showModuleBar: false,
  };
}

export function clampAdjustableUiPreferences(
  prefs: Partial<AdjustableUiPreferences>
): AdjustableUiPreferences {
  const defaults = getDefaultUiPreferences();
  const left = Number.isFinite(prefs.leftSidebarWidth)
    ? Math.min(500, Math.max(220, Math.round(prefs.leftSidebarWidth!)))
    : defaults.leftSidebarWidth;
  const right = Number.isFinite(prefs.rightSidebarWidth)
    ? Math.min(560, Math.max(240, Math.round(prefs.rightSidebarWidth!)))
    : defaults.rightSidebarWidth;
  const workbench = Number.isFinite(prefs.workbenchHeight)
    ? Math.min(460, Math.max(130, Math.round(prefs.workbenchHeight!)))
    : defaults.workbenchHeight;
  const scale: UiComponentScale =
    prefs.componentScale === 'compact' || prefs.componentScale === 'large'
      ? prefs.componentScale
      : 'standard';

  return {
    leftSidebarWidth: left,
    rightSidebarWidth: right,
    workbenchHeight: workbench,
    componentScale: scale,
    showModuleBar: Boolean(prefs.showModuleBar),
  };
}

