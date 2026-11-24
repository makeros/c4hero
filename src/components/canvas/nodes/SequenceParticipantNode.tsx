import { memo } from 'react'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { Lock } from 'lucide-react'
import { useWorkspaceStore } from '@/store/workspace'
import { getElementTypeLabel } from '@/lib/elementMeta'
import { SEQUENCE_DRAG_HANDLE_CLASS, SEQUENCE_LAYOUT, type SequenceParticipantData } from '../sequenceLayout'

const TYPE_COLOR: Record<string, string> = {
  person: 'var(--color-type-person)',
  softwareSystem: 'var(--color-type-system)',
  container: 'var(--color-type-container)',
  component: 'var(--color-type-component)',
}

const HIDDEN_HANDLE: React.CSSProperties = { opacity: 0, pointerEvents: 'none', left: '50%', top: 0 }

function SequenceParticipantNode({ data, selected: rfSelected }: NodeProps & { data: SequenceParticipantData }) {
  const { element, style, highlighted, headerHeight, lifelineHeight, locked } = data
  const storeSelected = useWorkspaceStore((s) => s.selectedElementIds.includes(element.id))
  const selected = rfSelected || storeSelected

  const typeColor = style?.color ?? TYPE_COLOR[element.type] ?? 'var(--color-text-muted)'
  const borderColor = style?.stroke
    ?? (style?.background ? `color-mix(in srgb, ${style.background}, white 32%)` : typeColor)
  const technology = 'technology' in element ? (element.technology as string | undefined) : undefined
  const typeLine = `[${getElementTypeLabel(element)}${technology ? `: ${technology}` : ''}]`

  return (
    <div
      style={{ width: SEQUENCE_LAYOUT.participantWidth, height: headerHeight + lifelineHeight, pointerEvents: 'none', position: 'relative' }}
    >
      <div
        className={`c4-node ${SEQUENCE_DRAG_HANDLE_CLASS} ${selected ? 'selected' : ''}`}
        data-testid="seq-participant-header"
        role="figure"
        aria-label={`Participant: ${element.name}`}
        aria-selected={selected}
        style={{
          pointerEvents: 'all',
          boxSizing: 'border-box',
          width: '100%',
          height: headerHeight,
          minWidth: 0,
          maxWidth: 'none',
          padding: '8px 12px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'center',
          textAlign: 'center',
          overflow: 'hidden',
          position: 'relative',
          background: style?.background ?? 'var(--color-surface-2, var(--color-bg-secondary))',
          border: selected ? `2px solid ${borderColor}` : `${style?.strokeWidth ?? 2}px solid ${borderColor}`,
          ['--node-glow' as string]: borderColor,
          ...(highlighted && {
            boxShadow: `0 0 0 2px color-mix(in srgb, ${borderColor} 70%, white 40%), 0 0 22px color-mix(in srgb, ${borderColor} 50%, transparent)`,
          }),
          ...(style?.opacity != null && { opacity: style.opacity / 100 }),
        }}
      >
        <div
          title={element.name}
          style={{
            maxWidth: '100%',
            fontWeight: 600,
            fontSize: style?.fontSize ?? 13,
            color: style?.color ?? 'var(--color-text-primary)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {element.name}
        </div>
        <div
          title={typeLine}
          style={{
            maxWidth: '100%',
            fontSize: 11,
            color: style?.color ?? 'var(--color-text-muted)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {typeLine}
        </div>
        {locked && (
          <span
            className="c4-node-lock"
            role="img"
            aria-label={`${element.name} is locked in place`}
            title="Locked in place"
          >
            <Lock size={11} />
          </span>
        )}
        <Handle type="target" position={Position.Top} id="seq-target" isConnectable={false} style={HIDDEN_HANDLE} aria-hidden="true" />
        <Handle type="source" position={Position.Top} id="seq-source" isConnectable={false} style={HIDDEN_HANDLE} aria-hidden="true" />
      </div>
      <div
        data-testid="seq-lifeline"
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: '50%',
          top: headerHeight,
          height: lifelineHeight,
          width: 0,
          borderLeft: `2px dashed color-mix(in srgb, ${borderColor} 55%, transparent)`,
          pointerEvents: 'none',
        }}
      />
    </div>
  )
}

export default memo(SequenceParticipantNode)
