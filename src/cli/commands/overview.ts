/// <reference types="node" />
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { walkDeploymentNodes } from '@/lib/deployment'
import { docPathProblem, isInsideRoot, isInsideRootReal } from '@/lib/docPath'
import { sidecarName } from '@/lib/sidecarName'
import { allViewsOf, findElementHelper, forEachElementHelper } from '@/store/workspace-helpers'
import type { DocLink, View, Workspace } from '@/types/model'
import { flag, type ParsedArgs } from '../args'
import { discoverWorkspace, projectRootFor } from '../discover'
import { CliFailure } from '../errors'
import type { CliResult } from '../output'
import { openSession } from '../session'
import { createExportCommand, defaultExportDeps, type ExportDeps } from './export'
import type { CommandContext, CommandModule } from './types'

declare const __CLI_VERSION__: string | undefined
const VERSION = typeof __CLI_VERSION__ === 'string' ? __CLI_VERSION__ : 'dev'

const DEFAULT_DIR = 'docs/architecture'
const PAGE = 'README.md'
const IMAGES = 'images'
const START_RE = /<!-- c4hero:overview fingerprint=([0-9a-f]+) -->/
const END = '<!-- /c4hero:overview -->'

const VIEW_TYPE: Record<View['type'], string> = {
  systemLandscape: 'System Landscape',
  systemContext: 'System Context',
  container: 'Container',
  component: 'Component',
  dynamic: 'Dynamic',
  deployment: 'Deployment',
}

/** One table row; `rank` orders rows by element type. */
interface Row {
  rank: number
  id: string
  name: string
  type: string
  technology?: string
  description?: string
  owner?: string
  status?: string
  documents: DocLink[]
}

/** The existing page split around the generated block. */
interface ExistingPage {
  before: string
  after: string
  fingerprint: string | null
  images: string[]
  hasBlock: boolean
}

function readExisting(page: string): ExistingPage | null {
  if (!existsSync(page)) return null
  const text = readFileSync(page, 'utf8')
  const start = START_RE.exec(text)
  const end = start ? text.indexOf(END, start.index) : -1
  if (!start || end === -1) return { before: text, after: '', fingerprint: null, images: [], hasBlock: false }
  const block = text.slice(start.index, end)
  const images = [...block.matchAll(/\]\((images\/[^)\s]+)\)/g)].map((m) => decodeURI(m[1]))
  return {
    before: text.slice(0, start.index),
    after: text.slice(end + END.length),
    fingerprint: start[1],
    images,
    hasBlock: true,
  }
}

/** Changes whenever a re-export could render differently: the CLI version,
 *  the export viewer build (its index.html names content-hashed assets), the
 *  export options, and what export hands the viewer: the DSL with its
 *  `!include`s inlined, and the sidecar. */
function fingerprintOf(source: string, file: string, viewerDir: string, format: string, theme: string): string {
  const sidecar = path.join(path.dirname(file), sidecarName(path.basename(file)))
  const viewerIndex = path.join(viewerDir, 'index.html')
  const hash = createHash('sha256')
  for (const part of [VERSION, format, theme, source]) hash.update(`${part}\0`)
  for (const part of [viewerIndex, sidecar]) {
    if (existsSync(part)) hash.update(readFileSync(part))
    hash.update('\0')
  }
  return hash.digest('hex')
}

/** Table rows for the elements a view shows, model elements and deployment elements alike. */
function rowsOf(ws: Workspace, view: View): Row[] {
  const deployment = new Map<string, Row>()
  for (const env of ws.model.deploymentEnvironments ?? []) {
    if (view.type === 'deployment' && view.environment && env.name !== view.environment) continue
    walkDeploymentNodes(env, (node) => {
      deployment.set(node.id, { rank: 4, id: node.id, name: node.name, type: 'Deployment Node', technology: node.technology, description: node.description, owner: node.owner, status: node.status, documents: node.documents ?? [] })
      for (const infra of node.infrastructureNodes) {
        deployment.set(infra.id, { rank: 5, id: infra.id, name: infra.name, type: 'Infrastructure Node', technology: infra.technology, description: infra.description, owner: infra.owner, status: infra.status, documents: infra.documents ?? [] })
      }
      for (const inst of [...node.containerInstances, ...node.softwareSystemInstances]) {
        const of = findElementHelper(ws, inst.type === 'containerInstance' ? inst.containerId : inst.softwareSystemId)
        if (!of) continue
        const type = inst.type === 'containerInstance' ? 'Container instance' : 'Software System instance'
        const technology = of.type === 'container' ? of.technology : undefined
        deployment.set(inst.id, { rank: 6, id: inst.id, name: `${of.name} (on ${node.name})`, type, technology, description: of.description, owner: of.owner, status: of.status, documents: of.documents ?? [] })
      }
    })
  }
  const rows: Row[] = []
  for (const { id } of view.elements) {
    const el = findElementHelper(ws, id)
    if (!el) {
      const row = deployment.get(id)
      if (row) rows.push(row)
      continue
    }
    const external = (el.type === 'person' || el.type === 'softwareSystem') && el.location === 'External'
    const label = { person: 'Person', softwareSystem: 'Software System', container: 'Container', component: 'Component' }[el.type]
    const rank = { person: 0, softwareSystem: 1, container: 2, component: 3 }[el.type]
    const technology = el.type === 'container' || el.type === 'component' ? el.technology : undefined
    rows.push({ rank, id: el.id, name: el.name, type: external ? `${label} (external)` : label, technology, description: el.description, owner: el.owner, status: el.status, documents: el.documents ?? [] })
  }
  return rows.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, 'en') || a.id.localeCompare(b.id, 'en'))
}

/** A table cell: one line, pipes escaped. */
const cell = (text: string | undefined) => (text ?? '').trim().replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>')

/** An inline markdown link target, safe for spaces and parentheses. */
const href = (p: string) => encodeURI(p).replace(/\(/g, '%28').replace(/\)/g, '%29')

function scopeOf(ws: Workspace, view: View): string | null {
  const id = view.containerId ?? view.softwareSystemId
  if (id) return findElementHelper(ws, id)?.name ?? id
  return view.environment ?? null
}

interface ViewOutcome {
  key: string
  title: string
  image: string | null
  rendered: 'exported' | 'reused' | 'failed'
  reason?: string
}

function renderBlock(ws: Workspace, opts: { fingerprint: string; dslPath: string; pagePath: string; outcomes: ViewOutcome[] }): string {
  const pageDir = path.posix.dirname(opts.pagePath)
  const views = allViewsOf(ws)
  const lines = [
    `<!-- c4hero:overview fingerprint=${opts.fingerprint} -->`,
    '',
    `_Generated by c4hero from \`${opts.dslPath}\`. Everything between the \`c4hero:overview\` comments is rewritten on each run: edit the model, then run \`/c4hero:docs\` again._`,
    '',
  ]
  if (ws.description?.trim()) lines.push(ws.description.trim(), '')
  views.forEach((view, i) => {
    const outcome = opts.outcomes[i]
    const scope = scopeOf(ws, view)
    lines.push(`## ${outcome.title}`, '')
    lines.push(`${VIEW_TYPE[view.type]} view \`${view.key}\`${scope ? ` of ${scope}` : ''}.`, '')
    if (view.description?.trim()) lines.push(view.description.trim(), '')
    if (outcome.image) lines.push(`![${outcome.title}](${href(outcome.image)})`, '')
    else lines.push(`_The diagram could not be rendered: ${outcome.reason ?? 'unknown reason'}_`, '')
    const rows = rowsOf(ws, view)
    if (rows.length === 0) {
      lines.push('_No elements._', '')
      return
    }
    lines.push('| Element | Type | Technology | Description | Owner | Status | Documents |')
    lines.push('| --- | --- | --- | --- | --- | --- | --- |')
    for (const r of rows) {
      const docs = r.documents
        .filter((d) => d.path !== opts.pagePath)
        .map((d) => `[${cell(d.title || d.path).replace(/[[\]]/g, '\\$&')}](${href(path.posix.relative(pageDir, d.path))})`)
        .join(', ')
      lines.push(`| ${[r.name, r.type, r.technology, r.description, r.owner, r.status].map(cell).join(' | ')} | ${docs} |`)
    }
    lines.push('')
  })
  lines.push(END)
  return lines.join('\n')
}

/** True when any element or relationship links `pagePath`. */
function isLinked(ws: Workspace, pagePath: string): boolean {
  let linked = ws.model.relationships.some((r) => r.documents?.some((d) => d.path === pagePath))
  forEachElementHelper(ws, (el) => (linked ||= el.documents?.some((d) => d.path === pagePath) ?? false))
  return linked
}

export function createOverviewCommand(deps: ExportDeps): CommandModule {
  const exporter = createExportCommand(deps)
  return {
    name: 'overview',
    summary: 'Write an architecture overview page: every view as an image plus a table of its elements',
    flags: { values: ['dir', 'format', 'theme'] },
    usage: `overview [--dir <dir, default ${DEFAULT_DIR}>] [--format png|svg, default png] [--theme light|dark] [--file <dsl>]`,
    async run(args: ParsedArgs, ctx: CommandContext): Promise<CliResult> {
      const format = flag(args, 'format') ?? 'png'
      if (format !== 'png' && format !== 'svg') throw new CliFailure('USAGE', '--format must be png or svg')
      const theme = flag(args, 'theme') ?? 'light'
      if (theme !== 'light' && theme !== 'dark') throw new CliFailure('USAGE', '--theme must be light or dark')

      const file = discoverWorkspace({ file: flag(args, 'file'), cwd: ctx.cwd })
      const session = openSession(file, { force: true, readOnly: true })
      const ws = session.workspace()
      const root = projectRootFor(file)
      const dirFlag = flag(args, 'dir')
      const dir = dirFlag !== undefined ? path.resolve(ctx.cwd, dirFlag) : path.join(root, DEFAULT_DIR)
      const shown = dirFlag ?? DEFAULT_DIR
      if (!isInsideRoot(root, dir) || !isInsideRootReal(root, dir)) {
        throw new CliFailure('USAGE', `--dir '${shown}' resolves outside the project root ${root}.`)
      }
      const pagePath = path.relative(root, path.join(dir, PAGE)).split(path.sep).join('/')
      const problem = docPathProblem(pagePath)
      if (problem) throw new CliFailure('USAGE', `--dir '${shown}' cannot hold the page: ${problem}.`)
      if (existsSync(dir) && !statSync(dir).isDirectory()) throw new CliFailure('USAGE', `--dir '${shown}' exists and is not a directory.`)

      const views = allViewsOf(ws)
      if (views.length === 0) throw new CliFailure('USAGE', 'The workspace has no views to document.')

      const page = path.join(dir, PAGE)
      const imagesDir = path.join(dir, IMAGES)
      const existing = readExisting(page)
      const fingerprint = fingerprintOf(session.source, file, deps.viewerDir(), format, theme)
      const reuse = existing?.fingerprint === fingerprint
      const imageOf = (key: string) => path.join(imagesDir, `${key}.${format}`)
      const stale = views.map((v) => v.key).filter((k) => !reuse || !existsSync(imageOf(k)))

      const warnings: string[] = []
      const exported = new Set<string>()
      const failed = new Map<string, string>()
      let browser: unknown = null
      if (stale.length > 0) {
        const exportArgs: ParsedArgs = {
          command: 'export',
          positionals: [],
          flags: { views: [stale.join(',')], format: [format], theme: [theme], 'out-dir': [imagesDir], file: [file] },
          pretty: false,
        }
        const result = await exporter.run(exportArgs, ctx)
        const data = result.data as { exported: { view: string }[]; failed: { view: string; reason: string }[]; browser: unknown }
        for (const e of data.exported) exported.add(e.view)
        for (const f of data.failed) failed.set(f.view, f.reason)
        browser = data.browser
        warnings.push(...result.warnings)
      }

      const outcomes: ViewOutcome[] = views.map((v) => {
        const title = v.title?.trim() || v.key
        const image = `${IMAGES}/${v.key}.${format}`
        if (failed.has(v.key)) return { key: v.key, title, image: null, rendered: 'failed', reason: failed.get(v.key) }
        return { key: v.key, title, image, rendered: exported.has(v.key) ? 'exported' : 'reused' }
      })
      for (const o of outcomes) if (o.rendered === 'failed') warnings.push(`View '${o.key}' could not be rendered: ${o.reason}`)

      // Images this page no longer references: views that were removed or failed to render.
      // Left in place, a later run with the same fingerprint would pick them up again.
      const current = new Set(outcomes.flatMap((o) => (o.image ? [o.image] : [])))
      const candidates = new Set([...(existing?.images ?? []), ...outcomes.filter((o) => !o.image).map((o) => `${IMAGES}/${o.key}.${format}`)])
      const removedImages: string[] = []
      for (const rel of [...candidates].sort()) {
        const abs = path.join(dir, rel)
        if (current.has(rel) || !isInsideRoot(imagesDir, abs) || !existsSync(abs)) continue
        rmSync(abs, { force: true })
        removedImages.push(path.relative(root, abs).split(path.sep).join('/'))
      }

      const dslPath = path.relative(root, file).split(path.sep).join('/')
      const block = renderBlock(ws, { fingerprint, dslPath, pagePath, outcomes })
      let text: string
      if (existing?.hasBlock) text = existing.before + block + existing.after
      else if (existing) {
        text = `${existing.before.replace(/\s*$/, '')}\n\n${block}\n`
        warnings.push(`${pagePath} had no c4hero:overview block; the generated block was appended and the rest of the file kept.`)
      } else text = `# ${ws.name?.trim() || path.basename(file, path.extname(file))} architecture\n\n${block}\n`
      const written = existing === null || readFileSync(page, 'utf8') !== text
      if (written) {
        mkdirSync(dir, { recursive: true })
        writeFileSync(page, text)
      }
      if (!isLinked(ws, pagePath)) {
        warnings.push(`No element links to ${pagePath}; link it with: c4hero link-doc <system> --path ${pagePath} --title "Architecture overview"`)
      }

      return {
        ok: true,
        command: 'overview',
        file,
        data: {
          page,
          pagePath,
          written,
          fingerprint,
          reused: reuse,
          views: outcomes.map((o) => ({ ...o, image: o.image ? path.posix.join(path.posix.dirname(pagePath), o.image) : null })),
          removedImages,
          browser,
        },
        warnings,
      }
    },
  }
}

export const overviewCommands: CommandModule[] = [createOverviewCommand(defaultExportDeps)]
