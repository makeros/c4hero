import { describe, it, expect } from 'vitest'
import { parseDSL } from '@/lib/dsl'
import type { View, Workspace } from '@/types/model'
import { SEQUENCE_LAYOUT, buildSequenceDiagram, sequenceParticipants } from './sequenceLayout'

const NO_FILTERS = { tags: [], statuses: [], techs: [], teams: [] }

const DSL = `
workspace {
    model {
        customer = person "Customer"
        web = softwareSystem "Web" { tags "Hot" }
        api = softwareSystem "Api"
        audit = softwareSystem "Audit"
        customer -> web "uses"
        web -> api "calls" "JSON"
        api -> api "retries"
    }
    views {
        dynamic * "Flow" {
            customer -> web "opens"
            web -> api "requests"
            api -> api "retries"
            api -> web "responds"
            web -> api "requests again"
        }
    }
}
`

function load(): { ws: Workspace; view: View; id: (name: string) => string } {
  const { workspace: ws, errors } = parseDSL(DSL)
  expect(errors).toHaveLength(0)
  const view = ws.views.dynamicViews[0]
  const all = [...ws.model.people, ...ws.model.softwareSystems]
  return { ws, view, id: (name) => all.find((e) => e.name === name)!.id }
}

describe('sequenceParticipants', () => {
  it('orders participants by first appearance in the steps', () => {
    const { ws, view, id } = load()
    expect(sequenceParticipants(ws, view)).toEqual([id('Customer'), id('Web'), id('Api')])
  })

  it('appends view elements that appear in no step', () => {
    const { ws, view, id } = load()
    view.elements.push({ id: id('Audit') })
    expect(sequenceParticipants(ws, view)).toEqual([id('Customer'), id('Web'), id('Api'), id('Audit')])
  })

  it('applies sequenceOrder, ignoring unknown ids and appending unlisted participants', () => {
    const { ws, view, id } = load()
    view.sequenceOrder = ['gone', id('Api'), id('Customer')]
    expect(sequenceParticipants(ws, view)).toEqual([id('Api'), id('Customer'), id('Web')])
  })
})

describe('buildSequenceDiagram', () => {
  it('emits one participant node per lifeline with column positions', () => {
    const { ws, view, id } = load()
    const { nodes } = buildSequenceDiagram(ws, view, NO_FILTERS, [])
    expect(nodes.map((n) => n.id)).toEqual([id('Customer'), id('Web'), id('Api')])
    nodes.forEach((n, i) => {
      expect(n.type).toBe('sequenceParticipant')
      expect(n.position).toEqual({ x: i * (SEQUENCE_LAYOUT.participantWidth + SEQUENCE_LAYOUT.columnGap), y: 0 })
      expect(n.width).toBe(SEQUENCE_LAYOUT.participantWidth)
      // The column wrapper must not capture pointers meant for messages.
      expect(n.style?.pointerEvents).toBe('none')
      expect(n.height).toBeGreaterThan(SEQUENCE_LAYOUT.headerHeight)
    })
  })

  it('emits one edge per step with strictly increasing rowY', () => {
    const { ws, view } = load()
    const { edges } = buildSequenceDiagram(ws, view, NO_FILTERS, [])
    expect(edges).toHaveLength(5)
    const rows = edges.map((e) => (e.data as { rowY: number }).rowY)
    expect(rows[0]).toBe(SEQUENCE_LAYOUT.headerHeight + SEQUENCE_LAYOUT.firstRowOffset)
    for (let i = 1; i < rows.length; i++) expect(rows[i]).toBeGreaterThan(rows[i - 1])
    // The self-message row is taller than a plain one.
    expect(rows[3] - rows[2]).toBe(SEQUENCE_LAYOUT.rowHeight + SEQUENCE_LAYOUT.selfLoopExtra)
    expect(rows[2] - rows[1]).toBe(SEQUENCE_LAYOUT.rowHeight)
    for (const e of edges) {
      expect(e.type).toBe('sequenceMessage')
      expect(e.sourceHandle).toBe('seq-source')
      expect(e.targetHandle).toBe('seq-target')
    }
  })

  it('gives a repeated relationship distinct relId#index ids', () => {
    const { ws, view } = load()
    const { edges } = buildSequenceDiagram(ws, view, NO_FILTERS, [])
    expect(new Set(edges.map((e) => e.id)).size).toBe(5)
    view.relationships.forEach((step, index) => {
      expect(edges[index].id).toBe(`${step.id}#${index}`)
    })
    expect(view.relationships[1].id).toBe(view.relationships[4].id)
  })

  it('skips a step whose endpoint is outside the view and gives it no row', () => {
    const { ws, view, id } = load()
    view.elements = view.elements.filter((e) => e.id !== id('Customer'))
    const { edges, nodes } = buildSequenceDiagram(ws, view, NO_FILTERS, [])
    expect(edges).toHaveLength(4)
    expect(nodes.map((n) => n.id)).not.toContain(id('Customer'))
    expect((edges[0].data as { rowY: number }).rowY).toBe(
      SEQUENCE_LAYOUT.headerHeight + SEQUENCE_LAYOUT.firstRowOffset,
    )
  })

  it('sets the response and selfLoop flags', () => {
    const { ws, view } = load()
    const { edges } = buildSequenceDiagram(ws, view, NO_FILTERS, [])
    const flags = edges.map((e) => {
      const d = e.data as { response: boolean; selfLoop: boolean }
      return [d.response, d.selfLoop]
    })
    expect(flags).toEqual([
      [false, false],
      [false, false],
      [false, true],
      [true, false],
      [false, false],
    ])
  })

  it('applies highlighter classes to nodes and edges', () => {
    const { ws, view, id } = load()
    const filters = { ...NO_FILTERS, tags: ['Hot'] }
    const { nodes, edges } = buildSequenceDiagram(ws, view, filters, [])
    const byId = new Map(nodes.map((n) => [n.id, n]))
    expect(byId.get(id('Web'))!.className).toBe('c4-node-highlighted')
    expect(byId.get(id('Api'))!.className).toBe('c4-node-faded')
    // No edge joins two highlighted nodes here, so all fade.
    expect(edges.every((e) => e.className === 'c4-edge-faded')).toBe(true)

    const plain = buildSequenceDiagram(ws, view, NO_FILTERS, [])
    expect(plain.nodes.every((n) => n.className === undefined)).toBe(true)
    expect(plain.edges.every((e) => e.className === undefined)).toBe(true)
  })

  it('is not draggable when the view is locked', () => {
    const { ws, view } = load()
    expect(buildSequenceDiagram(ws, view, NO_FILTERS, []).nodes.every((n) => n.draggable === undefined)).toBe(true)
    view.locked = true
    expect(buildSequenceDiagram(ws, view, NO_FILTERS, []).nodes.every((n) => n.draggable === false)).toBe(true)
  })
})
