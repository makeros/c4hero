import { describe, it, expect } from 'vitest'
import { remapStepRoutes, sanitizeEdgeRoutes } from './edgeRoutes'
import type { View } from '@/types/model'

describe('sanitizeEdgeRoutes', () => {
  it('keeps well-formed routes and copies them into a fresh object', () => {
    const input = { r1: { stepPosition: 0.25, extra: 'dropped' }, 'r2#0': { stepPosition: 1 } }
    const out = sanitizeEdgeRoutes(input)
    expect(out).toEqual({ r1: { stepPosition: 0.25 }, 'r2#0': { stepPosition: 1 } })
    expect(out!.r1).not.toBe(input.r1)
  })

  it('drops out-of-range, non-numeric and unsafe entries', () => {
    const input = JSON.parse('{"__proto__": {"stepPosition": 0.3}, "a": {"stepPosition": 1.5}, "b": {"stepPosition": "0.2"}, "c": null, "constructor": {"stepPosition": 0.1}}')
    expect(sanitizeEdgeRoutes(input)).toBeUndefined()
  })

  it('returns undefined for non-records', () => {
    expect(sanitizeEdgeRoutes(undefined)).toBeUndefined()
    expect(sanitizeEdgeRoutes([{ stepPosition: 0.2 }])).toBeUndefined()
  })
})

describe('remapStepRoutes', () => {
  const view = (edgeRoutes: View['edgeRoutes']): View => ({
    type: 'dynamic', key: 'd', elements: [], relationships: [], edgeRoutes,
  })

  it('moves step routes to their new index and drops unmapped ones', () => {
    const v = view({ 'r1#0': { stepPosition: 0.1 }, 'r2#1': { stepPosition: 0.2 }, 'r3#2': { stepPosition: 0.3 } })
    // Delete step 1: step 2 shifts down to 1.
    remapStepRoutes(v, (i) => (i === 1 ? undefined : i > 1 ? i - 1 : i))
    expect(v.edgeRoutes).toEqual({ 'r1#0': { stepPosition: 0.1 }, 'r3#1': { stepPosition: 0.3 } })
  })

  it('leaves keys without a step index alone and clears an emptied map', () => {
    const v = view({ plain: { stepPosition: 0.4 } })
    remapStepRoutes(v, () => undefined)
    expect(v.edgeRoutes).toEqual({ plain: { stepPosition: 0.4 } })
    const w = view({ 'r#0': { stepPosition: 0.4 } })
    remapStepRoutes(w, () => undefined)
    expect(w.edgeRoutes).toBeUndefined()
  })
})
