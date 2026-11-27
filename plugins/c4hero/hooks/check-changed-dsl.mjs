// Stop hook: before Claude finishes, run `c4hero check --fast` on every .dsl file git
// reports as modified, added, renamed or untracked, and report parse/integrity errors
// to the agent (exit 2 + stderr keeps Claude working and shows it the errors).
// This catches .dsl changes made through Bash (sed, heredocs, scripts), which the
// PostToolUse hook (validate-dsl.mjs) never sees.
// - `stop_hook_active` set: Claude is already continuing because of a Stop hook, so
//   exit 0 without checking; the hook blocks at most once per turn and cannot loop.
// - Infrastructure failures (not a git repo, git or CLI crash, timeout, unreadable
//   output) never block: exit 0.
// - Workspaces using `!include` are skipped, as in validate-dsl.mjs.
// - Only files inside the git repository of the payload's `cwd` are considered.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const BUDGET_MS = 20_000
const started = Date.now()
const cli = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'c4hero.mjs')

function readPayload() {
  try {
    return JSON.parse(readFileSync(0, 'utf8')) ?? {}
  } catch {
    return {}
  }
}

function git(cwd, args) {
  return execFileSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    timeout: 5_000,
    stdio: ['ignore', 'pipe', 'ignore'],
  })
}

// Parses `git status --porcelain=v1 -z` into repo-relative paths of changed files that
// still exist. A rename/copy entry is followed by its source path, which is skipped.
function changedPaths(status) {
  const fields = status.split('\0')
  const paths = []
  for (let i = 0; i < fields.length; i++) {
    const entry = fields[i]
    if (entry.length < 4) continue
    const x = entry[0]
    const y = entry[1]
    if (x === 'R' || x === 'C') i++
    if (x === 'D' || y === 'D') continue
    paths.push(entry.slice(3))
  }
  return paths
}

function changedDslFiles(cwd) {
  try {
    const root = git(cwd, ['rev-parse', '--show-toplevel']).trim()
    const status = git(cwd, ['status', '--porcelain=v1', '-z', '--untracked-files=all'])
    return changedPaths(status)
      .filter((p) => p.endsWith('.dsl'))
      .map((p) => join(root, p))
  } catch {
    return []
  }
}

function usesInclude(filePath) {
  try {
    return /^\s*!include\b/m.test(readFileSync(filePath, 'utf8'))
  } catch {
    return false
  }
}

function runCheck(filePath) {
  let stdout
  try {
    stdout = execFileSync(process.execPath, [cli, 'check', '--fast', '--file', filePath], {
      encoding: 'utf8',
      timeout: 10_000,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
  } catch (err) {
    // The CLI exits non-zero when the check fails; its JSON is still on stdout.
    stdout = typeof err?.stdout === 'string' ? err.stdout : ''
  }
  try {
    return JSON.parse(stdout)
  } catch {
    return null
  }
}

const payload = readPayload()
if (payload.stop_hook_active === true) process.exit(0)

const cwd = typeof payload.cwd === 'string' && payload.cwd ? payload.cwd : process.cwd()
const files = changedDslFiles(cwd)
if (files.length === 0) process.exit(0)

const reports = []
const skipped = []
for (const filePath of files) {
  if (Date.now() - started > BUDGET_MS) break
  if (usesInclude(filePath)) {
    skipped.push(filePath)
    continue
  }
  const result = runCheck(filePath)
  const errors = result && result.ok === false ? result.data?.errors : null
  if (!Array.isArray(errors) || errors.length === 0) continue
  const lines = errors.map((e) => `  ${e.line ? `line ${e.line}: ` : ''}${e.message}`)
  reports.push(
    `c4hero: ${filePath} has ${errors.length} DSL error(s):\n${lines.join('\n')}\n` +
      `Fix the DSL, or run for details: node "${cli}" check --file "${filePath}"\n`,
  )
}

if (skipped.length > 0) {
  process.stderr.write(
    `c4hero: validation skipped for ${skipped.join(', ')}: workspaces using !include are not validated.\n`,
  )
}
if (reports.length === 0) process.exit(0)

process.stderr.write(
  `c4hero: changed .dsl files have errors (checked before stopping, including edits made through Bash):\n` +
    reports.join(''),
)
process.exit(2)
