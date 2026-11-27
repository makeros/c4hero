/// <reference types="node" />
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseDSL, serializeDSL } from '@/lib/dsl'
import { createBigBankSample, createBlankWorkspace } from '@/lib/templates'
import { parseArgs } from '../args'
import { CliFailure } from '../errors'
import { exitCodeFor, type CliResult } from '../output'
import { workspaceCommands } from './workspace'

let dir: string
let file: string

beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'c4hero-ws-'))
  file = path.join(dir, 'workspace.dsl')
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

async function run(...argv: string[]): Promise<CliResult> {
  const args = parseArgs(argv)
  return workspaceCommands.find((c) => c.name === args.command)!.run(args, { cwd: dir })
}

interface Finding { kind: string; message: string; line?: number; id?: string }
interface CheckData { errors: Finding[]; warnings: Finding[]; info: Finding[]; health: { pct: number } | null }

describe('init', () => {
  it('refuses --file outside the project root and creates nothing', async () => {
    const root = path.join(dir, 'proj')
    mkdirSync(path.join(root, '.git'), { recursive: true })
    const args = parseArgs(['init', '--file', '../outside/x.dsl'])
    await expect((async () => workspaceCommands.find((c) => c.name === 'init')!.run(args, { cwd: root }))()).rejects.toMatchObject({ code: 'USAGE' })
    expect(existsSync(path.join(dir, 'outside'))).toBe(false)
  })

  it('writes a parseable template with readable ids and --name', async () => {
    const res = await run('init', '--template', 'microservices', '--name', 'Shop')
    expect(res.ok).toBe(true)
    const { workspace, errors } = parseDSL(readFileSync(file, 'utf8'))
    expect(errors).toEqual([])
    expect(workspace.name).toBe('Shop')
    const ids = workspace.model.softwareSystems.flatMap((s) => [s.id, ...s.containers.map((c) => c.id)])
    expect(ids.every((id) => /^[a-z][A-Za-z0-9]*$/.test(id))).toBe(true)
  })

  it('refuses to overwrite unless --overwrite', async () => {
    await run('init')
    writeFileSync(file, 'sentinel')
    await expect(run('init')).rejects.toBeInstanceOf(CliFailure)
    expect(readFileSync(file, 'utf8')).toBe('sentinel')
    await run('init', '--overwrite')
    expect(readFileSync(file, 'utf8')).not.toBe('sentinel')
  })

  it('rejects an unknown template', async () => {
    await expect(run('init', '--template', 'nope')).rejects.toMatchObject({ code: 'USAGE' })
  })
})

describe('check', () => {
  function gapWorkspace() {
    const ws = createBlankWorkspace()
    ws.model.people.push({ id: 'user', type: 'person', name: 'User', description: 'A user', tags: [], properties: {} })
    ws.model.softwareSystems.push({
      id: 'shop', type: 'softwareSystem', name: 'Shop', description: 'The shop', tags: [], properties: {},
      containers: [
        { id: 'web', type: 'container', name: 'Web', description: 'Frontend', tags: [], properties: {}, components: [] },
        { id: 'lonely', type: 'container', name: 'Lonely', description: 'Unused', technology: 'Go', tags: [], properties: {}, components: [], documents: [{ path: 'docs/gone.md', title: 'Gone' }] },
      ],
    })
    ws.model.relationships.push({ id: 'r1', sourceId: 'user', destinationId: 'web', tags: [], properties: {} })
    return ws
  }

  it('reports exactly the known gap set', async () => {
    writeFileSync(file, serializeDSL(gapWorkspace()))
    const res = await run('check')
    const data = res.data as CheckData
    expect(res.ok).toBe(true)
    expect(data.errors).toEqual([])
    const summary = data.warnings.map((w) => `${w.kind}:${w.id}`).sort()
    expect(summary).toEqual(
      [
        'missing-technology:web',
        'missing-relationship-label:rel-1',
        'orphan:lonely',
        'missing-document:lonely',
      ].sort(),
    )
    expect(data.health?.pct).toBeLessThan(100)
  })

  it('reports lossy constructs as info', async () => {
    writeFileSync(file, '// hi\n' + serializeDSL(gapWorkspace()))
    const data = (await run('check')).data as CheckData
    expect(data.info).toEqual([expect.objectContaining({ kind: 'lossy-comment', line: 1 })])
  })

  it('reports parse errors as data with exit code 2 and line numbers', async () => {
    writeFileSync(file, 'workspace {\n  model {\n    a = person "A" {\n')
    const res = await run('check', '--fast')
    expect(res.ok).toBe(false)
    expect(exitCodeFor(res)).toBe(2)
    const data = res.data as CheckData
    expect(data.errors.length).toBeGreaterThan(0)
    expect(data.errors[0]).toMatchObject({ kind: 'parse' })
    expect(typeof data.errors[0].line).toBe('number')
  })

  it('--fast on Big Bank skips model-health and runs under 300 ms', async () => {
    writeFileSync(file, serializeDSL(createBigBankSample()))
    await run('check', '--fast') // warm module/JIT cost out of the measurement
    const start = performance.now()
    const res = await run('check', '--fast')
    const elapsed = performance.now() - start
    expect(res.ok).toBe(true)
    expect((res.data as CheckData).health).toBeNull()
    expect(elapsed).toBeLessThan(300)
  })
})

describe('check with !include', () => {
  const fixtureDir = path.resolve(__dirname, '../__fixtures__/include')
  const SPLIT = 'workspace {\n  model {\n    !include model\n    u -> s "Uses"\n  }\n}\n'

  function writeSplit(parts: Record<string, string>) {
    mkdirSync(path.join(dir, '.git'))
    writeFileSync(file, SPLIT)
    for (const [rel, text] of Object.entries(parts)) {
      mkdirSync(path.dirname(path.join(dir, 'model', rel)), { recursive: true })
      writeFileSync(path.join(dir, 'model', rel), text)
    }
  }

  it('the two-file fixture checks clean', async () => {
    const res = await run('check', '--file', path.join(fixtureDir, 'workspace.dsl'))
    const data = res.data as CheckData
    expect(data.errors).toEqual([])
    expect(res.ok).toBe(true)
    expect(data.info.map((i) => i.kind)).toEqual(['lossy-directive'])
  })

  it('reports an error in an included file with its file and line', async () => {
    writeSplit({ 'people.dsl': 'u = person "User"\n', 'systems.dsl': 's = softwareSystem "Sys"\nu -> ghost "Calls"\n' })
    const res = await run('check', '--file', file)
    expect(res.ok).toBe(false)
    expect(exitCodeFor(res)).toBe(2)
    expect((res.data as CheckData).errors).toEqual([
      { kind: 'parse', message: "Unresolved reference: 'ghost'", line: 2, file: path.join('model', 'systems.dsl') },
    ])
  })

  it('reports a missing include as an include error on the workspace line', async () => {
    mkdirSync(path.join(dir, '.git'))
    writeFileSync(file, 'workspace {\n  model {\n    !include nope.dsl\n  }\n}\n')
    const res = await run('check', '--file', file)
    expect((res.data as CheckData).errors).toEqual([expect.objectContaining({ kind: 'include', line: 3 })])
  })

  it('warns about a remote include and still checks the rest', async () => {
    mkdirSync(path.join(dir, '.git'))
    writeFileSync(file, 'workspace {\n  !include https://example.com/x.dsl\n  model {\n    u = person "User"\n  }\n}\n')
    const res = await run('check', '--file', file)
    expect(res.ok).toBe(true)
    expect((res.data as CheckData).warnings).toContainEqual(expect.objectContaining({ kind: 'include', line: 2 }))
  })

  it('checks a fragment through the workspace that includes it', async () => {
    writeSplit({ 'people.dsl': 'u = person "User"\n', 'systems.dsl': 's = softwareSystem "Sys"\nu -> ghost "Calls"\n' })
    const fragment = path.join(dir, 'model', 'systems.dsl')
    const res = await run('check', '--file', fragment)
    expect(res.file).toBe(file)
    expect((res.data as CheckData & { fragment?: string }).fragment).toBe(fragment)
    expect((res.data as CheckData).errors).toEqual([expect.objectContaining({ line: 2, file: path.join('model', 'systems.dsl') })])
  })

  it('names the other workspaces when a fragment is included by several', async () => {
    writeSplit({ 'people.dsl': 'u = person "User"\ns = softwareSystem "Sys"\n' })
    writeFileSync(path.join(dir, 'other.dsl'), SPLIT)
    const res = await run('check', '--file', path.join(dir, 'model', 'people.dsl'))
    expect(res.file).toBe(path.join(dir, 'other.dsl'))
    expect((res.data as CheckData).warnings).toContainEqual(expect.objectContaining({ kind: 'include', message: expect.stringContaining(file) }))
  })

  it('warns that a fragment nothing includes was not checked', async () => {
    writeFileSync(file, 'u = person "User"\nu -> ghost "x"\n')
    const res = await run('check', '--file', file)
    expect(res.file).toBe(file)
    expect((res.data as CheckData).warnings).toContainEqual(expect.objectContaining({ kind: 'not-a-workspace' }))
  })
})
