import type { ModelElement, View, Workspace } from '@/types/model'

/** Elements a dynamic view's steps may connect, mirroring what the real
 *  Structurizr parser accepts (verified against CLI v2025.11.09):
 *  unscoped — people and software systems only; system-scoped — plus
 *  containers; container-scoped — plus the scoped container's components. */
export function eligibleStepElements(ws: Workspace, view: View): ModelElement[] {
  const out: ModelElement[] = [...ws.model.people, ...ws.model.softwareSystems]
  if (view.softwareSystemId || view.containerId) {
    for (const system of ws.model.softwareSystems) out.push(...system.containers)
  }
  if (view.containerId) {
    const scoped = ws.model.softwareSystems
      .flatMap(s => s.containers)
      .find(c => c.id === view.containerId)
    out.push(...(scoped?.components ?? []))
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

/** True for a dynamic view the user chose to draw as a sequence diagram. */
export function isSequenceView(view: View | undefined): boolean {
  return view?.type === 'dynamic' && view.renderAs === 'sequence'
}

/** Canvas edge id for a dynamic step. Steps are keyed by INDEX, not order:
 *  parallel branches can legally repeat both the relationship and the order
 *  number, and several steps may share one model relationship. */
export function stepEdgeId(relationshipId: string, stepIndex: number): string {
  return `${relationshipId}#${stepIndex}`
}

/** The dynamic step a canvas edge id points at, or undefined when the edge is
 *  not a step of `relationshipId` in `view` (a plain relationship edge, a
 *  stale id, or a step that has since moved). */
export function stepForEdge(
  view: View | undefined,
  relationshipId: string | null,
  edgeId: string | null,
): { index: number; step: View['relationships'][number] } | undefined {
  if (!view || view.type !== 'dynamic' || !relationshipId || !edgeId) return undefined
  const prefix = `${relationshipId}#`
  if (!edgeId.startsWith(prefix)) return undefined
  const index = Number(edgeId.slice(prefix.length))
  if (!Number.isInteger(index)) return undefined
  const step = view.relationships[index]
  return step && step.id === relationshipId ? { index, step } : undefined
}
