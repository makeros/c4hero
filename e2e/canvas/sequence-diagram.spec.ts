import { test, expect, type WorkspaceHelper } from '../fixtures/workspace'

// Checkout shape from deployment-dynamic-views.spec.ts: steps 1 and 4 reuse the
// same model relationship (spa -> api) and step 3 is a response. The landscape
// view is a static view, where the sequence toggle must not be offered.
const DSL = `workspace "Sequence" {
  model {
    shop = softwareSystem "Web Shop" {
      spa = container "Storefront SPA"
      api = container "Shop API"
      db = container "Shop DB"
      spa -> api "Submits order"
      api -> db "Persists order"
    }
  }
  views {
    systemLandscape landscape "Landscape" {
      include *
      autolayout tb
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

type DynamicViewState = {
  renderAs?: 'sequence'
  sequenceOrder?: string[]
  elements: Array<{ id: string; x?: number; y?: number }>
}

async function getCheckout(workspace: WorkspaceHelper): Promise<DynamicViewState> {
  const ws = (await workspace.getWorkspace()) as unknown as { views: { dynamicViews: DynamicViewState[] } }
  return ws.views.dynamicViews[0]
}

async function openCheckout(workspace: WorkspaceHelper) {
  await workspace.parseAndLoad(DSL)
  await workspace.setView('Checkout')
}

function participant(workspace: WorkspaceHelper, id: string) {
  return workspace.page.locator(`.react-flow__node[data-id="${id}"]`)
}

function message(workspace: WorkspaceHelper, index: number) {
  return workspace.page.locator(`.react-flow__edge[data-testid$="#${index}"]`)
}

function toggle(workspace: WorkspaceHelper) {
  return workspace.page.locator('[data-sequence-toggle]')
}

/** Runs a command by label from inside the palette dialog (the top-pill toggle shares the label). */
async function runPaletteCommand(workspace: WorkspaceHelper, label: string) {
  await workspace.openCommandPalette()
  const dialog = workspace.page.getByRole('dialog', { name: 'Command palette' })
  await workspace.page.getByLabel('Search commands').fill(label)
  await dialog.getByRole('button', { name: label, exact: true }).click()
  await expect(dialog).toHaveCount(0)
}

/** Left-to-right participant ids, read from where the nodes are drawn. */
async function participantIdsByX(workspace: WorkspaceHelper) {
  return workspace.page.locator('.react-flow__node[data-id]').evaluateAll((els) =>
    els
      .map((el) => ({ id: el.getAttribute('data-id') ?? '', x: el.getBoundingClientRect().x }))
      .sort((a, b) => a.x - b.x)
      .map((n) => n.id),
  )
}

/** Top-to-bottom message ids, read from where the edge paths are drawn. */
async function messageIdsByY(workspace: WorkspaceHelper) {
  return workspace.page.locator('.react-flow__edge[data-testid*="#"]').evaluateAll((els) =>
    els
      .map((el) => ({
        id: el.getAttribute('data-id') ?? '',
        y: el.querySelector('path.react-flow__edge-path')!.getBoundingClientRect().y,
      }))
      .sort((a, b) => a.y - b.y)
      .map((e) => e.id),
  )
}

test.describe('Sequence diagram rendering of dynamic views', () => {
  test('should toggle the sequence diagram on and off when the top-pill button is used on a dynamic view', async ({ workspace }) => {
    await openCheckout(workspace)
    const button = toggle(workspace)

    await expect(button).toHaveAttribute('aria-pressed', 'false')
    await expect(button).toHaveAccessibleName('Show as sequence diagram')
    await expect(workspace.page.locator('.react-flow__node[data-id="spa"] [data-testid="seq-participant-header"]')).toHaveCount(0)

    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(button).toHaveAttribute('data-active', 'true')
    await expect(button).toHaveAccessibleName('Show as diagram')
    await expect(workspace.page.getByTestId('seq-participant-header')).toHaveCount(3)
    expect((await getCheckout(workspace)).renderAs).toBe('sequence')

    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'false')
    await expect(button).not.toHaveAttribute('data-active', 'true')
    await expect(button).toHaveAccessibleName('Show as sequence diagram')
    await expect(workspace.page.getByTestId('seq-participant-header')).toHaveCount(0)
    expect((await getCheckout(workspace)).renderAs).toBeUndefined()
  })

  test('should toggle the sequence diagram when the command palette command is run', async ({ workspace }) => {
    await openCheckout(workspace)

    await runPaletteCommand(workspace, 'Show as sequence diagram')
    await expect(workspace.page.getByTestId('seq-participant-header')).toHaveCount(3)
    await expect(toggle(workspace)).toHaveAttribute('aria-pressed', 'true')

    await runPaletteCommand(workspace, 'Show as diagram')
    await expect(workspace.page.getByTestId('seq-participant-header')).toHaveCount(0)
    await expect(toggle(workspace)).toHaveAttribute('aria-pressed', 'false')
  })

  test('should not offer the sequence toggle when a static view is open', async ({ workspace }) => {
    await openCheckout(workspace)
    await expect(toggle(workspace)).toHaveCount(1)

    await workspace.setView('landscape')
    await expect(toggle(workspace)).toHaveCount(0)
    await expect(workspace.page.locator('[data-steps-toggle]')).toHaveCount(0)
  })

  test('should draw one participant per element left to right in first-appearance order when sequence is on', async ({ workspace }) => {
    await openCheckout(workspace)
    await toggle(workspace).click()

    await expect(workspace.page.locator('.react-flow__node')).toHaveCount(3)
    for (const name of ['Storefront SPA', 'Shop API', 'Shop DB']) {
      await expect(workspace.page.getByRole('figure', { name: `Participant: ${name}` })).toBeVisible()
    }
    expect(await participantIdsByX(workspace)).toEqual(['spa', 'api', 'db'])

    // Lifelines share one row.
    const tops = await workspace.page.locator('.react-flow__node[data-id]').evaluateAll((els) =>
      els.map((el) => Math.round(el.getBoundingClientRect().y)),
    )
    expect(new Set(tops).size).toBe(1)
  })

  test('should draw messages top to bottom in step order with the response step dashed when sequence is on', async ({ workspace }) => {
    await openCheckout(workspace)
    await toggle(workspace).click()

    await expect(workspace.page.locator('.react-flow__edge[data-testid*="#"]')).toHaveCount(4)

    await expect
      .poll(async () => (await messageIdsByY(workspace)).map((id) => id.slice(id.lastIndexOf('#') + 1)))
      .toEqual(['0', '1', '2', '3'])

    // Only step 3, the response, is dashed with the open arrowhead.
    for (const index of [0, 1, 2, 3]) {
      const path = message(workspace, index).locator('path.react-flow__edge-path')
      if (index === 2) {
        await expect(path).toHaveAttribute('marker-end', 'url(#c4-arrow-open)')
        await expect(path).toHaveCSS('stroke-dasharray', /\d/)
      } else {
        await expect(path).toHaveAttribute('marker-end', 'url(#c4-arrow)')
        await expect(path).toHaveCSS('stroke-dasharray', 'none')
      }
    }
  })

  test('should select exactly that step and mark it in the steps sidebar when a message is clicked', async ({ workspace }) => {
    await openCheckout(workspace)
    await toggle(workspace).click()
    const page = workspace.page
    await page.locator('[data-steps-toggle]').click()
    const rows = page.locator('[data-canvas-chrome="steps-sidebar"] [data-step-index]')
    await expect(rows).toHaveCount(4)

    // Step 4 repeats step 1's relationship; only step 4 may light up.
    // A real click 20% along the message lands inside the source participant's
    // column, so it only selects the step when the column wrapper lets pointers through.
    const box = await message(workspace, 3).locator('path.react-flow__edge-path').boundingBox()
    await page.mouse.click(box!.x + box!.width * 0.2, box!.y + box!.height / 2)

    await expect(page.locator('.react-flow__edge.selected')).toHaveCount(1)
    await expect(message(workspace, 3)).toHaveClass(/selected/)
    await expect(message(workspace, 0)).not.toHaveClass(/selected/)
    await expect(page.getByTestId('relationship-kind')).toContainText('Step 4')
    await expect(rows.nth(3)).toHaveAttribute('aria-current', 'true')
    await expect(rows.nth(0)).not.toHaveAttribute('aria-current', 'true')
  })

  test('should select the matching message when a steps sidebar row is clicked in the sequence diagram', async ({ workspace }) => {
    await openCheckout(workspace)
    await toggle(workspace).click()
    const page = workspace.page
    await page.locator('[data-steps-toggle]').click()
    const rows = page.locator('[data-canvas-chrome="steps-sidebar"] [data-step-index]')
    await expect(rows).toHaveCount(4)

    await rows.nth(2).click()

    await expect(page.locator('.react-flow__edge.selected')).toHaveCount(1)
    await expect(message(workspace, 2)).toHaveClass(/selected/)
    await expect(page.getByTestId('relationship-kind')).toContainText('Step 3')
    await expect(rows.nth(2)).toHaveAttribute('aria-current', 'true')
  })

  test('should reorder the lifelines, set sequenceOrder and restore both on undo when a participant header is dragged past its neighbour', async ({ workspace }) => {
    await openCheckout(workspace)
    await toggle(workspace).click()
    await expect(workspace.page.getByTestId('seq-participant-header')).toHaveCount(3)
    expect(await participantIdsByX(workspace)).toEqual(['spa', 'api', 'db'])
    const before = (await getCheckout(workspace)).sequenceOrder

    // Drag the SPA header right, past the API lifeline, horizontally only.
    const header = participant(workspace, 'spa').getByTestId('seq-participant-header')
    // Grab the header only once the viewport has finished fitting (two identical reads in a row).
    let previous = ''
    await expect
      .poll(async () => {
        const now = JSON.stringify(await header.boundingBox())
        const settled = now === previous
        previous = now
        return settled
      }, { intervals: [100] })
      .toBe(true)
    const box = await header.boundingBox()
    if (!box) throw new Error('SPA participant header has no bounding box')
    const apiHeader = participant(workspace, 'api').getByTestId('seq-participant-header')
    const startX = box.x + box.width / 2
    const startY = box.y + box.height / 2
    await workspace.page.mouse.move(startX, startY)
    await workspace.page.mouse.down()
    // Drag right in small steps (80px lower, to prove the drag is horizontal-only) until the
    // header has visibly passed the API header; the canvas can re-centre while the inspector opens.
    let mouseX = startX
    for (let step = 0; step < 40; step += 1) {
      const dragged = await header.boundingBox()
      const neighbour = await apiHeader.boundingBox()
      if (dragged && neighbour && dragged.x > neighbour.x + 20) break
      mouseX += 40
      await workspace.page.mouse.move(mouseX, startY + 80, { steps: 3 })
    }
    await expect.poll(async () => (await header.boundingBox())!.x).toBeGreaterThan((await apiHeader.boundingBox())!.x)
    await workspace.page.mouse.up()

    await expect.poll(() => participantIdsByX(workspace)).toEqual(['api', 'spa', 'db'])
    await expect.poll(async () => (await getCheckout(workspace)).sequenceOrder).toEqual(['api', 'spa', 'db'])
    // Vertical movement is ignored: all headers still share one row.
    const tops = await workspace.page.locator('.react-flow__node[data-id]').evaluateAll((els) =>
      els.map((el) => Math.round(el.getBoundingClientRect().y)),
    )
    expect(new Set(tops).size).toBe(1)

    await workspace.page.keyboard.press('Control+z')

    await expect.poll(() => participantIdsByX(workspace)).toEqual(['spa', 'api', 'db'])
    await expect.poll(async () => (await getCheckout(workspace)).sequenceOrder).toEqual(before)
  })

  test('should leave the diagram positions unchanged when sequence is toggled on and back off', async ({ workspace }) => {
    await openCheckout(workspace)
    const original = (await getCheckout(workspace)).elements.map(({ id, x, y }) => ({ id, x, y }))
    const page = workspace.page
    const nodeTransforms = () =>
      page.locator('.react-flow__node[data-id]').evaluateAll((els) =>
        els
          .map((el) => ({ id: el.getAttribute('data-id') ?? '', transform: (el as HTMLElement).style.transform }))
          .sort((a, b) => a.id.localeCompare(b.id)),
      )
    const transformsBefore = await nodeTransforms()

    await toggle(workspace).click()
    await expect(page.getByTestId('seq-participant-header')).toHaveCount(3)
    await toggle(workspace).click()
    await expect(page.getByTestId('seq-participant-header')).toHaveCount(0)
    await expect(page.locator('.react-flow__node[data-id]')).toHaveCount(3)

    const after = (await getCheckout(workspace)).elements.map(({ id, x, y }) => ({ id, x, y }))
    expect(after).toEqual(original)
    await expect.poll(nodeTransforms).toEqual(transformsBefore)
  })
})
