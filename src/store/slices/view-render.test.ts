import { describe, it, expect, beforeEach } from 'vitest'
import { useWorkspaceStore } from '../workspace'
import { parseDSL } from '@/lib/dsl'

const DSL = `workspace {
  model {
    user = person "User"
    sys = softwareSystem "Sys" {
      web = container "Web"
      api = container "Api"
    }
    user -> web "Uses"
    web -> api "Calls"
  }
  views {
    container sys "Containers" { include * }
    dynamic sys "Flow" {
      user -> web "Opens app"
      web -> api "Calls"
    }
  }
}`

const store = () => useWorkspaceStore.getState()
const flow = () => store().workspace!.views.dynamicViews[0]
const containers = () => store().workspace!.views.containerViews[0]

describe('view-slice render mode', () => {
  beforeEach(() => {
    const { workspace, errors } = parseDSL(DSL)
    expect(errors).toHaveLength(0)
    store().setReadOnly(false)
    store().loadWorkspace(workspace)
  })

  describe('setViewRenderAs', () => {
    it('sets sequence with one undo snapshot, and undo reverts it', () => {
      const before = store().undoStack.length
      store().setViewRenderAs('Flow', 'sequence')
      expect(flow().renderAs).toBe('sequence')
      expect(store().undoStack).toHaveLength(before + 1)
      store().undo()
      expect(flow().renderAs).toBeUndefined()
    })

    it("writes undefined for 'diagram'", () => {
      store().setViewRenderAs('Flow', 'sequence')
      store().setViewRenderAs('Flow', 'diagram')
      expect(flow().renderAs).toBeUndefined()
      expect('renderAs' in flow() && flow().renderAs !== undefined).toBe(false)
    })

    it('is a no-op for an unchanged value', () => {
      const before = store().undoStack.length
      store().setViewRenderAs('Flow', 'diagram')
      expect(store().undoStack).toHaveLength(before)
      store().setViewRenderAs('Flow', 'sequence')
      store().setViewRenderAs('Flow', 'sequence')
      expect(store().undoStack).toHaveLength(before + 1)
    })

    it('is a no-op for unknown and non-dynamic views', () => {
      const before = store().undoStack.length
      store().setViewRenderAs('Nope', 'sequence')
      store().setViewRenderAs('Containers', 'sequence')
      expect(containers().renderAs).toBeUndefined()
      expect(store().undoStack).toHaveLength(before)
    })

    it('still applies in read-only mode, without an undo snapshot', () => {
      store().setReadOnly(true)
      const before = store().undoStack.length
      store().setViewRenderAs('Flow', 'sequence')
      expect(flow().renderAs).toBe('sequence')
      expect(store().undoStack).toHaveLength(before)
    })
  })

  describe('setSequenceOrder', () => {
    it('stores the order with one undo snapshot, and undo reverts it', () => {
      const before = store().undoStack.length
      store().setSequenceOrder('Flow', ['b', 'a'])
      expect(flow().sequenceOrder).toEqual(['b', 'a'])
      expect(store().undoStack).toHaveLength(before + 1)
      store().undo()
      expect(flow().sequenceOrder).toBeUndefined()
    })

    it('is a no-op for an array equal by value', () => {
      store().setSequenceOrder('Flow', ['a', 'b'])
      const before = store().undoStack.length
      store().setSequenceOrder('Flow', ['a', 'b'])
      expect(store().undoStack).toHaveLength(before)
      store().setSequenceOrder('Flow', ['b', 'a'])
      expect(store().undoStack).toHaveLength(before + 1)
    })

    it('is a no-op for unknown and non-dynamic views', () => {
      const before = store().undoStack.length
      store().setSequenceOrder('Nope', ['a'])
      store().setSequenceOrder('Containers', ['a'])
      expect(containers().sequenceOrder).toBeUndefined()
      expect(store().undoStack).toHaveLength(before)
    })

    it('returns early in read-only mode', () => {
      store().setReadOnly(true)
      store().setSequenceOrder('Flow', ['a'])
      expect(flow().sequenceOrder).toBeUndefined()
      expect(store().undoStack).toHaveLength(0)
    })

    it('returns early when the view is locked', () => {
      store().setViewLocked('Flow', true)
      const before = store().undoStack.length
      store().setSequenceOrder('Flow', ['a'])
      expect(flow().sequenceOrder).toBeUndefined()
      expect(store().undoStack).toHaveLength(before)
    })
  })

  describe('layout actions on a sequence view', () => {
    it('ignores Auto-arrange and direction changes, leaving diagram positions alone', () => {
      store().setViewRenderAs('Flow', 'sequence')
      const positions = JSON.stringify(flow().elements)
      const autoLayout = JSON.stringify(flow().autoLayout)
      const undoBefore = store().undoStack.length
      const versionBefore = store().layoutVersion
      store().resetAndRelayout('Flow', 'LR')
      store().setLayoutDirection('Flow', 'BT')
      expect(JSON.stringify(flow().elements)).toBe(positions)
      expect(JSON.stringify(flow().autoLayout)).toBe(autoLayout)
      expect(store().undoStack).toHaveLength(undoBefore)
      expect(store().layoutVersion).toBe(versionBefore)
    })

    it('still relays out the view in diagram mode', () => {
      const versionBefore = store().layoutVersion
      store().resetAndRelayout('Flow')
      expect(store().layoutVersion).toBe(versionBefore + 1)
    })
  })

  describe('node position actions on a sequence view', () => {
    const pos = () => flow().elements.map(e => ({ id: e.id, x: e.x, y: e.y, pinned: e.pinned }))

    it('updateNodePosition and updateNodePositions are no-ops in sequence mode', () => {
      store().setActiveView('Flow')
      store().setViewRenderAs('Flow', 'sequence')
      const id = flow().elements[0].id
      const before = JSON.stringify(pos())
      store().updateNodePosition(id, 123, 456)
      store().updateNodePositions([{ id, x: 123, y: 456 }])
      expect(JSON.stringify(pos())).toBe(before)
    })

    it('still move nodes in diagram mode', () => {
      store().setActiveView('Flow')
      const id = flow().elements[0].id
      store().updateNodePosition(id, 123, 456)
      expect(flow().elements.find(e => e.id === id)).toMatchObject({ x: 123, y: 456 })
      store().updateNodePositions([{ id, x: 7, y: 8 }])
      expect(flow().elements.find(e => e.id === id)).toMatchObject({ x: 7, y: 8 })
    })
  })
})
