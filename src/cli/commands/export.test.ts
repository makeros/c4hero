/// <reference types="node" />
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { serializeDSL } from '@/lib/dsl'
import { createBigBankSample } from '@/lib/templates'
import { allViewsOf } from '@/store/workspace-helpers'
import { parseArgs } from '../args'
import { CliFailure } from '../errors'
import type { BrowserCandidate } from '../export/browser'
import type { CliResult } from '../output'
import { createExportCommand, type ExportDeps } from './export'

let dir: string
let file: string
let viewer: string
let tmpBase: string
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])
const cand = (name: string, warning?: string): BrowserCandidate => ({ name, path: `/bin/${name}`, source: 'default', ...(warning ? { warning } : {}) })

beforeEach(() => {
  dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'c4hero-export-')))
  mkdirSync(path.join(dir, '.git'))
  file = path.join(dir, 'bank.dsl')
  writeFileSync(file, serializeDSL(createBigBankSample()))
  viewer = path.join(dir, 'viewer')
  mkdirSync(viewer)
  writeFileSync(path.join(viewer, 'index.html'), '<!doctype html>')
  tmpBase = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'c4hero-export-tmpbase-')))
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
  rmSync(tmpBase, { recursive: true, force: true })
})

interface Fakes {
  deps: ExportDeps
  closed: string[]
  serverClosed: () => boolean
  injected: string[]
  launches: string[]
  /** View keys requested from the viewer, in order. */
  exported: string[]
}

/** `behaviour[name]` decides what a candidate does: 'ok', 'launch-fails', or 'page-fails'. */
type Reply = { ok: true; mime: string; base64: string } | { ok: false; error: string }
const okReply = (): Reply => ({ ok: true, mime: 'image/png', base64: PNG.toString('base64') })

/** `onExport(view)` decides each view's reply (throw to simulate a browser failure); default: PNG. */
function fakes(
  candidates: BrowserCandidate[],
  behaviour: Record<string, 'ok' | 'launch-fails' | 'page-fails'> = {},
  onExport: (view: string) => Reply | Promise<Reply> = okReply,
): Fakes {
  const closed: string[] = []
  const injected: string[] = []
  const launches: string[] = []
  const exported: string[] = []
  let serverClosed = false
  const deps: ExportDeps = {
    candidates: () => candidates,
    launch: vi.fn(async (c: BrowserCandidate) => {
      if (behaviour[c.name] === 'launch-fails') throw new Error('spawn failed')
      return { cdp: {} as never, close: async () => void (closed.includes(c.name) || closed.push(c.name)) }
    }),
    openPage: vi.fn(async (_cdp, _url, opts) => {
      injected.push(opts.injectScript)
      return {
        sessionId: 's',
        evaluate: (async (expr: string) => {
          if (expr.includes('__c4heroExportReady')) return { ready: true, error: null }
          exported.push(JSON.parse(expr.slice(expr.indexOf('(') + 1, expr.lastIndexOf(')'))).view)
          return onExport(exported[exported.length - 1])
        }) as never,
      }
    }),
    startServer: vi.fn(async () => ({ url: 'http://127.0.0.1:1/', close: async () => void (serverClosed = true) })),
    viewerDir: () => viewer,
    tempDir: () => tmpBase,
    timeoutMs: 5000,
  }
  // page-fails: wrap launch so the matching candidate's page fails to open
  const origLaunch = deps.launch
  const origOpen = deps.openPage
  let current = ''
  deps.launch = async (c, o) => {
    current = c.name
    launches.push(c.name)
    return origLaunch(c, o)
  }
  deps.openPage = async (cdp, url, o) => {
    if (behaviour[current] === 'page-fails') throw new Error('page crashed')
    return origOpen(cdp, url, o)
  }
  return { deps, closed, serverClosed: () => serverClosed, injected, launches, exported }
}

async function run(deps: ExportDeps, ...argv: string[]): Promise<CliResult> {
  const args = parseArgs(['export', ...argv, '--file', file])
  return createExportCommand(deps).run(args, { cwd: dir })
}

const viewKey = createBigBankSample().views.containerViews[0].key
const allKeys = allViewsOf(createBigBankSample()).map((v) => v.key)

interface BatchData {
  format: string
  outDir: string
  exported: { view: string; out: string; bytes: number }[]
  failed: { view: string; reason: string }[]
  browser: { name: string; source: string } | null
}

describe('export command', () => {
  it('writes <dsl-dir>/<view>.<fmt> by default and reports the browser', async () => {
    const f = fakes([cand('Chrome', 'careful')])
    const result = await run(f.deps, '--view', viewKey, '--format', 'png')
    const out = path.join(dir, `${viewKey}.png`)
    expect(result.data).toEqual({ view: viewKey, format: 'png', out, bytes: PNG.length, browser: { name: 'Chrome', source: 'default' } })
    expect(result.warnings).toEqual(['careful'])
    expect(readFileSync(out)).toEqual(PNG)
    expect(f.injected[0]).toContain('__C4HERO_EXPORT_INPUT__')
    expect(f.injected[0]).toContain('"dsl"')
  })

  it('closes the browser and the server on success', async () => {
    const f = fakes([cand('Chrome')])
    await run(f.deps, '--view', viewKey, '--format', 'svg', '--out', 'sub/x.svg')
    expect(existsSync(path.join(dir, 'sub', 'x.svg'))).toBe(true)
    expect(f.closed).toEqual(['Chrome'])
    expect(f.serverClosed()).toBe(true)
  })

  it('fails with EXPORT_ENV, not INTERNAL, when the export viewer is missing', async () => {
    const f = fakes([cand('Chrome')])
    rmSync(viewer, { recursive: true })
    const err = await run(f.deps, '--view', viewKey, '--format', 'png').catch((e) => e)
    expect(err).toBeInstanceOf(CliFailure)
    expect(err.code).toBe('EXPORT_ENV')
    expect(err.message).toMatch(/export viewer is missing.*npm run build:plugin/)
    expect(f.launches).toEqual([])
    expect(f.deps.startServer).not.toHaveBeenCalled()
  })

  it('rejects an unknown view with candidates before launching anything', async () => {
    const f = fakes([cand('Chrome')])
    const err = await run(f.deps, '--view', 'nope', '--format', 'png').catch((e) => e)
    expect(err).toBeInstanceOf(CliFailure)
    expect(err.code).toBe('NOT_FOUND')
    expect(err.candidates).toContain(viewKey)
    expect(f.launches).toEqual([])
  })

  it('fails with EXPORT_ENV and a C4HERO_BROWSER hint when no browser exists', async () => {
    const f = fakes([])
    const err = await run(f.deps, '--view', viewKey, '--format', 'png').catch((e) => e)
    expect(err.code).toBe('EXPORT_ENV')
    expect(err.message).toContain('C4HERO_BROWSER')
  })

  it('rejects --out outside the project root', async () => {
    const f = fakes([cand('Chrome')])
    const err = await run(f.deps, '--view', viewKey, '--format', 'png', '--out', '../escape.png').catch((e) => e)
    expect(err.code).toBe('USAGE')
    expect(f.launches).toEqual([])
  })

  it.each([
    ['png', 'out.svg'],
    ['svg', 'out'],
    ['png', 'out.PNG.txt'],
    ['png', '.hidden/out.png'],
    ['png', 'sub/.out.png'],
  ])('rejects --format %s with --out %s', async (format, out) => {
    const f = fakes([cand('Chrome')])
    const err = await run(f.deps, '--view', viewKey, '--format', format, '--out', out).catch((e) => e)
    expect(err.code).toBe('USAGE')
    expect(f.launches).toEqual([])
  })

  it('--temp writes <view>.<fmt> into a new c4hero-export-* directory outside the project', async () => {
    const f = fakes([cand('Chrome')])
    const result = await run(f.deps, '--view', viewKey, '--format', 'png', '--temp')
    const out = (result.data as { out: string }).out
    expect(path.basename(out)).toBe(`${viewKey}.png`)
    expect(path.dirname(path.dirname(out))).toBe(tmpBase)
    expect(path.basename(path.dirname(out))).toMatch(/^c4hero-export-/)
    expect(readFileSync(out)).toEqual(PNG)
    expect(existsSync(path.join(dir, `${viewKey}.png`))).toBe(false)
    const again = await run(f.deps, '--view', viewKey, '--format', 'png', '--temp')
    expect(path.dirname((again.data as { out: string }).out)).not.toBe(path.dirname(out))
  })

  it('rejects --temp together with --out', async () => {
    const f = fakes([cand('Chrome')])
    const err = await run(f.deps, '--view', viewKey, '--format', 'png', '--temp', '--out', 'x.png').catch((e) => e)
    expect(err.code).toBe('USAGE')
    expect(f.launches).toEqual([])
  })

  it('--temp creates no directory when the export fails', async () => {
    const f = fakes([])
    const err = await run(f.deps, '--view', viewKey, '--format', 'png', '--temp').catch((e) => e)
    expect(err.code).toBe('EXPORT_ENV')
    expect(readdirSync(tmpBase)).toEqual([])
  })

  it('falls back to the next candidate when launching or the page fails', async () => {
    const f = fakes([cand('A'), cand('B'), cand('C')], { A: 'launch-fails', B: 'page-fails' })
    const result = await run(f.deps, '--view', viewKey, '--format', 'png')
    expect((result.data as { browser: { name: string } }).browser.name).toBe('C')
    expect(f.closed).toEqual(['B', 'C'])
    expect(f.serverClosed()).toBe(true)
  })

  it('cleans up and reports EXPORT_ENV when every candidate fails', async () => {
    const f = fakes([cand('A'), cand('B')], { A: 'page-fails', B: 'launch-fails' })
    const err = await run(f.deps, '--view', viewKey, '--format', 'png').catch((e) => e)
    expect(err.code).toBe('EXPORT_ENV')
    expect(err.message).toContain('A: page crashed')
    expect(f.closed).toEqual(['A'])
    expect(f.serverClosed()).toBe(true)
    expect(existsSync(path.join(dir, `${viewKey}.png`))).toBe(false)
  })

  it('surfaces a viewer-side export error without trying other browsers', async () => {
    const f = fakes([cand('A'), cand('B')])
    f.deps.openPage = async () => ({
      sessionId: 's',
      evaluate: (async (expr: string) =>
        expr.includes('__c4heroExportReady') ? { ready: true, error: null } : { ok: false, error: 'boom' }) as never,
    })
    const err = await run(f.deps, '--view', viewKey, '--format', 'png').catch((e) => e)
    expect(err.code).toBe('VALIDATION')
    expect(err.message).toContain('boom')
    expect(f.closed).toEqual(['A'])
    expect(f.serverClosed()).toBe(true)
  })

  it('validates flags', async () => {
    const f = fakes([cand('A')])
    expect((await run(f.deps, '--view', viewKey, '--format', 'gif').catch((e) => e)).code).toBe('USAGE')
    expect((await run(f.deps, '--view', viewKey, '--format', 'png', '--padding', '-1').catch((e) => e)).code).toBe('USAGE')
    expect((await run(f.deps, '--view', viewKey, '--format', 'png', '--theme', 'blue').catch((e) => e)).code).toBe('USAGE')
  })
})

describe('export command, several views', () => {
  it('--all renders every view in one browser and page and writes <out-dir>/<key>.<fmt>', async () => {
    expect(allKeys.length).toBeGreaterThan(2)
    const f = fakes([cand('Chrome', 'careful')])
    const result = await run(f.deps, '--all', '--format', 'png', '--out-dir', 'out')
    const outDir = path.join(dir, 'out')
    expect(result.ok).toBe(true)
    expect(result.warnings).toEqual(['careful'])
    expect(result.data).toEqual({
      format: 'png',
      outDir,
      exported: allKeys.map((view) => ({ view, out: path.join(outDir, `${view}.png`), bytes: PNG.length })),
      failed: [],
      browser: { name: 'Chrome', source: 'default' },
    })
    for (const key of allKeys) expect(readFileSync(path.join(outDir, `${key}.png`))).toEqual(PNG)
    expect(f.launches).toEqual(['Chrome'])
    expect(f.injected).toHaveLength(1)
    expect(f.exported).toEqual(allKeys)
    expect(f.closed).toEqual(['Chrome'])
    expect(f.serverClosed()).toBe(true)
  })

  it('--all --temp writes every view into one new c4hero-export-* directory outside the project', async () => {
    const f = fakes([cand('Chrome')])
    const result = await run(f.deps, '--all', '--format', 'png', '--temp')
    const data = result.data as { outDir: string; exported: { view: string; out: string }[] }
    expect(result.ok).toBe(true)
    expect(path.dirname(data.outDir)).toBe(tmpBase)
    expect(path.basename(data.outDir)).toMatch(/^c4hero-export-/)
    expect(data.exported.map((e) => e.out)).toEqual(allKeys.map((k) => path.join(data.outDir, `${k}.png`)))
    for (const key of allKeys) expect(readFileSync(path.join(data.outDir, `${key}.png`))).toEqual(PNG)
    for (const key of allKeys) expect(existsSync(path.join(dir, `${key}.png`))).toBe(false)
    expect(f.launches).toEqual(['Chrome'])
  })

  it('rejects --temp together with --out-dir', async () => {
    const f = fakes([cand('Chrome')])
    const err = await run(f.deps, '--all', '--format', 'png', '--temp', '--out-dir', 'out').catch((e) => e)
    expect(err.code).toBe('USAGE')
    expect(f.launches).toEqual([])
  })

  it('--views renders the listed keys in order, once each, next to the .dsl by default', async () => {
    const [a, b, c] = allKeys
    const f = fakes([cand('Chrome')])
    const result = await run(f.deps, '--views', `${c}, ${a}`, '--views', `${c},${b}`, '--format', 'svg')
    const data = result.data as BatchData
    expect(result.ok).toBe(true)
    expect(f.exported).toEqual([c, a, b])
    expect(data.outDir).toBe(dir)
    expect(data.exported.map((e) => e.out)).toEqual([c, a, b].map((k) => path.join(dir, `${k}.svg`)))
    expect(f.launches).toEqual(['Chrome'])
  })

  it('reports a failing view and still writes the others, as ok:false VALIDATION with data', async () => {
    const [a, b, c] = allKeys
    const f = fakes([cand('Chrome')], {}, (view) => (view === b ? { ok: false, error: 'no elements' } : okReply()))
    const result = await run(f.deps, '--views', `${a},${b},${c}`, '--format', 'png', '--out-dir', 'out')
    const data = result.data as BatchData
    expect(result.ok).toBe(false)
    expect(result.error?.code).toBe('VALIDATION')
    expect(result.error?.message).toBe('1 of 3 views failed to export; 2 written.')
    expect(result.error?.candidates).toEqual([`${b}: no elements`])
    expect(data.exported.map((e) => e.view)).toEqual([a, c])
    expect(data.failed).toEqual([{ view: b, reason: 'no elements' }])
    expect(existsSync(path.join(dir, 'out', `${a}.png`))).toBe(true)
    expect(existsSync(path.join(dir, 'out', `${b}.png`))).toBe(false)
    expect(existsSync(path.join(dir, 'out', `${c}.png`))).toBe(true)
    expect(f.launches).toEqual(['Chrome'])
  })

  it('keeps written files and fails the rest when the browser dies mid-batch, without retrying', async () => {
    const [a, b, c] = allKeys
    const f = fakes([cand('A'), cand('B')], {}, (view) => {
      if (view === b) throw new Error('Browser pipe closed')
      return okReply()
    })
    const result = await run(f.deps, '--views', `${a},${b},${c}`, '--format', 'png', '--out-dir', 'out')
    const data = result.data as BatchData
    expect(result.ok).toBe(false)
    expect(data.exported.map((e) => e.view)).toEqual([a])
    expect(data.failed).toEqual([
      { view: b, reason: 'The browser failed: Browser pipe closed' },
      { view: c, reason: 'The browser failed: Browser pipe closed' },
    ])
    expect(f.launches).toEqual(['A'])
    expect(f.serverClosed()).toBe(true)
  })

  it('falls back to the next browser when the first fails before any view is done', async () => {
    const f = fakes([cand('A'), cand('B')], { A: 'page-fails' })
    const result = await run(f.deps, '--all', '--format', 'png', '--out-dir', 'out')
    expect(result.ok).toBe(true)
    expect((result.data as BatchData).browser?.name).toBe('B')
    expect(f.launches).toEqual(['A', 'B'])
  })

  it('fails the unfinished views when the per-view time budget runs out', async () => {
    const [a, b] = allKeys
    const f = fakes([cand('Chrome')], {}, (view) => (view === b ? new Promise<Reply>(() => {}) : okReply()))
    f.deps.timeoutMs = 50
    const result = await run(f.deps, '--views', `${a},${b}`, '--format', 'png', '--out-dir', 'out')
    const data = result.data as BatchData
    expect(result.ok).toBe(false)
    expect(data.exported.map((e) => e.view)).toEqual([a])
    expect(data.failed).toEqual([{ view: b, reason: 'Timed out after 0.1s.' }])
    expect(f.serverClosed()).toBe(true)
  })

  it('rejects unknown --views keys with candidates before launching', async () => {
    const f = fakes([cand('Chrome')])
    const err = await run(f.deps, '--views', `${viewKey},nope,gone`, '--format', 'png').catch((e) => e)
    expect(err.code).toBe('NOT_FOUND')
    expect(err.message).toBe("No views 'nope', 'gone'.")
    expect(err.candidates).toEqual(allKeys)
    expect(f.launches).toEqual([])
  })

  it.each([
    [['--format', 'png'], /--view <key>, --views <a,b,c> or --all is required/],
    [['--all', '--view', 'x', '--format', 'png'], /only one of/],
    [['--all', '--views', 'x', '--format', 'png'], /only one of/],
    [['--views', ' , ', '--format', 'png'], /at least one view key/],
    [['--all', '--format', 'png', '--out', 'x.png'], /--out names a single file/],
    [['--view', 'x', '--format', 'png', '--out', 'x.png', '--out-dir', 'o'], /either --out .* or --out-dir/],
    [['--all', '--format', 'png', '--out-dir', '../escape'], /outside the project root/],
    [['--all', '--format', 'png', '--out-dir', '.hidden'], /hidden/],
    [['--all', '--format', 'png', '--out-dir', 'bank.dsl'], /not a directory/],
  ])('rejects %j with USAGE before launching', async (argv, message) => {
    const f = fakes([cand('Chrome')])
    const err = await run(f.deps, ...argv).catch((e) => e)
    expect(err).toBeInstanceOf(CliFailure)
    expect(err.code).toBe('USAGE')
    expect(err.message).toMatch(message)
    expect(f.launches).toEqual([])
  })

  it('--view with --out-dir writes <out-dir>/<key>.<fmt> and keeps the single-view data shape', async () => {
    const f = fakes([cand('Chrome')])
    const result = await run(f.deps, '--view', viewKey, '--format', 'png', '--out-dir', 'docs/img')
    const out = path.join(dir, 'docs', 'img', `${viewKey}.png`)
    expect(result.data).toEqual({ view: viewKey, format: 'png', out, bytes: PNG.length, browser: { name: 'Chrome', source: 'default' } })
    expect(existsSync(out)).toBe(true)
  })
})
