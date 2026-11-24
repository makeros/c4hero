import { render, screen, fireEvent, act } from '@testing-library/react'
import { useWorkspaceStore, getAllViews } from '@/store/workspace'
import { useSettingsStore } from '@/store/settings'
import type { Workspace } from '@/types/model'
import { parseDSL } from '@/lib/dsl'
import FloatingTopPill from './FloatingTopPill'

vi.mock('@xyflow/react', () => ({
  useReactFlow: () => ({ getNodes: () => [], setViewport: () => {} }),
}))

vi.mock('@/hooks/useBreakpoint', () => ({
  useBreakpoint: vi.fn(() => 'desktop'),
}))

import { useBreakpoint } from '@/hooks/useBreakpoint'

function setMobile(isMobile: boolean) {
  vi.mocked(useBreakpoint).mockReturnValue(isMobile ? 'mobile' : 'desktop')
}

function makeWs(): Workspace {
  return {
    name: 'Test workspace',
    model: {
      people: [{ id: 'alice', type: 'person', name: 'Alice', tags: ['Element', 'Person'], properties: {} }],
      softwareSystems: [{ id: 'api', type: 'softwareSystem', name: 'API', tags: ['Element', 'Software System'], properties: {}, containers: [] }],
      relationships: [],
      groups: [],
    },
    views: {
      systemLandscapeViews: [
        { type: 'systemLandscape', key: 'overview', title: 'Overview', elements: [{ id: 'alice' }, { id: 'api' }], relationships: [] },
        { type: 'systemLandscape', key: 'second', title: 'Second Map', elements: [], relationships: [] },
      ],
      systemContextViews: [],
      containerViews: [],
      componentViews: [],
      configuration: { styles: { elements: [], relationships: [] } },
    },
  }
}


const SEQ_DSL = `workspace {
  model {
    user = person "User"
    sys = softwareSystem "Sys" {
      web = container "Web"
      api = container "Api"
    }
    user -> web "Opens app"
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

function loadSeq() {
  const { workspace, errors } = parseDSL(SEQ_DSL)
  expect(errors).toHaveLength(0)
  useWorkspaceStore.getState().loadWorkspace(workspace)
  return { dynKey: workspace.views.dynamicViews[0].key, containerKey: workspace.views.containerViews[0].key }
}

beforeEach(() => {
  vi.clearAllMocks()
  setMobile(false)
  localStorage.clear()
  useWorkspaceStore.getState().closeWorkspace()
  useWorkspaceStore.setState({ readOnly: false })
  useSettingsStore.setState({ showUndoRedo: false, documentsSidebarOpen: false })
})

describe('FloatingTopPill', () => {
  it('renders nothing without a workspace', () => {
    const { container } = render(<FloatingTopPill />)
    expect(container.firstChild).toBeNull()
  })

  describe('logo / home control', () => {
    it('closing the workspace via the logo works normally when not read-only', () => {
      useWorkspaceStore.getState().loadWorkspace(makeWs())
      render(<FloatingTopPill />)
      fireEvent.click(screen.getByLabelText('Close workspace'))
      expect(useWorkspaceStore.getState().workspace).toBeNull()
    })

    it('renders the logo as non-interactive and keeps the workspace loaded when read-only', () => {
      useWorkspaceStore.getState().loadWorkspace(makeWs())
      useWorkspaceStore.setState({ readOnly: true })
      render(<FloatingTopPill />)
      expect(screen.queryByLabelText('Close workspace')).toBeNull()
      expect(useWorkspaceStore.getState().workspace).not.toBeNull()
    })
  })

  describe('workspace-name switcher button', () => {
    it('opens the workspace switcher panel via the workspace-name button when not read-only', async () => {
      useWorkspaceStore.getState().loadWorkspace(makeWs())
      render(<FloatingTopPill />)
      fireEvent.click(screen.getByText('Test workspace'))
      expect(await screen.findByText('Current workspace')).toBeTruthy()
    })

    it('renders the workspace name as non-interactive text and does not open the switcher when read-only', () => {
      useWorkspaceStore.getState().loadWorkspace(makeWs())
      useWorkspaceStore.setState({ readOnly: true })
      render(<FloatingTopPill />)
      const name = screen.getByText('Test workspace')
      expect(name.closest('button')).toBeNull()
      fireEvent.click(name)
      expect(screen.queryByText('Current workspace')).toBeNull()
    })
  })

  describe('hamburger menu (mobile)', () => {
    beforeEach(() => setMobile(true))

    it('shows Workspaces…, AI assistant…, Export…, Command palette, and Undo/Redo when not read-only', () => {
      useWorkspaceStore.getState().loadWorkspace(makeWs())
      useSettingsStore.setState({ showUndoRedo: true })
      render(<FloatingTopPill />)
      fireEvent.click(screen.getByLabelText('More actions'))
      expect(screen.getByText('Workspaces…')).toBeTruthy()
      expect(screen.getByText('AI assistant…')).toBeTruthy()
      expect(screen.getByText('Export…')).toBeTruthy()
      expect(screen.getByText('Command palette')).toBeTruthy()
      expect(screen.getByText('Undo')).toBeTruthy()
      expect(screen.getByText('Redo')).toBeTruthy()
    })

    it('hides Workspaces…, AI assistant…, Undo, and Redo but keeps Export… and Command palette when read-only', () => {
      useWorkspaceStore.getState().loadWorkspace(makeWs())
      useSettingsStore.setState({ showUndoRedo: true })
      useWorkspaceStore.setState({ readOnly: true })
      render(<FloatingTopPill />)
      fireEvent.click(screen.getByLabelText('More actions'))
      expect(screen.queryByText('Workspaces…')).toBeNull()
      expect(screen.queryByText('AI assistant…')).toBeNull()
      expect(screen.queryByText('Undo')).toBeNull()
      expect(screen.queryByText('Redo')).toBeNull()
      expect(screen.getByText('Export…')).toBeTruthy()
      expect(screen.getByText('Command palette')).toBeTruthy()
    })
  })

  describe('view switcher integration', () => {
    it('still switches between existing views when read-only', () => {
      useWorkspaceStore.getState().loadWorkspace(makeWs())
      useWorkspaceStore.setState({ readOnly: true })
      render(<FloatingTopPill />)
      fireEvent.click(screen.getByLabelText('Switch view'))
      fireEvent.click(screen.getByText('Second Map'))
      expect(useWorkspaceStore.getState().activeViewKey).toBe('second')
    })

    it('hides the create-new-view entry point when read-only', () => {
      useWorkspaceStore.getState().loadWorkspace(makeWs())
      useWorkspaceStore.setState({ readOnly: true })
      render(<FloatingTopPill />)
      fireEvent.click(screen.getByLabelText('Switch view'))
      expect(screen.queryByText('New view')).toBeNull()
    })

    it('shows the create-new-view entry point when not read-only', () => {
      useWorkspaceStore.getState().loadWorkspace(makeWs())
      render(<FloatingTopPill />)
      fireEvent.click(screen.getByLabelText('Switch view'))
      expect(screen.getByText('New view')).toBeTruthy()
    })
  })

  it('exposes all views via getAllViews regardless of read-only (sanity check for the fixture)', () => {
    const ws = makeWs()
    useWorkspaceStore.getState().loadWorkspace(ws)
    expect(getAllViews(ws).map((v) => v.key)).toEqual(['overview', 'second'])
  })

  describe('documents sidebar toggle', () => {
    it('toggles documentsSidebarOpen when clicked and is not active by default', () => {
      useWorkspaceStore.getState().loadWorkspace(makeWs())
      render(<FloatingTopPill />)
      const btn = screen.getByLabelText('Documents')
      expect(btn.getAttribute('data-active')).toBeNull()
      fireEvent.click(btn)
      expect(useSettingsStore.getState().documentsSidebarOpen).toBe(true)
    })

    it('shows data-active when the setting is already open, including read-only', () => {
      useWorkspaceStore.getState().loadWorkspace(makeWs())
      useWorkspaceStore.setState({ readOnly: true })
      useSettingsStore.setState({ documentsSidebarOpen: true })
      render(<FloatingTopPill />)
      expect(screen.getByLabelText('Documents').getAttribute('data-active')).toBe('true')
    })

    it('toggles the setting when read-only', () => {
      useWorkspaceStore.getState().loadWorkspace(makeWs())
      useWorkspaceStore.setState({ readOnly: true })
      useSettingsStore.setState({ documentsSidebarOpen: false })
      render(<FloatingTopPill />)
      fireEvent.click(screen.getByLabelText('Documents'))
      expect(useSettingsStore.getState().documentsSidebarOpen).toBe(true)
    })

    it('exposes a Documents entry in the mobile hamburger menu that toggles the setting', () => {
      setMobile(true)
      useWorkspaceStore.getState().loadWorkspace(makeWs())
      useSettingsStore.setState({ documentsSidebarOpen: false })
      render(<FloatingTopPill />)
      fireEvent.click(screen.getByLabelText('More actions'))
      fireEvent.click(screen.getByText('Documents'))
      expect(useSettingsStore.getState().documentsSidebarOpen).toBe(true)
    })

    it('exposes aria-pressed reflecting the open state', () => {
      useWorkspaceStore.getState().loadWorkspace(makeWs())
      useSettingsStore.setState({ documentsSidebarOpen: false })
      render(<FloatingTopPill />)
      const btn = screen.getByLabelText('Documents')
      expect(btn.getAttribute('aria-pressed')).toBe('false')

      act(() => { useSettingsStore.setState({ documentsSidebarOpen: true }) })
      expect(screen.getByLabelText('Documents').getAttribute('aria-pressed')).toBe('true')
    })

    it('folds a non-zero document count into the aria-label while keeping the title fixed', () => {
      const ws = makeWs()
      ws.model.people[0].documents = [{ path: 'docs/alice.md', title: 'Alice doc' }]
      useWorkspaceStore.getState().loadWorkspace(ws)
      useSettingsStore.setState({ documentsSidebarOpen: false })
      render(<FloatingTopPill />)

      const btn = screen.getByLabelText('Documents (1)')
      expect(btn.getAttribute('title')).toBe('Documents (D)')
    })
  })

  describe('C4 cheat sheet link', () => {
    it('renders the desktop link with the expected attributes when not read-only', () => {
      useWorkspaceStore.getState().loadWorkspace(makeWs())
      render(<FloatingTopPill />)
      const link = screen.getByLabelText('C4 cheat sheet')
      expect(link.getAttribute('href')).toBe('/cheat-sheet')
      expect(link.getAttribute('target')).toBe('_blank')
      expect(link.getAttribute('rel')).toBe('noopener noreferrer')
      expect(link.getAttribute('title')).toBe('C4 cheat sheet')
    })

    it('renders the desktop link when read-only', () => {
      useWorkspaceStore.getState().loadWorkspace(makeWs())
      useWorkspaceStore.setState({ readOnly: true })
      render(<FloatingTopPill />)
      const link = screen.getByLabelText('C4 cheat sheet')
      expect(link.getAttribute('href')).toBe('/cheat-sheet')
      expect(link.getAttribute('target')).toBe('_blank')
      expect(link.getAttribute('rel')).toBe('noopener noreferrer')
    })

    it('exposes a mobile menu row that opens the cheat sheet in a new tab and closes the menu', () => {
      setMobile(true)
      const open = vi.spyOn(window, 'open').mockReturnValue(null)
      useWorkspaceStore.getState().loadWorkspace(makeWs())
      render(<FloatingTopPill />)
      fireEvent.click(screen.getByLabelText('More actions'))
      fireEvent.click(screen.getByText('C4 cheat sheet'))
      expect(open).toHaveBeenCalledWith('/cheat-sheet', '_blank', 'noopener,noreferrer')
      expect(screen.queryByRole('menu')).toBeNull()
    })
  })

  describe('sequence-diagram toggle', () => {
    const toggle = (c: HTMLElement) => c.querySelector('[data-sequence-toggle]') as HTMLButtonElement | null

    it('is absent on a non-dynamic view and present on a dynamic one', () => {
      const { containerKey, dynKey } = loadSeq()
      useWorkspaceStore.getState().setActiveView(containerKey)
      const { container } = render(<FloatingTopPill />)
      expect(toggle(container)).toBeNull()
      act(() => useWorkspaceStore.getState().setActiveView(dynKey))
      expect(toggle(container)).not.toBeNull()
    })

    it('click flips renderAs and aria-pressed follows it', () => {
      const { dynKey } = loadSeq()
      useWorkspaceStore.getState().setActiveView(dynKey)
      const { container } = render(<FloatingTopPill />)
      const view = () => useWorkspaceStore.getState().workspace!.views.dynamicViews[0]
      expect(toggle(container)!.getAttribute('aria-pressed')).toBe('false')
      expect(toggle(container)!.getAttribute('title')).toBe('Show as sequence diagram')

      fireEvent.click(toggle(container)!)
      expect(view().renderAs).toBe('sequence')
      expect(toggle(container)!.getAttribute('aria-pressed')).toBe('true')
      expect(toggle(container)!.getAttribute('data-active')).toBe('true')
      expect(toggle(container)!.getAttribute('title')).toBe('Show as diagram')

      fireEvent.click(toggle(container)!)
      expect(view().renderAs).toBeUndefined()
      expect(toggle(container)!.getAttribute('aria-pressed')).toBe('false')
    })

    it('is offered and works in read-only mode', () => {
      const { dynKey } = loadSeq()
      useWorkspaceStore.getState().setActiveView(dynKey)
      useWorkspaceStore.setState({ readOnly: true })
      const { container } = render(<FloatingTopPill />)
      fireEvent.click(toggle(container)!)
      expect(useWorkspaceStore.getState().workspace!.views.dynamicViews[0].renderAs).toBe('sequence')
    })

    it('has no mobile menu row on a non-dynamic view', () => {
      setMobile(true)
      const { containerKey } = loadSeq()
      useWorkspaceStore.getState().setActiveView(containerKey)
      render(<FloatingTopPill />)
      fireEvent.click(screen.getByLabelText('More actions'))
      expect(screen.queryByText('Show as sequence diagram')).toBeNull()
    })

    it('has a matching mobile menu row on a dynamic view that flips renderAs', () => {
      setMobile(true)
      const { dynKey } = loadSeq()
      useWorkspaceStore.getState().setActiveView(dynKey)
      render(<FloatingTopPill />)
      fireEvent.click(screen.getByLabelText('More actions'))
      fireEvent.click(screen.getByText('Show as sequence diagram'))
      expect(useWorkspaceStore.getState().workspace!.views.dynamicViews[0].renderAs).toBe('sequence')
    })
  })
})
