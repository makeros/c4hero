# Sequence diagrams — Verification

Plan: specifications/sequence-diagrams/sequence-diagrams.plan.md
App: c4hero web app (Vite dev server)

## Environment

- Dev server: http://localhost:3004 (pinned). Start it with `npm run dev`, or reuse
  it if it is already running.
- No credentials needed.

## Seeding

Load this workspace in the browser console with
`window.__testParseAndLoad(dsl)`, the hook the E2E fixture uses (see
`e2e/fixtures/workspace.ts`), then open the `Checkout` view.

```
workspace "Seq" {
  model {
    user = person "User"
    shop = softwareSystem "Web Shop" {
      spa = container "Storefront SPA"
      api = container "Shop API"
      db = container "Shop DB" "" "PostgreSQL"
      queue = container "Mail Queue"
      spa -> api "Submits order" "JSON/HTTPS"
      api -> db "Persists order" "SQL"
      api -> queue "Enqueues receipt" {
        properties { "c4hero.interactionStyle" "Asynchronous" }
      }
    }
    user -> spa "Uses"
  }
  views {
    systemLandscape landscape "Landscape" { include * }
    dynamic shop "Checkout" {
      spa -> api "Submits order"
      api -> db "Persists order"
      api -> queue "Enqueues receipt"
      api -> spa "Returns confirmation"
      spa -> api "Retries on timeout"
      autolayout lr
    }
  }
}
```

The `c4hero.interactionStyle` property is how c4hero stores the asynchronous
style in the DSL (`src/lib/dsl/parser-relationship.ts:189`). After loading,
confirm `queue`'s incoming relationship has `interactionStyle: "Asynchronous"`
via `window.__testGetWorkspace()`.

## Scenarios

### 1. [BROWSER] Toggle and rendering

- **Landscape view:** the top pill shows no "Sequence" toggle, and the command
  palette has no "Show as sequence diagram".
- **Checkout view:** take a screenshot in diagram mode, then click the "Sequence"
  toggle.
- **Expected in sequence mode:**
  - The view fits to screen.
  - There are four lifelines, left to right: Storefront SPA, Shop API, Shop DB,
    Mail Queue.
  - Five messages run top to bottom, numbered 1–5:
    - step 4 ("Returns confirmation", Shop API → Storefront SPA) is dashed with an
      open arrowhead
    - step 3 (async) is solid with an open arrowhead
    - the others are solid with filled arrowheads
  - No group or boundary box is drawn.
- **Toggle back:** the diagram matches the first screenshot, with node positions
  unchanged.
- Evidence: examined screenshots of the diagram, sequence and diagram-again states,
  plus the palette search showing the command only on Checkout.

### 2. [BROWSER] Selection stays in sync

- Open the steps sidebar. Click message 5 ("Retries on timeout") on the canvas.
- Expect: only message 5 is highlighted, not step 1, even though it shares step 1's
  relationship. The inspector shows step 5, and the sidebar marks step 5.
- Click step 1 in the sidebar. Expect message 1 alone highlighted on the canvas.
- Click the Shop DB participant header. Expect the inspector to show the Shop DB
  element.
- Evidence: an examined screenshot after each click.

### 3. [BROWSER] Lifeline reorder, undo and lock

- Drag the Shop DB header left, past Shop API.
- Expect: the lifelines snap to Storefront SPA, Shop DB, Shop API, Mail Queue, and
  the messages follow their lifelines.
  `window.__testGetWorkspace()` shows that view's `sequenceOrder` in the new order.
- Press undo (Cmd/Ctrl+Z) and expect the original order to come back.
- Lock the view from the tool rail, then try the same drag.
- Expect: nothing moves, and Auto-arrange shows as disabled
  ("Auto-arrange (not used in sequence view)").
- Evidence: an examined screenshot after the drag, after undo, and after the locked
  drag attempt, plus the `sequenceOrder` value.

### 4. [BROWSER] Highlighter, view mode and export

- Open the highlighter and select the technology "PostgreSQL".
- Expect: Shop DB is emphasised, other participants fade, and the messages follow
  the highlighter as they do in diagram mode.
- Clear the highlight.
- Turn on view mode (eye icon). Expect a drag on a participant header to pan the
  canvas instead of reordering.
- Export PNG and SVG from the app.
- Expect: both files show the sequence diagram, including the dashed response and
  the open arrowheads.
- Evidence: examined screenshots of the highlighter and view mode, plus the
  examined exported PNG and SVG.

## Pass criteria

| Scenario | Passes when |
| --- | --- |
| 1 | Rendering matches the expected lifelines, message order and arrow styles, the toggle shows only on the dynamic view, and diagram positions are unchanged after toggling back. |
| 2 | Single-step selection stays in sync across canvas, inspector and sidebar, in both directions. |
| 3 | Reorder snaps and persists to `sequenceOrder`, undo restores it, and a locked view blocks it. |
| 4 | The highlighter and view mode behave as in diagram mode, and both exports show the sequence with correct markers. |

**Report shape:** pass/fail per scenario with its evidence, then any blockers
quoted verbatim. State a clean run plainly.

## Boundaries

- Never fix code.
- The dev server URL is pinned: don't switch ports or start another server.
- If a precondition is missing (for example, the seed DSL fails to load), stop
  and report it instead of working around it.
