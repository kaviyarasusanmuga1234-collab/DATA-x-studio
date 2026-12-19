import React, { useState } from 'react';
import {
  CheckCircle2,
  Filter,
  GitBranch,
  Key,
  Link2,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { DatabaseProject, RelationshipType } from '../types/schema';

interface ErdLegendModalProps {
  isOpen: boolean;
  project: DatabaseProject;
  fkConnectedOnly: boolean;
  onToggleFkConnectedOnly: () => void;
  onClose: () => void;
}

interface LineSpec {
  type: RelationshipType;
  badge: string;
  title: string;
  color: string;
  bgClass: string;
  borderClass: string;
  strokeDasharray?: string;
  animatedFlow: boolean;
  sourceSymbol: string;
  targetSymbol: string;
  summary: string;
  example: string;
}

const LINE_SPECS: LineSpec[] = [
  {
    type: 'one-to-one',
    badge: '1 : 1',
    title: 'One-to-One Relationship',
    color: '#10b981',
    bgClass: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    borderClass: 'border-emerald-500/40',
    animatedFlow: false,
    sourceSymbol: '1 (Unique)',
    targetSymbol: '1 (PK)',
    summary:
      'Each record in the parent table links to at most one matching record in the child table. Typically enforced via a UNIQUE Foreign Key.',
    example: 'Users.user_id 1 ↔ 1 UserProfiles.user_id',
  },
  {
    type: 'one-to-many',
    badge: '1 : N',
    title: 'One-to-Many Relationship',
    color: '#0ea5e9',
    bgClass: 'bg-sky-500/10 text-sky-700 dark:text-sky-300',
    borderClass: 'border-sky-500/40',
    animatedFlow: true,
    sourceSymbol: 'N (FK Rows)',
    targetSymbol: '1 (PK)',
    summary:
      'Most common relational connection. One parent record owns zero, one, or many child rows referencing its Primary Key.',
    example: 'Departments.department_id 1 → N Students.department_id',
  },
  {
    type: 'many-to-many',
    badge: 'M : N',
    title: 'Many-to-Many Relationship',
    color: '#f59e0b',
    bgClass: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
    borderClass: 'border-amber-500/40',
    strokeDasharray: '6 4',
    animatedFlow: true,
    sourceSymbol: 'M (Many)',
    targetSymbol: 'N (Many)',
    summary:
      'Rendered with a dashed amber connector. SQL export automatically materializes a composite junction bridge table linking both Primary Keys.',
    example: 'Orders M ↔ N Products (via Orders_Products)',
  },
];

const KEY_BADGES = [
  {
    code: 'PK',
    label: 'Primary Key',
    desc: 'Unique, non-null row identifier used as FK target.',
    badgeClass: 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/40',
  },
  {
    code: 'FK',
    label: 'Foreign Key',
    desc: 'Column referencing another table Primary or Unique key.',
    badgeClass: 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/40',
  },
  {
    code: 'UQ',
    label: 'Unique Constraint',
    desc: 'Prevents duplicate values (e.g., email, phone, SKU).',
    badgeClass: 'bg-violet-500/15 text-violet-600 dark:text-violet-300 border-violet-500/40',
  },
  {
    code: 'IDX',
    label: 'Indexed Column',
    desc: 'B-Tree or Hash index accelerating JOIN & WHERE lookups.',
    badgeClass: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/40',
  },
  {
    code: 'NN',
    label: 'NOT NULL',
    desc: 'Rejects empty/NULL values at insert and update time.',
    badgeClass: 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/40',
  },
];

const REFERENTIAL_RULES = [
  {
    action: 'CASCADE',
    effect: 'Deletes or updates dependent child rows automatically when parent key changes.',
  },
  {
    action: 'RESTRICT',
    effect: 'Blocks deleting parent rows while matching child records still exist.',
  },
  {
    action: 'SET NULL',
    effect: 'Clears child FK values to NULL when parent record is deleted.',
  },
  {
    action: 'NO ACTION',
    effect: 'Defers constraint violation check until end of SQL statement.',
  },
];

export function ErdLegendModal({
  isOpen,
  project,
  fkConnectedOnly,
  onToggleFkConnectedOnly,
  onClose,
}: ErdLegendModalProps) {
  const [selectedType, setSelectedType] = useState<RelationshipType>('one-to-many');

  if (!isOpen) return null;

  const activeSpec = LINE_SPECS.find((s) => s.type === selectedType) ?? LINE_SPECS[1];

  const countsByType: Record<RelationshipType, number> = {
    'one-to-one': project.relationships.filter((r) => r.type === 'one-to-one').length,
    'one-to-many': project.relationships.filter((r) => r.type === 'one-to-many').length,
    'many-to-many': project.relationships.filter((r) => r.type === 'many-to-many').length,
  };

  const matchingRels = project.relationships.filter((r) => r.type === selectedType);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="erd-legend-title"
        data-testid="erd-legend-modal"
        className="w-full max-w-3xl max-h-[88vh] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <GitBranch className="w-4 h-4 text-sky-500" />
            <div>
              <h2
                id="erd-legend-title"
                className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Interactive ERD Relationship & Notation Legend
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Inspect connector colors, cardinality symbols, key constraints, and live FK links in{' '}
                <span className="font-semibold text-slate-700 dark:text-slate-200">{project.name}</span>.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close ERD legend modal"
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Interactive Relationship Type Switcher + SVG Line Preview */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                1. Relationship Line Types & Colors
              </span>
              <span className="text-[11px] font-mono tabular-nums text-slate-500">
                {project.relationships.length} active relationship{project.relationships.length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {LINE_SPECS.map((spec) => {
                const isSelected = spec.type === selectedType;
                return (
                  <button
                    key={spec.type}
                    type="button"
                    data-testid={`erd-legend-type-${spec.type}`}
                    onClick={() => setSelectedType(spec.type)}
                    className={`p-3 rounded-lg border text-left transition-colors duration-75 ${
                      isSelected
                        ? `${spec.borderClass} ${spec.bgClass} ring-1 ring-current/35 shadow-sm`
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold font-mono">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: spec.color }}
                        />
                        {spec.badge}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {countsByType[spec.type]} in schema
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 mt-1">
                      {spec.title}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Live SVG Preview Card */}
            <div
              data-testid="erd-legend-preview"
              className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-3"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono shrink-0">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">Child / Source</span>
                  <div className="text-[10px] text-slate-500">{activeSpec.sourceSymbol}</div>
                </div>

                <div className="flex-1 min-w-[120px] flex flex-col items-center">
                  <svg viewBox="0 0 240 40" className="w-full h-10 overflow-visible">
                    <defs>
                      <marker
                        id={`erd-arrow-${activeSpec.type}`}
                        viewBox="0 0 10 10"
                        refX="8"
                        refY="5"
                        markerWidth="6"
                        markerHeight="6"
                        orient="auto-start-reverse"
                      >
                        <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill={activeSpec.color} />
                      </marker>
                    </defs>
                    <path
                      d="M 10 20 C 80 20, 160 20, 226 20"
                      fill="none"
                      stroke={activeSpec.color}
                      strokeWidth={3}
                      strokeOpacity={0.22}
                    />
                    <path
                      d="M 10 20 C 80 20, 160 20, 226 20"
                      fill="none"
                      stroke={activeSpec.color}
                      strokeWidth={2.2}
                      strokeDasharray={activeSpec.strokeDasharray}
                      markerEnd={`url(#erd-arrow-${activeSpec.type})`}
                    />
                    <rect
                      x="92"
                      y="7"
                      width="56"
                      height="24"
                      rx="6"
                      fill={activeSpec.color}
                    />
                    <text
                      x="120"
                      y="23"
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="700"
                      fontFamily="monospace"
                      fill="#ffffff"
                    >
                      {activeSpec.badge}
                    </text>
                  </svg>
                </div>

                <div className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono shrink-0 text-right">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">Parent / Target</span>
                  <div className="text-[10px] text-slate-500">{activeSpec.targetSymbol}</div>
                </div>
              </div>

              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                {activeSpec.summary}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                <span>Example: {activeSpec.example}</span>
                <span>Glow + pulse highlight activates when a line is selected on canvas.</span>
              </div>

              {matchingRels.length > 0 && (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-1.5">
                  {matchingRels.map((rel) => {
                    const srcT = project.tables.find((t) => t.id === rel.sourceTableId)?.name ?? 'Table';
                    const tgtT = project.tables.find((t) => t.id === rel.targetTableId)?.name ?? 'Table';
                    return (
                      <span
                        key={rel.id}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-mono text-slate-700 dark:text-slate-300"
                      >
                        <Link2 className="w-3 h-3" style={{ color: activeSpec.color }} />
                        {srcT} → {tgtT} ({rel.onDelete})
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Key & Constraint Symbols */}
          <div className="space-y-2.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Key className="w-3.5 h-3.5 text-amber-500" />
              2. Column & Constraint Badges
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {KEY_BADGES.map((kb) => (
                <div
                  key={kb.code}
                  className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold ${kb.badgeClass}`}
                    >
                      {kb.code}
                    </span>
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {kb.label}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{kb.desc}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Referential Integrity Actions */}
          <div className="space-y-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-violet-500" />
              3. Foreign-Key Referential Actions (ON DELETE / ON UPDATE)
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {REFERENTIAL_RULES.map((rule) => (
                <div
                  key={rule.action}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/50 text-xs"
                >
                  <span className="font-mono font-semibold text-sky-600 dark:text-sky-400">
                    {rule.action}
                  </span>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {rule.effect}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-950/70">
          <button
            type="button"
            data-testid="erd-legend-fk-filter-btn"
            onClick={onToggleFkConnectedOnly}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
              fkConnectedOnly
                ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-sky-400'
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>{fkConnectedOnly ? 'Showing FK-Connected Only (Disable)' : 'Filter Canvas to FK-Connected Only'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-lg bg-sky-600 text-white hover:bg-sky-500"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Done</span>
          </button>
        </div>
      </div>
    </div>
  );
}
