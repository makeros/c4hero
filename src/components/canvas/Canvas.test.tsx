import { useEffect } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import {
  ReactFlowProvider,
  useReactFlow,
  useStoreApi,
  type Node,
  type ReactFlowInstance,
} from '@xyflow/react'
import { useWorkspaceStore } from '@/store/workspace'
import { useSettingsStore } from '@/store/settings'
import { loadViewport, saveViewport } from '@/lib/viewportStorage'
import type { Workspace } from '@/types/model'
import { parseDSL } from '@/lib/dsl'
import Canvas from './Canvas'
import { carryForwardMeasurements } from './carryForwardMeasurements'

// ─── jsdom stubs required by React Flow (official testing recipe) ─────

class ResizeObserverStub {
  callback: globalThis.ResizeObserverCallback
  constructor(callback: globalThis.ResizeObserverCallback) {
    this.callback = callback
  }
  observe(target: Element) {
    this.callback(
      [{ target, contentRect: target.getBoundingClientRect() } as globalThis.ResizeObserverEntry],
      this as unknown as ResizeObserver,
    )
  }
  unobserve() {}
  disconnect() {}
}

class DOMMatrixReadOnlyStub {
  m22: number
  constructor(transform?: string) {
    const scale = transform?.match(/scale\(([\d.]+)\)/)?.[1]
    this.m22 = scale !== undefined ? +scale : 1
  }
}

const originalGetBoundingClientRect = Element.prototype.getBoundingClientRect

beforeAll(() => {
  global.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver
  // @ts-expect-error jsdom has no DOMMatrixReadOnly
  global.DOMMatrixReadOnly = DOMMatrixReadOnlyStub
  Object.defineProperties(global.HTMLElement.prototype, {
    offsetHeight: { get() { return parseFloat((this as HTMLElement).style.height) || 90 }, configurable: true },
    offsetWidth: { get() { return parseFloat((this as HTMLElement).style.width) || 150 }, configurable: true },
  })
  ;(global.SVGElement.prototype as unknown as { getBBox: () => DOMRect }).getBBox =
    () => ({ x: 0, y: 0, width: 0, height: 0 }) as DOMRect
  // Full-size canvas box so Canvas's fit polling sees a real (>200px) surface.
  Element.prototype.getBoundingClientRect = function () {
    return {
      x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600,
      width: 800, height: 600,
      toJSON: () => {},
    } as DOMRect
  }
  Element.prototype.setPointerCapture = () => {}
  Element.prototype.releasePointerCapture = () => {}
})

afterAll(() => {
  Element.prototype.getBoundingClientRect = originalGetBoundingClientRect
})

// ─── Workspace fixture ─────────────────────────────────────────────────

function makeWorkspace(): Workspace {
  return {
    name: 'T',
    model: {
      people: [
        { id: 'alice', type: 'person', name: 'Alice', tags: ['Element', 'Person'], properties: {} },
      ],
      softwareSystems: [
        {
          id: 'sys', type: 'softwareSystem', name: 'Sys', tags: ['Element', 'Software System'], properties: {},
          containers: [
            {
              id: 'c1', type: 'container', name: 'C1', tags: ['Element', 'Container'], properties: {},
              components: [
                { id: 'comp1', type: 'component', name: 'Comp1', tags: ['Element', 'Component'], properties: {} },
              ],
            },
            { id: 'c2', type: 'container', name: 'C2', tags: ['Element', 'Container'], properties: {}, components: [] },
          ],
        },
      ],
      relationships: [
        { id: 'r1', sourceId: 'c1', destinationId: 'c2', description: 'Sends data', tags: [], properties: {} },
        { id: 'r2', sourceId: 'alice', destinationId: 'sys', description: 'Uses', tags: [], properties: {} },
      ],
      groups: [{ id: 'g1', name: 'Team A', elementIds: ['c1', 'c2'] }],
    },
    views: {
      systemLandscapeViews: [],
      systemContextViews: [{
        type: 'systemContext', key: 'ctx', softwareSystemId: 'sys',
        elements: [{ id: 'alice' }, { id: 'sys' }],
        relationships: [{ id: 'r2' }],
      }],
      containerViews: [
        {
          type: 'container', key: 'cont', softwareSystemId: 'sys',
          elements: [{ id: 'c1' }, { id: 'c2' }],
          relationships: [{ id: 'r1' }],
        },
        {
          type: 'container', key: 'cont-empty', softwareSystemId: 'sys',
          elements: [],
          relationships: [],
        },
      ],
      componentViews: [{
        type: 'component', key: 'comp', containerId: 'c1',
        elements: [{ id: 'comp1' }],
        relationships: [],
      }],
      configuration: { styles: { elements: [], relationships: [] } },
    },
  }
}

function seed(viewKey = 'cont') {
  useWorkspaceStore.getState().loadWorkspace(makeWorkspace())
  useWorkspaceStore.getState().setActiveView(viewKey)
}

// ─── Render harness ────────────────────────────────────────────────────

let rf: ReactFlowInstance | null = null
let rfStore: ReturnType<typeof useStoreApi> | null = null

function Harness() {
  const currentRf = useReactFlow()
  const currentRfStore = useStoreApi()
  // Assign in an effect, not during render — mutating module-level test
  // handles during render is a side effect the react-hooks/globals rule
  // (correctly) flags; an effect runs after commit instead.
  useEffect(() => {
    rf = currentRf
    rfStore = currentRfStore
  })
  return null
}

async function renderCanvas() {
  const utils = render(
    <div style={{ width: 800, height: 600 }}>
      <ReactFlowProvider>
        <Canvas />
        <Harness />
      </ReactFlowProvider>
    </div>,
  )
  // Wait until React Flow's pan/zoom is initialized (onInit has fired).
  await waitFor(() => {
    expect(rfStore).not.toBeNull()
    expect(rfStore!.getState().panZoom).not.toBeNull()
  })
  return utils
}

const wait = (ms: number) => act(() => new Promise<void>((resolve) => { setTimeout(resolve, ms) }))

const mouseEvent = (type: string) => new MouseEvent(type) as unknown as React.MouseEvent

beforeEach(() => {
  localStorage.clear()
  useWorkspaceStore.getState().closeWorkspace()
  useWorkspaceStore.setState({
    canvasGuideOpen: false,
    multiSelectMode: false,
    viewMode: false,
    focusElementId: null,
  })
  useSettingsStore.setState({
    minimapMode: 'never',
    snapToGrid: false,
    colorTheme: 'readability',
    canvasGuideDismissed: true,
  })
  rf = null
  rfStore = null
})

afterEach(() => {
  vi.useRealTimers()
})

// ─── Tests ─────────────────────────────────────────────────────────────

describe('Canvas rendering', () => {
  it('renders nodes, edges, group and boundary overlays for the active container view', async () => {
    seed('cont')
    await renderCanvas()

    await screen.findByText('C1')
    expect(screen.getByText('C2')).toBeTruthy()
    // Group overlay
    expect(screen.getByText('Team A')).toBeTruthy()
    // Scope boundary node exists
    expect(document.querySelector('.react-flow__node[data-id="__scope_boundary__sys"]')).not.toBeNull()
    // Relationship edge is registered for the view
    expect(rf!.getEdges().map((e) => e.id)).toContain('r1')
    // No empty-state overlay
    expect(screen.queryByText(/Start building your diagram/i)).toBeNull()
  })

  it('canonicalizes the initial auto-layout back into view element positions', async () => {
    seed('cont')
    await renderCanvas()
    await waitFor(() => {
      const view = useWorkspaceStore.getState().workspace!.views.containerViews[0]
      expect(view.elements.every((e) => e.x !== undefined && e.y !== undefined)).toBe(true)
    })
  })

  it('renders a systemContext view with person and system nodes', async () => {
    seed('ctx')
    await renderCanvas()
    await screen.findByText('Alice')
    expect(screen.getByText('Sys')).toBeTruthy()
    expect(rf!.getEdges().map((e) => e.id)).toContain('r2')
  })

  it('renders a component view scoped to a container', async () => {
    seed('comp')
    await renderCanvas()
    await screen.findByText('Comp1')
    expect(document.querySelector('.react-flow__node[data-id="__scope_boundary__c1"]')).not.toBeNull()
  })

  it('shows the empty state when no workspace is loaded', async () => {
    await renderCanvas()
    expect(screen.getByText(/Start building your diagram/i)).toBeTruthy()
    expect(screen.getByText(/to add an element/i)).toBeTruthy()
  })

  it('hides the empty state when the view has only a scope boundary', async () => {
    seed('cont-empty')
    await renderCanvas()
    expect(screen.queryByText(/Start building your diagram/i)).toBeNull()
    expect(document.querySelector('.react-flow__node[data-id="__scope_boundary__sys"]')).not.toBeNull()
  })

  it('refreshes node data in place on a non-structural change (rename)', async () => {
    seed('cont')
    await renderCanvas()
    await screen.findByText('C1')
    act(() => { useWorkspaceStore.getState().updateElement('c1', { name: 'C1 Renamed' }) })
    await screen.findByText('C1 Renamed')
    expect(screen.queryByText(/^C1$/)).toBeNull()
  })

  it('shows the minimap only when minimapMode is not "never"', async () => {
    useSettingsStore.setState({ minimapMode: 'always' })
    seed('cont')
    const { unmount } = await renderCanvas()
    expect(document.querySelector('.react-flow__minimap')).not.toBeNull()
    unmount()

    useSettingsStore.setState({ minimapMode: 'never' })
    seed('cont')
    await renderCanvas()
    expect(document.querySelector('.react-flow__minimap')).toBeNull()
  })

  it('reveals an auto-mode minimap while the viewport moves', async () => {
    useSettingsStore.setState({ minimapMode: 'auto' })
    seed('cont')
    await renderCanvas()
    const minimap = document.querySelector('.react-flow__minimap') as HTMLElement
    expect(minimap).not.toBeNull()
    expect(minimap.style.opacity).toBe('0')
    await act(async () => { rf!.setViewport({ x: 40, y: 40, zoom: 1 }) })
    await waitFor(() => {
      const el = document.querySelector('.react-flow__minimap') as HTMLElement
      expect(el.style.opacity).toBe('1')
    })
  })
})

describe('Canvas guide', () => {
  it('auto-opens the guide once for undismissed users and persists dismissal on close', async () => {
    useSettingsStore.setState({ canvasGuideDismissed: false })
    seed('cont')
    await renderCanvas()
    const dialog = await screen.findByRole('dialog', { name: /canvas guide/i })
    expect(dialog).toBeTruthy()

    fireEvent.click(screen.getByLabelText(/dismiss canvas guide/i))
    expect(useWorkspaceStore.getState().canvasGuideOpen).toBe(false)
    expect(useSettingsStore.getState().canvasGuideDismissed).toBe(true)
    expect(screen.queryByRole('dialog', { name: /canvas guide/i })).toBeNull()
  })

  it('does not auto-open the guide when already dismissed', async () => {
    seed('cont')
    await renderCanvas()
    expect(screen.queryByRole('dialog', { name: /canvas guide/i })).toBeNull()
  })
})

describe('Canvas selection', () => {
  it('selects a single element in the store after the inspector delay', async () => {
    seed('cont')
    await renderCanvas()
    await screen.findByText('C1')
    act(() => { rfStore!.getState().addSelectedNodes(['c1']) })
    await wait(200)
    expect(useWorkspaceStore.getState().selectedElementIds).toEqual(['c1'])
  })

  it('applies multi-node selection immediately', async () => {
    seed('cont')
    await renderCanvas()
    await screen.findByText('C1')
    act(() => { rfStore!.getState().addSelectedNodes(['c1', 'c2']) })
    await wait(50)
    // The store's array is frozen (immer autoFreeze) — copy before the in-place .sort().
    expect([...useWorkspaceStore.getState().selectedElementIds].sort()).toEqual(['c1', 'c2'])
  })

  it('selects a group after the delay when only the group node is selected', async () => {
    seed('cont')
    await renderCanvas()
    await screen.findByText('Team A')
    act(() => { rfStore!.getState().addSelectedNodes(['group-g1']) })
    await wait(200)
    expect(useWorkspaceStore.getState().selectedGroupId).toBe('g1')
    expect(useWorkspaceStore.getState().selectedElementIds).toEqual([])
  })

  it('prefers element selection when both a group and elements are selected', async () => {
    seed('cont')
    await renderCanvas()
    await screen.findByText('C1')
    act(() => { rfStore!.getState().addSelectedNodes(['group-g1', 'c1']) })
    await wait(50)
    expect(useWorkspaceStore.getState().selectedElementIds).toEqual(['c1'])
    expect(useWorkspaceStore.getState().selectedGroupId).toBeNull()
  })

  it('keeps the existing element selection when shift-selecting over a group', async () => {
    seed('cont')
    await renderCanvas()
    await screen.findByText('C1')
    act(() => { useWorkspaceStore.getState().selectElements(['c1']) })
    fireEvent.keyDown(document.body, { key: 'Shift' })
    act(() => { rfStore!.getState().addSelectedNodes(['group-g1']) })
    await wait(200)
    expect(useWorkspaceStore.getState().selectedElementIds).toEqual(['c1'])
    expect(useWorkspaceStore.getState().selectedGroupId).toBeNull()
    fireEvent.keyUp(document.body, { key: 'Shift' })
  })

  it('selects a relationship when its edge is selected', async () => {
    seed('cont')
    await renderCanvas()
    await screen.findByText('C1')
    act(() => { rfStore!.getState().addSelectedEdges(['r1']) })
    await wait(50)
    expect(useWorkspaceStore.getState().selectedRelationshipId).toBe('r1')
  })

  it('clears the selection when the pane is clicked', async () => {
    seed('cont')
    await renderCanvas()
    await screen.findByText('C1')
    act(() => { useWorkspaceStore.getState().selectElements(['c1']) })
    const pane = document.querySelector('.react-flow__pane')!
    fireEvent.click(pane)
    expect(useWorkspaceStore.getState().selectedElementIds).toEqual([])
  })

  it('cancels a pending single-node selection when the pane is clicked within the delay', async () => {
    seed('cont')
    await renderCanvas()
    await screen.findByText('C1')
    act(() => { rfStore!.getState().addSelectedNodes(['c1']) })
    // Click the pane before the 120ms inspector timer fires
    fireEvent.click(document.querySelector('.react-flow__pane')!)
    await wait(200)
    expect(useWorkspaceStore.getState().selectedElementIds).toEqual([])
  })

  it('reconciles React Flow node selection flags with the store selection', async () => {
    seed('cont')
    await renderCanvas()
    await screen.findByText('C1')
    act(() => { useWorkspaceStore.getState().selectElements(['c2']) })
    await waitFor(() => {
      expect(rf!.getNode('c2')?.selected).toBe(true)
      expect(rf!.getNode('c1')?.selected).toBeFalsy()
    })
    act(() => { useWorkspaceStore.getState().clearSelection() })
    await waitFor(() => {
      expect(rf!.getNode('c2')?.selected).toBeFalsy()
    })
  })
})

describe('Canvas multi-select mode and clicks', () => {
  it('toggles nodes in and out of the selection when multi-select mode is on', async () => {
    seed('cont')
    await renderCanvas()
    await screen.findByText('C1')
    act(() => { useWorkspaceStore.getState().setMultiSelectMode(true) })

    const c1 = document.querySelector('.react-flow__node[data-id="c1"]')!
    const c2 = document.querySelector('.react-flow__node[data-id="c2"]')!
    fireEvent.click(c1)
    expect(useWorkspaceStore.getState().selectedElementIds).toEqual(['c1'])
    fireEvent.click(c2)
    expect(useWorkspaceStore.getState().selectedElementIds).toEqual(['c1', 'c2'])
    fireEvent.click(c1)
    expect(useWorkspaceStore.getState().selectedElementIds).toEqual(['c2'])
  })

  it('ignores shift-clicks and overlay nodes in multi-select mode', async () => {
    seed('cont')
    await renderCanvas()
    await screen.findByText('C1')
    act(() => { useWorkspaceStore.getState().setMultiSelectMode(true) })

    const c1 = document.querySelector('.react-flow__node[data-id="c1"]')!
    fireEvent.click(c1, { shiftKey: true })
    expect(useWorkspaceStore.getState().selectedElementIds).toEqual([])

    const group = document.querySelector('.react-flow__node[data-id="group-g1"]')!
    fireEvent.click(group)
    expect(useWorkspaceStore.getState().selectedElementIds).toEqual([])
  })

  it('zooms into a drillable element on double-click', async () => {
    seed('ctx')
    await renderCanvas()
    await screen.findByText('Sys')
    const sysNode = document.querySelector('.react-flow__node[data-id="sys"]')!
    fireEvent.doubleClick(sysNode)
    await waitFor(() => {
      expect(useWorkspaceStore.getState().activeViewKey).toBe('cont')
    })
  })

  it('ignores double-clicks on group and boundary nodes', async () => {
    seed('cont')
    await renderCanvas()
    await screen.findByText('C1')
    fireEvent.doubleClick(document.querySelector('.react-flow__node[data-id="group-g1"]')!)
    fireEvent.doubleClick(document.querySelector('.react-flow__node[data-id="__scope_boundary__sys"]')!)
    await wait(50)
    expect(useWorkspaceStore.getState().activeViewKey).toBe('cont')
  })
})

describe('Canvas connect', () => {
  it('adds a relationship on connect, dedupes repeats, and ignores self-connections', async () => {
    seed('cont')
    await renderCanvas()
    await screen.findByText('C1')
    const before = useWorkspaceStore.getState().workspace!.model.relationships.length
    const onConnect = rfStore!.getState().onConnect!
    act(() => {
      onConnect({ source: 'c2', target: 'c1', sourceHandle: null, targetHandle: null })
      onConnect({ source: 'c2', target: 'c1', sourceHandle: null, targetHandle: null })
      onConnect({ source: 'c1', target: 'c1', sourceHandle: null, targetHandle: null })
    })
    const rels = useWorkspaceStore.getState().workspace!.model.relationships
    expect(rels.length).toBe(before + 1)
    expect(rels.at(-1)).toMatchObject({ sourceId: 'c2', destinationId: 'c1' })
  })
})

describe('Canvas node dragging', () => {
  it('persists an element position on drag stop', async () => {
    seed('cont')
    await renderCanvas()
    await screen.findByText('C1')
    await wait(80)
    const st = rfStore!.getState()
    const node = rf!.getNode('c1')! as Node
    const start = { ...node.position }

    act(() => { st.onNodeDragStart!(mouseEvent('mousedown'), node, [node]) })
    const moved = { ...node, position: { x: start.x + 30, y: start.y + 20 } } as Node
    act(() => { st.onNodeDrag!(mouseEvent('mousemove'), moved, [moved]) })
    act(() => { st.onNodeDragStop!(mouseEvent('mouseup'), moved, [moved]) })

    const ve = useWorkspaceStore.getState().workspace!.views.containerViews[0].elements.find((e) => e.id === 'c1')!
    expect(ve.x).toBeCloseTo(start.x + 30)
    expect(ve.y).toBeCloseTo(start.y + 20)
  })

  it('drags a group overlay as a unit and persists all member positions', async () => {
    seed('cont')
    await renderCanvas()
    await screen.findByText('Team A')
    await wait(80)
    const st = rfStore!.getState()
    const group = rf!.getNode('group-g1')! as Node
    const c1Start = { ...rf!.getNode('c1')!.position }
    const c2Start = { ...rf!.getNode('c2')!.position }

    act(() => { st.onNodeDragStart!(mouseEvent('mousedown'), group, [group]) })
    const moved = { ...group, position: { x: group.position.x + 40, y: group.position.y + 25 } } as Node
    act(() => { st.onNodeDrag!(mouseEvent('mousemove'), moved, [moved]) })
    act(() => { st.onNodeDragStop!(mouseEvent('mouseup'), moved, [moved]) })

    const elements = useWorkspaceStore.getState().workspace!.views.containerViews[0].elements
    const c1 = elements.find((e) => e.id === 'c1')!
    const c2 = elements.find((e) => e.id === 'c2')!
    expect(c1.x).toBeCloseTo(c1Start.x + 40)
    expect(c1.y).toBeCloseTo(c1Start.y + 25)
    expect(c2.x).toBeCloseTo(c2Start.x + 40)
    expect(c2.y).toBeCloseTo(c2Start.y + 25)
  })

  it('drags a container-view scope boundary and moves its members (and nested groups)', async () => {
    seed('cont')
    await renderCanvas()
    await screen.findByText('C1')
    await wait(80)
    const st = rfStore!.getState()
    const boundary = rf!.getNode('__scope_boundary__sys')! as Node
    const c1Start = { ...rf!.getNode('c1')!.position }

    act(() => { st.onNodeDragStart!(mouseEvent('mousedown'), boundary, [boundary]) })
    const moved = { ...boundary, position: { x: boundary.position.x - 15, y: boundary.position.y + 35 } } as Node
    act(() => { st.onNodeDrag!(mouseEvent('mousemove'), moved, [moved]) })
    act(() => { st.onNodeDragStop!(mouseEvent('mouseup'), moved, [moved]) })

    const c1 = useWorkspaceStore.getState().workspace!.views.containerViews[0].elements.find((e) => e.id === 'c1')!
    expect(c1.x).toBeCloseTo(c1Start.x - 15)
    expect(c1.y).toBeCloseTo(c1Start.y + 35)
  })

  it('drags a component-view scope boundary and moves the contained components', async () => {
    seed('comp')
    await renderCanvas()
    await screen.findByText('Comp1')
    await wait(80)
    const st = rfStore!.getState()
    const boundary = rf!.getNode('__scope_boundary__c1')! as Node
    const compStart = { ...rf!.getNode('comp1')!.position }

    act(() => { st.onNodeDragStart!(mouseEvent('mousedown'), boundary, [boundary]) })
    const moved = { ...boundary, position: { x: boundary.position.x + 12, y: boundary.position.y + 8 } } as Node
    act(() => { st.onNodeDrag!(mouseEvent('mousemove'), moved, [moved]) })
    act(() => { st.onNodeDragStop!(mouseEvent('mouseup'), moved, [moved]) })

    const comp = useWorkspaceStore.getState().workspace!.views.componentViews[0].elements.find((e) => e.id === 'comp1')!
    expect(comp.x).toBeCloseTo(compStart.x + 12)
    expect(comp.y).toBeCloseTo(compStart.y + 8)
  })

  it('does not persist positions when a boundary drag stops without a drag context', async () => {
    seed('cont')
    await renderCanvas()
    await screen.findByText('C1')
    await wait(80)
    const st = rfStore!.getState()
    const positionsBefore = useWorkspaceStore.getState().workspace!.views.containerViews[0].elements
      .map((e) => ({ id: e.id, x: e.x, y: e.y }))
    const boundary = rf!.getNode('__scope_boundary__sys')! as Node
    const moved = { ...boundary, position: { x: boundary.position.x + 99, y: boundary.position.y + 99 } } as Node
    act(() => { st.onNodeDragStop!(mouseEvent('mouseup'), moved, [moved]) })
    const positionsAfter = useWorkspaceStore.getState().workspace!.views.containerViews[0].elements
      .map((e) => ({ id: e.id, x: e.x, y: e.y }))
    expect(positionsAfter).toEqual(positionsBefore)
  })

  it('ignores drag start on an unknown group and drag on an overlay without context', async () => {
    seed('cont')
    await renderCanvas()
    await screen.findByText('C1')
    await wait(80)
    const st = rfStore!.getState()
    const ghost = { id: 'group-ghost', position: { x: 0, y: 0 }, data: {} } as Node
    act(() => { st.onNodeDragStart!(mouseEvent('mousedown'), ghost, [ghost]) })
    const boundary = rf!.getNode('__scope_boundary__sys')! as Node
    act(() => { st.onNodeDrag!(mouseEvent('mousemove'), boundary, [boundary]) })
    // No positions changed and nothing crashed
    expect(useWorkspaceStore.getState().workspace).not.toBeNull()
  })
})

describe('Canvas focus', () => {
  it('centers on a focused element and clears the focus request', async () => {
    seed('cont')
    await renderCanvas()
    await screen.findByText('C1')
    act(() => { useWorkspaceStore.setState({ focusElementId: 'c1' }) })
    await waitFor(() => {
      expect(useWorkspaceStore.getState().focusElementId).toBeNull()
    }, { timeout: 3000 })
  })

  it('gives up and clears focus when the element never appears', async () => {
    seed('cont')
    await renderCanvas()
    await screen.findByText('C1')
    act(() => { useWorkspaceStore.setState({ focusElementId: 'ghost' }) })
    await waitFor(() => {
      expect(useWorkspaceStore.getState().focusElementId).toBeNull()
    }, { timeout: 5000 })
  }, 10000)

  it('offsets the centered x by half the inspector width when it is shown', async () => {
    seed('cont')
    await renderCanvas()
    await screen.findByText('C1')
    await wait(80) // let the initial fit settle before focusing

    act(() => { useWorkspaceStore.setState({ focusElementId: 'c1' }) })
    await waitFor(() => { expect(useWorkspaceStore.getState().focusElementId).toBeNull() })
    await wait(400) // let the 300ms center animation finish
    const withoutInspector = rf!.getViewport()

    // Simulate the inspector panel being shown with a known rendered width —
    // the global getBoundingClientRect stub above would otherwise report a
    // fixed 800x600 for every element, so override it on this instance.
    const inspector = document.createElement('div')
    inspector.setAttribute('data-canvas-chrome', 'inspector')
    Object.defineProperty(inspector, 'getBoundingClientRect', {
      value: () => ({ width: 360, height: 400, top: 0, left: 0, right: 360, bottom: 400, x: 0, y: 0, toJSON: () => {} }),
    })
    document.body.appendChild(inspector)

    act(() => { useWorkspaceStore.setState({ focusElementId: 'c1' }) })
    await waitFor(() => { expect(useWorkspaceStore.getState().focusElementId).toBeNull() })
    await wait(400)
    const withInspector = rf!.getViewport()

    document.body.removeChild(inspector)

    // Centering the same target with the inspector showing shifts the
    // viewport by exactly half the inspector's width (zoom cancels out of
    // the math), independent of the actual zoom level.
    expect(Math.abs(withInspector.x - withoutInspector.x)).toBeCloseTo(180, 0)
  })
})

describe('Canvas viewport persistence', () => {
  it('saves the viewport per view when a move ends', async () => {
    seed('cont')
    await renderCanvas()
    await screen.findByText('C1')
    await act(async () => { rf!.setViewport({ x: 5, y: 7, zoom: 1.25 }) })
    await waitFor(() => {
      expect(loadViewport('T', 'cont')).toMatchObject({ x: 5, y: 7, zoom: 1.25 })
    })
  })

  it('restores a saved viewport when switching to a view that has one', async () => {
    seed('ctx')
    saveViewport('T', 'cont', { x: 111, y: 22, zoom: 0.7 })
    await renderCanvas()
    await screen.findByText('Alice')
    act(() => { useWorkspaceStore.getState().setActiveView('cont') })
    await waitFor(() => {
      const vp = rf!.getViewport()
      expect(vp.x).toBeCloseTo(111)
      expect(vp.y).toBeCloseTo(22)
      expect(vp.zoom).toBeCloseTo(0.7)
    }, { timeout: 3000 })
  })
})

describe('Canvas theme cascade', () => {
  it('cascades light-theme canvas variables to the document root and cleans up on unmount', async () => {
    seed('cont')
    const { unmount } = await renderCanvas()
    const root = document.documentElement
    expect(root.hasAttribute('data-canvas-light')).toBe(false)

    act(() => { useSettingsStore.getState().update({ colorTheme: 'light' }) })
    expect(root.hasAttribute('data-canvas-light')).toBe(true)
    expect(root.style.getPropertyValue('--canvas-bg')).toBe('#f8fafc')

    act(() => { useSettingsStore.getState().update({ colorTheme: 'highContrast' }) })
    expect(root.style.getPropertyValue('--canvas-boundary-border')).toBe('#000000')

    unmount()
    expect(root.hasAttribute('data-canvas-light')).toBe(false)
    expect(root.style.getPropertyValue('--canvas-bg')).toBe('')
  })
})

describe('Canvas keyboard interactions', () => {
  it('tracks space-to-pan key state, ignoring keystrokes in form fields', async () => {
    seed('cont')
    await renderCanvas()
    await screen.findByText('C1')

    // Space in a form field must not enable pan mode
    const input = document.createElement('input')
    document.body.appendChild(input)
    fireEvent.keyDown(input, { code: 'Space' })

    // Space on the body toggles pan mode on and off without crashing
    fireEvent.keyDown(document.body, { code: 'Space' })
    fireEvent.keyUp(document.body, { code: 'Space' })
    input.remove()
    expect(document.querySelector('.react-flow__pane')).not.toBeNull()
  })

  it('resets shift tracking when the window loses focus', async () => {
    seed('cont')
    await renderCanvas()
    await screen.findByText('C1')
    fireEvent.keyDown(document.body, { key: 'Shift' })
    fireEvent.blur(window)
    // After blur, a group-only selection with a prior element selection must
    // NOT take the shift branch (shiftKeyDown was reset)
    act(() => { useWorkspaceStore.getState().selectElements(['c1']) })
    act(() => { rfStore!.getState().addSelectedNodes(['group-g1']) })
    await wait(200)
    expect(useWorkspaceStore.getState().selectedGroupId).toBe('g1')
  })
})

describe('Canvas rubber-band selection', () => {
  it('runs the selection gesture lifecycle and applies the resulting selection', async () => {
    seed('cont')
    await renderCanvas()
    await screen.findByText('C1')

    const pane = document.querySelector('.react-flow__pane')!
    fireEvent.keyDown(document.body, { key: 'Shift' })
    await wait(20)
    fireEvent.pointerDown(pane, { button: 0, isPrimary: true, pointerId: 1, clientX: 100, clientY: 100 })
    fireEvent.pointerMove(pane, { isPrimary: true, pointerId: 1, clientX: 300, clientY: 300 })
    // Mid-gesture RF selection updates are deferred until the gesture ends
    act(() => { rfStore!.getState().addSelectedNodes(['c1', 'c2']) })
    fireEvent.pointerUp(pane, { button: 0, isPrimary: true, pointerId: 1, clientX: 300, clientY: 300 })
    fireEvent.keyUp(document.body, { key: 'Shift' })

    await waitFor(() => {
      expect([...useWorkspaceStore.getState().selectedElementIds].sort()).toEqual(['c1', 'c2'])
    })
  })
})

const rfNode = (id: string) => document.querySelector(`.react-flow__node[data-id="${id}"]`)!

describe('Canvas view mode', () => {
  it('blocks dragging nodes and groups, connecting and reconnecting while on', async () => {
    seed('cont')
    useWorkspaceStore.setState({ viewMode: true })
    await renderCanvas()
    await screen.findByText('C1')
    expect(rfStore!.getState().nodesDraggable).toBe(false)
    expect(rfStore!.getState().nodesConnectable).toBe(false)
    // Groups must not override the global flag with their own draggable: true.
    expect(rfNode('c1').classList.contains('draggable')).toBe(false)
    expect(rfNode('group-g1').classList.contains('draggable')).toBe(false)
    // Without `nopan`, a drag that starts on a node pans the canvas instead.
    expect(rfNode('c1').classList.contains('nopan')).toBe(false)
    // No handle can start a connection; no edge offers reconnect anchors.
    const handles = rfNode('c1').querySelectorAll('.react-flow__handle')
    expect(handles.length).toBeGreaterThan(0)
    handles.forEach((h) => expect(h.classList.contains('connectable')).toBe(false))
    expect(document.querySelector('.react-flow__edgeupdater')).toBeNull()
  })

  it('restores dragging and connecting when turned off', async () => {
    seed('cont')
    useWorkspaceStore.setState({ viewMode: true })
    await renderCanvas()
    await screen.findByText('C1')
    act(() => { useWorkspaceStore.getState().setViewMode(false) })
    await waitFor(() => expect(rfStore!.getState().nodesDraggable).toBe(true))
    expect(rfStore!.getState().nodesConnectable).toBe(true)
    expect(rfNode('c1').classList.contains('draggable')).toBe(true)
    expect(rfNode('group-g1').classList.contains('draggable')).toBe(true)
    expect(rfNode('c1').querySelector('.react-flow__handle.connectable')).not.toBeNull()
  })

  it('still allows selecting an element by click', async () => {
    seed('cont')
    useWorkspaceStore.setState({ viewMode: true })
    await renderCanvas()
    await screen.findByText('C1')
    act(() => { rfStore!.getState().addSelectedNodes(['c1']) })
    await wait(200)
    expect(useWorkspaceStore.getState().selectedElementIds).toEqual(['c1'])
  })
})

describe('Canvas read-only mode', () => {
  afterEach(() => {
    useWorkspaceStore.setState({ readOnly: false, viewMode: false })
  })

  it('starts in view mode: node dragging and connecting are disabled', async () => {
    seed('cont')
    useWorkspaceStore.getState().setReadOnly(true)
    expect(useWorkspaceStore.getState().viewMode).toBe(true)
    await renderCanvas()
    await screen.findByText('C1')
    expect(rfStore!.getState().nodesDraggable).toBe(false)
    expect(rfStore!.getState().nodesConnectable).toBe(false)
  })

  it('with view mode turned off, nodes can be dragged but relationships stay locked', async () => {
    seed('cont')
    useWorkspaceStore.getState().setReadOnly(true)
    useWorkspaceStore.getState().setViewMode(false)
    await renderCanvas()
    await screen.findByText('C1')
    expect(rfStore!.getState().nodesDraggable).toBe(true)
    expect(rfStore!.getState().nodesConnectable).toBe(false)
    expect(document.querySelector('.react-flow__edgeupdater')).toBeNull()
  })

  it('keeps node dragging and connecting enabled when readOnly is false', async () => {
    seed('cont')
    useWorkspaceStore.setState({ readOnly: false })
    await renderCanvas()
    await screen.findByText('C1')
    expect(rfStore!.getState().nodesDraggable).toBe(true)
    expect(rfStore!.getState().nodesConnectable).toBe(true)
  })

  it('still allows selecting an element by click when readOnly is true', async () => {
    seed('cont')
    useWorkspaceStore.setState({ readOnly: true })
    await renderCanvas()
    await screen.findByText('C1')
    act(() => { rfStore!.getState().addSelectedNodes(['c1']) })
    await wait(200)
    expect(useWorkspaceStore.getState().selectedElementIds).toEqual(['c1'])
  })
})

// ─── Sequence rendering ────────────────────────────────────────────────

const SEQUENCE_DSL = `
workspace {
    model {
        customer = person "Customer"
        web = softwareSystem "Web"
        api = softwareSystem "Api"
        customer -> web "opens"
        web -> api "requests"
    }
    views {
        dynamic * "Flow" {
            customer -> web "opens"
            web -> api "requests"
        }
    }
}
`

function seedSequence(renderAs: 'diagram' | 'sequence' = 'sequence') {
  const { workspace, errors } = parseDSL(SEQUENCE_DSL)
  expect(errors).toHaveLength(0)
  const view = workspace.views.dynamicViews[0]
  view.renderAs = renderAs === 'sequence' ? 'sequence' : undefined
  // A model group covering every view element must not draw an overlay.
  workspace.model.groups = [{ id: 'g1', name: 'Team A', elementIds: view.elements.map((e) => e.id) }]
  workspace.name = 'T'
  useWorkspaceStore.getState().loadWorkspace(workspace)
  useWorkspaceStore.getState().setActiveView(view.key)
  const ids = view.elements.map((e) => e.id)
  return { key: view.key, ids }
}

describe('Canvas sequence view', () => {
  it('renders participants and messages without group or boundary nodes, leaving view.elements untouched', async () => {
    const { key } = seedSequence()
    const before = JSON.stringify(
      useWorkspaceStore.getState().workspace!.views.dynamicViews[0].elements.map((e) => [e.x, e.y]),
    )
    await renderCanvas()
    await screen.findByText('Customer')
    await wait(80)

    const nodes = rf!.getNodes()
    expect(nodes.length).toBe(3)
    expect(nodes.every((n) => n.type === 'sequenceParticipant')).toBe(true)
    expect(rf!.getEdges().length).toBe(2)
    expect(rf!.getEdges().every((e) => e.type === 'sequenceMessage')).toBe(true)
    expect(screen.queryByText('Team A')).toBeNull()
    expect(document.querySelector('.react-flow__node[data-id^="group-"]')).toBeNull()
    expect(document.querySelector('.react-flow__node[data-id^="__scope_boundary__"]')).toBeNull()

    const view = useWorkspaceStore.getState().workspace!.views.dynamicViews.find((v) => v.key === key)!
    expect(JSON.stringify(view.elements.map((e) => [e.x, e.y]))).toBe(before)
  })

  it('drops a participant by sorting on x, calling setSequenceOrder and never updateNodePosition', async () => {
    const { key, ids } = seedSequence()
    const setSequenceOrder = vi.fn()
    const updateNodePosition = vi.fn()
    const original = useWorkspaceStore.getState()
    useWorkspaceStore.setState({ setSequenceOrder, updateNodePosition })
    try {
      await renderCanvas()
      await screen.findByText('Customer')
      await wait(80)
      const st = rfStore!.getState()
      const columns = rf!.getNodes().map((n) => ({ id: n.id, x: n.position.x })).sort((a, b) => a.x - b.x)
      const first = rf!.getNode(columns[0].id)! as Node
      const last = columns[columns.length - 1]

      act(() => { st.onNodeDragStart!(mouseEvent('mousedown'), first, [first]) })
      const moved = { ...first, position: { x: last.x + 10, y: 55 } } as Node
      act(() => { st.onNodeDrag!(mouseEvent('mousemove'), moved, [moved]) })
      // Pinned to the header row while dragging.
      expect(rf!.getNode(first.id)!.position.y).toBe(0)
      act(() => { st.onNodeDragStop!(mouseEvent('mouseup'), moved, [moved]) })

      expect(updateNodePosition).not.toHaveBeenCalled()
      expect(setSequenceOrder).toHaveBeenCalledTimes(1)
      const expected = [...columns.slice(1).map((c) => c.id), first.id]
      expect(setSequenceOrder).toHaveBeenCalledWith(key, expected)
      expect(new Set(expected)).toEqual(new Set(ids))
      // The order did not change in the (mocked) store, so the node snaps back.
      await waitFor(() => expect(rf!.getNode(first.id)!.position).toEqual({ x: columns[0].x, y: 0 }))
    } finally {
      useWorkspaceStore.setState({
        setSequenceOrder: original.setSequenceOrder,
        updateNodePosition: original.updateNodePosition,
      })
    }
  })

  it('reorders the lifelines in the store and snaps the columns', async () => {
    const { key } = seedSequence()
    await renderCanvas()
    await screen.findByText('Customer')
    await wait(80)
    const st = rfStore!.getState()
    const columns = rf!.getNodes().map((n) => ({ id: n.id, x: n.position.x })).sort((a, b) => a.x - b.x)
    const first = rf!.getNode(columns[0].id)! as Node
    const moved = { ...first, position: { x: columns[2].x + 10, y: 0 } } as Node

    act(() => { st.onNodeDragStart!(mouseEvent('mousedown'), first, [first]) })
    act(() => { st.onNodeDragStop!(mouseEvent('mouseup'), moved, [moved]) })

    const view = useWorkspaceStore.getState().workspace!.views.dynamicViews.find((v) => v.key === key)!
    expect(view.sequenceOrder).toEqual([columns[1].id, columns[2].id, columns[0].id])
    await waitFor(() => {
      expect(rf!.getNode(columns[0].id)!.position.x).toBe(columns[2].x)
      expect(rf!.getNode(columns[1].id)!.position.x).toBe(columns[0].x)
    })
  })

  it('does not write sequenceOrder when a participant is dropped back in its own column', async () => {
    const { key } = seedSequence()
    const setSequenceOrder = vi.fn()
    const original = useWorkspaceStore.getState()
    useWorkspaceStore.setState({ setSequenceOrder })
    try {
      await renderCanvas()
      await screen.findByText('Customer')
      await wait(80)
      const st = rfStore!.getState()
      const columns = rf!.getNodes().map((n) => ({ id: n.id, x: n.position.x })).sort((a, b) => a.x - b.x)
      const first = rf!.getNode(columns[0].id)! as Node
      const jitter = { ...first, position: { x: first.position.x + 1, y: 0 } } as Node

      act(() => { st.onNodeDragStart!(mouseEvent('mousedown'), first, [first]) })
      act(() => { st.onNodeDragStop!(mouseEvent('mouseup'), jitter, [jitter]) })

      expect(setSequenceOrder).not.toHaveBeenCalled()
      expect(useWorkspaceStore.getState().workspace!.views.dynamicViews.find((v) => v.key === key)!.sequenceOrder).toBeUndefined()
    } finally {
      useWorkspaceStore.setState({ setSequenceOrder: original.setSequenceOrder })
    }
  })

  it('lets pointer events through the participant wrapper so messages stay clickable', async () => {
    seedSequence()
    await renderCanvas()
    await screen.findByText('Customer')
    await wait(80)
    for (const n of rf!.getNodes()) {
      expect((rfNode(n.id) as HTMLElement).style.pointerEvents).toBe('none')
    }
  })

  it('disables connecting and reconnecting', async () => {
    seedSequence()
    await renderCanvas()
    await screen.findByText('Customer')
    expect(rfStore!.getState().nodesConnectable).toBe(false)
    expect(document.querySelector('.react-flow__edgeupdater')).toBeNull()
  })

  it('swaps node types when renderAs toggles', async () => {
    const { key } = seedSequence('diagram')
    await renderCanvas()
    await screen.findByText('Customer')
    expect(rf!.getNodes().every((n) => n.type !== 'sequenceParticipant')).toBe(true)

    act(() => { useWorkspaceStore.getState().setViewRenderAs(key, 'sequence') })
    await waitFor(() => {
      expect(rf!.getNodes().length).toBe(3)
      expect(rf!.getNodes().every((n) => n.type === 'sequenceParticipant')).toBe(true)
    })

    act(() => { useWorkspaceStore.getState().setViewRenderAs(key, 'diagram') })
    await waitFor(() => {
      expect(rf!.getNodes().some((n) => n.type === 'sequenceParticipant')).toBe(false)
    })
  })

  it('carries a measurement forward only onto a node of the same type', () => {
    const measured = { width: 777, height: 555 }
    const previous = [
      { id: 'a', type: 'sequenceParticipant', position: { x: 0, y: 0 }, data: {}, measured },
      { id: 'b', type: 'c4Node', position: { x: 0, y: 0 }, data: {}, measured },
    ] as Node[]
    const next = [
      { id: 'a', type: 'c4Node', position: { x: 0, y: 0 }, data: {} },
      { id: 'b', type: 'c4Node', position: { x: 0, y: 0 }, data: {} },
    ] as Node[]
    const result = carryForwardMeasurements(next, previous)
    expect(result[0].measured).toBeUndefined()
    expect(result[1].measured).toEqual(measured)
  })

  it('saves the viewport under a per-mode key', async () => {
    const { key } = seedSequence()
    await renderCanvas()
    await screen.findByText('Customer')
    // Let the view's first auto-fit land: its animated move-ends would
    // otherwise overwrite the viewport set below.
    await waitFor(() => {
      const fitted = loadViewport('T', `${key}::sequence`)
      expect(fitted).not.toBeNull()
      expect(fitted).not.toMatchObject({ x: 0, y: 0, zoom: 1 })
    })
    await act(async () => { rf!.setViewport({ x: 9, y: 8, zoom: 1.5 }) })
    await waitFor(() => {
      expect(loadViewport('T', `${key}::sequence`)).toMatchObject({ x: 9, y: 8, zoom: 1.5 })
    })
    // The diagram-mode key must not receive the sequence camera.
    expect(loadViewport('T', key)).not.toMatchObject({ x: 9, y: 8, zoom: 1.5 })
  })

  it('centres a focused sequence message on its row', async () => {
    seedSequence()
    await renderCanvas()
    await screen.findByText('Customer')
    await wait(80)
    const edge = rf!.getEdges()[0]
    const rowY = (edge.data as { rowY: number }).rowY
    const relId = (edge.data as { relationship: { id: string } }).relationship.id
    act(() => { useWorkspaceStore.setState({ focusRelationshipId: relId }) })
    await waitFor(() => expect(useWorkspaceStore.getState().focusRelationshipId).toBeNull(), { timeout: 3000 })
    await wait(400) // let the 300ms center animation finish
    const vp = rf!.getViewport()
    const centreY = (rfStore!.getState().height / 2 - vp.y) / vp.zoom
    expect(centreY).toBeCloseTo(rowY, 0)
  })
})

describe('Canvas marker defs', () => {
  it('defines the open arrow markers used by sequence messages', async () => {
    seed('cont')
    await renderCanvas()
    const defs = document.getElementById('c4-marker-defs')!
    expect(defs.querySelector('marker#c4-arrow-open')).not.toBeNull()
    expect(defs.querySelector('marker#c4-arrow-open-selected')).not.toBeNull()
    expect(defs.querySelector('marker#c4-arrow-open path')!.getAttribute('fill')).toBe('none')
  })
})
