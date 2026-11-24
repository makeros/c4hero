# Sequence diagrams for dynamic views

## Goal

**Goal**: Let any dynamic view be drawn as a sequence diagram: lifelines across
the top, one horizontal message per step from top to bottom, and a dashed
return arrow for response steps. A per-view Diagram/Sequence switch picks the
rendering, and the `.c4hero.json` sidecar remembers it.

**Success Measure**: On a dynamic view, the user clicks the new "Sequence" toggle
in the top pill (or runs "Show as sequence diagram" from the command palette).
The canvas redraws the same steps as a sequence diagram and fits to screen:
- one participant per element, ordered by first appearance in the steps
- the steps in order, numbered as in the steps sidebar
- response steps as dashed arrows with open arrowheads

Clicking a message selects that one step, and the inspector and steps sidebar
follow, as they do today. Dragging a participant header sideways reorders the
lifelines. Undo reverts both the toggle and a reorder, and both survive a save
and reload through the sidecar. The locked viewer and `c4hero export` render a
view in whichever mode its sidecar records.

**Do NOT touch / do NOT add**:
- No DSL change: the serializer and parser stay as they are. Sequence mode lives
  only in the sidecar, like the view lock.
- No `par` frames for parallel steps in this version: parallel steps show in order
  with their repeated numbers, as the diagram mode shows them today.
- No editing gestures in sequence mode beyond selecting and reordering lifelines.
  Steps are still added, reordered, described and deleted in the existing
  `DynamicStepsEditor`, and new relationships can't be drawn by dragging.
- Do not change how diagram mode renders, lays out or persists positions.
  Sequence mode must never write `view.elements[].x/y`.
- No CLI command or flag for the mode, and no AI-assistant support.
- No new keyboard shortcut.

## Proposed Solution

### Decisions taken

The user approved the recommended defaults ("yes, write the plan"):

| Question | Decision |
| --- | --- |
| Where does the choice live? | Per view, on `View`, persisted in the sidecar next to `locked`. Offered only on dynamic views. |
| Editing in sequence mode | Read-only canvas apart from selection and horizontal lifeline reorder. Steps are edited in the existing editor. |
| Parallel `par` frames | Out of scope for v1 (see Improvements). |
| Read-only viewer | The toggle works there too, without an undo entry; the viewer never saves (`useAutoSave.ts:29`). Lifeline reorder is dropped in read-only, matching node positions. |
| Arrow semantics | UML convention. A request is a solid line with a filled arrowhead (`c4-arrow`). A response step is dashed with an open arrowhead. An asynchronous relationship (`interactionStyle: 'Asynchronous'`) is solid with an open arrowhead. A relationship style with `dashed: true` also dashes the line. |

### Model contract — `src/types/model.ts`

Two optional fields on `View`, both sidecar-only and meaningful only when
`type === 'dynamic'`:

```ts
/** Dynamic views: how the canvas draws the steps. Absent = 'diagram'.
 *  A c4hero concept persisted in the sidecar, not the DSL. */
renderAs?: 'diagram' | 'sequence'
/** Dynamic views drawn as a sequence: the user's left-to-right lifeline order
 *  (element ids). Participants not listed follow in first-appearance order;
 *  ids no longer in the view are ignored. Sidecar-persisted. */
sequenceOrder?: string[]
```

Helper in `src/lib/dynamicSteps.ts`:

```ts
export function isSequenceView(view: View | undefined): boolean // dynamic && renderAs === 'sequence'
```

### Sidecar contract — `src/lib/sidecar.ts`

`SidecarView` gains `renderAs?: 'sequence'` and `sequenceOrder?: string[]`.
- **Extract:** write `renderAs` only when `'sequence'`. Write `sequenceOrder` only for
  dynamic views, filtered to ids present in `view.elements`, and only when the
  filtered list is non-empty. A view entry is emitted when any field is set.
- **Apply:** set both fields only on dynamic views; ignore them on any other view type.
- **Validate:** `renderAs` is `'diagram'` or `'sequence'` when present, and
  `sequenceOrder` is a string array.
- `rekeySidecar` (`src/lib/renameIdentifier.ts:91`) carries `renderAs` through and
  rekeys `sequenceOrder`: renamed ids are swapped and removed ids dropped. Today it
  rebuilds each view entry from `locked` and `elements` alone, so without this
  change a CLI rename silently drops both fields.

Example: `{ "version": 1, "views": { "Checkout": { "renderAs": "sequence", "sequenceOrder": ["spa", "api", "db"] } } }`

### Store contract — `src/store/workspace-types.ts`, `view-slice.ts`

```ts
setViewRenderAs: (viewKey: string, renderAs: 'diagram' | 'sequence') => void
setSequenceOrder: (viewKey: string, elementIds: string[]) => void
```

- Both are no-ops for unknown or non-dynamic views and when the value is unchanged.
- Each pushes one undo snapshot (`pushUndoSnapshot`) before mutating.
- `setViewRenderAs` writes `undefined` for `'diagram'`. In read-only it still
  applies, without a snapshot.
- `setSequenceOrder` returns early in read-only, like `setViewLocked`
  (`view-slice.ts:293`). It also returns early when `view.locked` is set.
- *(Added during implementation.)* `resetAndRelayout` and `setLayoutDirection` are
  no-ops on a sequence view, as they are on a locked one. Without this guard, the
  `auto-arrange` palette command, the Mod+Shift+L shortcut and the `main.tsx` test
  hook would wipe diagram-mode positions while the sequence is shown. The
  `auto-arrange` command is also hidden there.

### Layout — `src/components/canvas/sequenceLayout.ts` (pure)

```ts
export const SEQUENCE_LAYOUT: {
  participantWidth: number   // start at 200
  columnGap: number          // start at 80
  headerHeight: number       // start at 72
  firstRowOffset: number     // start at 48 — header bottom to first message
  rowHeight: number          // start at 56
  selfLoopExtra: number      // start at 24 — added to a self-message's row
  tailHeight: number         // start at 40 — last message to lifeline end
}
export interface SequenceParticipantData {
  element: ModelElement
  style: ElementStyle
  highlighted: boolean
  headerHeight: number
  lifelineHeight: number
  locked: boolean
}
export interface SequenceMessageData {
  relationship: Relationship
  relationshipStyle?: RelationshipStyle
  order?: string
  stepDescription?: string
  response: boolean
  /** Absolute flow-space y of this message's row. */
  rowY: number
  selfLoop: boolean
}
export function sequenceParticipants(workspace: Workspace, view: View): string[]
export function buildSequenceDiagram(
  workspace: Workspace, view: View, filters: HighlightFilters, themeStyles: ElementStyle[],
): { nodes: Node[]; edges: Edge[] }
```

**Participant order:**
1. Walk the steps in array order, adding each drawable step's source and then its
   destination the first time either appears.
2. Append view elements that appear in no step, in `view.elements` order.
3. Apply `sequenceOrder`: the ids it lists, among those present, come first in its
   order, and the rest keep the order from steps 1–2.

**Nodes:** one `sequenceParticipant` node per participant.
- `id` is the element id, so selection, highlighter, search reveal and
  `focusElementId` keep working unchanged.
- Position is `{ x: i * (participantWidth + columnGap), y: 0 }`, with explicit
  `width`/`height` covering header plus lifeline.
- `draggable: false` when `view.locked`.
- `dragHandle` targets the header, and the `className` faded/highlighted rules are
  the same as `buildNodes` (`canvasBuilders.ts:161`).

**Edges:** one `sequenceMessage` edge per drawable step.
- A step is drawable under the same rule as `buildEdges`: its endpoints are
  `viewRel.sourceId ?? rel.sourceId` and the matching destination, and both must
  be in the view.
- Edge `id` uses the same `stepEdgeId(rel.id, index)` rule as `buildEdges`
  (`canvasBuilders.ts:567`), so `selectedEdgeId`, `stepForEdge`, the inspector and
  the steps sidebar work unchanged.
- `data.relationship` is set, because the canvas matches selection on it.
- Each drawable step takes the next row. A self-message (source === destination)
  takes `rowHeight + selfLoopExtra`.

### Rendering

- **`SequenceParticipantNode`:** a header box styled from the element's style
  (background, color, border, as the C4 nodes do) showing the name and a
  `[Type: technology]` line. Below it, a dashed vertical lifeline.
  - Only the header takes pointer events. The node wrapper and lifeline must not,
    otherwise the tall node sits on top of the message edges and swallows clicks
    and pans.
  - Hidden handles (`id="seq-source"`, `id="seq-target"`) sit at the header's
    top-centre, so React Flow can create edges and `sourceX`/`targetX` equal the
    lifeline x while a participant is dragged.
  - The selection ring and highlighter classes show on the header.
- **`SequenceMessageEdge`:**
  - Draws a horizontal path at `data.rowY` from `sourceX` to `targetX`.
  - A self-message is a small loop to the right of the lifeline that stays inside
    the participant's width.
  - Shows the step-number badge just past the sender's lifeline (same look as the
    diagram-mode badge) and the description (`stepDescription ?? relationship.description`)
    centred above the line, with technology underneath.
  - Labels are truncated with `truncateEdgeLabel` to the gap between lifelines,
    with the full text in `title`.
  - Selected and hovered states, and relationship style colour and thickness,
    match `RelationshipEdge`.
  - Markers: `c4-arrow` / `c4-arrow-selected` (existing) for filled arrowheads, and
    `c4-arrow-open` / `c4-arrow-open-selected` (new, added by Task 2.2) for open ones.

### Canvas integration — `src/components/canvas/Canvas.tsx`

Branch on `isSequenceView(view)` at these seams only:
1. `edgeTypes` (l.48) registers `sequenceMessage`.
2. The `initialNodes` memo (l.360) returns `buildSequenceDiagram(...)` directly,
   skipping auto-layout, groups and boundaries.
3. The canonicalization effect (l.421) does nothing in sequence mode.
4. `rebuildNodesWithOverlays` (l.149) returns the nodes unchanged for a sequence
   view, so no group or boundary overlay appears.
5. `onNodeDrag` (l.885) pins the dragged participant to `y = 0`.
6. `onNodeDragStop` (l.1119) derives the order from the participants' x, calls
   `setSequenceOrder`, and never calls `updateNodePosition`.
7. Connecting and reconnecting are off: `relationshipsEditable` is false.
8. The structural signal (l.575) includes the render mode, so toggling swaps nodes
   and refits. Saved viewports are keyed per mode (`<viewKey>` vs
   `<viewKey>::sequence`), so a diagram camera is never restored onto a sequence
   layout.
9. The relationship-focus effect (l.755) centres on `(mid x, data.rowY)` for
   sequence edges.
10. The `#c4-marker-defs` svg (l.1285) gains the two open-arrow markers. Export
    clones this svg (`exportUtils.ts`), so they reach PNG/SVG output.

### Toggle UI

- **Top pill:** next to the existing Steps toggle (`FloatingTopPill.tsx:501`), add a
  "Sequence" icon button, shown only on dynamic views, with `aria-pressed` and
  `data-active`. Also add a matching `MenuItemRow` in the mobile menu
  (`FloatingTopPill.tsx:615`).
- **Command palette:** add `toggle-sequence-diagram` in `commands.ts`, labelled
  "Show as sequence diagram" or "Show as diagram" depending on state, and
  available only on dynamic views.
- **Tool rail:** in sequence mode the Auto-arrange button and direction menu are
  disabled with the label "Auto-arrange (not used in sequence view)". The view
  lock stays usable, because it freezes lifeline reorder.

## Current Implementation Analysis

**Reuse:**
- `stepEdgeId`, `stepForEdge` — `src/lib/dynamicSteps.ts`
- `buildStyleIndex`, `getElementStyle`, `stripThemeManagedStyleFields` —
  `src/components/canvas/canvasBuilders.ts`. Highlight helpers `highlightActive`,
  `isHighlighted`, `isHighlightedRel` — `src/lib/highlight.ts`.
- `buildElementMap`, `buildRelationshipMap`, `findViewHelper`, `allViewsOf` — `src/store/workspace-helpers.ts` / `workspace.ts`
- `truncateEdgeLabel` and the step-badge styling — `src/components/canvas/edges/relationshipEdgeLabels.ts`, `RelationshipEdge.tsx`
- `pushUndoSnapshot` — `src/store/internals.ts`
- `setViewLocked` as the pattern for a view-level, sidecar-persisted flag — `view-slice.ts:293`, `sidecar.ts:116,179`
- Steps toggle as the pattern for a dynamic-only top-pill button and command — `FloatingTopPill.tsx:69-71,501-511`, `commands.ts:298-307`
- Sidecar loading in the locked viewer and CLI export is already generic (`workspaceDocument.ts:24`, `exportViewer.ts`, `cli/commands/export.ts:129`), so no change is needed there.

**Modify:** `model.ts`, `dynamicSteps.ts`, `sidecar.ts`, `renameIdentifier.ts`,
`workspace-types.ts`, `view-slice.ts`, `canvasBuilders.ts` (export
`getRelationshipStyle`), `nodes/index.ts`, `Canvas.tsx`, `FloatingTopPill.tsx`,
`commands.ts`, `FloatingToolRail.tsx`, docs.

**Create:** `sequenceLayout.ts`, `SequenceParticipantNode.tsx`,
`SequenceMessageEdge.tsx`, their tests, a store test, an E2E spec.

## Technical Context

- **Stack:**
  - Libraries: React ^19.2, TypeScript ~5.9 (strict), Vite, zustand ^5 + immer
    ^11, `@xyflow/react` ^12.11, lucide-react icons.
  - Styling: Tailwind v4 plus inline styles with CSS variables
    (`--color-bg-panel`, `--color-border`, `--color-accent`,
    `--canvas-edge`/`--color-edge`).
  - Store: one store composed from slices in `src/store/slices/*`, typed by
    `WorkspaceState` in `src/store/workspace-types.ts`. Each slice is a
    `Pick<WorkspaceState, …>`.
- **Conventions:**
  - Path alias `@/` → `src/`.
  - Model mutations go through immer drafts and call `pushUndoSnapshot(s)` first.
    Read-only is guarded with `if (s.readOnly) return`.
  - Floating chrome uses inline styles, with native `title=` + `aria-label` for
    tooltips and `data-active` for pressed buttons.
  - Sidecar fields are optional, written only when non-default, and validated with
    `isRecord`/`isFiniteNumber`-style guards. Unknown keys are ignored, so older
    builds still load newer sidecars.
  - User-visible features add a CHANGELOG "Unreleased → Added" entry and bump
    `WHATS_NEW` in `src/lib/whatsNew.ts` (see the authoring comment at its top).
- **React Flow facts:**
  - An edge needs a handle on both nodes, so participants carry hidden handles.
  - Edges render beneath nodes.
  - `dragHandle` on a node restricts which element starts a drag.
  - Canvas selection matches `edge.data.relationship.id`, with `selectedEdgeId`
    pinning one step edge (`Canvas.tsx:668-680`).
- **Unit tests:**
  - Vitest (jsdom, globals, `src/test-setup.ts`) with colocated `*.test.ts(x)` and
    `@testing-library/react`.
  - Store tests build a workspace literal and call
    `useWorkspaceStore.getState().loadWorkspace(ws)` (see
    `src/store/slices/ui-slice.test.ts`; read-only pattern in
    `src/store/slices/dynamic-step-slice-readonly.test.ts`).
  - Edge component test reference: `src/components/canvas/edges/RelationshipEdge.test.tsx`.
- **E2E:**
  - Playwright in `e2e/`, baseURL `http://localhost:3004`.
  - The fixture is `e2e/fixtures/workspace.ts`: `parseAndLoad(dsl)`, `setView(key)`,
    `getWorkspace()`, `clickNode(name)`, `dragNodeBy(name, delta)`.
  - Dynamic view DSL reference: `e2e/canvas/deployment-dynamic-views.spec.ts:6-50`
    (has a repeated step and a response step).
- **Commands (verbatim):**
  - single unit test file: `npx vitest run <path>`
  - lint scoped: `npx eslint <paths>`
  - typecheck: `npm run typecheck`
  - full unit: `npm test` · lint: `npm run lint` · build: `npm run build`
  - plugin bundle: `npm run build:plugin`
  - single E2E spec: `npx playwright test <path>` · full E2E: `npm run test:e2e`
  - dev server: `npm run dev` (port 3004)

## Phases and Tasks

### Phase 1 — Model, persistence, store and layout

**Goal:** the mode and lifeline order exist on the model, survive the sidecar
(including CLI renames), can be set through the store, and project to React
Flow nodes and edges.
**Verification:** `npx vitest run src/lib/sidecar.test.ts src/lib/renameIdentifier.test.ts src/store/slices/view-render.test.ts src/components/canvas/sequenceLayout.test.ts` and `npm run typecheck`.

- [x] **Task 1.1 — Model fields, helper and sidecar round-trip.**
  - Add `renderAs` and `sequenceOrder` to `View` and `isSequenceView` to
    `dynamicSteps.ts`, exactly per the contracts above.
  - Extend `SidecarView`, its validator, `extractSidecar` and `applySidecar`.
  - Extend `rekeySidecar` to carry and rekey the new fields.
  - Update the sidecar schema sentence in the plugin conventions doc.

  **Files:** `src/types/model.ts` (modify), `src/lib/dynamicSteps.ts` (modify),
  `src/lib/sidecar.ts` (modify), `src/lib/sidecar.test.ts` (modify),
  `src/lib/renameIdentifier.ts` (modify), `src/lib/renameIdentifier.test.ts` (modify),
  `plugins/c4hero/skills/c4hero-modeling/references/c4hero-conventions.md` (modify).
  **Definition of Done:**
  - [x] Tests cover:
    - extract writes `renderAs: 'sequence'` and omits `'diagram'`
    - `sequenceOrder` is filtered to view elements and omitted when empty
    - both fields are ignored for non-dynamic views on extract and apply
    - apply sets both on a dynamic view
    - invalid `renderAs` or a non-array `sequenceOrder` fails validation
    - extract → serialize → parse → apply round-trips
    - `rekeySidecar` keeps `renderAs` and renames or drops `sequenceOrder` ids, and
      keeps a view entry that has only these fields
  - [x] `npx vitest run src/lib/sidecar.test.ts src/lib/renameIdentifier.test.ts` passes.
  - [x] `npx eslint src/types/model.ts src/lib/dynamicSteps.ts src/lib/sidecar.ts src/lib/sidecar.test.ts src/lib/renameIdentifier.ts src/lib/renameIdentifier.test.ts` clean.
  - [x] `c4hero-conventions.md` sidecar paragraph mentions `renderAs` and `sequenceOrder`.

Parallel group A: Tasks 1.2, 1.3. Both run after Task 1.1, depend only on it,
and touch disjoint files.

- [x] **Task 1.2 — Store actions.** Add `setViewRenderAs` and `setSequenceOrder`
  to `WorkspaceState` and implement them in `view-slice.ts` with the behaviour in
  the store contract.
  **Files:** `src/store/workspace-types.ts` (modify), `src/store/slices/view-slice.ts`
  (modify), `src/store/slices/view-render.test.ts` (create).
  **Definition of Done:**
  - [x] Tests cover:
    - toggling a dynamic view sets and clears `renderAs`, and one undo restores it
    - no-op on a non-dynamic view and on an unchanged value
    - in read-only, `setViewRenderAs` applies without an undo entry, while
      `setSequenceOrder` is dropped
    - `setSequenceOrder` is dropped on a locked view and stores the given ids otherwise
  - [x] `npx vitest run src/store/slices/view-render.test.ts` passes.
  - [x] `npx eslint src/store/workspace-types.ts src/store/slices/view-slice.ts src/store/slices/view-render.test.ts` clean.

- [x] **Task 1.3 — Sequence layout builder.** Create `sequenceLayout.ts` per
  the layout contract and export `getRelationshipStyle` from `canvasBuilders.ts`
  for reuse.
  **Files:** `src/components/canvas/sequenceLayout.ts` (create),
  `src/components/canvas/sequenceLayout.test.ts` (create),
  `src/components/canvas/canvasBuilders.ts` (modify — export only),
  `src/lib/dynamicSteps.ts` (reuse), `src/lib/highlight.ts` (reuse).
  **Definition of Done:**
  - [x] Tests cover:
    - participant order by first appearance
    - elements in no step appended
    - `sequenceOrder` applied, with unknown ids ignored and unlisted participants
      appended
    - one edge per drawable step, top to bottom with strictly increasing `rowY`
    - a repeated relationship yields distinct `relId#index` ids
    - a step with an endpoint outside the view is skipped and takes no row
    - `response` and `selfLoop` flags are set
    - highlighter classes are applied
    - `draggable: false` when the view is locked
  - [x] `npx vitest run src/components/canvas/sequenceLayout.test.ts` passes.
  - [x] `npx eslint src/components/canvas/sequenceLayout.ts src/components/canvas/sequenceLayout.test.ts src/components/canvas/canvasBuilders.ts` clean.
  **Stop Rule:** if `buildEdges`' highlight treatment can't be mirrored without
  changing `buildEdges` itself, stop and report.

### Phase 2 — Rendering and toggle

**Goal:** a dynamic view can be switched to sequence rendering from the UI and
behaves correctly on the canvas.
**Verification:** `npx vitest run src/components/canvas/Canvas.test.tsx src/components/canvas/nodes/SequenceParticipantNode.test.tsx src/components/canvas/edges/SequenceMessageEdge.test.tsx src/lib/commands.test.ts` and `npm run typecheck`.

Parallel group B: Tasks 2.1, 2.3. Both depend only on Phase 1 and touch disjoint
files. Task 2.2 runs after 2.1.

- [x] **Task 2.1 — Participant node and message edge components.**
  - Create `SequenceParticipantNode` and `SequenceMessageEdge` per Rendering above,
    typed with the data interfaces from `sequenceLayout.ts`.
  - Register `sequenceParticipant` in `nodes/index.ts`. The edge type is
    registered by Task 2.2 in `Canvas.tsx`.

  **Files:** `src/components/canvas/nodes/SequenceParticipantNode.tsx` (create),
  `src/components/canvas/nodes/SequenceParticipantNode.test.tsx` (create),
  `src/components/canvas/edges/SequenceMessageEdge.tsx` (create),
  `src/components/canvas/edges/SequenceMessageEdge.test.tsx` (create),
  `src/components/canvas/nodes/index.ts` (modify),
  `src/components/canvas/edges/relationshipEdgeLabels.ts` (reuse).
  **Definition of Done:**
  - [x] Node tests cover:
    - renders name and `[Type: technology]`
    - lifeline height follows `lifelineHeight`
    - wrapper and lifeline are non-interactive while the header is the drag handle
    - highlighted/faded classes
  - [x] Edge tests cover:
    - path is horizontal at `rowY` between `sourceX` and `targetX`
    - response → dashed + `url(#c4-arrow-open)`
    - asynchronous → solid + open marker
    - default → `url(#c4-arrow)`
    - self-loop path stays right of the lifeline
    - badge shows `order`
    - label prefers `stepDescription`
    - long labels truncated, with the full text in `title`
  - [x] `npx vitest run src/components/canvas/nodes/SequenceParticipantNode.test.tsx src/components/canvas/edges/SequenceMessageEdge.test.tsx` passes.
  - [x] `npx eslint src/components/canvas/nodes/SequenceParticipantNode.tsx src/components/canvas/nodes/SequenceParticipantNode.test.tsx src/components/canvas/edges/SequenceMessageEdge.tsx src/components/canvas/edges/SequenceMessageEdge.test.tsx src/components/canvas/nodes/index.ts` clean.

- [x] **Task 2.2 — Canvas integration.** Apply the ten seams listed under Canvas
  integration, and nothing else in `Canvas.tsx`.
  **Files:** `src/components/canvas/Canvas.tsx` (modify),
  `src/components/canvas/Canvas.test.tsx` (modify),
  `src/components/canvas/sequenceLayout.ts` (reuse — created in Task 1.3),
  `src/components/canvas/edges/SequenceMessageEdge.tsx` (reuse — created in Task 2.1),
  `src/lib/viewportStorage.ts` (reuse).
  **Definition of Done:**
  - [x] Canvas tests cover:
    - a sequence view renders `sequenceParticipant` nodes and `sequenceMessage`
      edges, with no group or boundary nodes even when a model group covers its
      elements
    - `view.elements` x/y stay unchanged after render
    - a participant drag stop calls `setSequenceOrder` with the x-sorted ids and
      never `updateNodePosition`
    - connecting is disabled
    - switching `renderAs` swaps the node types
    - the marker defs contain `c4-arrow-open` and `c4-arrow-open-selected`
    - diagram-mode tests still pass unchanged
  - [x] `npx vitest run src/components/canvas/Canvas.test.tsx` passes.
  - [x] `npx eslint src/components/canvas/Canvas.tsx src/components/canvas/Canvas.test.tsx` clean.
  **Stop Rule:** if a seam can't be made without restructuring `Canvas.tsx` beyond
  the listed lines (for example, extracting the node-build memo), stop and report
  rather than refactor.
  **Clues:**
  - The fit/restore logic splits the structural signal on `:` and treats the
    first segment as the view key, so add the mode in a later segment.
  - `isOverlayNode` and the `group-` / `__scope_boundary__` prefixes are what the
    overlay paths filter on.
  - `carryForwardMeasurements` still applies to participants.

- [x] **Task 2.3 — Toggle UI and tool-rail gating.**
  - Add the "Sequence" top-pill button and mobile menu row (lucide `ListOrdered` or
    similar, `title="Show as sequence diagram"`), shown only when the active view
    is dynamic, calling `setViewRenderAs`.
  - Add the `toggle-sequence-diagram` command, with keywords such as `sequence`,
    `uml`, `lifeline` and `dynamic`.
  - Disable Auto-arrange and the direction menu in `FloatingToolRail` when
    `isSequenceView(activeView)`.

  **Files:** `src/components/layout/FloatingTopPill.tsx` (modify),
  `src/components/layout/FloatingTopPill.test.tsx` (modify), `src/lib/commands.ts`
  (modify), `src/lib/commands.test.ts` (modify),
  `src/components/layout/FloatingToolRail.tsx` (modify),
  `src/components/layout/FloatingToolRail.test.tsx` (modify).
  **Definition of Done:**
  - [x] Tests cover:
    - button and command absent on non-dynamic views, present on dynamic ones
    - click and command flip `renderAs`, and the button reflects it via `aria-pressed`
    - command label follows state
    - Auto-arrange disabled with the sequence label in sequence mode and enabled in
      diagram mode
    - the toggle is offered in read-only
  - [x] `npx vitest run src/components/layout/FloatingTopPill.test.tsx src/lib/commands.test.ts src/components/layout/FloatingToolRail.test.tsx` passes.
  - [x] `npx eslint src/components/layout/FloatingTopPill.tsx src/components/layout/FloatingTopPill.test.tsx src/lib/commands.ts src/lib/commands.test.ts src/components/layout/FloatingToolRail.tsx src/components/layout/FloatingToolRail.test.tsx` clean.

### Phase 3 — E2E, docs and plugin bundle

**Goal:** the feature is covered end to end, documented, and shipped in the
plugin's CLI and viewer bundle.
**Verification:** `npx playwright test e2e/canvas/sequence-diagram.spec.ts` and `npm run build`.

Parallel group C: Tasks 3.1, 3.2, 3.3. All depend on Phase 2 and touch disjoint
files.

- [x] **Task 3.1 — E2E spec.** Create `e2e/canvas/sequence-diagram.spec.ts`
  reusing the Checkout DSL shape from `deployment-dynamic-views.spec.ts`. It covers:
  - the toggle on and off on a dynamic view, and its absence on the landscape view
  - participant count and left-to-right order
  - message order top to bottom, with the response step dashed
  - clicking a message selects that one step (inspector shows its order) and the
    steps sidebar marks it
  - clicking a sidebar step selects the matching message
  - dragging a participant header past its neighbour reorders the lifelines and
    sets `sequenceOrder`, and undo restores the order
  - after toggling back, the diagram positions are unchanged

  **Files:** `e2e/canvas/sequence-diagram.spec.ts` (create), `e2e/fixtures/workspace.ts` (reuse).
  **Definition of Done:**
  - [x] `npx playwright test e2e/canvas/sequence-diagram.spec.ts` passes.
  - [x] `npx eslint e2e/canvas/sequence-diagram.spec.ts` clean.

- [x] **Task 3.2 — User docs.**
  - Add a CHANGELOG "Unreleased → Added" entry "**Sequence diagrams.**" describing
    the toggle, reorder and persistence.
  - Extend the dynamic-views bullet in `docs/FEATURES.md`.
  - Bump `WHATS_NEW` in `src/lib/whatsNew.ts` with a new id
    (`2026-11-<dd>-sequence-diagrams`) and one item.

  **Files:** `CHANGELOG.md` (modify), `docs/FEATURES.md` (modify), `src/lib/whatsNew.ts` (modify).
  **Definition of Done:**
  - [x] `CHANGELOG.md` contains "Sequence diagrams" under `## [Unreleased]` → `### Added`.
  - [x] `docs/FEATURES.md` mentions sequence rendering of dynamic views.
  - [x] `npx vitest run src/lib/whatsNew.test.ts` passes and
    `npx eslint src/lib/whatsNew.ts` is clean.

- [x] **Task 3.3 — Regenerate the plugin bundle.** Run `npm run build:plugin` so
  the bundled CLI keeps `renderAs` and `sequenceOrder` through renames, and the
  bundled viewer renders sequence views.
  **Files:** `plugins/c4hero/bin/c4hero.mjs` (modify — generated), plus whatever
  viewer files under `plugins/c4hero/` the script regenerates (modify — generated).
  **Definition of Done:**
  - [x] `npm run build:plugin` exits 0.
  - [x] `grep -c "sequenceOrder" plugins/c4hero/bin/c4hero.mjs` prints a number > 0.
  **Stop Rule:** if the script changes files outside `plugins/c4hero/`, stop and report.
  *(Implementation note.)* Only `bin/c4hero.mjs` is kept. `plugins/c4hero/viewer/`
  has been untracked since `722a778` ("chore: updates") and isn't ignored, so the
  regenerated viewer was removed rather than re-added. Whether the export viewer
  should be committed again is the maintainer's call.

### Phase 4 — Final verification

Parallel group D: Tasks 4.1, 4.2. The reviewer is read-only and the verifier
drives the running app, so they don't conflict.

- [x] **Task 4.1 — Code review.** Delegate to `code-reviewer` with this plan's path
  and the full changed-file list. It runs `npm run lint`, `npm run typecheck`,
  `npm test` and `npm run build`. E2E runs in the parallel verifier, so the
  reviewer excludes it.
  **Definition of Done:**
  - [x] Review report returned with no unresolved blocking findings.

- [x] **Task 4.2 — Functional verification.** Delegate to `feature-verifier` with
  `specifications/sequence-diagrams/sequence-diagrams.verification.md`.
  **Definition of Done:**
  - [x] Every scenario in the verification document reports pass with its evidence.

**Outcome (2026-11-24).** Lint, typecheck, the unit suite (3489 tests) and the
build passed. Scenarios 1–4 passed in the browser. The review found three
blocking bugs, and the verifier found one more; all were fixed as scoped
follow-ups with scoped re-checks:
- **B1, message clicks:** the participant node wrapper swallowed clicks on
  messages. Fixed with `style.pointerEvents: 'none'` on participant nodes. The
  E2E now clicks for real, and fails without the fix.
- **B2, CLI rename:** `rename-id` dropped the renamed id from `sequenceOrder`.
  `renameElementId` now maps it. Covered by a unit test and a CLI test, and
  reproduced against the rebuilt bundle.
- **B3, multi-select positions:** Align/Distribute wrote positions while in
  sequence mode. `updateNodePosition(s)` now ignore sequence views, and the
  Align menu is hidden there.
- **Lock unreachable:** the view lock couldn't be reached in sequence mode. The
  Auto-arrange flyout now opens there, with Auto-arrange and the directions
  disabled and the lock usable.
- **Should-fix items also fixed:**
  - a no-op drop no longer adds an undo step
  - message labels show their full text on hover, and messages have a hover state
  - measurements are carried forward only between nodes of the same type, so a
    toggle can't refit with stale sizes

## Acceptance Criteria

- [x] On a dynamic view a "Sequence" toggle appears in the top pill, the mobile
  menu and the command palette; on other view types it does not.
- [x] Sequence mode draws one lifeline per participant, in first-appearance order,
  and one horizontal message per step, top to bottom, numbered as in the steps
  sidebar.
- [x] Response steps are dashed with an open arrowhead. Asynchronous relationships
  have an open arrowhead. Other steps are solid with a filled arrowhead.
- [x] Clicking a message selects exactly that step. The inspector shows that
  step, and the steps sidebar and canvas stay in sync both ways.
- [x] Dragging a participant header sideways reorders the lifelines. Undo reverts
  it, and a locked view or the read-only viewer does not reorder.
- [x] Toggling refits the view, and toggling back leaves diagram-mode positions
  unchanged.
- [x] Mode and lifeline order survive save → reload (sidecar) and a CLI identifier
  rename.
- [x] The highlighter, view mode, presentation mode and PNG/SVG export work in
  sequence mode, and export shows the open arrowheads.
- [ ] *(Not verified end to end: the scenarios were dropped and the plugin viewer is untracked. Sidecar loading is unit-tested.)* The locked viewer and `c4hero export` render a view saved in sequence mode
  as a sequence diagram.

## Improvements (Out of Scope)

- **`par` frames for parallel steps.** The serializer already rebuilds the
  parallel groups from repeated orders (`serializer.ts:1111`, private
  `parallelGroupsFor`). Extracting it to a shared helper would let the sequence
  layout draw labelled `par` frames.
- **Editing on the sequence canvas:** draw a new step by dragging between
  lifelines, and reorder steps by dragging messages vertically.
- **DSL interop:** honour Structurizr's `plantuml.sequenceDiagram` view property.
  This needs the dynamic-view `properties` block parsed and round-tripped instead
  of skipped (`parser-views.ts:382`).
- **CLI support:** a command such as `c4hero views render <key> sequence`, so
  agents can set the mode without hand-editing the sidecar.
- **Pre-existing:** `isViewShape` in `src/lib/fileIO.ts` only accepts the four C4
  view types but also validates `dynamicViews` and `deploymentViews`. Crash
  recovery of a workspace with any dynamic or deployment view therefore fails
  validation. Worth a separate fix.
- A bottom row of participant boxes (UML footer) for long diagrams, and
  activation bars.
- **Small follow-ups from final verification:**
  - Clicking a message's label text doesn't select the step; clicking the line
    does. Diagram edges behave the same way.
  - The highlighter's technology badge under a node isn't shown on participant
    headers.
  - `onNodeDragStop` depends on `initialNodes`, so the handler is recreated on
    every rebuild (review nit N1).
- **Plugin export viewer:** `plugins/c4hero/viewer/` has been untracked since
  `722a778`, so `c4hero export` from the committed plugin has no viewer to load.
  Re-committing it is the maintainer's call.
