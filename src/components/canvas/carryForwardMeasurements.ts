import type { Node } from '@xyflow/react'

export function carryForwardMeasurements(nodes: Node[], measuredNodes: Node[]): Node[] {
  // Both modes of a view reuse element ids; a measurement is only valid for the same node type.
  const measuredById = new Map<string, { type?: string; measured: { width?: number; height?: number } }>()
  for (const node of measuredNodes) {
    if (node.measured?.width && node.measured?.height) measuredById.set(node.id, { type: node.type, measured: node.measured })
  }
  if (measuredById.size === 0) return nodes
  return nodes.map((node) => {
    const previous = measuredById.get(node.id)
    return previous && previous.type === node.type ? { ...node, measured: previous.measured } : node
  })
}
