import { describe, it, expect, beforeEach } from 'vitest'
import { useWorkspaceStore } from './workspace'
import { parseDSL } from '@/lib/dsl'
import { applySidecar, extractSidecar, parseSidecar, serializeSidecar } from '@/lib/sidecar'
import type { View } from '@/types/model'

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
      user -> web "Refreshes"
    }
  }
}`

const store = () => useWorkspaceStore.getState()
const containerView = (): View => store().workspace!.views.containerViews[0]
const dynamicView = (): View => store().workspace!.views.dynamicViews[0]
const relId = (description: string) => store().workspace!.model.relationships.find(r => r.description === description)!.id

describe('setEdgeRoute', () => {
  beforeEach(() => {
    const { workspace, errors } = parseDSL(DSL)
    expect(errors).toHaveLength(0)
    store().loadWorkspace(workspace)
    store().setReadOnly(false)
  })

  it('stores a route as one undo step and undoes it', () => {
    const key = containerView().key
    const id = relId('Uses')
    const undoBefore = store().undoStack.length
    store().setEdgeRoute(key, id, 0.2)
    expect(containerView().edgeRoutes).toEqual({ [id]: { stepPosition: 0.2 } })
    expect(store().undoStack.length).toBe(undoBefore + 1)
    store().undo()
    expect(containerView().edgeRoutes).toBeUndefined()
  })

  it('clamps the position and treats the default middle as no route', () => {
    const key = containerView().key
    const id = relId('Uses')
    store().setEdgeRoute(key, id, 3)
    expect(containerView().edgeRoutes?.[id]).toEqual({ stepPosition: 1 })
    store().setEdgeRoute(key, id, 0.5)
    expect(containerView().edgeRoutes).toBeUndefined()
  })

  it('resets a route with undefined and skips no-op writes', () => {
    const key = containerView().key
    const id = relId('Uses')
    store().setEdgeRoute(key, id, 0.3)
    const undoAfterSet = store().undoStack.length
    store().setEdgeRoute(key, id, 0.3)
    expect(store().undoStack.length).toBe(undoAfterSet)
    store().setEdgeRoute(key, id, undefined)
    expect(containerView().edgeRoutes).toBeUndefined()
  })

  it('is a no-op in a locked view and when read-only', () => {
    const key = containerView().key
    const id = relId('Uses')
    store().setViewLocked(key, true)
    store().setEdgeRoute(key, id, 0.3)
    expect(containerView().edgeRoutes).toBeUndefined()
    store().setViewLocked(key, false)
    store().setReadOnly(true)
    store().setEdgeRoute(key, id, 0.3)
    expect(containerView().edgeRoutes).toBeUndefined()
  })

  it('refuses unsafe edge ids', () => {
    store().setEdgeRoute(containerView().key, '__proto__', 0.3)
    expect(containerView().edgeRoutes).toBeUndefined()
  })

  it('is cleared by Auto-arrange', () => {
    const key = containerView().key
    store().setEdgeRoute(key, relId('Uses'), 0.3)
    store().resetAndRelayout(key)
    expect(containerView().edgeRoutes).toBeUndefined()
  })

  it('follows a dynamic step when steps move or are deleted', () => {
    const key = dynamicView().key
    const steps = dynamicView().relationships
    const lastStepEdge = `${steps[2].id}#2`
    store().setEdgeRoute(key, lastStepEdge, 0.2)

    store().moveDynamicStep(key, 2, 'up')
    expect(dynamicView().edgeRoutes).toEqual({ [`${steps[2].id}#1`]: { stepPosition: 0.2 } })

    store().deleteDynamicStep(key, 0)
    expect(dynamicView().edgeRoutes).toEqual({ [`${steps[2].id}#0`]: { stepPosition: 0.2 } })

    store().deleteDynamicStep(key, 0)
    expect(dynamicView().edgeRoutes).toBeUndefined()
  })

  it('round-trips through the sidecar', () => {
    const key = containerView().key
    const id = relId('Uses')
    store().setEdgeRoute(key, id, 0.15)
    const json = serializeSidecar(extractSidecar(store().workspace!)!)

    const { workspace: fresh } = parseDSL(DSL)
    applySidecar(fresh, parseSidecar(json)!)
    expect(fresh.views.containerViews[0].edgeRoutes).toEqual({ [id]: { stepPosition: 0.15 } })
  })
})
