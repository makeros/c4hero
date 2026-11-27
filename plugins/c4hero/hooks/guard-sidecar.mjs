// PreToolUse hook: deny Edit/Write/MultiEdit on a `.c4hero.json` sidecar. The sidecar
// holds view layout, locks and the sequence rendering of dynamic views; the c4hero app
// and CLI write it with fs, not through Claude's tools, so they are not affected.
// Writes made through Bash are out of scope. Any other path, or an unreadable payload,
// exits 0 with no output (fail open).
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

function readFilePath() {
  try {
    const payload = JSON.parse(readFileSync(0, 'utf8'))
    const path = payload?.tool_input?.file_path
    return typeof path === 'string' ? path : null
  } catch {
    return null
  }
}

const filePath = readFilePath()
if (!filePath || !filePath.toLowerCase().endsWith('.c4hero.json')) process.exit(0)

const cli = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'c4hero.mjs')
const reason =
  `c4hero: ${filePath} is the c4hero sidecar (view layout, locks, sequence rendering) ` +
  `and must not be edited by hand. Change it through the c4hero CLI:\n` +
  `  node "${cli}" view update <key> --render-as sequence|diagram --sequence-order <ref,ref,...>\n` +
  `  node "${cli}" apply --plan <plan.json>\n` +
  `The CLI also keeps the sidecar in sync on rename and remove. Positions and locks are set in the c4hero app.`

process.stdout.write(
  JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: reason,
    },
  }),
)
process.exit(0)
