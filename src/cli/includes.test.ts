import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseDSL } from '@/lib/dsl'
import { expandIncludes, includeDirectives, isWorkspaceSource } from './includes'

let dir: string

beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'c4hero-includes-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

function write(rel: string, text: string): string {
  const abs = path.join(dir, rel)
  mkdirSync(path.dirname(abs), { recursive: true })
  writeFileSync(abs, text)
  return abs
}

const WORKSPACE = (includeLine: string) => `workspace {
  model {
    ${includeLine}
    u -> s "Uses"
  }
}
`

describe('includeDirectives', () => {
  it('finds include lines and their targets, quoted or not', () => {
    const src = '!include a.dsl\n  !include "dir with space/b.dsl"\n!include c.dsl // trailing note\n'
    expect(includeDirectives(src).map((d) => [d.line, d.target])).toEqual([
      [1, 'a.dsl'],
      [2, 'dir with space/b.dsl'],
      [3, 'c.dsl'],
    ])
  })

  it('ignores includes inside comments and strings, and other directives', () => {
    const src = '// !include a.dsl\n/* !include b.dsl */\nx = person "!include c.dsl"\n!includes d\n!const X "y"\n'
    expect(includeDirectives(src)).toEqual([])
  })
})

describe('isWorkspaceSource', () => {
  it('tells a workspace from a fragment', () => {
    expect(isWorkspaceSource('// header\n\nworkspace {\n}\n')).toBe(true)
    expect(isWorkspaceSource('u = person "User"\n')).toBe(false)
    expect(isWorkspaceSource('')).toBe(false)
  })
})

describe('expandIncludes', () => {
  it('inlines a file relative to the including file and maps every line back', () => {
    const ws = write('arch/workspace.dsl', WORKSPACE('!include model/people.dsl'))
    const people = write('arch/model/people.dsl', 'u = person "User"\ns = softwareSystem "Sys"\n')

    const out = expandIncludes(ws, dir)
    expect(out.problems).toEqual([])
    expect(out.files).toEqual([ws, people])
    expect(parseDSL(out.content).errors).toEqual([])
    expect(parseDSL(out.content).workspace.model.people.map((p) => p.name)).toEqual(['User'])

    const at = (needle: string) => out.lines[out.content.split('\n').findIndex((l) => l.includes(needle))]
    expect(at('person "User"')).toEqual({ file: people, line: 1 })
    expect(at('softwareSystem "Sys"')).toEqual({ file: people, line: 2 })
    expect(at('u -> s')).toEqual({ file: ws, line: 4 })
    expect(out.lines).toHaveLength(out.content.split('\n').length)
  })

  it('inlines every .dsl file below a directory, sorted, and resolves nested includes from their own file', () => {
    const ws = write('workspace.dsl', WORKSPACE('!include model'))
    write('model/b-system.dsl', 's = softwareSystem "Sys"\n')
    write('model/a-people.dsl', '!include ../shared/user.dsl\n')
    write('model/notes.txt', 'not dsl\n')
    write('model/.hidden.dsl', 'broken {{{\n')
    write('model/sub/c.dsl', 'admin = person "Admin"\n')
    write('shared/user.dsl', 'u = person "User"\n')

    const out = expandIncludes(ws, dir)
    expect(out.problems).toEqual([])
    expect(out.files.map((f) => path.relative(dir, f))).toEqual([
      'workspace.dsl',
      'model/a-people.dsl',
      'shared/user.dsl',
      'model/b-system.dsl',
      'model/sub/c.dsl',
    ])
    const { workspace, errors } = parseDSL(out.content)
    expect(errors).toEqual([])
    expect(workspace.model.people.map((p) => p.name)).toEqual(['User', 'Admin'])
  })

  it('keeps text before an include on the same line', () => {
    const ws = write('workspace.dsl', 'workspace { !include model.dsl\n}\n')
    write('model.dsl', 'model {\n  u = person "User"\n}\n')
    const out = expandIncludes(ws, dir)
    expect(out.content.split('\n')[0]).toBe('workspace { ')
    expect(parseDSL(out.content).workspace.model.people).toHaveLength(1)
  })

  it('reports a missing path, an empty include and a path outside the root as errors on the include line', () => {
    const ws = write('arch/workspace.dsl', '!include missing.dsl\n!include\n!include ../../outside.dsl\n')
    const out = expandIncludes(ws, path.join(dir, 'arch'))
    expect(out.problems.map((p) => [p.severity, p.line, p.file === ws])).toEqual([
      ['error', 1, true],
      ['error', 2, true],
      ['error', 3, true],
    ])
    expect(out.problems[0].message).toContain('no such file')
    expect(out.problems[2].message).toContain('outside the project root')
  })

  it('refuses a symlink that leaves the root', () => {
    const outside = mkdtempSync(path.join(os.tmpdir(), 'c4hero-outside-'))
    try {
      writeFileSync(path.join(outside, 'x.dsl'), 'u = person "User"\n')
      symlinkSync(outside, path.join(dir, 'link'))
      const ws = write('workspace.dsl', '!include link/x.dsl\n')
      expect(expandIncludes(ws, dir).problems[0].message).toContain('outside the project root')
    } finally {
      rmSync(outside, { recursive: true, force: true })
    }
  })

  it('reports an include cycle once and stops', () => {
    const ws = write('workspace.dsl', 'workspace {\n!include a.dsl\n}\n')
    const a = write('a.dsl', '!include b.dsl\n')
    write('b.dsl', '!include a.dsl\n')
    const out = expandIncludes(ws, dir)
    expect(out.problems).toHaveLength(1)
    expect(out.problems[0]).toMatchObject({ severity: 'error', line: 1 })
    expect(out.problems[0].message).toContain('include cycle a.dsl -> b.dsl -> a.dsl')
    expect(out.files).toContain(a)
  })

  it('leaves a remote include unresolved with a warning', () => {
    const ws = write('workspace.dsl', '!include https://example.com/model.dsl\n')
    const out = expandIncludes(ws, dir)
    expect(out.problems).toEqual([expect.objectContaining({ severity: 'warning', line: 1 })])
    expect(out.content).toContain('!include https://example.com/model.dsl')
  })
})
