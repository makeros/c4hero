import type { Relationship } from '@/types/model'
import { relationshipRef } from './itemRef'

function rel(id: string, sourceId: string, destinationId: string, description = ''): Relationship {
  return { id, sourceId, destinationId, description, tags: [], properties: {} } as Relationship
}

describe('relationshipRef', () => {
  it('returns src->dst for a single relationship', () => {
    const r = rel('r1', 'labUser', 'experimentDesign', 'Uses')
    expect(relationshipRef(r, [r])).toBe('labUser->experimentDesign')
  })

  it('adds --match for parallel relationships', () => {
    const a = rel('r1', 'api', 'db', 'Reads from')
    const b = rel('r2', 'api', 'db', 'Writes to')
    expect(relationshipRef(a, [a, b])).toBe(`'api->db' --match "Reads from"`)
  })

  it('escapes shell-special characters in the description', () => {
    const a = rel('r1', 'api', 'db', 'Says "hi" for $5')
    const b = rel('r2', 'api', 'db', 'Other')
    expect(relationshipRef(a, [a, b])).toBe(`'api->db' --match "Says \\"hi\\" for \\$5"`)
  })

  it('ignores relationships in the opposite direction', () => {
    const a = rel('r1', 'api', 'db', 'Reads from')
    const b = rel('r2', 'db', 'api', 'Notifies')
    expect(relationshipRef(a, [a, b])).toBe('api->db')
  })

  it('falls back to src->dst when a parallel relationship has no description', () => {
    const a = rel('r1', 'api', 'db')
    const b = rel('r2', 'api', 'db', 'Writes to')
    expect(relationshipRef(a, [a, b])).toBe('api->db')
  })
})
