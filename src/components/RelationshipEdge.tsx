import React from 'react';
import {
  BaseEdge,
  Edge,
  EdgeLabelRenderer,
  EdgeProps,
  getSmoothStepPath,
} from '@xyflow/react';
import { RelationshipSchema } from '../types/schema';
import { getRelationshipColorPalette } from '../engine/layoutUtils';

export interface RelationshipEdgeData extends Record<string, unknown> {
  relationship: RelationshipSchema;
  isSelected: boolean;
  onSelectRelationship: (relId: string) => void;
}

export type RelationshipFlowEdge = Edge<RelationshipEdgeData, 'relationshipEdge'>;

export function RelationshipEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected,
}: EdgeProps<RelationshipFlowEdge>) {
  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 14,
  });

  const relType = data?.relationship.type ?? 'one-to-many';
  const palette = getRelationshipColorPalette(relType);
  const isHighlighted = Boolean(selected || data?.isSelected);
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '_');
  const gradId = `jarvis-edge-grad-${safeId}`;
  const glowFilterId = `jarvis-edge-glow-${safeId}`;

  return (
    <>
      <defs>
        <linearGradient
          id={gradId}
          gradientUnits="userSpaceOnUse"
          x1={sourceX}
          y1={sourceY}
          x2={targetX}
          y2={targetY}
        >
          {isHighlighted ? (
            <>
              <stop offset="0%" stopColor="#22d3ee" />
              <stop offset="50%" stopColor={palette.strokeMid} />
              <stop offset="100%" stopColor="#818cf6" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor={palette.strokeStart} />
              <stop offset="52%" stopColor={palette.strokeMid} />
              <stop offset="100%" stopColor={palette.strokeEnd} />
            </>
          )}
        </linearGradient>
        <filter id={glowFilterId} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation={isHighlighted ? 4.2 : 2.2} result="blur" />
        </filter>
      </defs>

      {/* Soft glowing aura layer that pulses stronger on selection */}
      <path
        d={edgePath}
        fill="none"
        stroke={`url(#${gradId})`}
        strokeLinecap="round"
        filter={`url(#${glowFilterId})`}
        className={`pointer-events-none ${
          isHighlighted ? 'jarvis-edge-glow-selected' : 'jarvis-edge-glow'
        }`}
      />

      {/* Base gradient SVG line */}
      <BaseEdge
        id={id}
        path={edgePath}
        style={{
          stroke: `url(#${gradId})`,
          strokeWidth: isHighlighted ? 3.2 : 2.2,
        }}
      />

      {/* Flowing animated pulse beam */}
      <path
        d={edgePath}
        fill="none"
        stroke={isHighlighted ? '#a5f3fc' : palette.pulse}
        strokeWidth={isHighlighted ? 2.6 : 1.75}
        strokeLinecap="round"
        className={`pointer-events-none ${
          isHighlighted ? 'jarvis-edge-flow-selected' : 'jarvis-edge-flow'
        }`}
      />

      <EdgeLabelRenderer>
        <div
          style={{
            position: 'absolute',
            transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
            pointerEvents: 'all',
            zIndex: 1000,
          }}
          className="nodrag nopan"
        >
          <button
            type="button"
            data-selected={isHighlighted ? 'true' : 'false'}
            data-relationship-type={relType}
            data-edge-color={palette.marker}
            onClick={(e) => {
              e.stopPropagation();
              if (data) data.onSelectRelationship(data.relationship.id);
            }}
            aria-label={`Select relationship ${palette.label}`}
            className={`px-2 py-0.5 text-[10.5px] font-mono font-semibold rounded-md border shadow-sm transition-all whitespace-nowrap ${
              isHighlighted
                ? 'bg-sky-500 text-white border-cyan-300 ring-2 ring-cyan-400/50 scale-105'
                : palette.badgeClass
            }`}
          >
            {palette.label}
          </button>
        </div>
      </EdgeLabelRenderer>
    </>
  );
}
