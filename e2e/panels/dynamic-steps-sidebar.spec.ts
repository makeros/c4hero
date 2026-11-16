import { test, expect } from '../fixtures/workspace'

// A dynamic view where steps 1 and 4 reuse the same model relationship
// (spa -> api) and step 3 is a response — the shapes the sidebar must keep
// distinct — plus a static view where the toggle must not be offered.
const DSL = `workspace "Steps" {
  model {
    shop = softwareSystem "Web Shop" {
      spa = container "Storefront SPA"
      api = container "Shop API"
      db = container "Shop DB"
      spa -> api "Submits order" "HTTPS"
      api -> db "Persists order"
    }
  }
  views {
    container shop "Containers" {
      include *
      autolayout lr
    }
    dynamic shop "Checkout" "Checkout flow" {
      spa -> api "Submits order"
      api -> db "Persists order"
      api -> spa "Returns confirmation"
      spa -> api "Retries on timeout"
      autolayout lr
    }
  }
}`

test.describe('Dynamic steps sidebar', () => {
  test('lists steps in order and selects the clicked step on the canvas', async ({ workspace }) => {
    await workspace.parseAndLoad(DSL)
    await workspace.setView('Checkout')
    await workspace.page.waitForTimeout(600)
    const page = workspace.page

    await page.locator('[data-steps-toggle]').click()
    const sidebar = page.locator('[data-canvas-chrome="steps-sidebar"]')
    await expect(sidebar).toBeVisible()

    const rows = sidebar.locator('[data-step-index]')
    await expect(rows).toHaveCount(4)
    await expect(rows.nth(0)).toContainText('Submits order')
    await expect(rows.nth(1)).toContainText('Persists order')
    await expect(rows.nth(2)).toContainText('Returns confirmation')
    await expect(rows.nth(3)).toContainText('Retries on timeout')

    // Step 4 shares its relationship with step 1 — only step 4 lights up.
    await rows.nth(3).click()
    const step4 = page.locator('.react-flow__edge[data-testid$="#3"]')
    await expect(page.locator('.react-flow__edge.selected')).toHaveCount(1)
    await expect(step4).toHaveClass(/selected/)
    await expect(rows.nth(3)).toHaveAttribute('aria-current', 'true')
    await expect(rows.nth(0)).not.toHaveAttribute('aria-current', 'true')
    await expect(page.getByTestId('relationship-kind')).toContainText('Step 4')

    // Clicking an edge on the canvas is reflected back in the sidebar.
    const edge1 = page.locator('.react-flow__edge[data-testid$="#0"]')
    await edge1.locator('.react-flow__edge-interaction').dispatchEvent('click')
    await expect(rows.nth(0)).toHaveAttribute('aria-current', 'true')
    await expect(rows.nth(3)).not.toHaveAttribute('aria-current', 'true')
  })

  test('opening the steps sidebar closes the documents sidebar, and vice versa', async ({ workspace }) => {
    await workspace.parseAndLoad(DSL)
    await workspace.setView('Checkout')
    const page = workspace.page
    const steps = page.locator('[data-canvas-chrome="steps-sidebar"]')
    const docs = page.locator('[data-canvas-chrome="documents-sidebar"]')

    await page.locator('[data-documents-toggle]').click()
    await expect(docs).toBeVisible()

    await page.locator('[data-steps-toggle]').click()
    await expect(steps).toBeVisible()
    await expect(docs).toHaveCount(0)
    // The canvas inset belongs to the open sidebar after the swap.
    const inset = await page.evaluate(() => document.documentElement.style.getPropertyValue('--docs-sidebar-w'))
    expect(inset).toBe('340px')

    await page.locator('[data-documents-toggle]').click()
    await expect(docs).toBeVisible()
    await expect(steps).toHaveCount(0)
  })

  test('is only offered on dynamic views', async ({ workspace }) => {
    await workspace.parseAndLoad(DSL)
    await workspace.setView('Containers')
    await expect(workspace.page.locator('[data-steps-toggle]')).toHaveCount(0)

    await workspace.setView('Checkout')
    await workspace.page.locator('[data-steps-toggle]').click()
    await expect(workspace.page.locator('[data-canvas-chrome="steps-sidebar"]')).toBeVisible()

    // Switching to a non-dynamic view hides it (and frees the canvas inset).
    await workspace.setView('Containers')
    await expect(workspace.page.locator('[data-canvas-chrome="steps-sidebar"]')).toHaveCount(0)
    const inset = await workspace.page.evaluate(() => document.documentElement.style.getPropertyValue('--docs-sidebar-w'))
    expect(inset).toBe('')
  })
})
