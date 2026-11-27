/// <reference types="node" />
// Runs the plugin's Stop hook (plugins/c4hero/hooks/check-changed-dsl.mjs) against
// scratch git repositories with sample payloads, the way Claude Code invokes it.
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const hook = path.resolve(__dirname, '../../plugins/c4hero/hooks/check-changed-dsl.mjs')

const VALID = `workspace {
  model {
    u = person "User" "A user"
    s = softwareSystem "Sys" "A system"
    u -> s "Uses"
  }
  views {
    systemContext s {
      include *
    }
  }
}
`
const BROKEN = VALID.replace('u -> s "Uses"', 'u -> missing "Uses"')

let dir: string

function git(...args: string[]) {
  execFileSync('git', ['-c', 'user.email=test@example.com', '-c', 'user.name=test', ...args], {
    cwd: dir,
    stdio: 'ignore',
  })
}

function write(rel: string, text: string) {
  mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
  writeFileSync(path.join(dir, rel), text)
}

function runHook(payload: Record<string, unknown>) {
  const started = performance.now()
  const res = spawnSync(process.execPath, [hook], { input: JSON.stringify(payload), encoding: 'utf8' })
  return { code: res.status, stdout: res.stdout, stderr: res.stderr, ms: performance.now() - started }
}

function stopPayload(extra: Record<string, unknown> = {}) {
  return { hook_event_name: 'Stop', session_id: 'test', cwd: dir, stop_hook_active: false, ...extra }
}

beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'c4hero-stop-hook-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('Stop hook check-changed-dsl.mjs', () => {
  describe('in a git repository with a committed valid workspace', () => {
    beforeEach(() => {
      git('init', '-q')
      write('arch/workspace.dsl', VALID)
      git('add', '.')
      git('commit', '-qm', 'init')
    })

    it('exits 0 with no output, quickly, when no .dsl file is modified', () => {
      write('notes.md', 'unrelated change')
      // First run warms the filesystem cache; the timed run is the second.
      runHook(stopPayload())
      const res = runHook(stopPayload())
      expect(res).toMatchObject({ code: 0, stdout: '', stderr: '' })
      expect(res.ms).toBeLessThan(200)
    })

    it('reports errors in a modified .dsl file with exit 2', () => {
      write('arch/workspace.dsl', BROKEN)
      const res = runHook(stopPayload())
      expect(res.code).toBe(2)
      expect(res.stdout).toBe('')
      expect(res.stderr).toContain(path.join('arch', 'workspace.dsl'))
      expect(res.stderr).toContain("line 5: Unresolved reference: 'missing'")
      expect(res.stderr).toContain('check --file')
    })

    it('reports a broken untracked .dsl file, from a subdirectory cwd', () => {
      write('other/new.dsl', BROKEN)
      const res = runHook(stopPayload({ cwd: path.join(dir, 'arch') }))
      expect(res.code).toBe(2)
      expect(res.stderr).toContain(path.join('other', 'new.dsl'))
    })

    it('exits 0 when a modified .dsl file is valid', () => {
      write('arch/workspace.dsl', VALID.replace('"Uses"', '"Reads from"'))
      expect(runHook(stopPayload())).toMatchObject({ code: 0, stdout: '', stderr: '' })
    })

    it('does nothing when stop_hook_active is set, so it cannot loop', () => {
      write('arch/workspace.dsl', BROKEN)
      expect(runHook(stopPayload({ stop_hook_active: true }))).toMatchObject({ code: 0, stdout: '', stderr: '' })
    })

    describe('with a workspace split by !include', () => {
      const SPLIT = VALID.replace(/ {4}u = person.*\n {4}s = softwareSystem.*\n/, '    !include model.dsl\n')
      const MODEL = 'u = person "User" "A user"\ns = softwareSystem "Sys" "A system"\n'

      beforeEach(() => {
        write('arch/workspace.dsl', SPLIT)
        write('arch/model.dsl', MODEL)
        git('add', '.')
        git('commit', '-qm', 'split')
      })

      it('validates it instead of skipping it, and exits 0 when it is clean', () => {
        write('arch/workspace.dsl', SPLIT.replace('"Uses"', '"Reads from"'))
        expect(runHook(stopPayload())).toMatchObject({ code: 0, stdout: '', stderr: '' })
      })

      it('reports a reference broken in the workspace file', () => {
        write('arch/workspace.dsl', SPLIT.replace('u -> s', 'u -> missing'))
        const res = runHook(stopPayload())
        expect(res.code).toBe(2)
        expect(res.stderr).toContain("line 4: Unresolved reference: 'missing'")
        expect(res.stderr).not.toContain('skipped')
      })

      it('reports a reference broken in an included file once, against the workspace', () => {
        write('arch/model.dsl', MODEL + 'u -> ghost "Calls"\n')
        write('arch/workspace.dsl', SPLIT.replace('"Uses"', '"Reads from"'))
        const res = runHook(stopPayload())
        expect(res.code).toBe(2)
        expect(res.stderr).toContain("model.dsl line 3: Unresolved reference: 'ghost'")
        expect(res.stderr.match(/has 1 DSL error/g)).toHaveLength(1)
        // git reports the symlink-resolved temp path (/private/var on macOS), so match the tail.
        expect(res.stderr).toContain(`${path.join('arch', 'workspace.dsl')} has 1 DSL error`)
        expect(res.stderr).toContain(`check --file "`)
        expect(res.stderr).not.toContain(`${path.join('arch', 'model.dsl')} has`)
      })
    })

    it('ignores deleted and renamed-away .dsl files', () => {
      git('mv', 'arch/workspace.dsl', 'arch/renamed.dsl')
      expect(runHook(stopPayload()).code).toBe(0)
      rmSync(path.join(dir, 'arch/renamed.dsl'))
      expect(runHook(stopPayload())).toMatchObject({ code: 0, stderr: '' })
    })

    it('does not report a broken .dsl file that is committed and unmodified', () => {
      write('arch/workspace.dsl', BROKEN)
      git('commit', '-qam', 'broken')
      expect(runHook(stopPayload())).toMatchObject({ code: 0, stderr: '' })
    })
  })

  it('exits 0 outside a git repository', () => {
    write('workspace.dsl', BROKEN)
    expect(runHook(stopPayload())).toMatchObject({ code: 0, stdout: '', stderr: '' })
  })

  it('exits 0 on an unreadable payload', () => {
    const res = spawnSync(process.execPath, [hook], { input: 'not json', encoding: 'utf8', cwd: dir })
    expect(res.status).toBe(0)
  })
})
