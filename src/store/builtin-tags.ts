/** Tags that always exist and whose styles cannot be removed.
 *  'Relationship' is the built-in tag for all relationships and is
 *  included here so removeTagGlobal can't strip it from the model. */
export const BUILTIN_TAGS = new Set([
  'Element',
  'Person',
  'Software System',
  'Container',
  'Component',
  'Relationship',
  'Database',
])

// Type tags every element of a kind carries implicitly — they repeat the
// node's type chip, so the canvas only draws the user's own tags.
const IMPLICIT_ELEMENT_TAGS = new Set([...BUILTIN_TAGS, 'Deployment Node', 'Infrastructure Node', 'Container Instance', 'Software System Instance'])

/** An element's custom tags, in model order, without the implicit type tags. */
export function customElementTags(tags: string[] | undefined): string[] {
  return (tags ?? []).map((t) => t.trim()).filter((t) => t && !IMPLICIT_ELEMENT_TAGS.has(t))
}
