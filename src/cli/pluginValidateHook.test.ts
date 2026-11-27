/// <reference types="node" />
// Runs the plugin's PostToolUse hook (plugins/c4hero/hooks/validate-dsl.mjs) with
// sample Edit payloads, the way Claude Code invokes it after an edit.
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const hook = path.resolve(__dirname, '../../plugins/c4hero/hooks/validate-dsl.mjs')

const WORKSPACE = `workspace {
  model {
    !include model.dsl
    u -> s "Uses"
  }
  views {
    systemContext s {
      include *
    }
  }
}
`
const MODEL = 'u = person "User" "A user"\ns = softwareSystem "Sys" "A system"\n'

let dir: string

function write(rel: string, text: string): string {
  const abs = path.join(dir, rel)
  mkdirSync(path.dirname(abs), { recursive: true })
  writeFileSync(abs, text)
  return abs
}

function runHook(filePath: string) {
  const payload = { hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: filePath } }
  const res = spawnSync(process.execPath, [hook], { input: JSON.stringify(payload), encoding: 'utf8' })
  return { code: res.status, stdout: res.stdout, stderr: res.stderr }
}

beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'c4hero-validate-hook-'))
  mkdirSync(path.join(dir, '.git'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('PostToolUse hook validate-dsl.mjs on a workspace split by !include', () => {
  it('passes a clean split workspace, whichever file was edited', () => {
    const ws = write('arch/workspace.dsl', WORKSPACE)
    const model = write('arch/model.dsl', MODEL)
    expect(runHook(ws)).toMatchObject({ code: 0, stdout: '' })
    expect(runHook(model)).toMatchObject({ code: 0, stdout: '' })
    expect(runHook(ws).stderr).not.toContain('skipped')
  })

  it('reports a reference broken in the workspace file instead of skipping it', () => {
    const ws = write('arch/workspace.dsl', WORKSPACE.replace('u -> s', 'u -> missing'))
    write('arch/model.dsl', MODEL)
    const res = runHook(ws)
    expect(res.code).toBe(2)
    expect(res.stderr).toContain("line 4: Unresolved reference: 'missing'")
    expect(res.stderr).not.toContain('skipped')
  })

  it('reports a reference broken in the edited fragment, checked through its workspace', () => {
    const ws = write('arch/workspace.dsl', WORKSPACE)
    const model = write('arch/model.dsl', MODEL + 'u -> ghost "Calls"\n')
    const res = runHook(model)
    expect(res.code).toBe(2)
    expect(res.stderr).toContain(`${model} (checked through ${ws}) has 1 DSL error(s)`)
    expect(res.stderr).toContain("model.dsl line 3: Unresolved reference: 'ghost'")
  })

  it('reports a missing include as an error', () => {
    const ws = write('arch/workspace.dsl', WORKSPACE)
    const res = runHook(ws)
    expect(res.code).toBe(2)
    expect(res.stderr).toContain('line 3: !include model.dsl: no such file or directory')
  })
})
