#!/usr/bin/env node
// Extracts the `apply --plan` JSON examples from the plugin's skills, commands and
// agents, applies each with the bundled CLI (`c4hero apply --dry-run`) to a fresh
// workspace made from the template it names, and fails when any operation is
// rejected or skipped.
//
// Fence convention in the markdown files:
//   ```json plan <template>   a complete plan. <template> is a `c4hero init`
//                             template: blank, microservices, monolith,
//                             eventDriven or bigBank. Every operation must apply.
// A ```json block that holds an "operations" key without the `plan` marker fails,
// so a new example cannot slip past the check. Other blocks are ignored.
//
// Usage: node scripts/check-skill-plan-examples.mjs [file.md ...]
// Defaults to every .md under plugins/c4hero/{skills,commands,agents}.
// Requires the bundle at plugins/c4hero/bin/c4hero.mjs (run `npm run build:plugin`).

import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const bundle = path.join(root, 'plugins/c4hero/bin/c4hero.mjs')
const templates = ['blank', 'microservices', 'monolith', 'eventDriven', 'bigBank']
const defaultDirs = ['skills', 'commands', 'agents'].map((d) => path.join(root, 'plugins/c4hero', d))

if (!existsSync(bundle)) {
  console.error(`Missing bundle ${bundle}; run npm run build:plugin first.`)
  process.exit(1)
}

function markdownFiles(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) return markdownFiles(p)
    return e.name.endsWith('.md') ? [p] : []
  })
}

const args = process.argv.slice(2)
const files = args.length ? args.map((f) => path.resolve(root, f)) : defaultDirs.flatMap(markdownFiles).sort()

// Each ```json block, with the 1-based line of its opening fence.
function extract(markdown) {
  const blocks = []
  const re = /^```([^\n]*)\n([\s\S]*?)^```[ \t]*$/gm
  for (let m; (m = re.exec(markdown)); ) {
    const words = m[1].trim().split(/\s+/)
    if (words[0] !== 'json') continue
    const line = markdown.slice(0, m.index).split('\n').length
    blocks.push({ line, words: words.slice(1), code: m[2] })
  }
  return blocks
}

// The markdown line of each operation: the n-th `"op":` key in the block. Null when
// the count does not match, so the caller falls back to the fence line.
function opLines(block, count) {
  const lines = []
  const re = /"op"\s*:/g
  for (let m; (m = re.exec(block.code)); ) {
    lines.push(block.line + block.code.slice(0, m.index).split('\n').length)
  }
  return lines.length === count ? lines : null
}

function cli(cwd, ...argv) {
  let out
  try {
    out = execFileSync('node', [bundle, ...argv], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (err) {
    out = err.stdout || String(err)
  }
  try {
    return JSON.parse(out)
  } catch {
    return { ok: false, error: { message: out.trim() } }
  }
}

// Returns a list of problems, each `{ line, message }`; empty when the example applies.
function checkBlock(block, dir) {
  let plan
  try {
    plan = JSON.parse(block.code)
  } catch (err) {
    if (block.words[0] === 'plan') return [{ line: block.line, message: `not valid JSON: ${err.message}` }]
    return []
  }
  const isPlan = plan !== null && typeof plan === 'object' && 'operations' in plan
  if (block.words[0] !== 'plan') {
    return isPlan
      ? [{ line: block.line, message: 'plan example without a template: mark the fence ```json plan <template>' }]
      : []
  }
  const template = block.words[1]
  if (!templates.includes(template)) {
    return [{ line: block.line, message: `unknown template '${template ?? ''}'; use one of ${templates.join(', ')}` }]
  }
  if (!isPlan || !Array.isArray(plan.operations)) {
    return [{ line: block.line, message: 'a plan needs an "operations" array' }]
  }

  // Relative to the cwd `dir`: an absolute temp path can fail `init`'s project-root
  // check when the temp dir is behind a symlink (/var -> /private/var on macOS).
  const dsl = 'workspace.dsl'
  const planFile = 'plan.json'
  rmSync(path.join(dir, dsl), { force: true })
  rmSync(path.join(dir, 'workspace.c4hero.json'), { force: true })
  const init = cli(dir, 'init', '--template', template, '--file', dsl)
  if (!init.ok) return [{ line: block.line, message: `init --template ${template} failed: ${init.error?.message}` }]
  writeFileSync(path.join(dir, planFile), block.code)
  const result = cli(dir, 'apply', '--plan', planFile, '--file', dsl, '--dry-run')
  if (!result.ok) return [{ line: block.line, message: `apply failed: ${result.error?.code ?? ''} ${result.error?.message}` }]

  const lines = opLines(block, plan.operations.length)
  return (result.data?.ops ?? [])
    .filter((op) => op.status !== 'applied')
    .map((op) => ({
      line: lines ? lines[op.index] : block.line,
      message: `operation ${op.index} (${op.op}) ${op.status}: ${op.reason ?? 'no reason given'}`,
    }))
}

// A cwd outside any git repository: `init` refuses a --file outside the project root.
const tmp = mkdtempSync(path.join(tmpdir(), 'c4hero-skill-plan-'))
let failures = 0
let checked = 0
try {
  for (const file of files) {
    for (const block of extract(readFileSync(file, 'utf8'))) {
      const problems = checkBlock(block, tmp)
      const rel = file.startsWith(root + path.sep) ? path.relative(root, file) : file
      if (block.words[0] === 'plan') checked++
      else if (problems.length === 0) continue
      if (problems.length) {
        failures++
        console.error(`FAIL ${rel}:${block.line}`)
        for (const p of problems) console.error(`  ${rel}:${p.line}: ${p.message}`)
      } else {
        console.log(`ok   ${rel}:${block.line} (${block.words[1]})`)
      }
    }
  }
} finally {
  rmSync(tmp, { recursive: true, force: true })
}

console.log(`${checked} plan example(s) checked, ${failures} failed`)
if (checked === 0 && failures === 0) {
  console.error('No ```json plan <template> examples found.')
  process.exit(1)
}
process.exit(failures ? 1 : 0)
