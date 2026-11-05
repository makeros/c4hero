import { test, expect, type WorkspaceHelper } from '../fixtures/workspace'

const DSL = `workspace "View mode" {
  model {
    customer = person "Customer"
    web = softwareSystem "Web App"
    api = softwareSystem "API"
    db = softwareSystem "Database"

    customer -> web "Uses"
    web -> api "Calls"
    api -> db "Reads"
  }
  views {
    systemLandscape landscape "Landscape" {
      include *
      autolayout tb
    }
  }
}`

/** A node's flow-space position from React Flow's inline transform — immune to
 *  viewport pan/zoom, so "the node moved" can't be confused with "the canvas panned". */
async function nodeFlowPosition(page: import('@playwright/test').Page, id: string) {
  return page.evaluate((nodeId) => {
    const node = document.querySelector(`.react-flow__node[data-id="${nodeId}"]`) as HTMLElement | null
    if (!node) throw new Error(`node not found: ${nodeId}`)
    const matrix = new DOMMatrixReadOnly(getComputedStyle(node).transform)
    return { x: matrix.m41, y: matrix.m42 }
  }, id)
}

async function viewportTransform(page: import('@playwright/test').Page) {
  return page.locator('.react-flow__viewport').evaluate((el) => (el as HTMLElement).style.transform)
}

async function relationshipCount(workspace: WorkspaceHelper) {
  const ws = await workspace.getWorkspace() as { model: { relationships: unknown[] } }
  return ws.model.relationships.length
}

async function turnOnViewMode(workspace: WorkspaceHelper) {
  await workspace.page.getByRole('button', { name: 'View mode (pan and select only)' }).click()
  await expect(workspace.page.getByRole('button', { name: 'View mode: ON (tap to turn off)' })).toBeVisible()
}

test.describe('View mode', () => {
  test('a drag on a node pans the canvas instead of moving the node', async ({ workspace }) => {
    await workspace.parseAndLoad(DSL)
    await workspace.fitView()
    await turnOnViewMode(workspace)

    const nodeBefore = await nodeFlowPosition(workspace.page, 'api')
    const viewportBefore = await viewportTransform(workspace.page)
    await workspace.dragNodeBy('API', { x: 150, y: 120 })

    const nodeAfter = await nodeFlowPosition(workspace.page, 'api')
    expect(nodeAfter.x).toBeCloseTo(nodeBefore.x, 0)
    expect(nodeAfter.y).toBeCloseTo(nodeBefore.y, 0)
    expect(await viewportTransform(workspace.page)).not.toBe(viewportBefore)
  })

  test('a group cannot be dragged', async ({ workspace }) => {
    await workspace.parseAndLoad(DSL)
    await workspace.fitView()
    const groupId = await workspace.page.evaluate(() =>
      (window as unknown as { __testAddGroup?: (n: string, i: string[]) => string })
        .__testAddGroup?.('Backend', ['web', 'api']),
    )
    expect(groupId).toBeTruthy()
    await workspace.page.waitForTimeout(300)
    await turnOnViewMode(workspace)

    const webBefore = await nodeFlowPosition(workspace.page, 'web')
    const box = await workspace.page.locator(`.react-flow__node[data-id="group-${groupId}"]`).boundingBox()
    if (!box) throw new Error('group node not found')
    const start = { x: box.x + box.width - 12, y: box.y + box.height - 12 }
    await workspace.page.mouse.move(start.x, start.y)
    await workspace.page.mouse.down()
    await workspace.page.mouse.move(start.x + 140, start.y + 110, { steps: 12 })
    await workspace.page.mouse.up()
    await workspace.page.waitForTimeout(300)

    const webAfter = await nodeFlowPosition(workspace.page, 'web')
    expect(webAfter.x).toBeCloseTo(webBefore.x, 0)
    expect(webAfter.y).toBeCloseTo(webBefore.y, 0)
  })

  test('dragging from a handle does not draw a relationship', async ({ workspace }) => {
    await workspace.parseAndLoad(DSL)
    await workspace.fitView()
    await turnOnViewMode(workspace)

    const before = await relationshipCount(workspace)
    await workspace.connectNodes('Customer', 'Database')
    expect(await relationshipCount(workspace)).toBe(before)
  })

  test('clicking a node still selects it', async ({ workspace }) => {
    await workspace.parseAndLoad(DSL)
    await workspace.fitView()
    await turnOnViewMode(workspace)

    await workspace.clickNode('API')
    await workspace.expectInspectorFor('API')
  })

  test('turning view mode off lets nodes be dragged again', async ({ workspace }) => {
    await workspace.parseAndLoad(DSL)
    await workspace.fitView()
    await turnOnViewMode(workspace)
    await workspace.page.getByRole('button', { name: 'View mode: ON (tap to turn off)' }).click()

    const before = await nodeFlowPosition(workspace.page, 'api')
    await workspace.dragNodeBy('API', { x: 150, y: 120 })
    const after = await nodeFlowPosition(workspace.page, 'api')
    expect(Math.abs(after.x - before.x)).toBeGreaterThan(50)
  })
})
