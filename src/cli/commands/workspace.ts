/// <reference types="node" />
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { DocLink, Workspace } from '@/types/model'
import { walkDeploymentNodes } from '@/lib/deployment'
import { serializeDSL } from '@/lib/dsl'
import { healthFieldCounts, missingInfoGaps } from '@/lib/ai/sweep'
import { checkModelIntegrity } from '@/lib/modelIntegrity'
import { isInsideRoot, isInsideRootReal } from '@/lib/docPath'
import { validateScope } from '@/lib/scopeValidation'
import { extractSidecar, serializeSidecar } from '@/lib/sidecar'
import { sidecarName } from '@/lib/sidecarName'
import {
  createBigBankSample,
  createBlankWorkspace,
  createEventDrivenTemplate,
  createMicroservicesTemplate,
  createMonolithTemplate,
} from '@/lib/templates'
import { boolFlag, flag } from '../args'
import { CliFailure, ParseFailedError, type ParseErrorDetail } from '../errors'
import { discoverWorkspace, findRoot, projectRootFor, workspacesIncluding } from '../discover'
import { isWorkspaceSource } from '../includes'
import { describeFinding, findLossyConstructs } from '../lossyGuard'
import type { CliResult } from '../output'
import { openSession, type Session } from '../session'
import type { CommandModule } from './types'

// ─── init ───────────────────────────────────────────────────────────

const TEMPLATES: Record<string, () => Workspace> = {
  blank: () => createBlankWorkspace(),
  microservices: createMicroservicesTemplate,
  monolith: createMonolithTemplate,
  eventDriven: createEventDrivenTemplate,
  bigBank: createBigBankSample,
}

const init: CommandModule = {
  name: 'init',
  summary: 'Create a workspace from a template',
  flags: { values: ['template', 'name'], booleans: ['overwrite'] },
  usage: 'init --template blank|microservices|monolith|eventDriven|bigBank [--name <name>] [--file <dsl>] [--overwrite]',
  run(args, ctx) {
    const templateName = flag(args, 'template') ?? 'blank'
    const make = templateName in TEMPLATES ? TEMPLATES[templateName] : undefined
    if (!make) throw new CliFailure('USAGE', `--template must be one of ${Object.keys(TEMPLATES).join(', ')}`)

    const file = path.resolve(ctx.cwd, flag(args, 'file') ?? 'workspace.dsl')
    const root = findRoot(ctx.cwd)
    if (!isInsideRoot(root, file) || !isInsideRootReal(root, file)) {
      throw new CliFailure('USAGE', `--file '${flag(args, 'file')}' resolves outside the project root ${root}.`)
    }
    if (existsSync(file) && !boolFlag(args, 'overwrite')) {
      throw new CliFailure('USAGE', `${file} already exists. Pass --overwrite to replace it.`)
    }

    const ws = make()
    const name = flag(args, 'name')
    if (name !== undefined) ws.name = name

    const sidecarPath = path.join(path.dirname(file), sidecarName(path.basename(file)))
    const sidecar = extractSidecar(ws)
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, serializeDSL(ws))
    if (sidecar) writeFileSync(sidecarPath, serializeSidecar(sidecar))
    else rmSync(sidecarPath, { force: true })

    return {
      ok: true,
      command: 'init',
      file,
      data: { template: templateName, name: ws.name, sidecar: sidecar ? sidecarPath : null },
      warnings: [],
    }
  },
}

// ─── check ──────────────────────────────────────────────────────────

interface Finding {
  kind: string
  message: string
  line?: number
  /** The file `line` is in, relative to the workspace file's directory, when
   *  it is not the workspace file itself (a file it `!include`s). */
  file?: string
  id?: string
}

interface CheckData {
  /** Set when `--file` named a fragment: the fragment, while `file` is the
   *  workspace that includes it, which is what was checked. */
  fragment?: string
  errors: Finding[]
  warnings: Finding[]
  info: Finding[]
  health: (ReturnType<typeof healthFieldCounts> & { gaps: Record<string, number> }) | null
}

function checkResult(file: string, data: CheckData): CliResult {
  if (data.errors.length === 0) return { ok: true, command: 'check', file, data, warnings: [] }
  const parse = data.errors.some((e) => e.kind === 'parse')
  return {
    ok: false,
    command: 'check',
    file,
    data,
    warnings: [],
    error: {
      code: parse ? 'PARSE_FAILED' : 'VALIDATION',
      message: `${data.errors.length} error(s) in ${file}`,
    },
  }
}

function parseFinding(e: ParseErrorDetail): Finding {
  return { kind: e.kind, message: e.message, ...(e.line > 0 ? { line: e.line } : {}), ...(e.file ? { file: e.file } : {}) }
}

function allElements(ws: Workspace) {
  return [
    ...ws.model.people,
    ...ws.model.softwareSystems.flatMap((s) => [s, ...s.containers.flatMap((c) => [c, ...c.components])]),
  ]
}

/** Elements that take part in no relationship, directly or through a descendant. */
function orphans(ws: Workspace): Finding[] {
  const linked = new Set(ws.model.relationships.flatMap((r) => [r.sourceId, r.destinationId]))
  const touches = (ids: string[]) => ids.some((id) => linked.has(id))
  const out: Finding[] = []
  const report = (el: { id: string; name: string }, ids: string[]) => {
    if (!touches(ids)) out.push({ kind: 'orphan', message: `${el.name} has no relationships`, id: el.id })
  }
  for (const p of ws.model.people) report(p, [p.id])
  for (const s of ws.model.softwareSystems) {
    report(s, [s.id, ...s.containers.flatMap((c) => [c.id, ...c.components.map((k) => k.id)])])
    for (const c of s.containers) {
      report(c, [c.id, ...c.components.map((k) => k.id)])
      for (const k of c.components) report(k, [k.id])
    }
  }
  return out
}

function missingDocuments(ws: Workspace, root: string): Finding[] {
  const out: Finding[] = []
  const holders: { id: string; documents?: DocLink[] }[] = [...allElements(ws), ...ws.model.relationships]
  for (const env of ws.model.deploymentEnvironments ?? []) {
    walkDeploymentNodes(env, (node) => holders.push(node, ...node.infrastructureNodes))
  }
  for (const h of holders) {
    for (const doc of h.documents ?? []) {
      const abs = path.resolve(root, doc.path)
      const rel = path.relative(root, abs)
      const inside = !path.isAbsolute(doc.path) && !rel.startsWith('..') && !path.isAbsolute(rel)
      if (!inside || !existsSync(abs) || !statSync(abs).isFile()) {
        out.push({ kind: 'missing-document', message: `${h.id}: document ${doc.path} not found under ${root}`, id: h.id })
      }
    }
  }
  return out
}

const GAP_KIND: Record<string, string> = {
  title: 'missing-name',
  desc: 'missing-description',
  tech: 'missing-technology',
  rel: 'missing-relationship-label',
}

const check: CommandModule = {
  name: 'check',
  summary: 'Validate the workspace (parse, integrity, scope, model health, docs)',
  flags: { booleans: ['fast'] },
  usage: 'check [--fast] [--file <dsl>]',
  run(args, ctx) {
    const requested = discoverWorkspace({ file: flag(args, 'file'), cwd: ctx.cwd })
    const fast = boolFlag(args, 'fast')
    const data: CheckData = { errors: [], warnings: [], info: [], health: null }

    // A fragment (no `workspace` block) is checked through the workspace that includes it.
    let file = requested
    const including = workspacesIncluding(requested)
    if (including.length > 0) {
      file = including[0]
      data.fragment = requested
      if (including.length > 1) {
        data.warnings.push({
          kind: 'include',
          message: `${requested} is also included by ${including.slice(1).join(', ')}; only ${file} was checked`,
        })
      }
    } else if (!isWorkspaceSource(readFileSync(requested, 'utf8'))) {
      data.warnings.push({
        kind: 'not-a-workspace',
        message: `${requested} has no workspace block and no workspace under ${projectRootFor(requested)} includes it; nothing in it was checked`,
      })
    }

    let session: Session
    try {
      session = openSession(file, { force: true, readOnly: true })
    } catch (err) {
      if (!(err instanceof ParseFailedError)) throw err
      data.errors.push(...err.errors.map(parseFinding))
      return checkResult(file, data)
    }
    const ws = session.workspace()
    for (const w of session.includes.warnings) {
      const rel = w.file === file ? undefined : path.relative(path.dirname(file), w.file)
      data.warnings.push({ kind: 'include', message: w.message, line: w.line, ...(rel ? { file: rel } : {}) })
    }

    for (const v of checkModelIntegrity(ws)) {
      data.errors.push({ kind: v.code, message: v.message, id: v.elementId ?? v.relationshipId ?? v.viewKey })
    }
    if (fast) return checkResult(file, data)

    for (const v of validateScope(ws)) {
      const finding = { kind: 'scope', message: v.message, id: v.elementId ?? v.relationshipId }
      ;(v.type === 'error' ? data.errors : data.warnings).push(finding)
    }

    const gaps = missingInfoGaps(ws)
    const gapCounts: Record<string, number> = {}
    for (const g of gaps) {
      gapCounts[g.kind] = (gapCounts[g.kind] ?? 0) + 1
      data.warnings.push({ kind: GAP_KIND[g.kind], message: `${g.label}: ${GAP_KIND[g.kind].replace('missing-', 'no ')}`, id: g.targetId })
    }
    data.health = { ...healthFieldCounts(ws), gaps: gapCounts }

    data.warnings.push(...orphans(ws), ...missingDocuments(ws, projectRootFor(file)))
    data.info.push(
      ...findLossyConstructs(readFileSync(file, 'utf8')).map((f) => ({
        kind: `lossy-${f.kind}`,
        message: describeFinding(f),
        line: f.line,
      })),
    )
    return checkResult(file, data)
  },
}

export const workspaceCommands: CommandModule[] = [init, check]
