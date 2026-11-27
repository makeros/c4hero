/// <reference types="node" />
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { serializeDSL } from '@/lib/dsl'
import { createBigBankSample } from '@/lib/templates'
import { allViewsOf } from '@/store/workspace-helpers'
import type { Workspace } from '@/types/model'
import { parseArgs } from '../args'
import { CliFailure } from '../errors'
import type { CliResult } from '../output'
import type { ExportDeps } from './export'
import { createOverviewCommand } from './overview'

let dir: string
let file: string
let viewer: string
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])

function writeModel(ws: Workspace): void {
  writeFileSync(file, serializeDSL(ws))
}

beforeEach(() => {
  dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'c4hero-overview-')))
  mkdirSync(path.join(dir, '.git'))
  file = path.join(dir, 'bank.dsl')
  writeModel(createBigBankSample())
  viewer = path.join(dir, 'viewer')
  mkdirSync(viewer)
  writeFileSync(path.join(viewer, 'index.html'), '<!doctype html>')
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

type Reply = { ok: true; mime: string; base64: string } | { ok: false; error: string }

/** Fake export deps; every render returns a PNG whose bytes differ per call, like a real browser can. */
function fakes(onExport: (view: string) => Reply = () => ({ ok: true, mime: 'image/png', base64: PNG.toString('base64') })) {
  const rendered: string[] = []
  const launches: string[] = []
  let calls = 0
  const deps: ExportDeps = {
    candidates: () => [{ name: 'Chrome', path: '/bin/chrome', source: 'default' }],
    launch: vi.fn(async () => {
      launches.push('Chrome')
      return { cdp: {} as never, close: async () => {} }
    }),
    openPage: vi.fn(async () => ({
      sessionId: 's',
      evaluate: (async (expr: string) => {
        if (expr.includes('__c4heroExportReady')) return { ready: true, error: null }
        const view = JSON.parse(expr.slice(expr.indexOf('(') + 1, expr.lastIndexOf(')'))).view as string
        rendered.push(view)
        const reply = onExport(view)
        if (!reply.ok) return reply
        return { ...reply, base64: Buffer.concat([PNG, Buffer.from([calls++])]).toString('base64') }
      }) as never,
    })),
    startServer: vi.fn(async () => ({ url: 'http://127.0.0.1:1/', close: async () => {} })),
    viewerDir: () => viewer,
    tempDir: () => os.tmpdir(),
    timeoutMs: 5000,
  }
  return { deps, rendered, launches }
}

async function run(deps: ExportDeps, ...argv: string[]): Promise<CliResult> {
  return createOverviewCommand(deps).run(parseArgs(['overview', ...argv, '--file', file]), { cwd: dir })
}

const keys = allViewsOf(createBigBankSample()).map((v) => v.key)
const page = () => path.join(dir, 'docs', 'architecture', 'README.md')
const readPage = () => readFileSync(page(), 'utf8')
const imageFiles = () => readdirSync(path.join(dir, 'docs', 'architecture', 'images')).sort()

interface Data {
  pagePath: string
  written: boolean
  reused: boolean
  views: { key: string; image: string | null; rendered: string; reason?: string }[]
  removedImages: string[]
}

describe('overview command', () => {
  it('writes one section and one image per view in one browser launch', async () => {
    const f = fakes()
    const result = await run(f.deps)
    const data = result.data as Data
    expect(result.ok).toBe(true)
    expect(data.pagePath).toBe('docs/architecture/README.md')
    expect(f.launches).toHaveLength(1)
    expect(f.rendered).toEqual(keys)
    expect(imageFiles()).toEqual(keys.map((k) => `${k}.png`).sort())
    const text = readPage()
    expect(text.match(/^## /gm)).toHaveLength(keys.length)
    for (const k of keys) expect(text).toContain(`](images/${k}.png)`)
    expect(data.views.map((v) => v.image)).toEqual(keys.map((k) => `docs/architecture/images/${k}.png`))
    expect(text).toContain('| Element | Type | Technology | Description | Owner | Status | Documents |')
    expect(text).toMatch(/^# .+ architecture$/m)
  })

  it('reuses the images and leaves the page byte-identical when the model is unchanged', async () => {
    await run(fakes().deps)
    const firstPage = readPage()
    const firstImages = imageFiles().map((n) => readFileSync(path.join(dir, 'docs/architecture/images', n)))
    const f = fakes()
    const result = await run(f.deps)
    expect(f.launches).toEqual([])
    expect((result.data as Data).reused).toBe(true)
    expect((result.data as Data).written).toBe(false)
    expect(readPage()).toBe(firstPage)
    expect(imageFiles().map((n) => readFileSync(path.join(dir, 'docs/architecture/images', n)))).toEqual(firstImages)
  })

  it('re-exports every view when the model changed', async () => {
    await run(fakes().deps)
    const ws = createBigBankSample()
    ws.model.softwareSystems[0].description = 'Changed description'
    writeModel(ws)
    const f = fakes()
    const result = await run(f.deps)
    expect(f.rendered).toEqual(keys)
    expect((result.data as Data).reused).toBe(false)
    expect(readPage()).toContain('Changed description')
  })

  it('re-exports every view when the export viewer was rebuilt', async () => {
    await run(fakes().deps)
    writeFileSync(path.join(viewer, 'index.html'), '<!doctype html><script src="assets/index-new.js"></script>')
    const f = fakes()
    await run(f.deps)
    expect(f.rendered).toEqual(keys)
  })

  it('documents a workspace split with !include and re-exports when an included file changes', async () => {
    const ws = createBigBankSample()
    const full = serializeDSL(ws)
    const people = ws.model.people.map((p) => `${p.id} = person "${p.name}" "${p.description ?? ''}"`).join('\n')
    // Move the people into an included fragment; the rest of the model stays in bank.dsl.
    const withoutPeople = full
      .split('\n')
      .filter((line) => !ws.model.people.some((p) => line.trim().startsWith(`${p.id} = person `)))
      .join('\n')
      .replace(/model \{\n/, 'model {\n!include people.dsl\n')
    writeFileSync(path.join(dir, 'people.dsl'), people + '\n')
    writeFileSync(file, withoutPeople)
    expect(withoutPeople).toContain('!include people.dsl')
    expect(withoutPeople).not.toContain(`"${ws.model.people[0].name}"`)
    const first = await run(fakes().deps)
    expect(first.ok).toBe(true)
    expect(readPage()).toContain(ws.model.people[0].name)

    const unchanged = fakes()
    await run(unchanged.deps)
    expect(unchanged.rendered).toEqual([])

    writeFileSync(path.join(dir, 'people.dsl'), people.replace(ws.model.people[0].description ?? '', 'Edited in the fragment') + '\n')
    const f = fakes()
    await run(f.deps)
    expect(f.rendered).toEqual(keys)
    expect(readPage()).toContain('Edited in the fragment')
  })

  it('re-exports only a view whose image is missing', async () => {
    await run(fakes().deps)
    rmSync(path.join(dir, 'docs/architecture/images', `${keys[1]}.png`))
    const f = fakes()
    await run(f.deps)
    expect(f.rendered).toEqual([keys[1]])
  })

  it('re-exports when the format changes', async () => {
    await run(fakes().deps)
    const f = fakes()
    await run(f.deps, '--format', 'svg')
    expect(f.rendered).toEqual(keys)
    expect(readPage()).toContain(`](images/${keys[0]}.svg)`)
  })

  it('keeps the content outside the generated block', async () => {
    await run(fakes().deps)
    writeFileSync(page(), readPage().replace(/^# .*$/m, '# Our platform\n\nHand-written intro.') + '\nHand-written footer.\n')
    const ws = createBigBankSample()
    ws.model.softwareSystems[0].description = 'Changed again'
    writeModel(ws)
    await run(fakes().deps)
    const text = readPage()
    expect(text).toMatch(/^# Our platform\n\nHand-written intro\./)
    expect(text).toContain('Changed again')
    expect(text.endsWith('\nHand-written footer.\n')).toBe(true)
    expect(text.match(/c4hero:overview fingerprint=/g)).toHaveLength(1)
  })

  it('appends the block to an existing page without one and warns', async () => {
    mkdirSync(path.dirname(page()), { recursive: true })
    writeFileSync(page(), '# Existing notes\n\nKeep me.\n')
    const result = await run(fakes().deps)
    expect(readPage()).toMatch(/^# Existing notes\n\nKeep me\.\n\n<!-- c4hero:overview fingerprint=/)
    expect(result.warnings.some((w) => w.includes('appended'))).toBe(true)
  })

  it('reports a view that fails to render, without an image, and deletes its stale image', async () => {
    await run(fakes().deps)
    const ws = createBigBankSample()
    ws.model.softwareSystems[0].description = 'Changed'
    writeModel(ws)
    const failing = keys[2]
    const result = await run(fakes((v) => (v === failing ? { ok: false, error: 'View has no elements' } : { ok: true, mime: 'image/png', base64: '' })).deps)
    const data = result.data as Data
    expect(result.ok).toBe(true)
    expect(data.views.find((v) => v.key === failing)).toMatchObject({ image: null, rendered: 'failed', reason: 'View has no elements' })
    expect(readPage()).toContain('_The diagram could not be rendered: View has no elements_')
    expect(existsSync(path.join(dir, 'docs/architecture/images', `${failing}.png`))).toBe(false)
    expect(data.removedImages).toEqual([`docs/architecture/images/${failing}.png`])
    expect(result.warnings.some((w) => w.includes(failing))).toBe(true)
  })

  it('deletes the image of a removed view', async () => {
    await run(fakes().deps)
    const ws = createBigBankSample()
    ws.views.componentViews = []
    writeModel(ws)
    const removed = keys.filter((k) => !allViewsOf(ws).some((v) => v.key === k))
    expect(removed).toHaveLength(1)
    const result = await run(fakes().deps)
    expect((result.data as Data).removedImages).toEqual([`docs/architecture/images/${removed[0]}.png`])
    expect(imageFiles()).not.toContain(`${removed[0]}.png`)
    expect(readPage().match(/^## /gm)).toHaveLength(keys.length - 1)
  })

  it('lists linked documents relative to the page, skips the page itself and warns while unlinked', async () => {
    const ws = createBigBankSample()
    const sys = ws.model.softwareSystems.find((s) => s.containers.length > 0)!
    sys.documents = [{ path: 'docs/architecture/README.md', title: 'Overview' }]
    sys.containers[0].documents = [{ path: 'docs/adr/0001 use|pipes.md', title: 'ADR [1]' }]
    writeModel(ws)
    const result = await run(fakes().deps)
    const text = readPage()
    expect(text).toContain('[ADR \\[1\\]](../adr/0001%20use%7Cpipes.md)')
    expect(text).not.toContain('](README.md)')
    expect(result.warnings.some((w) => w.startsWith('No element links'))).toBe(false)

    writeModel(createBigBankSample())
    const unlinked = await run(fakes().deps)
    expect(unlinked.warnings.some((w) => w.startsWith('No element links to docs/architecture/README.md'))).toBe(true)
  })

  it('escapes pipes and newlines in table cells', async () => {
    const ws = createBigBankSample()
    ws.model.people[0].description = 'Uses a | b\nand more'
    writeModel(ws)
    await run(fakes().deps)
    expect(readPage()).toContain('Uses a \\| b<br>and more')
  })

  it('writes into --dir relative to the working directory', async () => {
    const result = await run(fakes().deps, '--dir', 'handbook/arch')
    expect((result.data as Data).pagePath).toBe('handbook/arch/README.md')
    expect(existsSync(path.join(dir, 'handbook/arch/images', `${keys[0]}.png`))).toBe(true)
  })

  it('rejects a --dir outside the project or with a hidden segment', async () => {
    for (const bad of ['../elsewhere', '.hidden/docs']) {
      const err = await run(fakes().deps, '--dir', bad).catch((e) => e)
      expect(err).toBeInstanceOf(CliFailure)
      expect(err.code).toBe('USAGE')
    }
  })

  it('rejects a bad --format before exporting', async () => {
    const f = fakes()
    const err = await run(f.deps, '--format', 'jpg').catch((e) => e)
    expect(err.code).toBe('USAGE')
    expect(f.launches).toEqual([])
  })

  it('fails with EXPORT_ENV and writes no page when no browser exists', async () => {
    const f = fakes()
    f.deps.candidates = () => []
    const err = await run(f.deps).catch((e) => e)
    expect(err.code).toBe('EXPORT_ENV')
    expect(existsSync(page())).toBe(false)
  })
})
