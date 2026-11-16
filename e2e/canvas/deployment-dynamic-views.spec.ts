import { test, expect } from '../fixtures/workspace'

/** Both new view types in one workspace: a deployment environment with a
 *  nested single-child chain (the boundary-containment regression shape) and
 *  a dynamic view with a repeated step and a response step. */
const DSL = `workspace "Complete" {
  model {
    user = person "User"
    shop = softwareSystem "Web Shop" {
      spa = container "Storefront SPA"
      api = container "Shop API"
      db = container "Shop DB"
      spa -> api "Submits order"
      api -> db "Persists order"
    }
    user -> spa "Uses"

    deploymentEnvironment "Live" {
      deploymentNode "AWS" "" "Amazon Web Services" {
        deploymentNode "eu-west-1" "" "AWS region" {
          lb = infrastructureNode "Load Balancer" "Routes" "ELB"
          deploymentNode "App Server" "" "Ubuntu" "" 3 {
            liveApi = containerInstance api
          }
          deploymentNode "DB Server" "" "Ubuntu" {
            liveDb = containerInstance db
          }
        }
      }
      lb -> liveApi "Forwards to"
    }
  }
  views {
    systemLandscape landscape "Landscape" {
      include *
      autolayout tb
    }
    deployment * "Live" "LiveAll" {
      include *
      autolayout lr
    }
    dynamic shop "Checkout" {
      spa -> api "Submits order"
      api -> db "Persists order"
      api -> spa "Returns confirmation"
      spa -> api "Retries on timeout"
      autolayout lr
    }
  }
}`

test.describe('Deployment views', () => {
  test('renders instances inside nested deployment-node boundaries', async ({ workspace }) => {
    await workspace.parseAndLoad(DSL)

    const views = await workspace.getViews()
    const deployment = views.find((v) => v.key === 'LiveAll')
    expect(deployment).toBeTruthy()
    await workspace.setView('LiveAll')

    // Content nodes: the two container instances + the infrastructure node,
    // identified by their deployment-element ids.
    for (const id of ['liveApi', 'liveDb', 'lb']) {
      await expect(workspace.page.locator(`.react-flow__node[data-id="${id}"]`)).toBeVisible()
    }

    // Nested boundaries: AWS wraps eu-west-1 wraps the servers. Boundary ids
    // are __scope_boundary__<deploymentNodeId>; resolve ids from the store.
    const boundaryBoxes = await workspace.page.evaluate(() => {
      const boxes: Record<string, { x: number; y: number; w: number; h: number }> = {}
      for (const el of document.querySelectorAll('.react-flow__node')) {
        const id = el.getAttribute('data-id') ?? ''
        if (!id.startsWith('__scope_boundary__')) continue
        const r = (el as HTMLElement).getBoundingClientRect()
        boxes[id] = { x: r.x, y: r.y, w: r.width, h: r.height }
      }
      return boxes
    })
    const rects = Object.values(boundaryBoxes)
    // AWS, eu-west-1, App Server, DB Server → four boundaries.
    expect(rects.length).toBe(4)

    // Containment: some boundary (AWS) must strictly contain another
    // (eu-west-1). With the inverted-padding bug the inner box stuck out.
    const contains = (a: { x: number; y: number; w: number; h: number }, b: typeof a) =>
      b.x > a.x && b.y > a.y && b.x + b.w < a.x + a.w && b.y + b.h < a.y + a.h
    const nestedPairs = rects.filter((outer) => rects.some((inner) => inner !== outer && contains(outer, inner)))
    expect(nestedPairs.length).toBeGreaterThanOrEqual(2)

    // The instance count from the positional argument surfaces in the sublabel.
    await expect(workspace.page.getByText('Ubuntu · ×3')).toBeVisible()

    // Edges: the explicit lb edge plus the derived api -> db instance edge.
    const edgeCount = await workspace.page.locator('.react-flow__edge').count()
    expect(edgeCount).toBeGreaterThanOrEqual(2)
  })
})

test.describe('Dynamic views', () => {
  test('numbers every step, including repeats and the response', async ({ workspace }) => {
    await workspace.parseAndLoad(DSL)
    await workspace.setView('Checkout')

    // All three participating containers render.
    for (const name of ['Storefront SPA', 'Shop API', 'Shop DB']) {
      await expect(workspace.page.getByText(name, { exact: true })).toBeVisible()
    }

    // Four steps -> four edges with order badges 1..4, even though steps 1
    // and 4 repeat the same model relationship.
    await expect(workspace.page.locator('.react-flow__edge')).toHaveCount(4)
    for (const order of ['1', '2', '3', '4']) {
      await expect(workspace.page.getByLabel(`Step ${order}`)).toBeVisible()
    }

    // Step descriptions override the relationship's own on the edge label.
    await expect(workspace.page.getByText('Returns confirmation')).toBeVisible()
    await expect(workspace.page.getByText('Retries on timeout')).toBeVisible()
  })

  test('clicking one step of a repeated relationship selects only that step', async ({ workspace }) => {
    await workspace.parseAndLoad(DSL)
    await workspace.setView('Checkout')
    await workspace.page.waitForTimeout(600)

    // Steps 1 and 4 both draw `spa -> api`: same relationship, distinct
    // step-scoped edge ids (`relId#0`, `relId#3`).
    const stepEdges = workspace.page.locator('.react-flow__edge[data-testid*="#"]')
    await expect(stepEdges).toHaveCount(4)
    const ids = await stepEdges.evaluateAll((els) => els.map((el) => el.getAttribute('data-testid') ?? ''))
    const byRel = new Map<string, string[]>()
    for (const id of ids) {
      const rel = id.slice(0, id.lastIndexOf('#'))
      byRel.set(rel, [...(byRel.get(rel) ?? []), id])
    }
    const repeated = [...byRel.values()].find((group) => group.length > 1)
    expect(repeated).toBeTruthy()
    const [first, second] = repeated!

    const edge = (testId: string) => workspace.page.locator(`.react-flow__edge[data-testid="${testId}"]`)
    await edge(second).locator('.react-flow__edge-interaction').dispatchEvent('click')
    await expect(edge(second)).toHaveClass(/selected/)
    await expect(edge(first)).not.toHaveClass(/selected/)

    const kind = workspace.page.getByTestId('relationship-kind')
    const stepDescription = workspace.page.getByLabel('Step description')
    const orderOf = (testId: string) => Number(testId.slice(testId.lastIndexOf('#') + 1)) + 1
    await expect(kind).toContainText(`Step ${orderOf(second)}`)
    const secondText = await stepDescription.inputValue()

    await edge(first).locator('.react-flow__edge-interaction').dispatchEvent('click')
    await expect(edge(first)).toHaveClass(/selected/)
    await expect(edge(second)).not.toHaveClass(/selected/)

    // The inspector follows the clicked step, not just the shared relationship.
    await expect(kind).toContainText(`Step ${orderOf(first)}`)
    await expect(stepDescription).not.toHaveValue(secondText)
    await expect(workspace.page.getByTestId('step-section')).toBeVisible()
  })

  test('editing a step description in the inspector changes only that step', async ({ workspace }) => {
    await workspace.parseAndLoad(DSL)
    await workspace.setView('Checkout')
    await workspace.page.waitForTimeout(600)

    const step4 = workspace.page.locator('.react-flow__edge[data-testid$="#3"]')
    await step4.locator('.react-flow__edge-interaction').dispatchEvent('click')
    const field = workspace.page.getByLabel('Step description')
    await expect(field).toHaveValue('Retries on timeout')
    await field.fill('Retries after 5s')
    await field.press('Enter')

    await expect(workspace.page.getByText('Retries after 5s')).toBeVisible()
    await expect(workspace.page.getByText('Retries on timeout')).toHaveCount(0)
    await expect(workspace.page.getByText('Submits order')).toBeVisible()
  })
})
