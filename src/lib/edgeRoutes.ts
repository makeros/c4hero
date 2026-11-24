import type { EdgeRoute, View } from '@/types/model'
import { isFiniteNumber, isRecord } from '@/lib/guards'

/** The default middle-segment position: halfway between source and target. */
export const DEFAULT_STEP_POSITION = 0.5

/** Edge ids come from sidecar JSON keys. These would reach Object.prototype
 *  machinery when used as plain-object keys, so they are never stored. */
const UNSAFE_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype'])

export function isSafeRouteKey(key: string): boolean {
  return key.length > 0 && !UNSAFE_KEYS.has(key)
}

export function clampStepPosition(value: number): number {
  return Math.min(1, Math.max(0, value))
}

export function isEdgeRoute(value: unknown): value is EdgeRoute {
  return isRecord(value)
    && isFiniteNumber(value.stepPosition)
    && value.stepPosition >= 0
    && value.stepPosition <= 1
}

/** Copy only well-formed, safely keyed routes into a fresh object. Returns
 *  undefined when nothing survives, so views without routes stay clean. */
export function sanitizeEdgeRoutes(value: unknown): Record<string, EdgeRoute> | undefined {
  if (!isRecord(value)) return undefined
  const out: Record<string, EdgeRoute> = {}
  let any = false
  for (const [key, route] of Object.entries(value)) {
    if (!isSafeRouteKey(key) || !isEdgeRoute(route)) continue
    out[key] = { stepPosition: route.stepPosition }
    any = true
  }
  return any ? out : undefined
}

/** Dynamic-view step edges are keyed `relId#index`. When steps move or are
 *  deleted, carry each step's route to its new index (or drop it when
 *  `mapIndex` returns undefined) so routes stay with the step they shaped. */
export function remapStepRoutes(view: View, mapIndex: (index: number) => number | undefined): void {
  if (!view.edgeRoutes) return
  const next: Record<string, EdgeRoute> = {}
  for (const [key, route] of Object.entries(view.edgeRoutes)) {
    const hash = key.lastIndexOf('#')
    const index = hash >= 0 ? Number(key.slice(hash + 1)) : NaN
    if (!Number.isInteger(index)) {
      next[key] = route
      continue
    }
    const mapped = mapIndex(index)
    if (mapped === undefined) continue
    next[`${key.slice(0, hash)}#${mapped}`] = route
  }
  view.edgeRoutes = Object.keys(next).length > 0 ? next : undefined
}
