import { Position } from '@xyflow/react'
import { clampStepPosition, DEFAULT_STEP_POSITION } from '@/lib/edgeRoutes'

/** Matches getSmoothStepPath's default `offset`: how far the path runs
 *  straight out of a handle before its first bend. */
export const ORTHOGONAL_HANDLE_GAP = 20

/** Below this span there is no room for the middle segment to move. */
const MIN_EDITABLE_SPAN = 16

const DIRECTION: Record<Position, { x: number; y: number }> = {
  [Position.Left]: { x: -1, y: 0 },
  [Position.Right]: { x: 1, y: 0 },
  [Position.Top]: { x: 0, y: -1 },
  [Position.Bottom]: { x: 0, y: 1 },
}

export interface OrthogonalMiddleSegment {
  /** The axis the segment moves along: 'x' for a vertical segment between
   *  left/right handles, 'y' for a horizontal one between top/bottom handles. */
  axis: 'x' | 'y'
  /** Coordinate on `axis` at stepPosition 0 (just past the source handle). */
  start: number
  /** Coordinate on `axis` at stepPosition 1 (just before the target handle). */
  end: number
  /** The segment's current coordinate on `axis`. */
  at: number
  /** Endpoints of the segment on the perpendicular axis. */
  from: number
  to: number
}

interface SegmentInput {
  sourceX: number
  sourceY: number
  sourcePosition: Position
  targetX: number
  targetY: number
  targetPosition: Position
  stepPosition?: number
}

/** The draggable middle segment of an orthogonal edge, or null when the edge
 *  has none. Only an edge whose handles face each other on one axis (right →
 *  left, bottom → top, …) has a middle segment that getSmoothStepPath places
 *  with `stepPosition`; mixed handles draw an L-shape with a single bend, and
 *  handles facing away from each other wrap around with a fixed route. */
export function getOrthogonalMiddleSegment(input: SegmentInput): OrthogonalMiddleSegment | null {
  const { sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition } = input
  const sourceDir = DIRECTION[sourcePosition]
  const targetDir = DIRECTION[targetPosition]
  if (!sourceDir || !targetDir) return null
  const axis: 'x' | 'y' = sourceDir.x !== 0 ? 'x' : 'y'
  const cross: 'x' | 'y' = axis === 'x' ? 'y' : 'x'
  // Opposite handles on the same axis.
  if (sourceDir[axis] * targetDir[axis] !== -1) return null

  const source = { x: sourceX, y: sourceY }
  const target = { x: targetX, y: targetY }
  const start = source[axis] + sourceDir[axis] * ORTHOGONAL_HANDLE_GAP
  const end = target[axis] + targetDir[axis] * ORTHOGONAL_HANDLE_GAP
  // getSmoothStepPath only uses stepPosition when the source handle points
  // toward the target; otherwise the route wraps around the nodes.
  const travel = start < end ? 1 : -1
  if (sourceDir[axis] !== travel) return null
  if (Math.abs(end - start) < MIN_EDITABLE_SPAN) return null

  const t = clampStepPosition(input.stepPosition ?? DEFAULT_STEP_POSITION)
  return {
    axis,
    start,
    end,
    at: start + (end - start) * t,
    from: source[cross],
    to: target[cross],
  }
}

/** The stepPosition that puts the middle segment under `pointer` (a flow
 *  coordinate on the segment's axis). Snaps to the default within
 *  `snapDistance`, so dragging back to the middle clears the route. */
export function stepPositionAt(
  segment: Pick<OrthogonalMiddleSegment, 'start' | 'end'>,
  pointer: number,
  snapDistance = 0,
): number {
  const span = segment.end - segment.start
  if (span === 0) return DEFAULT_STEP_POSITION
  const middle = segment.start + span * DEFAULT_STEP_POSITION
  if (Math.abs(pointer - middle) <= snapDistance) return DEFAULT_STEP_POSITION
  return clampStepPosition((pointer - segment.start) / span)
}
