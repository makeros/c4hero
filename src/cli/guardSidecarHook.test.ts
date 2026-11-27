import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

/** The plugin's PreToolUse hook that blocks hand edits to `.c4hero.json`
 *  (plugins/c4hero/hooks/guard-sidecar.mjs), fed sample Claude Code payloads. */
const HOOK = path.resolve(__dirname, '../../plugins/c4hero/hooks/guard-sidecar.mjs')

function runHook(stdin: string) {
  const res = spawnSync(process.execPath, [HOOK], { input: stdin, encoding: 'utf8' })
  return { status: res.status, stdout: res.stdout }
}

const payload = (tool_name: string, tool_input: Record<string, unknown>) =>
  JSON.stringify({ hook_event_name: 'PreToolUse', tool_name, tool_input })

describe('guard-sidecar hook', () => {
  it.each([
    ['Edit', { file_path: '/repo/x.c4hero.json', old_string: '"a"', new_string: '"b"' }],
    ['Write', { file_path: '/repo/docs/workspace.c4hero.json', content: '{}' }],
    ['MultiEdit', { file_path: 'x.C4HERO.JSON', edits: [] }],
  ])('denies %s on a .c4hero.json with guidance', (tool, input) => {
    const { status, stdout } = runHook(payload(tool, input))
    expect(status).toBe(0)
    const out = JSON.parse(stdout).hookSpecificOutput
    expect(out.hookEventName).toBe('PreToolUse')
    expect(out.permissionDecision).toBe('deny')
    expect(out.permissionDecisionReason).toContain(String(input.file_path))
    expect(out.permissionDecisionReason).toContain('view update <key>')
    expect(out.permissionDecisionReason).toContain('apply --plan')
  })

  it.each([
    ['a .dsl edit', payload('Edit', { file_path: '/repo/workspace.dsl', old_string: 'a', new_string: 'b' })],
    ['another json file', payload('Write', { file_path: '/repo/package.json', content: '{}' })],
    ['a payload without file_path', payload('Edit', {})],
    ['malformed JSON', '{not json'],
  ])('passes %s through', (_, stdin) => {
    expect(runHook(stdin)).toEqual({ status: 0, stdout: '' })
  })
})
