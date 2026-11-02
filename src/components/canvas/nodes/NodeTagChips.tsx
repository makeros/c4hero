import { customElementTags } from '@/store/builtin-tags'

/** Row of `#tag` chips shown under a node's type/technology chips. */
export default function NodeTagChips({ tags, color }: { tags: string[] | undefined; color?: string }) {
  const visible = customElementTags(tags)
  if (visible.length === 0) return null
  const tone = color ?? 'var(--color-text-muted)'
  return (
    <div className="c4-node-tags" style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '4px', flexWrap: 'wrap' }} aria-label={`Tags: ${visible.join(', ')}`}>
      {visible.map((tag) => (
        <span
          key={tag}
          className="c4-type-chip"
          style={{
            background: 'transparent',
            border: `1px solid color-mix(in srgb, ${tone} 35%, transparent)`,
            color: tone,
            fontWeight: 600,
            textTransform: 'none',
            letterSpacing: 'normal',
          }}
        >
          #{tag}
        </span>
      ))}
    </div>
  )
}
