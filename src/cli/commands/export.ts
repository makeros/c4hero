/// <reference types="node" />
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { hasHiddenSegment, isInsideRoot, isInsideRootReal } from '@/lib/docPath'
import { sidecarName } from '@/lib/sidecarName'
import { allViewsOf, findViewHelper } from '@/store/workspace-helpers'
import { boolFlag, flag, flagAll, type ParsedArgs } from '../args'
import { discoverWorkspace, projectRootFor } from '../discover'
import { CliFailure } from '../errors'
import { listCandidates, systemProbe, type BrowserCandidate } from '../export/browser'
import { launchBrowser, openPage, type LaunchedBrowser, type Page } from '../export/cdp'
import { resolveViewerDir, startStaticServer, type StaticServer } from '../export/server'
import type { CliResult } from '../output'
import { openSession } from '../session'
import type { CommandContext, CommandModule } from './types'

/** Hard time budget per view; a batch of n views gets n times this. */
const HARD_TIMEOUT_MS = 60_000
const POLL_MS = 100

/** Everything the command needs from the machine, injected so tests run without a browser. */
export interface ExportDeps {
  candidates(): BrowserCandidate[]
  launch(candidate: BrowserCandidate, opts: { timeoutMs: number }): Promise<LaunchedBrowser>
  openPage(cdp: LaunchedBrowser['cdp'], url: string, opts: { injectScript: string; timeoutMs: number }): Promise<Page>
  startServer(dir: string): Promise<StaticServer>
  viewerDir(): string
  /** Base directory for `--temp` output; a fresh `c4hero-export-*` directory is created inside it. */
  tempDir(): string
  /** Hard time budget per view. */
  timeoutMs: number
}

export const defaultExportDeps: ExportDeps = {
  candidates: () => listCandidates(process.platform, systemProbe()),
  launch: launchBrowser,
  openPage,
  startServer: startStaticServer,
  viewerDir: () => resolveViewerDir(),
  tempDir: () => os.tmpdir(),
  timeoutMs: HARD_TIMEOUT_MS,
}

type ExportReply = { ok: true; mime: string; base64: string } | { ok: false; error: string }

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Waits for the viewer to report ready (or an input error), within `deadline`. */
async function waitReady(page: Page, deadline: number): Promise<void> {
  while (Date.now() < deadline) {
    const state = await page.evaluate<{ ready: boolean; error: string | null }>(
      '({ ready: window.__c4heroExportReady === true, error: window.__c4heroExportError ?? null })',
    )
    if (state.error) throw new CliFailure('VALIDATION', `The export viewer rejected the workspace: ${state.error}`)
    if (state.ready) return
    await sleep(POLL_MS)
  }
  throw new Error('Timed out waiting for the export viewer to become ready')
}

interface Target {
  view: string
  out: string
}
interface Exported {
  view: string
  out: string
  bytes: number
}
interface Failed {
  view: string
  reason: string
}

/** One export call: the views to render in one browser and page session, and their outcomes. */
interface Job {
  injectScript: string
  request: { format: 'png' | 'svg'; theme: 'light' | 'dark'; padding?: number }
  targets: Target[]
  deadline: number
  /** Browsers launched so far; the command closes any still open when it ends (close is idempotent). */
  launched: LaunchedBrowser[]
  exported: Exported[]
  failed: Failed[]
  /** The candidate whose page rendered (or is rendering) the views. */
  candidate?: BrowserCandidate
  /** Set when the hard timeout fires; the render loop then stops recording results. */
  cancelled: boolean
}

const settledCount = (job: Job) => job.exported.length + job.failed.length

/** Marks every target without an outcome as failed with `reason`. */
function failRemaining(job: Job, reason: string): void {
  const done = new Set([...job.exported, ...job.failed].map((r) => r.view))
  for (const t of job.targets) if (!done.has(t.view)) job.failed.push({ view: t.view, reason })
}

/** Renders every target in one browser and page. A view the viewer rejects, or
 *  whose file cannot be written, is recorded as failed and the next one runs;
 *  a browser-level error is thrown for the caller to handle. */
async function renderWith(deps: ExportDeps, candidate: BrowserCandidate, url: string, job: Job): Promise<void> {
  const remaining = () => Math.max(1000, job.deadline - Date.now())
  const browser = await deps.launch(candidate, { timeoutMs: remaining() })
  job.launched.push(browser)
  try {
    const page = await deps.openPage(browser.cdp, url, { injectScript: job.injectScript, timeoutMs: remaining() })
    await waitReady(page, job.deadline)
    job.candidate = candidate
    for (const target of job.targets) {
      if (job.cancelled) return
      const request = { view: target.view, ...job.request }
      const reply = await page.evaluate<ExportReply>(`window.__c4heroExport(${JSON.stringify(request)})`, true)
      if (job.cancelled) return
      if (!reply.ok) {
        job.failed.push({ view: target.view, reason: reply.error })
        continue
      }
      const bytes = Buffer.from(reply.base64, 'base64')
      try {
        mkdirSync(path.dirname(target.out), { recursive: true })
        writeFileSync(target.out, bytes)
        job.exported.push({ view: target.view, out: target.out, bytes: bytes.length })
      } catch (e) {
        job.failed.push({ view: target.view, reason: `Could not write ${target.out}: ${messageOf(e)}` })
      }
    }
  } finally {
    await browser.close()
  }
}

function envFailure(detail: string): CliFailure {
  return new CliFailure(
    'EXPORT_ENV',
    `${detail} Install a Chromium-based browser (Chrome, Edge, Brave, Chromium) or point C4HERO_BROWSER at its binary.`,
  )
}

/** Runs the job: tries each candidate until one renders. Falls back to the next
 *  candidate only while no view has an outcome; after that, a browser failure
 *  or the hard timeout marks the remaining views failed. Resolves to the
 *  candidate used, or undefined when there was nothing to render. */
async function runJob(deps: ExportDeps, candidates: BrowserCandidate[], url: string, job: Job): Promise<BrowserCandidate | undefined> {
  if (job.targets.length === 0) return undefined
  const work = (async () => {
    const failures: string[] = []
    for (const candidate of candidates) {
      try {
        await renderWith(deps, candidate, url, job)
        return candidate
      } catch (e) {
        if (e instanceof CliFailure) throw e
        if (job.cancelled) return candidate
        if (settledCount(job) > 0) {
          failRemaining(job, `The browser failed: ${messageOf(e)}`)
          return candidate
        }
        failures.push(`${candidate.name}: ${messageOf(e)}`)
      }
    }
    throw envFailure(`Could not export with any browser (${failures.join('; ')}).`)
  })()
  work.catch(() => {})
  const budgetMs = deps.timeoutMs * job.targets.length
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), Math.max(0, job.deadline - Date.now()))
  })
  try {
    const outcome = await Promise.race([work, timeout])
    if (outcome !== 'timeout') return outcome
    job.cancelled = true
    if (settledCount(job) === 0) throw envFailure(`Export timed out after ${budgetMs / 1000}s.`)
    failRemaining(job, `Timed out after ${budgetMs / 1000}s.`)
    return job.candidate
  } finally {
    clearTimeout(timer)
  }
}

type Mode = { kind: 'single'; view: string } | { kind: 'batch'; views: string[] | 'all' }

function parseMode(args: ParsedArgs): Mode {
  const view = flag(args, 'view')
  const hasViews = args.flags['views'] !== undefined
  const all = boolFlag(args, 'all')
  const given = [view !== undefined, hasViews, all].filter(Boolean).length
  if (given === 0) throw new CliFailure('USAGE', '--view <key>, --views <a,b,c> or --all is required')
  if (given > 1) throw new CliFailure('USAGE', 'Use only one of --view, --views and --all')
  if (view !== undefined) return { kind: 'single', view }
  if (all) return { kind: 'batch', views: 'all' }
  const keys = flagAll(args, 'views')
    .flatMap((v) => v.split(','))
    .map((k) => k.trim())
    .filter((k) => k !== '' && k !== 'true')
  if (keys.length === 0) throw new CliFailure('USAGE', '--views needs at least one view key, e.g. --views a,b')
  return { kind: 'batch', views: [...new Set(keys)] }
}

/** A view key that cannot be used as `<key>.<format>` inside --out-dir. */
const unsafeFileKey = (key: string) => /[\\/]/.test(key) || key.startsWith('.')

export function createExportCommand(deps: ExportDeps): CommandModule {
  return {
    name: 'export',
    summary: 'Render one or several views to PNG or SVG files using a local Chromium-based browser',
    flags: { values: ['view', 'views', 'format', 'theme', 'out', 'out-dir', 'padding'], booleans: ['all', 'temp'] },
    usage:
      'export (--view <key> | --views <a,b,c> | --all) --format png|svg [--theme light|dark] [--out <path> | --out-dir <dir>] [--temp] [--padding <fraction, default 0.05>] [--file <dsl>]',
    async run(args: ParsedArgs, ctx: CommandContext): Promise<CliResult> {
      const mode = parseMode(args)
      const format = flag(args, 'format')
      if (format !== 'png' && format !== 'svg') throw new CliFailure('USAGE', '--format must be png or svg')
      const theme = flag(args, 'theme') ?? 'light'
      if (theme !== 'light' && theme !== 'dark') throw new CliFailure('USAGE', '--theme must be light or dark')
      const paddingRaw = flag(args, 'padding')
      const padding = paddingRaw === undefined ? undefined : Number(paddingRaw)
      if (padding !== undefined && !(Number.isFinite(padding) && padding >= 0)) {
        throw new CliFailure('USAGE', '--padding must be a non-negative fraction of the canvas, e.g. 0.05')
      }
      const outFlag = flag(args, 'out')
      const outDirFlag = flag(args, 'out-dir')
      if (outFlag !== undefined && outDirFlag !== undefined) {
        throw new CliFailure('USAGE', 'Use either --out (one file) or --out-dir (a directory), not both')
      }
      const temp = boolFlag(args, 'temp')
      if (temp && (outFlag !== undefined || outDirFlag !== undefined)) {
        throw new CliFailure('USAGE', '--temp picks its own directory; do not combine it with --out or --out-dir')
      }
      if (outFlag !== undefined && mode.kind === 'batch') {
        throw new CliFailure('USAGE', '--out names a single file; use --out-dir <dir> with --views or --all')
      }

      const file = discoverWorkspace({ file: flag(args, 'file'), cwd: ctx.cwd })
      const session = openSession(file, { force: true, readOnly: true })
      const ws = session.workspace()
      const allKeys = allViewsOf(ws).map((v) => v.key)
      const keys = mode.kind === 'single' ? [mode.view] : mode.views === 'all' ? allKeys : mode.views
      const missing = keys.filter((k) => !findViewHelper(ws, k))
      if (missing.length > 0) {
        const names = missing.map((k) => `'${k}'`).join(', ')
        throw new CliFailure('NOT_FOUND', `No view${missing.length > 1 ? 's' : ''} ${names}.`, allKeys)
      }
      if (keys.length === 0) throw new CliFailure('USAGE', 'The workspace has no views to export.')

      const root = projectRootFor(session.file)
      // With --temp, outDir is a placeholder until the render starts; the directory is the CLI's own, outside the project.
      let outDir = outDirFlag !== undefined ? path.resolve(ctx.cwd, outDirFlag) : path.dirname(session.file)
      if (!temp && (outDirFlag !== undefined || mode.kind === 'batch')) {
        const shown = outDirFlag ?? outDir
        if (!isInsideRoot(root, outDir) || !isInsideRootReal(root, outDir)) {
          throw new CliFailure('USAGE', `--out-dir '${shown}' resolves outside the project root ${root}.`)
        }
        if (hasHiddenSegment(path.relative(root, outDir))) {
          throw new CliFailure('USAGE', `--out-dir '${shown}' must not contain hidden ('.'-prefixed) path segments.`)
        }
        if (existsSync(outDir) && !statSync(outDir).isDirectory()) {
          throw new CliFailure('USAGE', `--out-dir '${shown}' exists and is not a directory.`)
        }
      }

      const targets: Target[] = []
      const failed: Failed[] = []
      if (mode.kind === 'single') {
        const out = outFlag ? path.resolve(ctx.cwd, outFlag) : path.join(outDir, `${mode.view}.${format}`)
        const shown = outFlag ?? out
        if (!temp && (!isInsideRoot(root, out) || !isInsideRootReal(root, out))) {
          throw new CliFailure('USAGE', `--out '${shown}' resolves outside the project root ${root}.`)
        }
        if (path.extname(out).toLowerCase() !== `.${format}`) {
          throw new CliFailure('USAGE', `--out '${shown}' must end in .${format} to match --format ${format}.`)
        }
        if (!temp && hasHiddenSegment(path.relative(root, out))) {
          throw new CliFailure('USAGE', `--out '${shown}' must not contain hidden ('.'-prefixed) path segments.`)
        }
        targets.push({ view: mode.view, out })
      } else {
        for (const view of keys) {
          if (unsafeFileKey(view)) failed.push({ view, reason: `The view key cannot be used as a file name in --out-dir.` })
          else targets.push({ view, out: path.join(outDir, `${view}.${format}`) })
        }
      }

      const viewerDir = deps.viewerDir()
      if (!existsSync(path.join(viewerDir, 'index.html'))) {
        throw new CliFailure(
          'EXPORT_ENV',
          `The export viewer is missing (${viewerDir}). Reinstall the c4hero plugin; in a clone of the c4hero repository, run npm run build:plugin.`,
        )
      }

      const candidates = deps.candidates()
      if (candidates.length === 0) throw envFailure('No Chromium-based browser was found.')

      const sidecarPath = path.join(path.dirname(session.file), sidecarName(path.basename(session.file)))
      const input = {
        dsl: session.source,
        sidecar: existsSync(sidecarPath) ? readFileSync(sidecarPath, 'utf8') : null,
        name: path.basename(session.file, path.extname(session.file)),
      }
      const job: Job = {
        injectScript: `window.__C4HERO_EXPORT_INPUT__ = ${JSON.stringify(input)};`,
        request: { format, theme, ...(padding !== undefined ? { padding } : {}) },
        targets,
        deadline: Date.now() + deps.timeoutMs * Math.max(1, targets.length),
        launched: [],
        exported: [],
        failed,
        cancelled: false,
      }

      // --temp: create the directory only now, after every check, and remove it below if nothing was written.
      const tempOut = temp ? mkdtempSync(path.join(deps.tempDir(), 'c4hero-export-')) : undefined
      if (tempOut) {
        outDir = tempOut
        for (const t of targets) t.out = path.join(tempOut, path.basename(t.out))
      }

      const server = targets.length > 0 ? await deps.startServer(viewerDir) : undefined
      try {
        const candidate = server ? await runJob(deps, candidates, server.url, job) : undefined
        const warnings = candidate?.warning ? [candidate.warning] : []
        const browser = candidate ? { name: candidate.name, source: candidate.source } : null

        if (mode.kind === 'single') {
          const [done] = job.exported
          if (!done) throw new CliFailure('VALIDATION', `Export failed: ${job.failed[0]?.reason ?? 'no output'}`)
          return {
            ok: true,
            command: 'export',
            file: session.file,
            data: { view: done.view, format, out: done.out, bytes: done.bytes, browser },
            warnings,
          }
        }

        const order = new Map(keys.map((k, i) => [k, i]))
        const byOrder = (a: { view: string }, b: { view: string }) => order.get(a.view)! - order.get(b.view)!
        const exported = [...job.exported].sort(byOrder)
        const failedSorted = [...job.failed].sort(byOrder)
        const data = { format, outDir, exported, failed: failedSorted, browser }
        if (failedSorted.length === 0) return { ok: true, command: 'export', file: session.file, data, warnings }
        return {
          ok: false,
          command: 'export',
          file: session.file,
          data,
          warnings,
          error: {
            code: 'VALIDATION',
            message: `${failedSorted.length} of ${keys.length} views failed to export; ${exported.length} written.`,
            candidates: failedSorted.map((f) => `${f.view}: ${f.reason}`),
          },
        }
      } finally {
        await Promise.allSettled(job.launched.map((b) => b.close()))
        await server?.close()
        if (tempOut && job.exported.length === 0) rmSync(tempOut, { recursive: true, force: true })
      }
    },
  }
}

export const exportCommands: CommandModule[] = [createExportCommand(defaultExportDeps)]
