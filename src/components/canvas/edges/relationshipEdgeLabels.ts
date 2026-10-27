import { Position } from '@xyflow/react'
import type { Relationship } from '@/types/model'

export type EdgeLabelDensity = 'full' | 'compact'

export function getEdgeLabelDensity({
  lineStyle,
  sourceX,
  sourceY,
  targetX,
  targetY,
  description,
  technologies,
  selected,
  hovered,
}: {
  lineStyle?: Relationship['lineStyle']
  sourceX: number
  sourceY: number
  targetX: number
  targetY: number
  description?: string
  technologies: string[]
  selected: boolean
  hovered: boolean
}): EdgeLabelDensity {
  if (selected || hovered) return 'full'

  const edgeLength = Math.hypot(targetX - sourceX, targetY - sourceY)
  const descriptionLength = description?.trim().length ?? 0
  const technologyLength = technologies.join(', ').length
  const totalLabelLength = descriptionLength + technologyLength

  if (lineStyle === 'Orthogonal' && totalLabelLength >= 48) return 'compact'
  if (totalLabelLength >= 72) return 'compact'
  if (edgeLength < 180 && totalLabelLength >= 30) return 'compact'

  return 'full'
}

export function truncateEdgeLabel(text: string, maxChars: number): string {
  const trimmed = text.trim()
  if (trimmed.length <= maxChars) return trimmed
  return `${trimmed.slice(0, Math.max(0, maxChars - 1)).trimEnd()}…`
}

const STEP_BADGE_OFFSET = 24

/** Where a dynamic-view step badge sits: just past the start of the edge, so
 *  the description label at the midpoint can't cover it. Curved and orthogonal
 *  edges leave the source perpendicular to its side; straight ones head for the
 *  target. Short edges pull the badge in so it stays on the line. */
export function getStepBadgePosition({
  lineStyle,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
}: {
  lineStyle?: Relationship['lineStyle']
  sourceX: number
  sourceY: number
  targetX: number
  targetY: number
  sourcePosition: Position
}): [number, number] {
  const length = Math.hypot(targetX - sourceX, targetY - sourceY)
  const offset = Math.min(STEP_BADGE_OFFSET, length * 0.35)
  if (lineStyle === 'Straight') {
    if (length === 0) return [sourceX, sourceY]
    return [sourceX + ((targetX - sourceX) / length) * offset, sourceY + ((targetY - sourceY) / length) * offset]
  }
  switch (sourcePosition) {
    case Position.Left:   return [sourceX - offset, sourceY]
    case Position.Right:  return [sourceX + offset, sourceY]
    case Position.Top:    return [sourceX, sourceY - offset]
    case Position.Bottom: return [sourceX, sourceY + offset]
    default:              return [sourceX, sourceY]
  }
}
