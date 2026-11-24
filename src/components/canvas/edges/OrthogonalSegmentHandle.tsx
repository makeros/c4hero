import { useRef } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { EdgeLabelRenderer, useReactFlow } from '@xyflow/react'
import { useWorkspaceStore, getActiveView } from '@/store/workspace'
import { clampStepPosition, DEFAULT_STEP_POSITION } from '@/lib/edgeRoutes'
import { stepPositionAt, type OrthogonalMiddleSegment } from './orthogonalRoute'

/** Screen pixels within which a drag snaps back to the default middle. */
const SNAP_PX = 6
/** Shortest middle segment worth offering a handle for. Shorter ones are a
 *  near-straight line where moving the segment changes nothing visible. */
const MIN_SEGMENT_LENGTH = 24
/** How far the grip sits from the segment's source end: just past the
 *  rounded bend (radius 20), clear of the edge label at the segment's middle. */
const GRIP_INSET = 30
const KEY_STEP = 0.05

interface Props {
  edgeId: string
  segment: OrthogonalMiddleSegment
  /** True when the edge already has a hand-adjusted route in this view. */
  hasRoute: boolean
  /** Live drag preview: a stepPosition, or null to drop the preview. */
  onPreview: (stepPosition: number | null) => void
}

function storedStepPosition(edgeId: string): number | undefined {
  const s = useWorkspaceStore.getState()
  if (!s.workspace || !s.activeViewKey) return undefined
  return getActiveView(s.workspace, s.activeViewKey)?.edgeRoutes?.[edgeId]?.stepPosition
}

/** Grip on the middle segment of a selected orthogonal edge: drag it to slide
 *  the segment along its axis, double-click it to restore the default route. */
export default function OrthogonalSegmentHandle({ edgeId, segment, hasRoute, onPreview }: Props) {
  const { screenToFlowPosition, getZoom } = useReactFlow()
  const drag = useRef<{ pointerId: number; value: number | null } | null>(null)

  const length = Math.abs(segment.to - segment.from)
  if (length < MIN_SEGMENT_LENGTH) return null

  const direction = segment.to >= segment.from ? 1 : -1
  const along = segment.from + direction * Math.min(GRIP_INSET, length / 2)
  const x = segment.axis === 'x' ? segment.at : along
  const y = segment.axis === 'x' ? along : segment.at
  const vertical = segment.axis === 'x'

  const commit = (value: number | undefined) => {
    const s = useWorkspaceStore.getState()
    if (!s.activeViewKey) return
    const before = storedStepPosition(edgeId)
    s.setEdgeRoute(s.activeViewKey, edgeId, value)
    // When the store kept its value (no-op or refused), no new edge data will
    // arrive to replace the preview, so drop it here.
    if (storedStepPosition(edgeId) === before) onPreview(null)
  }

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { pointerId: e.pointerId, value: null }
  }

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current || drag.current.pointerId !== e.pointerId) return
    const flow = screenToFlowPosition({ x: e.clientX, y: e.clientY })
    const value = stepPositionAt(segment, flow[segment.axis], SNAP_PX / getZoom())
    drag.current.value = value
    onPreview(value)
  }

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current || drag.current.pointerId !== e.pointerId) return
    e.stopPropagation()
    const { value } = drag.current
    drag.current = null
    if (value === null) return // a click without movement
    commit(value === DEFAULT_STEP_POSITION ? undefined : value)
  }

  const onPointerCancel = () => {
    if (!drag.current) return
    drag.current = null
    onPreview(null)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape' && drag.current) {
      e.stopPropagation()
      onPointerCancel()
      return
    }
    const decrease = vertical ? 'ArrowLeft' : 'ArrowUp'
    const increase = vertical ? 'ArrowRight' : 'ArrowDown'
    if (e.key !== decrease && e.key !== increase) return
    e.preventDefault()
    e.stopPropagation()
    // Arrow keys move the segment on screen; translate that into a step
    // toward the source or the target.
    const screenDelta = e.key === increase ? 1 : -1
    const towardTarget = Math.sign(segment.end - segment.start) === screenDelta
    const current = storedStepPosition(edgeId) ?? DEFAULT_STEP_POSITION
    const next = clampStepPosition(Math.round((current + (towardTarget ? KEY_STEP : -KEY_STEP)) * 100) / 100)
    commit(next)
  }

  return (
    <EdgeLabelRenderer>
      <div
        className="nodrag nopan"
        role="slider"
        tabIndex={0}
        aria-label="Move route segment"
        aria-orientation={vertical ? 'horizontal' : 'vertical'}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(((segment.at - segment.start) / (segment.end - segment.start)) * 100)}
        title={hasRoute ? 'Drag to move this segment · double-click to reset' : 'Drag to move this segment'}
        data-testid="route-segment-handle"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onLostPointerCapture={onPointerCancel}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => {
          e.stopPropagation()
          commit(undefined)
        }}
        onKeyDown={onKeyDown}
        style={{
          position: 'absolute',
          transform: `translate(-50%, -50%) translate(${x}px, ${y}px)`,
          // Generous transparent hit area around a slim visible grip.
          width: vertical ? 18 : 28,
          height: vertical ? 28 : 18,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: vertical ? 'ew-resize' : 'ns-resize',
          pointerEvents: 'all',
          touchAction: 'none',
          zIndex: 10,
        }}
      >
        <div
          style={{
            width: vertical ? 6 : 18,
            height: vertical ? 18 : 6,
            borderRadius: 999,
            background: 'var(--canvas-selection, var(--color-accent))',
            boxShadow: '0 0 0 2px var(--canvas-bg, var(--color-bg-primary)), 0 1px 3px rgba(0,0,0,0.35)',
          }}
        />
      </div>
    </EdgeLabelRenderer>
  )
}
