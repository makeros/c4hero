import { test, expect } from '../fixtures/workspace'

// One source fanning out to two targets: dagre puts the targets side by side,
// so each orthogonal edge has a horizontal middle segment to move.
const DSL = `workspace {
  model {
    user = person "User"
    a = softwareSystem "Alpha"
    b = softwareSystem "Beta"
    user -> a "Uses alpha" {
      lineStyle Orthogonal
    }
    user -> b "Uses beta" {
      lineStyle Orthogonal
    }
  }
  views {
    systemLandscape "Landscape" {
      include *
    }
  }
}`

type Snapshot = {
  model: { relationships: Array<{ id: string; description?: string }> }
  views: { systemLandscapeViews: Array<{ edgeRoutes?: Record<string, { stepPosition: number }> }> }
}

test.describe('Orthogonal edge routes', () => {
  test('dragging the middle segment saves a route that Reset route clears', async ({ workspace }) => {
    const { page } = workspace
    await workspace.parseAndLoad(DSL)
    const ws = (await workspace.getWorkspace()) as unknown as Snapshot
    const relId = ws.model.relationships.find((r) => r.description === 'Uses alpha')!.id

    const handle = page.getByTestId('route-segment-handle')
    await expect(handle).toHaveCount(0)

    await page.locator(`.react-flow__edge[data-testid="rf__edge-${relId}"] .react-flow__edge-interaction`).dispatchEvent('click')
    await expect(page.locator('.react-flow__edge.selected')).toHaveCount(1)
    await expect(handle).toHaveCount(1)
    await expect(page.getByTestId('edge-route')).toContainText('Drag the handle')

    // Let the initial fit-to-view settle so the handle isn't moving under the pointer.
    await expect.poll(async () => {
      const before = await handle.boundingBox()
      await page.waitForTimeout(100)
      const after = await handle.boundingBox()
      return before !== null && after !== null && before.x === after.x && before.y === after.y
    }).toBe(true)
    const box = (await handle.boundingBox())!
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y - 15, { steps: 4 })
    await page.mouse.move(x, y - 30, { steps: 4 })
    await page.mouse.up()

    const routeOf = async () => {
      const snap = (await workspace.getWorkspace()) as unknown as Snapshot
      return snap.views.systemLandscapeViews[0].edgeRoutes?.[relId]?.stepPosition
    }
    await expect.poll(routeOf).toBeLessThan(0.5)
    // The edge stays selected after the commit, so the handle is still there.
    await expect(handle).toHaveCount(1)
    await expect(page.getByTestId('edge-route')).toContainText('Custom route in this view')

    await page.getByRole('button', { name: 'Reset route' }).click()
    await expect.poll(routeOf).toBeUndefined()
  })

  test('the handle is hidden in a locked view', async ({ workspace }) => {
    const { page } = workspace
    await workspace.parseAndLoad(DSL)
    const ws = (await workspace.getWorkspace()) as unknown as Snapshot
    const relId = ws.model.relationships.find((r) => r.description === 'Uses alpha')!.id
    await page.evaluate(() => {
      const store = (window as Record<string, unknown>).__testStore as () => {
        activeViewKey: string
        setViewLocked: (key: string, locked: boolean) => void
      }
      const s = store()
      s.setViewLocked(s.activeViewKey, true)
    })
    await page.locator(`.react-flow__edge[data-testid="rf__edge-${relId}"] .react-flow__edge-interaction`).dispatchEvent('click')
    await expect(page.locator('.react-flow__edge.selected')).toHaveCount(1)
    await expect(page.getByTestId('route-segment-handle')).toHaveCount(0)
  })
})
