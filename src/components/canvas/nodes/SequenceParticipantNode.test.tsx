import { render, screen } from '@testing-library/react'
import { ReactFlow, type NodeProps } from '@xyflow/react'
import SequenceParticipantNode from './SequenceParticipantNode'
import { SEQUENCE_DRAG_HANDLE_CLASS, type SequenceParticipantData } from '../sequenceLayout'
import { useWorkspaceStore } from '@/store/workspace'

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

class DOMMatrixReadOnlyStub {
  m22 = 1
}

beforeAll(() => {
  global.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver
  // @ts-expect-error jsdom has no DOMMatrixReadOnly
  global.DOMMatrixReadOnly = DOMMatrixReadOnlyStub
})

beforeEach(() => {
  useWorkspaceStore.getState().closeWorkspace()
})

function renderNode(overrides: Partial<SequenceParticipantData> = {}, element: Record<string, unknown> = {}, className?: string) {
  const data: SequenceParticipantData = {
    element: {
      id: 'c-1', type: 'container', name: 'Web App', tags: ['Element', 'Container'], properties: {},
      technology: 'React', components: [], ...element,
    } as never,
    style: {} as never,
    highlighted: false,
    headerHeight: 72,
    lifelineHeight: 400,
    locked: false,
    ...overrides,
  }
  function TestNode(p: NodeProps) {
    return <SequenceParticipantNode {...p} data={p.data as unknown as SequenceParticipantData} />
  }
  const utils = render(
    <div style={{ width: 800, height: 600 }}>
      <ReactFlow
        nodes={[{
          id: 'c-1', type: 'seq', position: { x: 0, y: 0 },
          data: data as unknown as Record<string, unknown>,
          className,
          dragHandle: `.${SEQUENCE_DRAG_HANDLE_CLASS}`,
        }]}
        nodeTypes={{ seq: TestNode }}
      />
    </div>,
  )
  return utils
}

describe('SequenceParticipantNode', () => {
  it('renders the name and [Type: technology]', () => {
    renderNode()
    expect(screen.getByText('Web App')).toBeTruthy()
    expect(screen.getByText('[Container: React]')).toBeTruthy()
  })

  it('omits the technology when there is none', () => {
    renderNode({}, { type: 'person', technology: undefined, tags: ['Element', 'Person'] })
    expect(screen.getByText('[Person]')).toBeTruthy()
  })

  it('sizes the lifeline from lifelineHeight', () => {
    renderNode({ lifelineHeight: 640 })
    expect(screen.getByTestId('seq-lifeline').style.height).toBe('640px')
  })

  it('keeps wrapper and lifeline non-interactive while the header is the drag handle', () => {
    renderNode()
    const header = screen.getByTestId('seq-participant-header')
    expect(header.classList.contains(SEQUENCE_DRAG_HANDLE_CLASS)).toBe(true)
    expect(header.style.pointerEvents).toBe('all')
    expect(header.parentElement!.style.pointerEvents).toBe('none')
    expect(screen.getByTestId('seq-lifeline').style.pointerEvents).toBe('none')
  })

  it('exposes hidden seq-source and seq-target handles', () => {
    const { container } = renderNode()
    expect(container.querySelector('.source[data-handleid="seq-source"]')).not.toBeNull()
    expect(container.querySelector('.target[data-handleid="seq-target"]')).not.toBeNull()
  })

  it('rings the header when highlighted and sits under the highlighted class', () => {
    const { container } = renderNode({ highlighted: true }, {}, 'c4-node-highlighted')
    expect(container.querySelector('.react-flow__node.c4-node-highlighted')).not.toBeNull()
    expect(screen.getByTestId('seq-participant-header').style.boxShadow).toContain('0 0 0 2px')
  })

  it('leaves the header unringed and lets the faded class dim the node', () => {
    const { container } = renderNode({ highlighted: false }, {}, 'c4-node-faded')
    expect(container.querySelector('.react-flow__node.c4-node-faded')).not.toBeNull()
    expect(screen.getByTestId('seq-participant-header').style.boxShadow).toBe('')
  })
})
