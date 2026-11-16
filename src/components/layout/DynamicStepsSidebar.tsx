import { useCallback, useEffect, useMemo } from 'react'
import { X, CornerUpLeft, ArrowRight } from 'lucide-react'
import { useWorkspaceStore, getActiveView, buildElementMap } from '@/store/workspace'
import { useSettingsStore, toggleRightSidebar } from '@/store/settings'
import { useBreakpoint } from '@/hooks/useBreakpoint'
import { stepEdgeId, stepForEdge } from '@/lib/dynamicSteps'

/** Same inset variable the documents sidebar uses, so the canvas and floating
 *  chrome (inspector, bottom strip, zoom HUD…) make room for whichever right
 *  sidebar is docked. The two are mutually exclusive (toggleRightSidebar). */
const CSS_VAR = '--docs-sidebar-w'
const WIDTH = 340

/** Ordered list of the active dynamic view's interaction steps. Clicking a
 *  step selects that exact step edge on the canvas (and opens the inspector
 *  on it). Renders only while a dynamic view is active. */
export default function DynamicStepsSidebar() {
  const workspace = useWorkspaceStore((s) => s.workspace)
  const presentationMode = useWorkspaceStore((s) => s.presentationMode)
  const activeViewKey = useWorkspaceStore((s) => s.activeViewKey)
  const selectedRelId = useWorkspaceStore((s) => s.selectedRelationshipId)
  const selectedEdgeId = useWorkspaceStore((s) => s.selectedEdgeId)
  const selectRelationship = useWorkspaceStore((s) => s.selectRelationship)
  const open = useSettingsStore((s) => s.stepsSidebarOpen)
  const isMobile = useBreakpoint() === 'mobile'

  const view = workspace && activeViewKey ? getActiveView(workspace, activeViewKey) : undefined
  const visible = !!view && view.type === 'dynamic' && open && !presentationMode

  const elementMap = useMemo(() => (workspace ? buildElementMap(workspace) : new Map()), [workspace])
  const relById = useMemo(
    () => new Map((workspace?.model.relationships ?? []).map((r) => [r.id, r])),
    [workspace],
  )

  // Set only while docked (desktop); the mobile overlay must not shrink the
  // canvas underneath it. Only removes what it set — see DocumentsSidebar.
  useEffect(() => {
    if (!visible || isMobile) return undefined
    const root = document.documentElement
    root.style.setProperty(CSS_VAR, `${WIDTH}px`)
    return () => { root.style.removeProperty(CSS_VAR) }
  }, [visible, isMobile])

  const handleClose = useCallback(() => {
    toggleRightSidebar('steps', false)
    const toggle = document.querySelector<HTMLElement>('[data-steps-toggle]')
    ;(toggle ?? document.getElementById('c4hero-canvas'))?.focus()
  }, [])

  if (!visible || !view) return null

  // A clicked edge pins one step; a selection without one (inspector, search)
  // marks every step of the selected relationship — mirrors the canvas.
  const pinned = stepForEdge(view, selectedRelId, selectedEdgeId)
  const isSelected = (relId: string, index: number) =>
    pinned ? pinned.index === index : relId === selectedRelId

  const nameOf = (id: string | undefined) => (id ? elementMap.get(id)?.name ?? id : '?')

  return (
    <aside
      aria-label="Dynamic view steps"
      data-canvas-chrome="steps-sidebar"
      style={{
        position: 'fixed',
        top: 0,
        bottom: 0,
        right: 0,
        zIndex: 50,
        width: isMobile ? '100vw' : WIDTH,
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--color-bg-panel)',
        borderLeft: '1px solid var(--color-border)',
        boxShadow: '-16px 0 64px rgba(0,0,0,0.6)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '14px 14px 12px 16px',
          borderBottom: '1px solid var(--color-border)',
          flex: 'none',
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--color-text-primary)' }}>
            Steps{view.relationships.length > 0 ? ` (${view.relationships.length})` : ''}
          </div>
          <div
            style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            title={view.title ?? view.key}
          >
            {view.title ?? view.key}
          </div>
        </div>
        <button className="btn-icon" title="Close" aria-label="Close steps sidebar" onClick={handleClose}>
          <X size={14} />
        </button>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '6px 10px 14px' }}>
        {view.relationships.length === 0 ? (
          <div style={{ padding: '28px 12px', fontSize: 'var(--text-sm)', color: 'var(--color-text-muted)', textAlign: 'center', lineHeight: 1.5 }}>
            This view has no steps yet.
          </div>
        ) : (
          <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {view.relationships.map((step, index) => {
              const rel = relById.get(step.id)
              const from = step.sourceId ?? (step.response ? rel?.destinationId : rel?.sourceId)
              const to = step.destinationId ?? (step.response ? rel?.sourceId : rel?.destinationId)
              const description = step.description ?? rel?.description
              const selected = isSelected(step.id, index)
              return (
                <li key={`${step.id}#${index}`}>
                  <button
                    type="button"
                    data-step-index={index}
                    aria-current={selected ? 'true' : undefined}
                    onClick={() => {
                      selectRelationship(step.id, step.order !== undefined ? stepEdgeId(step.id, index) : undefined)
                      // The mobile overlay covers the canvas — get out of the way.
                      if (isMobile) toggleRightSidebar('steps', false)
                    }}
                    className="flyout-item"
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                      width: '100%',
                      textAlign: 'left',
                      padding: '10px 8px',
                      marginBottom: 2,
                      borderRadius: 8,
                      border: '1px solid',
                      borderColor: selected ? 'var(--color-accent)' : 'transparent',
                      background: selected ? 'var(--color-accent-active)' : 'transparent',
                      cursor: 'pointer',
                    }}
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        flex: 'none',
                        minWidth: 22,
                        height: 22,
                        padding: '0 5px',
                        borderRadius: 11,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 11,
                        fontWeight: 700,
                        background: selected ? 'var(--color-accent)' : 'var(--color-surface-3)',
                        color: selected ? 'var(--color-bg-primary)' : 'var(--color-text-secondary)',
                      }}
                    >
                      {step.order ?? index + 1}
                    </span>
                    <span style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 13, fontWeight: 600, color: 'var(--color-text-primary)', minWidth: 0 }}>
                        {step.response && <CornerUpLeft size={11} style={{ flex: 'none', color: 'var(--color-text-muted)' }} aria-label="Response" />}
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nameOf(from)}</span>
                        <ArrowRight size={11} style={{ flex: 'none', color: 'var(--color-text-muted)' }} aria-hidden="true" />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nameOf(to)}</span>
                      </span>
                      <span
                        style={{
                          fontSize: 'var(--text-sm)',
                          color: description ? 'var(--color-text-secondary)' : 'var(--color-text-muted)',
                          fontStyle: description ? 'normal' : 'italic',
                          lineHeight: 1.4,
                        }}
                      >
                        {description || 'No description'}
                      </span>
                      {rel?.technology && (
                        <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>{rel.technology}</span>
                      )}
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>
        )}
      </div>
    </aside>
  )
}
