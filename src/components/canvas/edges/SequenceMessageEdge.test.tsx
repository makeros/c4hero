import { fireEvent, render, screen } from '@testing-library/react'
import { Position } from '@xyflow/react'
import SequenceMessageEdge from './SequenceMessageEdge'
import type { SequenceMessageData } from '../sequenceLayout'

vi.mock('@xyflow/react', async () => {
  const actual = await vi.importActual<typeof import('@xyflow/react')>('@xyflow/react')
  return {
    ...actual,
    BaseEdge: ({ id, path, markerEnd, style }: { id: string; path: string; markerEnd?: string; style?: React.CSSProperties }) => (
      <path data-testid={id} d={path} data-marker-end={markerEnd} style={style} />
    ),
    EdgeLabelRenderer: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  }
})

const relationship = {
  id: 'rel-1',
  sourceId: 'a',
  destinationId: 'b',
  description: 'Fetches profile',
  technology: 'HTTPS',
  tags: ['Relationship'],
  properties: {},
} as unknown as SequenceMessageData['relationship']

function renderEdge(data: Partial<SequenceMessageData> = {}, props: { sourceX?: number; targetX?: number; selected?: boolean } = {}) {
  const { container } = render(
    <svg>
      <SequenceMessageEdge
        id="edge-1"
        sourceX={props.sourceX ?? 100}
        sourceY={0}
        targetX={props.targetX ?? 380}
        targetY={0}
        sourcePosition={Position.Top}
        targetPosition={Position.Top}
        selected={props.selected ?? false}
        data={{ relationship, response: false, rowY: 120, selfLoop: false, highlighted: false, ...data }}
      />
    </svg>,
  )
  return { container, path: screen.getByTestId('edge-1') }
}

describe('SequenceMessageEdge', () => {
  it('draws a horizontal path at rowY between sourceX and targetX', () => {
    const { path } = renderEdge()
    expect(path.getAttribute('d')).toBe('M 100 120 H 380')
  })

  it('uses the filled arrow and a solid line by default', () => {
    const { path } = renderEdge()
    expect(path.getAttribute('data-marker-end')).toBe('url(#c4-arrow)')
    expect(path.style.strokeDasharray).toBe('')
  })

  it('uses the selected arrow when selected', () => {
    const { path } = renderEdge({}, { selected: true })
    expect(path.getAttribute('data-marker-end')).toBe('url(#c4-arrow-selected)')
  })

  it('draws responses dashed with the open arrow', () => {
    const { path } = renderEdge({ response: true })
    expect(path.getAttribute('data-marker-end')).toBe('url(#c4-arrow-open)')
    expect(path.style.strokeDasharray).not.toBe('')
  })

  it('draws asynchronous messages solid with the open arrow', () => {
    const { path } = renderEdge({ relationship: { ...relationship, interactionStyle: 'Asynchronous' } as never })
    expect(path.getAttribute('data-marker-end')).toBe('url(#c4-arrow-open)')
    expect(path.style.strokeDasharray).toBe('')
  })

  it('keeps a self-loop right of the lifeline and within the row slot', () => {
    const { path } = renderEdge({ selfLoop: true }, { sourceX: 100, targetX: 100 })
    const d = path.getAttribute('d')!
    expect(d).toBe('M 100 120 H 148 V 144 H 100')
    const xs = [...d.matchAll(/[MH] (\d+)/g)].map((m) => Number(m[1]))
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(100)
  })

  it('shows the step order in the badge', () => {
    renderEdge({ order: '3' })
    expect(screen.getByLabelText('Step 3').textContent).toBe('3')
  })

  it('prefers the step description over the relationship description', () => {
    renderEdge({ stepDescription: 'Loads the profile' })
    expect(screen.getByText('Loads the profile')).toBeTruthy()
    expect(screen.queryByText('Fetches profile')).toBeNull()
    expect(screen.getByText('HTTPS')).toBeTruthy()
  })

  it('truncates long labels and keeps the full text in the title', () => {
    const long = 'Synchronizes customer profile changes across all downstream systems'
    renderEdge({ stepDescription: long }, { sourceX: 100, targetX: 220 })
    const label = screen.getByTitle(long)
    expect(label.textContent).not.toBe(long)
    expect(label.textContent!.endsWith('…')).toBe(true)
  })

  it('lets the truncated label text receive pointer events so its title tooltip shows', () => {
    renderEdge({}, { sourceX: 100, targetX: 130 })
    const text = screen.getByText(/Fetches|…/, { selector: '[title="Fetches profile"]' })
    expect(text.style.pointerEvents).toBe('auto')
    expect(text.getAttribute('title')).toBe('Fetches profile')
  })

  it('highlights the line while hovered', () => {
    const { path } = renderEdge()
    expect(path.style.strokeWidth).toBe('1.5')
    fireEvent.mouseEnter(screen.getByText('Fetches profile'))
    expect(path.style.strokeWidth).toBe('2')
    fireEvent.mouseLeave(screen.getByText('Fetches profile'))
    expect(path.style.strokeWidth).toBe('1.5')
  })
})
