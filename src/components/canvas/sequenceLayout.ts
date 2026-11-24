import type { Edge, Node } from '@xyflow/react'
import { isHighlighted, isHighlightedRel, highlightActive, type HighlightFilters } from '@/lib/highlight'
import { stripThemeManagedStyleFields } from '@/lib/themes'
import { buildElementMap, buildRelationshipMap } from '@/store/workspace'
import { stepEdgeId } from '@/lib/dynamicSteps'
import type { ElementStyle, ModelElement, Relationship, RelationshipStyle, View, Workspace } from '@/types/model'
import { buildStyleIndex, getElementStyle, getRelationshipStyle } from './canvasBuilders'

export const SEQUENCE_LAYOUT = {
  participantWidth: 200,
  columnGap: 80,
  headerHeight: 72,
  /** Header bottom to the first message. */
  firstRowOffset: 48,
  rowHeight: 56,
  /** Added to a self-message's row. */
  selfLoopExtra: 24,
  /** Last message to the end of the lifeline. */
  tailHeight: 40,
}

/** Class on the participant header; the node's `dragHandle` targets it. */
export const SEQUENCE_DRAG_HANDLE_CLASS = 'seq-participant-header'

export interface SequenceParticipantData {
  element: ModelElement
  style: ElementStyle
  highlighted: boolean
  headerHeight: number
  lifelineHeight: number
  locked: boolean
}

export interface SequenceMessageData {
  relationship: Relationship
  relationshipStyle?: RelationshipStyle
  order?: string
  stepDescription?: string
  response: boolean
  /** Absolute flow-space y of this message's row. */
  rowY: number
  selfLoop: boolean
  highlighted: boolean
}

interface DrawableStep {
  edgeId: string
  rel: Relationship
  sourceId: string
  targetId: string
  order?: string
  stepDescription?: string
  response: boolean
}

/** Steps drawn as messages: same rule as buildEdges, plus both endpoints must
 *  resolve to a participant. */
function drawableSteps(workspace: Workspace, view: View, elementIds: Set<string>): DrawableStep[] {
  const relationshipMap = buildRelationshipMap(workspace)
  const steps: DrawableStep[] = []
  view.relationships.forEach((viewRel, index) => {
    const rel = relationshipMap.get(viewRel.id)
    if (!rel) return
    const sourceId = viewRel.sourceId ?? rel.sourceId
    const targetId = viewRel.destinationId ?? rel.destinationId
    if (!elementIds.has(sourceId) || !elementIds.has(targetId)) return
    steps.push({
      edgeId: viewRel.order !== undefined ? stepEdgeId(rel.id, index) : rel.id,
      rel,
      sourceId,
      targetId,
      order: viewRel.order,
      stepDescription: viewRel.description,
      response: viewRel.response === true,
    })
  })
  return steps
}

function resolvedViewElementIds(elementMap: Map<string, ModelElement>, view: View): string[] {
  return view.elements.map((e) => e.id).filter((id) => elementMap.has(id))
}

function orderParticipants(view: View, steps: DrawableStep[], viewIds: string[]): string[] {
  const order: string[] = []
  const seen = new Set<string>()
  const add = (id: string) => {
    if (!seen.has(id)) {
      seen.add(id)
      order.push(id)
    }
  }
  for (const step of steps) {
    add(step.sourceId)
    add(step.targetId)
  }
  for (const id of viewIds) add(id)

  const listed: string[] = []
  const listedSet = new Set<string>()
  for (const id of view.sequenceOrder ?? []) {
    if (seen.has(id) && !listedSet.has(id)) {
      listedSet.add(id)
      listed.push(id)
    }
  }
  return [...listed, ...order.filter((id) => !listedSet.has(id))]
}

/** Lifeline order, left to right. */
export function sequenceParticipants(workspace: Workspace, view: View): string[] {
  const viewIds = resolvedViewElementIds(buildElementMap(workspace), view)
  return orderParticipants(view, drawableSteps(workspace, view, new Set(viewIds)), viewIds)
}

export function buildSequenceDiagram(
  workspace: Workspace,
  view: View,
  filters: HighlightFilters,
  themeStyles: ElementStyle[],
): { nodes: Node[]; edges: Edge[] } {
  const L = SEQUENCE_LAYOUT
  const elementMap = buildElementMap(workspace)
  const viewIds = resolvedViewElementIds(elementMap, view)
  const steps = drawableSteps(workspace, view, new Set(viewIds))
  const participantIds = orderParticipants(view, steps, viewIds)

  const workspaceStyles = workspace.views.configuration.styles.elements
    .map(stripThemeManagedStyleFields)
    .filter((style): style is ElementStyle => style !== null)
  const styleIndex = buildStyleIndex([...themeStyles, ...workspaceStyles])
  const relationshipStyles = workspace.views.configuration.styles.relationships

  // Rows run top to bottom; a self-message's row is taller.
  let cursor = L.headerHeight + L.firstRowOffset
  const rows = steps.map((step) => {
    const selfLoop = step.sourceId === step.targetId
    const rowY = cursor
    cursor += L.rowHeight + (selfLoop ? L.selfLoopExtra : 0)
    return { rowY, selfLoop }
  })
  // Lifeline ends a tail below the last row's content (the cursor minus its row).
  const lifelineEnd = steps.length > 0
    ? cursor - L.rowHeight + L.tailHeight
    : L.headerHeight + L.tailHeight
  const lifelineHeight = lifelineEnd - L.headerHeight

  const active = highlightActive(filters)
  const highlightedIds = new Set<string>()
  const nodes: Node[] = participantIds.map((id, i) => {
    const element = elementMap.get(id)!
    const highlighted = active && isHighlighted(element, filters)
    if (highlighted) highlightedIds.add(id)
    const data: SequenceParticipantData = {
      element,
      style: getElementStyle(element, styleIndex) ?? ({} as ElementStyle),
      highlighted,
      headerHeight: L.headerHeight,
      lifelineHeight,
      locked: view.locked === true,
    }
    return {
      id,
      type: 'sequenceParticipant',
      position: { x: i * (L.participantWidth + L.columnGap), y: 0 },
      width: L.participantWidth,
      height: lifelineEnd,
      data: data as unknown as Record<string, unknown>,
      dragHandle: `.${SEQUENCE_DRAG_HANDLE_CLASS}`,
      draggable: view.locked === true ? false : undefined,
      // The wrapper spans the whole column; only the header (pointerEvents 'all')
      // may capture pointers so messages crossing a lifeline stay clickable.
      style: { pointerEvents: 'none' as const },
      className: active ? (highlighted ? 'c4-node-highlighted' : 'c4-node-faded') : undefined,
    }
  })

  // Same edge highlight rules as buildEdges.
  const techActive = filters.techs.length > 0
  const edges: Edge[] = steps.map((step, i) => {
    const techHighlighted = techActive && isHighlightedRel(step.rel, filters)
    const endpointsHighlighted = highlightedIds.has(step.sourceId) && highlightedIds.has(step.targetId)
    const highlighted = techHighlighted || (active && endpointsHighlighted)
    const faded = active && !highlighted
    const data: SequenceMessageData = {
      relationship: step.rel,
      relationshipStyle: getRelationshipStyle(step.rel.tags, relationshipStyles),
      order: step.order,
      stepDescription: step.stepDescription,
      response: step.response,
      rowY: rows[i].rowY,
      selfLoop: rows[i].selfLoop,
      highlighted,
    }
    return {
      id: step.edgeId,
      source: step.sourceId,
      target: step.targetId,
      sourceHandle: 'seq-source',
      targetHandle: 'seq-target',
      type: 'sequenceMessage',
      data: data as unknown as Record<string, unknown>,
      className: highlighted ? 'c4-edge-highlighted' : faded ? 'c4-edge-faded' : undefined,
    }
  })

  return { nodes, edges }
}
