import { useEffect, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { copyTextToClipboard } from '@/lib/exportUtils'
import { announce } from '@/lib/announce'

/** The item's DSL reference (identifier, or `src->dst` for a relationship) as a
 *  monospace chip; clicking copies `copyText` (defaults to `label`) so it can be
 *  pasted into a conversation with an agent or into a c4hero CLI command. */
export default function IdChip({ label, copyText = label }: { label: string; copyText?: string }) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(t)
  }, [copied])

  async function copy() {
    const ok = await copyTextToClipboard(copyText)
    setCopied(ok)
    announce(ok ? `Copied ${copyText}` : 'Could not copy to clipboard')
  }

  return (
    <button
      type="button"
      onClick={copy}
      className="mt-1 flex max-w-[200px] items-center gap-1 rounded px-1.5 py-0.5 text-[11px]"
      style={{
        fontFamily: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace',
        color: 'var(--color-text-muted)',
        background: 'rgba(255,255,255,0.04)',
        border: '1px solid var(--color-border)',
      }}
      aria-label={`Copy identifier ${copyText}`}
      title={copied ? 'Copied' : `Copy ${copyText}`}
      data-testid="id-chip"
    >
      <span className="truncate">{label}</span>
      {copied
        ? <Check size={11} style={{ flexShrink: 0, color: 'var(--color-status-live)' }} />
        : <Copy size={11} style={{ flexShrink: 0 }} />}
    </button>
  )
}
