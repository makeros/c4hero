import { memo, useState } from 'react'
import { BaseEdge, EdgeLabelRenderer, type EdgeProps } from '@xyflow/react'
import { truncateEdgeLabel } from './relationshipEdgeLabels'
import { SEQUENCE_LAYOUT, type SequenceMessageData } from '../sequenceLayout'

export const SEQ_ARROW = 'url(#c4-arrow)'
export const SEQ_ARROW_SELECTED = 'url(#c4-arrow-selected)'
export const SEQ_ARROW_OPEN = 'url(#c4-arrow-open)'
export const SEQ_ARROW_OPEN_SELECTED = 'url(#c4-arrow-open-selected)'

const SELF_LOOP_WIDTH = 48
const LABEL_SIDE_PADDING = 16
const AVG_CHAR_WIDTH = 6.2
const SELF_LOOP_LABEL_WIDTH = 160

function SequenceMessageEdge({
  id,
  sourceX,
  targetX,
  data,
  selected,
  style: edgeStyle,
}: EdgeProps & { data?: SequenceMessageData }) {
  const [hovered, setHovered] = useState(false)
  if (!data) return null
  const { relationship, relationshipStyle: relStyle, order, stepDescription, response, rowY, selfLoop } = data
  const emphasized = !!selected
  const lit = emphasized || hovered
  const isAsync = relationship.interactionStyle === 'Asynchronous'
  const open = response || isAsync
  const dashed = response || (relStyle?.dashed ?? false)

  const path = selfLoop
    ? `M ${sourceX} ${rowY} H ${sourceX + SELF_LOOP_WIDTH} V ${rowY + SEQUENCE_LAYOUT.selfLoopExtra} H ${sourceX}`
    : `M ${sourceX} ${rowY} H ${targetX}`

  const strokeColor = lit
    ? 'var(--canvas-selection, var(--color-accent))'
    : (relStyle?.color ?? 'var(--canvas-edge, var(--color-edge))')
  const strokeWidth = lit ? 2 : (relStyle?.thickness ?? 1.5)
  const markerEnd = open
    ? (emphasized ? SEQ_ARROW_OPEN_SELECTED : SEQ_ARROW_OPEN)
    : (emphasized ? SEQ_ARROW_SELECTED : SEQ_ARROW)

  const description = stepDescription ?? relationship.description
  const technology = relationship.technology
  const gap = selfLoop ? SELF_LOOP_LABEL_WIDTH : Math.abs(targetX - sourceX)
  const maxChars = Math.max(4, Math.floor((gap - LABEL_SIDE_PADDING) / AVG_CHAR_WIDTH))
  const labelX = selfLoop ? sourceX + SELF_LOOP_WIDTH + 8 + SELF_LOOP_LABEL_WIDTH / 2 : (sourceX + targetX) / 2
  const labelY = selfLoop ? rowY + SEQUENCE_LAYOUT.selfLoopExtra / 2 : rowY - 4
  const labelTransform = selfLoop ? 'translate(-50%, -50%)' : 'translate(-50%, -100%)'
  const badgeDir = !selfLoop && targetX < sourceX ? -1 : 1
  const badgeX = sourceX + badgeDir * 16

  return (
    <>
      {/* Wider invisible hit area so the whole message reacts to hover */}
      <path
        d={path}
        fill="none"
        stroke="transparent"
        strokeWidth={20}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        style={{ pointerEvents: 'stroke' }}
      />
      <BaseEdge
        id={id}
        path={path}
        interactionWidth={24}
        style={{
          stroke: strokeColor,
          strokeWidth,
          strokeDasharray: dashed ? '6 4' : undefined,
          opacity: relStyle?.opacity,
          ...edgeStyle,
        }}
        markerEnd={markerEnd}
      />
      {order && (
        <EdgeLabelRenderer>
          <div
            className="nodrag nopan"
            aria-label={`Step ${order}`}
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${badgeX}px, ${rowY - 14}px)`,
              minWidth: 20,
              height: 20,
              padding: '0 6px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 999,
              fontSize: 11,
              fontWeight: 700,
              lineHeight: '20px',
              background: emphasized ? 'var(--canvas-selection, var(--color-accent))' : 'var(--canvas-edge, var(--color-edge))',
              color: 'var(--color-bg-primary, #0b0f17)',
              boxShadow: '0 1px 3px rgba(0,0,0,0.35)',
              pointerEvents: 'none',
            }}
          >
            {order}
          </div>
        </EdgeLabelRenderer>
      )}
      {(description || technology) && (
        <EdgeLabelRenderer>
          <div
            className="nodrag nopan"
            data-testid="seq-message-label"
            style={{
              position: 'absolute',
              transform: `${labelTransform} translate(${labelX}px, ${labelY}px)`,
              textAlign: 'center',
              lineHeight: 1.3,
              whiteSpace: 'nowrap',
              pointerEvents: 'none',
            }}
          >
            {description && (
              <div
                className="text-[11px]"
                title={description}
                onMouseEnter={() => setHovered(true)}
                onMouseLeave={() => setHovered(false)}
                style={{ pointerEvents: 'auto', color: emphasized ? 'var(--canvas-selection, var(--color-accent))' : 'var(--canvas-label-color, var(--color-text-secondary))' }}
              >
                {truncateEdgeLabel(description, maxChars)}
              </div>
            )}
            {technology && (
              <div
                className="text-[10px]"
                title={technology}
                onMouseEnter={() => setHovered(true)}
                onMouseLeave={() => setHovered(false)}
                style={{ pointerEvents: 'auto', color: 'var(--canvas-label-muted, var(--color-text-muted))' }}
              >
                {truncateEdgeLabel(technology, maxChars)}
              </div>
            )}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}

export default memo(SequenceMessageEdge)
