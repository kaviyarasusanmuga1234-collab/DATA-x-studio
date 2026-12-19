import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  Download,
  Link2,
  ListFilter,
  Minus,
  Plus,
  ShieldAlert,
  Trash2,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import { getPropertiesDensityMode } from '../engine/layoutUtils';
import { TABLE_COLOR_PRESETS } from '../engine/schemaPresets';
import { DEFAULT_VALIDATION_RULES } from '../engine/schemaValidator';
import {
  CellValue,
  COLUMN_DATA_TYPES,
  ColumnDataType,
  ColumnSchema,
  DatabaseProject,
  ReferentialAction,
  RelationshipSchema,
  RelationshipType,
  TableSchema,
  TextAlignment,
  ValidationIssue,
  ValidationRuleConfig,
  ValidationRuleKind,
  ValidationRuleSeverity,
} from '../types/schema';

interface PropertiesSidebarProps {
  project: DatabaseProject;
  selectedTable: TableSchema | null;
  selectedColumn: ColumnSchema | null;
  selectedRelationship: RelationshipSchema | null;
  validationIssues: ValidationIssue[];
  onUpdateTable: (tableId: string, patch: Partial<TableSchema>) => void;
  onDeleteTable: (tableId: string) => void;
  onAddColumn: (tableId: string) => void;
  onUpdateColumn: (tableId: string, colId: string, patch: Partial<ColumnSchema>) => void;
  onDeleteColumn: (tableId: string, colId: string) => void;
  onOpenForeignKeyModal: (tableId: string, colId: string) => void;
  onAddRow: (tableId: string) => void;
  onUpdateCell: (tableId: string, rowId: string, colId: string, value: CellValue) => void;
  onDeleteRow: (tableId: string, rowId: string) => void;
  onUpdateRelationship: (relId: string, patch: Partial<RelationshipSchema>) => void;
  onDeleteRelationship: (relId: string) => void;
  onSelectTable: (tableId: string) => void;
  onUpdateValidationRules: (rules: ValidationRuleConfig[]) => void;
  onFixValidationIssue: (issue: ValidationIssue) => void;
  onOpenIndexDrawer: () => void;
  flashingRowIds?: string[];
  validationFocusNonce?: number;
  width?: number;
  onClose?: () => void;
  onOpenCodeConverter?: () => void;
  onExportTable?: (table: TableSchema) => void;
}

export function PropertiesSidebar({
  project,
  selectedTable,
  selectedColumn,
  selectedRelationship,
  validationIssues,
  onUpdateTable,
  onDeleteTable,
  onAddColumn,
  onUpdateColumn,
  onDeleteColumn,
  onOpenForeignKeyModal,
  onAddRow,
  onUpdateCell,
  onDeleteRow,
  onUpdateRelationship,
  onDeleteRelationship,
  onSelectTable,
  onUpdateValidationRules,
  onFixValidationIssue,
  onOpenIndexDrawer,
  flashingRowIds = [],
  validationFocusNonce = 0,
  width,
  onClose,
  onOpenCodeConverter,
  onExportTable,
}: PropertiesSidebarProps) {
  const [inspectorTab, setInspectorTab] = useState<'design' | 'validation' | 'inspect'>('design');
  const [showAdvancedSql, setShowAdvancedSql] = useState(false);
  const [validationTab, setValidationTab] = useState<'issues' | 'rules'>('issues');
  const [newRuleName, setNewRuleName] = useState('');
  const [newRuleKind, setNewRuleKind] = useState<ValidationRuleKind>('unindexed_pattern');
  const [newRulePattern, setNewRulePattern] = useState('');
  const [newRuleTablePattern, setNewRuleTablePattern] = useState('');
  const [newRuleSeverity, setNewRuleSeverity] = useState<ValidationRuleSeverity>('warning');
  const validationSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (validationFocusNonce > 0) {
      setInspectorTab('validation');
      setValidationTab('issues');
      validationSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [validationFocusNonce]);

  const activeRules = project.validationRules ?? DEFAULT_VALIDATION_RULES;

  const errorCount = validationIssues.filter((i) => i.severity === 'error').length;
  const warningCount = validationIssues.filter((i) => i.severity === 'warning').length;
  const density = getPropertiesDensityMode(width ?? 320);
  const twoOrOneColClass = density === 'compact' ? 'grid-cols-1' : 'grid-cols-2';
  const rowCellsGridClass =
    density === 'compact'
      ? 'grid-cols-1'
      : density === 'wide'
        ? 'grid-cols-3'
        : 'grid-cols-2';

  return (
    <aside
      aria-label="Properties Inspector"
      data-testid="properties-sidebar"
      data-properties-density={density}
      style={width ? { width } : undefined}
      className="w-80 shrink-0 h-full border-l border-slate-200 dark:border-[#1E223D] bg-white/95 dark:bg-[#0B0D18] backdrop-blur-md flex flex-col overflow-hidden"
    >
      {/* Top Underlined Studio Tabs (matching Design | Prototype | Inspect) */}
      <div className="px-3 border-b border-slate-200 dark:border-[#1E223D] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 min-w-0">
          {(
            [
              { id: 'design', label: 'Properties' },
              { id: 'validation', label: `Rules (${validationIssues.length})` },
              { id: 'inspect', label: 'Inspect' },
            ] as { id: 'design' | 'validation' | 'inspect'; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setInspectorTab(t.id)}
              className={`px-2.5 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                inspectorTab === t.id
                  ? 'border-[#8B5CF6] text-slate-900 dark:text-white'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close editing properties"
            title="Close editing properties"
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-[#161B33] transition-colors shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="p-4 space-y-5 flex-1 overflow-y-auto">
        {inspectorTab === 'design' && (
          <>
        {/* Relationship Inspector */}
        {selectedRelationship && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Connection Properties
              </h3>
              <button
                type="button"
                onClick={() => onDeleteRelationship(selectedRelationship.id)}
                className="text-xs text-rose-500 hover:text-rose-400 flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" /> Remove
              </button>
            </div>

            {(() => {
              const srcT = project.tables.find((t) => t.id === selectedRelationship.sourceTableId);
              const tgtT = project.tables.find((t) => t.id === selectedRelationship.targetTableId);
              const srcC = srcT?.columns.find((c) => c.id === selectedRelationship.sourceColumnId);
              const tgtC = tgtT?.columns.find((c) => c.id === selectedRelationship.targetColumnId);
              return (
                <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-xs space-y-1">
                  <div className="text-violet-600 dark:text-violet-300 font-medium">
                    From: {srcT?.name}.{srcC?.name}
                  </div>
                  <div className="text-sky-600 dark:text-sky-300 font-medium">
                    To: {tgtT?.name}.{tgtC?.name}
                  </div>
                </div>
              );
            })()}

            <div>
              <label
                htmlFor="rel-type-select"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Relationship Type
              </label>
              <select
                id="rel-type-select"
                value={selectedRelationship.type}
                onChange={(e) =>
                  onUpdateRelationship(selectedRelationship.id, {
                    type: e.target.value as RelationshipType,
                  })
                }
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                <option value="one-to-one">One-to-One (1:1)</option>
                <option value="one-to-many">One-to-Many (1:N)</option>
                <option value="many-to-many">Many-to-Many (M:N)</option>
              </select>
            </div>

            <div className={`grid ${twoOrOneColClass} gap-2`}>
              <div>
                <label
                  htmlFor="rel-on-delete"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  ON DELETE
                </label>
                <select
                  id="rel-on-delete"
                  value={selectedRelationship.onDelete}
                  onChange={(e) =>
                    onUpdateRelationship(selectedRelationship.id, {
                      onDelete: e.target.value as ReferentialAction,
                    })
                  }
                  className="w-full px-2 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  <option value="CASCADE">CASCADE</option>
                  <option value="RESTRICT">RESTRICT</option>
                  <option value="SET NULL">SET NULL</option>
                  <option value="NO ACTION">NO ACTION</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="rel-on-update"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  ON UPDATE
                </label>
                <select
                  id="rel-on-update"
                  value={selectedRelationship.onUpdate}
                  onChange={(e) =>
                    onUpdateRelationship(selectedRelationship.id, {
                      onUpdate: e.target.value as ReferentialAction,
                    })
                  }
                  className="w-full px-2 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  <option value="CASCADE">CASCADE</option>
                  <option value="RESTRICT">RESTRICT</option>
                  <option value="SET NULL">SET NULL</option>
                  <option value="NO ACTION">NO ACTION</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {/* Selected Table Properties */}
        {selectedTable && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                Table: {selectedTable.name}
              </h3>
              <div className="flex items-center gap-2 shrink-0">
                {onExportTable && (
                  <button
                    type="button"
                    data-testid="sidebar-export-table-btn"
                    onClick={() => onExportTable(selectedTable)}
                    aria-label={`Export table ${selectedTable.name}`}
                    className="text-xs px-2 py-1 rounded-md border border-sky-500/40 bg-sky-500/10 text-sky-600 dark:text-sky-300 hover:bg-sky-500/20 flex items-center gap-1 transition-colors"
                  >
                    <Download className="w-3 h-3" /> Export
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onDeleteTable(selectedTable.id)}
                  aria-label={`Delete table ${selectedTable.name}`}
                  className="text-xs text-rose-500 hover:text-rose-400 flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="prop-table-name"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Table Name
              </label>
              <input
                id="prop-table-name"
                type="text"
                value={selectedTable.name}
                onChange={(e) => onUpdateTable(selectedTable.id, { name: e.target.value })}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-[#242A4A] bg-white dark:bg-[#111528] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-violet-500"
              />
            </div>

            <div className="space-y-2">
              <div className={`grid ${twoOrOneColClass} gap-2`}>
                <div>
                  <label
                    htmlFor="prop-table-width"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Width (px)
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Decrease table width"
                      onClick={() =>
                        onUpdateTable(selectedTable.id, {
                          width: Math.max(220, (selectedTable.width || 340) - 40),
                        })
                      }
                      className="p-1.5 rounded-md border border-slate-300 dark:border-slate-700 hover:border-sky-400 text-slate-600 dark:text-slate-300"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <input
                      id="prop-table-width"
                      type="number"
                      min={220}
                      max={1800}
                      value={selectedTable.width}
                      onChange={(e) =>
                        onUpdateTable(selectedTable.id, {
                          width: Math.min(1800, Math.max(220, Number(e.target.value) || 220)),
                        })
                      }
                      className="w-full px-1.5 py-1 text-xs font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-center"
                    />
                    <button
                      type="button"
                      aria-label="Increase table width"
                      onClick={() =>
                        onUpdateTable(selectedTable.id, {
                          width: Math.min(1800, (selectedTable.width || 340) + 40),
                        })
                      }
                      className="p-1.5 rounded-md border border-slate-300 dark:border-slate-700 hover:border-sky-400 text-slate-600 dark:text-slate-300"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="prop-table-height"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Height (px)
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Decrease table height"
                      onClick={() => {
                        const curr = selectedTable.height ?? 210;
                        onUpdateTable(selectedTable.id, {
                          height: Math.max(110, curr - 35),
                        });
                      }}
                      className="p-1.5 rounded-md border border-slate-300 dark:border-slate-700 hover:border-sky-400 text-slate-600 dark:text-slate-300"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <input
                      id="prop-table-height"
                      type="number"
                      min={110}
                      max={1200}
                      placeholder="Auto"
                      value={selectedTable.height ?? ''}
                      onChange={(e) => {
                        const raw = e.target.value;
                        onUpdateTable(selectedTable.id, {
                          height: raw === '' ? undefined : Math.min(1200, Math.max(110, Number(raw) || 110)),
                        });
                      }}
                      className="w-full px-1.5 py-1 text-xs font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-center"
                    />
                    <button
                      type="button"
                      aria-label="Increase table height"
                      onClick={() => {
                        const curr = selectedTable.height ?? 210;
                        onUpdateTable(selectedTable.id, {
                          height: Math.min(1200, curr + 35),
                        });
                      }}
                      className="p-1.5 rounded-md border border-slate-300 dark:border-slate-700 hover:border-sky-400 text-slate-600 dark:text-slate-300"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label
                  htmlFor="prop-text-align"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Text Align
                </label>
                <select
                  id="prop-text-align"
                  value={selectedTable.textAlign}
                  onChange={(e) =>
                    onUpdateTable(selectedTable.id, {
                      textAlign: e.target.value as TextAlignment,
                    })
                  }
                  className="w-full px-2 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  <option value="left">Left</option>
                  <option value="center">Center</option>
                  <option value="right">Right</option>
                </select>
              </div>
            </div>

            {/* Color Swatches */}
            <div>
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Table Color
              </span>
              <div className="flex items-center gap-2 flex-wrap">
                {TABLE_COLOR_PRESETS.map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    aria-label={`Set ${selectedTable.name} color to ${preset.name}`}
                    onClick={() =>
                      onUpdateTable(selectedTable.id, {
                        accentColor: preset.accentColor,
                        borderColor: preset.borderColor,
                        bgColor: preset.bgColor,
                      })
                    }
                    style={{ backgroundColor: preset.accentColor }}
                    className={`w-5 h-5 rounded-md border transition-transform ${
                      selectedTable.accentColor === preset.accentColor
                        ? 'scale-110 ring-2 ring-white dark:ring-slate-200 border-transparent'
                        : 'border-white/20 hover:scale-105'
                    }`}
                  />
                ))}
                <input
                  type="color"
                  aria-label="Custom border color"
                  value={selectedTable.borderColor}
                  onChange={(e) =>
                    onUpdateTable(selectedTable.id, {
                      borderColor: e.target.value,
                      accentColor: e.target.value,
                    })
                  }
                  className="w-6 h-6 rounded cursor-pointer bg-transparent border-0"
                />
              </div>
            </div>

            {(() => {
              const tableRels = project.relationships.filter(
                (r) => r.sourceTableId === selectedTable.id || r.targetTableId === selectedTable.id
              );
              if (tableRels.length === 0) return null;
              return (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Table Relationships ({tableRels.length})
                  </div>
                  <div className="space-y-1.5">
                    {tableRels.map((rel) => {
                      const srcTable = project.tables.find((t) => t.id === rel.sourceTableId);
                      const tgtTable = project.tables.find((t) => t.id === rel.targetTableId);
                      const srcCol = srcTable?.columns.find((c) => c.id === rel.sourceColumnId);
                      const tgtCol = tgtTable?.columns.find((c) => c.id === rel.targetColumnId);
                      return (
                        <div
                          key={rel.id}
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 space-y-1.5"
                        >
                          <div className="text-[10px] font-mono text-slate-600 dark:text-slate-300 truncate">
                            {srcTable?.name || 'src'}.{srcCol?.name || 'col'} → {tgtTable?.name || 'tgt'}.{tgtCol?.name || 'col'}
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] text-slate-500 dark:text-slate-400">
                              Cardinality
                            </span>
                            <select
                              aria-label={`Relationship cardinality for ${srcTable?.name || 'source'} to ${tgtTable?.name || 'target'}`}
                              data-testid={`table-rel-cardinality-${rel.id}`}
                              value={rel.type}
                              onChange={(e) =>
                                onUpdateRelationship(rel.id, {
                                  type: e.target.value as RelationshipType,
                                })
                              }
                              className="px-2 py-1 text-[11px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-violet-500"
                            >
                              <option value="1:1">One-to-One (1:1)</option>
                              <option value="1:N">One-to-Many (1:N)</option>
                              <option value="N:M">Many-to-Many (N:M)</option>
                            </select>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* Selected Column Inspector */}
            {selectedColumn && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-sky-700 dark:text-sky-300">
                    Column: {selectedColumn.name}
                  </h4>
                  <button
                    type="button"
                    onClick={() => onDeleteColumn(selectedTable.id, selectedColumn.id)}
                    aria-label={`Delete column ${selectedColumn.name}`}
                    className="text-xs text-rose-500 hover:text-rose-400"
                  >
                    Delete
                  </button>
                </div>

                <div>
                  <label
                    htmlFor="prop-col-name"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Column Name
                  </label>
                  <input
                    id="prop-col-name"
                    type="text"
                    value={selectedColumn.name}
                    onChange={(e) =>
                      onUpdateColumn(selectedTable.id, selectedColumn.id, { name: e.target.value })
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>

                {/* Quick Database Indexing Toggle Switch */}
                <div className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
                  <div>
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Database Index
                    </div>
                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                      Speed up queries on {selectedColumn.name}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    data-testid="quick-index-toggle"
                    aria-checked={selectedColumn.isIndexed}
                    aria-label={`Toggle database indexing for ${selectedColumn.name}`}
                    onClick={() =>
                      onUpdateColumn(selectedTable.id, selectedColumn.id, {
                        isIndexed: !selectedColumn.isIndexed,
                      })
                    }
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-cyan-400 ${
                      selectedColumn.isIndexed ? 'bg-cyan-500' : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                        selectedColumn.isIndexed ? 'translate-x-4.5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenForeignKeyModal(selectedTable.id, selectedColumn.id)}
                  className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300 hover:bg-violet-500/20 transition-colors"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  Connect Column to Another Table
                </button>

                {/* Collapsible Advanced SQL Settings (hidden by default so beginners don't see VARCHAR/INT clutter) */}
                <div>
                  <button
                    type="button"
                    onClick={() => setShowAdvancedSql((v) => !v)}
                    className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-300"
                  >
                    {showAdvancedSql ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                    <span>Advanced SQL Options</span>
                  </button>

                  {showAdvancedSql && (
                    <div className="mt-2.5 space-y-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50">
                      <div>
                        <label
                          htmlFor="prop-col-type"
                          className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                        >
                          SQL Data Type
                        </label>
                        <select
                          id="prop-col-type"
                          value={selectedColumn.dataType}
                          onChange={(e) =>
                            onUpdateColumn(selectedTable.id, selectedColumn.id, {
                              dataType: e.target.value as ColumnDataType,
                            })
                          }
                          className="w-full px-2 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                        >
                          {COLUMN_DATA_TYPES.map((dt) => (
                            <option key={dt} value={dt}>
                              {dt}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedColumn.isPrimaryKey}
                            onChange={(e) =>
                              onUpdateColumn(selectedTable.id, selectedColumn.id, {
                                isPrimaryKey: e.target.checked,
                                isNotNull: e.target.checked ? true : selectedColumn.isNotNull,
                              })
                            }
                            className="rounded border-slate-400 text-sky-500"
                          />
                          <span>Primary Key</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedColumn.isUnique}
                            onChange={(e) =>
                              onUpdateColumn(selectedTable.id, selectedColumn.id, {
                                isUnique: e.target.checked,
                              })
                            }
                            className="rounded border-slate-400 text-sky-500"
                          />
                          <span>Unique</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedColumn.isNotNull}
                            onChange={(e) =>
                              onUpdateColumn(selectedTable.id, selectedColumn.id, {
                                isNotNull: e.target.checked,
                              })
                            }
                            className="rounded border-slate-400 text-sky-500"
                          />
                          <span>Not Null</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedColumn.isAutoIncrement}
                            onChange={(e) =>
                              onUpdateColumn(selectedTable.id, selectedColumn.id, {
                                isAutoIncrement: e.target.checked,
                              })
                            }
                            className="rounded border-slate-400 text-sky-500"
                          />
                          <span>Auto Increment</span>
                        </label>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Quick Data Rows Manager */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Rows ({selectedTable.rows.length})
                </h4>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onAddColumn(selectedTable.id)}
                    className="text-xs text-sky-600 dark:text-sky-400 hover:underline flex items-center gap-0.5"
                  >
                    <Plus className="w-3 h-3" /> Column
                  </button>
                  <button
                    type="button"
                    onClick={() => onAddRow(selectedTable.id)}
                    className="text-xs text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-0.5"
                  >
                    <Plus className="w-3 h-3" /> Row
                  </button>
                </div>
              </div>
              {selectedTable.rows.slice(-6).map((row, idx) => {
                const realIdx = Math.max(0, selectedTable.rows.length - Math.min(6, selectedTable.rows.length)) + idx;
                const isFlashing = flashingRowIds.includes(row.id);
                return (
                <div
                  key={row.id}
                  data-row-flashing={isFlashing ? 'true' : undefined}
                  className={`p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-1.5 ${
                    isFlashing ? 'jarvis-row-flash' : ''
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>Row #{realIdx + 1}</span>
                    <button
                      type="button"
                      onClick={() => onDeleteRow(selectedTable.id, row.id)}
                      aria-label={`Remove row ${realIdx + 1}`}
                      className="text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                  <div className={`grid ${rowCellsGridClass} gap-1.5`}>
                    {selectedTable.columns.map((col) => (
                      <div key={col.id}>
                        <label className="block text-[10px] text-slate-500 truncate">
                          {col.name}
                        </label>
                        <input
                          type="text"
                          value={
                            row.values[col.id] === null || row.values[col.id] === undefined
                              ? ''
                              : String(row.values[col.id])
                          }
                          onChange={(e) => {
                            const val = e.target.value;
                            const parsed: CellValue =
                              val !== '' && /^-?\d+(\.\d+)?$/.test(val.trim())
                                ? Number(val)
                                : val;
                            onUpdateCell(selectedTable.id, row.id, col.id, parsed);
                          }}
                          className="w-full px-1.5 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200"
                        />
                      </div>
                    ))}
                  </div>
                </div>
                );
              })}
            </div>
          </div>
        )}

        {!selectedTable && !selectedRelationship && (
          <div className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
            Select a table, column, or connection line to inspect and edit its properties.
          </div>
        )}
          </>
        )}

        {/* Schema Validation & Rules Builder */}
        {(inspectorTab === 'design' || inspectorTab === 'validation') && (
        <div
          ref={validationSectionRef}
          data-testid="schema-validation-panel"
          className={`${inspectorTab === 'design' ? 'pt-4 border-t border-slate-200 dark:border-[#1E223D]' : ''} space-y-3`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-sky-500" />
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Schema Validation
              </h3>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              {errorCount} err · {warningCount} warn
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1 p-0.5 rounded-xl bg-slate-100 dark:bg-[#0D1021] border border-slate-200 dark:border-[#242A4A] text-[11px] font-medium">
            <button
              type="button"
              onClick={() => setValidationTab('issues')}
              className={`py-1 rounded-lg transition-colors ${
                validationTab === 'issues'
                  ? 'bg-white dark:bg-gradient-to-r dark:from-[#7C3AED] dark:to-[#8B5CF6] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
              }`}
            >
              Issues ({validationIssues.length})
            </button>
            <button
              type="button"
              onClick={() => setValidationTab('rules')}
              className={`py-1 rounded-md transition-colors ${
                validationTab === 'rules'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
              }`}
            >
              Rules Builder ({activeRules.filter((r) => r.enabled).length})
            </button>
          </div>

          {validationTab === 'issues' ? (
            <>
              {validationIssues.length === 0 ? (
                <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400 py-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>All active rules pass cleanly.</span>
                </div>
              ) : (
                <div className="space-y-1.5 max-h-56 overflow-y-auto">
                  {validationIssues.map((issue) => (
                    <div
                      key={issue.id}
                      className={`p-2 rounded-lg text-[11px] border space-y-1.5 ${
                        issue.severity === 'error'
                          ? 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                          : 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => issue.tableId && onSelectTable(issue.tableId)}
                        className="w-full text-left flex items-start gap-2"
                      >
                        {issue.severity === 'error' ? (
                          <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        )}
                        <span>{issue.message}</span>
                      </button>

                      {issue.fixAction && (
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => onFixValidationIssue(issue)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/80 dark:bg-slate-950/80 border border-current/25 text-[10px] font-semibold hover:opacity-90"
                          >
                            <Wrench className="w-2.5 h-2.5" />
                            {issue.fixAction.label}
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={onOpenIndexDrawer}
                className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-cyan-500/40 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/20 transition-colors"
              >
                <ListFilter className="w-3.5 h-3.5" />
                <span>Manage Composite & Unique Indexes</span>
              </button>
            </>
          ) : (
            <div className="space-y-3">
              {/* Active Validation Rules List */}
              <div className="space-y-1.5 max-h-52 overflow-y-auto">
                {activeRules.map((rule) => (
                  <div
                    key={rule.id}
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-800 dark:text-slate-200 cursor-pointer truncate">
                        <input
                          type="checkbox"
                          checked={rule.enabled}
                          onChange={(e) => {
                            const next = activeRules.map((r) =>
                              r.id === rule.id ? { ...r, enabled: e.target.checked } : r
                            );
                            onUpdateValidationRules(next);
                          }}
                          className="rounded border-slate-400 text-sky-500"
                        />
                        <span className="truncate">{rule.name}</span>
                      </label>
                      <div className="flex items-center gap-1 shrink-0">
                        <select
                          aria-label={`Severity for ${rule.name}`}
                          value={rule.severity}
                          onChange={(e) => {
                            const sev = e.target.value as ValidationRuleSeverity;
                            const next = activeRules.map((r) =>
                              r.id === rule.id ? { ...r, severity: sev } : r
                            );
                            onUpdateValidationRules(next);
                          }}
                          className="px-1.5 py-0.5 text-[10px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        >
                          <option value="error">Error</option>
                          <option value="warning">Warn</option>
                          <option value="off">Off</option>
                        </select>
                        {!rule.builtIn && (
                          <button
                            type="button"
                            aria-label={`Delete rule ${rule.name}`}
                            onClick={() =>
                              onUpdateValidationRules(activeRules.filter((r) => r.id !== rule.id))
                            }
                            className="p-0.5 text-slate-400 hover:text-rose-500"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                      {rule.description}
                      {rule.pattern && (
                        <span className="ml-1 font-mono text-sky-600 dark:text-sky-400">
                          /{rule.pattern}/
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Add Custom Validation Rule Form */}
              <div className="p-2.5 rounded-lg border border-sky-500/30 bg-sky-500/5 space-y-2">
                <div className="text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                  Add Custom Validation Rule
                </div>
                <input
                  type="text"
                  value={newRuleName}
                  onChange={(e) => setNewRuleName(e.target.value)}
                  placeholder="Rule name (e.g. Index GST or SKU)"
                  aria-label="New validation rule name"
                  className="w-full px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    aria-label="Rule check type"
                    value={newRuleKind}
                    onChange={(e) => setNewRuleKind(e.target.value as ValidationRuleKind)}
                    className="px-1.5 py-1 text-[11px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="unindexed_pattern">Unindexed Col Pattern</option>
                    <option value="require_column">Require Col in Table</option>
                    <option value="dangling_fk">Dangling FK Check</option>
                    <option value="unindexed_fk">Unindexed FK Check</option>
                  </select>
                  <select
                    aria-label="New rule severity"
                    value={newRuleSeverity}
                    onChange={(e) => setNewRuleSeverity(e.target.value as ValidationRuleSeverity)}
                    className="px-1.5 py-1 text-[11px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="warning">Warning</option>
                    <option value="error">Error</option>
                  </select>
                </div>

                {(newRuleKind === 'unindexed_pattern' || newRuleKind === 'require_column') && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={newRulePattern}
                      onChange={(e) => setNewRulePattern(e.target.value)}
                      placeholder="Col regex (e.g. sku|gpa)"
                      aria-label="Column pattern regex"
                      className="px-2 py-1 text-[11px] font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                    <input
                      type="text"
                      value={newRuleTablePattern}
                      onChange={(e) => setNewRuleTablePattern(e.target.value)}
                      placeholder="Table filter (optional)"
                      aria-label="Optional table name filter"
                      className="px-2 py-1 text-[11px] font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const cleanName = newRuleName.trim();
                    if (!cleanName) return;
                    const needsPattern =
                      newRuleKind === 'unindexed_pattern' || newRuleKind === 'require_column';
                    if (needsPattern && !newRulePattern.trim()) return;
                    const created: ValidationRuleConfig = {
                      id: `rule_custom_${Date.now()}`,
                      name: cleanName,
                      description:
                        newRuleKind === 'unindexed_pattern'
                          ? 'Flag unindexed columns matching pattern'
                          : newRuleKind === 'require_column'
                            ? 'Require matching column on tables'
                            : 'Custom schema integrity check',
                      kind: newRuleKind,
                      pattern: newRulePattern.trim() || undefined,
                      targetTablePattern: newRuleTablePattern.trim() || undefined,
                      severity: newRuleSeverity,
                      enabled: true,
                      builtIn: false,
                    };
                    onUpdateValidationRules([...activeRules, created]);
                    setNewRuleName('');
                    setNewRulePattern('');
                    setNewRuleTablePattern('');
                    setValidationTab('issues');
                  }}
                  className="w-full flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-sky-600 text-white hover:bg-sky-500 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Validation Rule</span>
                </button>
              </div>
            </div>
          )}
        </div>
        )}

        {inspectorTab === 'inspect' && selectedTable && (
          <div className="p-3 rounded-xl border border-slate-200 dark:border-[#242A4A] bg-slate-50 dark:bg-[#111528] space-y-2">
            <div className="text-[11px] font-semibold text-violet-600 dark:text-violet-300">
              Quick Schema Inspect · {selectedTable.name}
            </div>
            <pre className="text-[10.5px] font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-all">
              {selectedTable.columns
                .map(
                  (c) =>
                    `${c.name} ${c.dataType}${c.isPrimaryKey ? ' PRIMARY KEY' : ''}${c.isUnique ? ' UNIQUE' : ''}${c.isNotNull ? ' NOT NULL' : ''}`
                )
                .join('\n')}
            </pre>
          </div>
        )}
      </div>

      {/* Bottom Pinned Glowing Violet Action (matching Convert to Code) */}
      {onOpenCodeConverter && (
        <div className="p-3 border-t border-slate-200 dark:border-[#1E223D] bg-white/95 dark:bg-[#0B0D18] shrink-0">
          <button
            type="button"
            data-testid="properties-convert-code-btn"
            onClick={onOpenCodeConverter}
            className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#7C3AED] via-[#8B5CF6] to-[#A855F7] hover:brightness-110 text-white text-xs font-semibold shadow-[0_6px_22px_rgba(124,58,237,0.45)] transition-all inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Code2 className="w-4 h-4 shrink-0" />
            <span>Convert to Code &amp; SQL</span>
          </button>
        </div>
      )}
    </aside>
  );
}

