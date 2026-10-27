import type { Relationship } from '@/types/model'

/** Quotes a value for a POSIX shell double-quoted string. */
function shellQuote(value: string): string {
  return `"${value.replace(/(["\\$`])/g, '\\$1')}"`
}

/** The reference the c4hero CLI accepts for a relationship, as copied from the
 *  inspector: `src->dst`, or `'src->dst' --match "<description>"` when several
 *  relationships share the same source and destination. */
export function relationshipRef(rel: Relationship, all: readonly Relationship[]): string {
  const ref = `${rel.sourceId}->${rel.destinationId}`
  const parallel = all.filter((r) => r.sourceId === rel.sourceId && r.destinationId === rel.destinationId).length > 1
  if (!parallel || !rel.description) return ref
  return `'${ref}' --match ${shellQuote(rel.description)}`
}
