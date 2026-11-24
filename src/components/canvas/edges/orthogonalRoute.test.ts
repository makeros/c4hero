import { describe, it, expect } from 'vitest'
import { getSmoothStepPath, Position } from '@xyflow/react'
import { getOrthogonalMiddleSegment, stepPositionAt } from './orthogonalRoute'

const rightToLeft = {
  sourceX: 0, sourceY: 0, sourcePosition: Position.Right,
  targetX: 200, targetY: 100, targetPosition: Position.Left,
}

describe('getOrthogonalMiddleSegment', () => {
  it('describes the vertical middle segment between facing left/right handles', () => {
    expect(getOrthogonalMiddleSegment(rightToLeft)).toEqual({
      axis: 'x', start: 20, end: 180, at: 100, from: 0, to: 100,
    })
  })

  it('places the segment by stepPosition', () => {
    expect(getOrthogonalMiddleSegment({ ...rightToLeft, stepPosition: 0.25 })?.at).toBe(60)
  })

  it('describes the horizontal middle segment between facing bottom/top handles', () => {
    const seg = getOrthogonalMiddleSegment({
      sourceX: 0, sourceY: 0, sourcePosition: Position.Bottom,
      targetX: 100, targetY: 300, targetPosition: Position.Top,
      stepPosition: 0.75,
    })
    expect(seg).toEqual({ axis: 'y', start: 20, end: 280, at: 215, from: 0, to: 100 })
  })

  it('agrees with getSmoothStepPath, whose label sits on the middle segment', () => {
    for (const stepPosition of [0, 0.2, 0.5, 0.9, 1]) {
      const seg = getOrthogonalMiddleSegment({ ...rightToLeft, stepPosition })!
      const [, labelX] = getSmoothStepPath({ ...rightToLeft, stepPosition })
      expect(labelX).toBeCloseTo(seg.at)
    }
  })

  it('has no segment for mixed handles (an L-shaped route)', () => {
    expect(getOrthogonalMiddleSegment({ ...rightToLeft, targetPosition: Position.Top })).toBeNull()
  })

  it('has no segment when the handles face away and the route wraps around', () => {
    expect(getOrthogonalMiddleSegment({ ...rightToLeft, sourceX: 400 })).toBeNull()
  })

  it('has no segment when the nodes are too close to move it', () => {
    expect(getOrthogonalMiddleSegment({ ...rightToLeft, targetX: 50 })).toBeNull()
  })
})

describe('stepPositionAt', () => {
  const seg = { start: 20, end: 180 }

  it('maps a pointer coordinate to a fraction of the span', () => {
    expect(stepPositionAt(seg, 60)).toBe(0.25)
  })

  it('clamps to the span', () => {
    expect(stepPositionAt(seg, -50)).toBe(0)
    expect(stepPositionAt(seg, 500)).toBe(1)
  })

  it('works for spans that run in the negative direction', () => {
    expect(stepPositionAt({ start: 180, end: 20 }, 60)).toBe(0.75)
  })

  it('snaps back to the middle within the snap distance', () => {
    expect(stepPositionAt(seg, 104, 6)).toBe(0.5)
    expect(stepPositionAt(seg, 110, 6)).not.toBe(0.5)
  })
})
