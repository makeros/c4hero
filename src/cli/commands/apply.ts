/// <reference types="node" />
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { applyEditPlan, type AppliedOp, type EditActions } from '@/lib/ai/operations'
import { MAX_PLAN_OPS, isEditOp, sanitizeEditOp } from '@/lib/ai/schema'
import { flattenElements } from '@/lib/ai/context'
import type { EditOp } from '@/lib/ai/types'
import { isRecord } from '@/lib/guards'
import { deriveIdentifier, renameElementId } from '@/lib/renameIdentifier'
import type { ElementStatus, ElementStyle, InteractionStyle, LineStyle, RelationshipStyle, ViewType } from '@/types/model'
import type { WorkspaceState } from '@/store/workspace'
import { allViewsOf } from '@/store/workspace-helpers'
import { boolFlag, flag } from '../args'
import { CliFailure } from '../errors'
import { discoverWorkspace } from '../discover'
import type { CliResult } from '../output'
import { resolveRelationship } from '../resolve'
import { openSession, type Session } from '../session'
import { addInfrastructure, addInstance, addEnvironment, addNode } from './deployment'
import { addStep } from './dynamic'
import { addGroup, deleteGroup, groupPath, groupRef, updateGroup, type GroupRefs } from './groups'
import { takenIds } from './shared'
import { MUTATING_BOOLEANS, type CommandContext, type CommandModule } from './types'
import { addView, setElementStyle, setRelationshipStyle, updateView } from './views'

// A plan is a list of operations applied in one atomic save. Element adds,
// updateElement, deleteElement and plain relationship adds go through the edit
// plan applier the in-app AI uses (dependency order: parents first, deletes
// last). Everything else runs afterwards, in plan order, through the same code
// as the matching CLI command, once new elements have their readable ids.

type FieldKind = 'string' | 'boolean' | 'number' | 'strings' | 'count' | readonly string[]

interface OpSpec {
  phase: 'model' | 'cli'
  fields: Record<string, FieldKind>
  /** The op is complete when every field of at least one group is present. */
  requires: readonly (readonly string[])[]
}

const STATUS = ['Live', 'Planned', 'Deprecated', 'Removed'] as const
const INTERACTION = ['Synchronous', 'Asynchronous'] as const
const LINE = ['Curved', 'Straight', 'Orthogonal'] as const
const VIEW_TYPES: readonly ViewType[] = ['systemLandscape', 'systemContext', 'container', 'component', 'dynamic', 'deployment']
const ELEMENT_EXTRAS = { tags: 'strings', status: STATUS, owner: 'string' } as const
const REL_TARGET = { id: 'string', source: 'string', destination: 'string', match: 'string' } as const
const REL_STYLE = { interactionStyle: INTERACTION, lineStyle: LINE, tags: 'strings' } as const
const BY_ID_OR_ENDPOINTS = [['id'], ['source', 'destination']] as const

export const PLAN_OPS: Record<string, OpSpec> = {
  addPerson: { phase: 'model', fields: { ref: 'string', name: 'string', description: 'string', ...ELEMENT_EXTRAS }, requires: [['ref', 'name']] },
  addSoftwareSystem: {
    phase: 'model',
    fields: { ref: 'string', name: 'string', description: 'string', external: 'boolean', ...ELEMENT_EXTRAS },
    requires: [['ref', 'name']],
  },
  addContainer: {
    phase: 'model',
    fields: { ref: 'string', parent: 'string', name: 'string', description: 'string', technology: 'string', ...ELEMENT_EXTRAS },
    requires: [['ref', 'parent', 'name']],
  },
  addComponent: {
    phase: 'model',
    fields: { ref: 'string', parent: 'string', name: 'string', description: 'string', technology: 'string', ...ELEMENT_EXTRAS },
    requires: [['ref', 'parent', 'name']],
  },
  addRelationship: {
    phase: 'model',
    fields: { source: 'string', destination: 'string', description: 'string', technology: 'string', ...REL_STYLE },
    requires: [['source', 'destination']],
  },
  updateElement: {
    phase: 'model',
    fields: {
      id: 'string', name: 'string', description: 'string', technology: 'string',
      location: ['Internal', 'External'], tags: 'strings', status: STATUS, owner: 'string',
    },
    requires: [['id']],
  },
  deleteElement: { phase: 'model', fields: { id: 'string' }, requires: [['id']] },
  updateRelationship: {
    phase: 'cli',
    fields: { ...REL_TARGET, description: 'string', technology: 'string', ...REL_STYLE },
    requires: BY_ID_OR_ENDPOINTS,
  },
  deleteRelationship: { phase: 'cli', fields: { ...REL_TARGET }, requires: BY_ID_OR_ENDPOINTS },
  addView: {
    phase: 'cli',
    fields: { ref: 'string', key: 'string', viewType: VIEW_TYPES, scope: 'string', environment: 'string', title: 'string', description: 'string' },
    requires: [['viewType']],
  },
  updateView: {
    phase: 'cli',
    fields: {
      view: 'string', include: 'strings', exclude: 'strings', autoLayout: ['TB', 'BT', 'LR', 'RL'],
      title: 'string', description: 'string', renderAs: ['sequence', 'diagram'], sequenceOrder: 'strings',
    },
    requires: [['view']],
  },
  addStep: {
    phase: 'cli',
    fields: { view: 'string', from: 'string', to: 'string', description: 'string', response: 'boolean' },
    requires: [['view', 'from', 'to']],
  },
  addDeploymentEnvironment: { phase: 'cli', fields: { name: 'string' }, requires: [['name']] },
  addDeploymentNode: {
    phase: 'cli',
    fields: { ref: 'string', id: 'string', environment: 'string', name: 'string', parent: 'string', technology: 'string', instances: 'count' },
    requires: [['environment', 'name']],
  },
  addInfrastructureNode: {
    phase: 'cli',
    fields: { ref: 'string', id: 'string', node: 'string', name: 'string', technology: 'string', environment: 'string' },
    requires: [['node', 'name']],
  },
  addInstance: {
    phase: 'cli',
    fields: { ref: 'string', id: 'string', node: 'string', of: 'string', environment: 'string' },
    requires: [['node', 'of']],
  },
  addGroup: {
    phase: 'cli',
    fields: { ref: 'string', name: 'string', members: 'strings', parent: 'string' },
    requires: [['name']],
  },
  updateGroup: {
    phase: 'cli',
    fields: { group: 'string', name: 'string', addMembers: 'strings', removeMembers: 'strings', parent: 'string' },
    requires: [['group']],
  },
  deleteGroup: { phase: 'cli', fields: { group: 'string' }, requires: [['group']] },
  setElementStyle: {
    phase: 'cli',
    fields: {
      tag: 'string', background: 'string', color: 'string', shape: 'string', border: 'string', stroke: 'string',
      icon: 'string', thickness: 'number', fontSize: 'number', opacity: 'number',
    },
    requires: [['tag']],
  },
  setRelationshipStyle: {
    phase: 'cli',
    fields: { tag: 'string', color: 'string', thickness: 'number', dashed: 'boolean', fontSize: 'number', opacity: 'number' },
    requires: [['tag']],
  },
}

type PlanOp = Record<string, unknown> & { op: string }

function joinAnd(items: readonly string[]): string {
  return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

function kindProblem(kind: FieldKind, value: unknown): string | null {
  if (Array.isArray(kind)) return typeof value === 'string' && kind.includes(value) ? null : `must be one of ${kind.join(', ')}`
  switch (kind) {
    case 'string': return typeof value === 'string' ? null : 'must be a string'
    case 'boolean': return typeof value === 'boolean' ? null : 'must be true or false'
    case 'number': return typeof value === 'number' && Number.isFinite(value) ? null : 'must be a number'
    case 'strings': return Array.isArray(value) && value.every((v) => typeof v === 'string') ? null : 'must be an array of strings'
    case 'count':
      return typeof value === 'string' || (typeof value === 'number' && Number.isInteger(value) && value >= 0)
        ? null
        : 'must be a whole number or a string such as "1..N"'
  }
  return null
}

/** Why `candidate` is not a valid plan operation, or null when it is. */
export function planOpProblem(candidate: unknown): string | null {
  if (!isRecord(candidate) || typeof candidate.op !== 'string') return 'not an object with an "op" field'
  const { op } = candidate
  const spec = Object.hasOwn(PLAN_OPS, op) ? PLAN_OPS[op] : undefined
  if (!spec) return `unknown op '${op}' (known ops: ${Object.keys(PLAN_OPS).join(', ')})`
  const allowed = Object.keys(spec.fields)
  const extra = Object.keys(candidate).filter((k) => k !== 'op' && !allowed.includes(k))
  if (extra.length > 0) return `${op} does not take ${extra.map((f) => `'${f}'`).join(', ')} (it takes ${allowed.join(', ')}).`
  for (const [field, kind] of Object.entries(spec.fields)) {
    if (candidate[field] === undefined) continue
    const problem = kindProblem(kind, candidate[field])
    if (problem) return `${op}.${field} ${problem}`
  }
  if (!spec.requires.some((group) => group.every((f) => candidate[f] !== undefined))) {
    return `${op} needs ${spec.requires.map((group) => joinAnd(group)).join(', or ')}`
  }
  return null
}

/** Fields a model op carries that the shared applier does not take; they are
 *  applied to the created element or relationship right after it exists. */
interface Extras {
  tags?: string[]
  status?: ElementStatus
  owner?: string
  interactionStyle?: InteractionStyle
  lineStyle?: LineStyle
}

function splitModelOp(op: PlanOp): { edit: EditOp; extras: Extras } {
  const { tags, status, owner, interactionStyle, lineStyle, ...rest } = op
  const extras: Extras = {}
  if (op.op === 'updateElement') return { edit: op as unknown as EditOp, extras }
  if (tags !== undefined) extras.tags = tags as string[]
  if (status !== undefined) extras.status = status as ElementStatus
  if (owner !== undefined) extras.owner = owner as string
  if (interactionStyle !== undefined) extras.interactionStyle = interactionStyle as InteractionStyle
  if (lineStyle !== undefined) extras.lineStyle = lineStyle as LineStyle
  return { edit: rest as unknown as EditOp, extras }
}

function mergeTags(existing: string[], added: string[] | undefined): string[] | undefined {
  if (!added?.length) return undefined
  const seen = new Set(existing.map((t) => t.toLowerCase()))
  const out = [...existing]
  for (const raw of added) {
    const t = raw.trim()
    if (t && !seen.has(t.toLowerCase())) {
      seen.add(t.toLowerCase())
      out.push(t)
    }
  }
  return out.length > existing.length ? out : undefined
}

/** EditActions bound to the session's store, mirroring `storeEditActions` in
 *  src/components/ai/aiHelpers.ts (which is React-coupled, so not importable).
 *  Ids the store mints for elements and relationships are recorded in call
 *  order, so each applied add can be matched to what it created. */
function editActions(s: () => WorkspaceState, created: string[], relationships: string[]): EditActions {
  const track = (id: string) => (created.push(id), id)
  return {
    addPerson: (name) => track(s().addPerson(name)),
    addSoftwareSystem: (name, external) => track(s().addSoftwareSystem(name, undefined, external ? 'External' : undefined)),
    addContainer: (systemId, name) => track(s().addContainer(systemId, name)),
    addComponent: (containerId, name) => track(s().addComponent(containerId, name)),
    addRelationship: (src, dst, desc, tech) => {
      const id = s().addRelationship(src, dst, desc, tech)
      if (id) relationships.push(id)
      return id
    },
    updateElement: (id, patch) => s().updateElement(id, patch),
    updateRelationship: (id, patch) => s().updateRelationship(id, patch),
    deleteElement: (id) => s().deleteElement(id),
    addView: (type, scopeId, title) => s().addView(type, scopeId, title),
  }
}

interface Touched {
  elements: Set<string>
  relationships: Set<string>
  views: Set<string>
  styles: Set<string>
  /** Session ids of groups added or changed; reported by their final ref. */
  groups: Set<string>
  /** Paths of removed groups. */
  removedGroups: string[]
}

const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined)

/** Runs one CLI-phase op. `ref` maps plan refs to real ids and view keys. */
function runCliOp(
  op: PlanOp,
  session: Session,
  ref: (token: unknown) => string | undefined,
  refs: Record<string, string>,
  groupRefs: GroupRefs,
  warnings: string[],
  touched: Touched,
): void {
  const findRelationship = () => {
    const target = str(op.id) ?? `${ref(op.source)}->${ref(op.destination)}`
    return resolveRelationship(session.workspace(), target, str(op.match))
  }
  const define = (id: string) => {
    if (typeof op.ref === 'string') refs[op.ref] = id
  }
  switch (op.op) {
    case 'updateRelationship': {
      const rel = findRelationship()
      const patch: Parameters<WorkspaceState['updateRelationship']>[1] = {}
      if (op.description !== undefined) patch.description = str(op.description) || undefined
      if (op.technology !== undefined) patch.technology = str(op.technology) || undefined
      if (op.interactionStyle !== undefined) patch.interactionStyle = op.interactionStyle as InteractionStyle
      if (op.lineStyle !== undefined) patch.lineStyle = op.lineStyle as LineStyle
      const tags = mergeTags(rel.tags, op.tags as string[] | undefined)
      if (tags) patch.tags = tags
      if (Object.keys(patch).length === 0 && op.tags === undefined) {
        throw new CliFailure('USAGE', 'Nothing to update: give description, technology, interactionStyle, lineStyle or tags.')
      }
      session.actions().updateRelationship(rel.id, patch)
      touched.relationships.add(`${rel.sourceId}->${rel.destinationId}`)
      return
    }
    case 'deleteRelationship': {
      const rel = findRelationship()
      session.actions().deleteRelationship(rel.id)
      session.recordRemoved(rel.id)
      touched.relationships.add(`${rel.sourceId}->${rel.destinationId}`)
      return
    }
    case 'addView': {
      const key = addView(session, {
        type: op.viewType as ViewType,
        scope: ref(op.scope),
        key: str(op.key),
        title: str(op.title),
        description: str(op.description),
        environment: str(op.environment),
      })
      define(key)
      touched.views.add(key)
      return
    }
    case 'updateView': {
      const key = ref(op.view)!
      const refsOf = (list: unknown) => (list as string[] | undefined)?.map((r) => (r === '*' ? r : ref(r)!))
      updateView(session, key, {
        include: refsOf(op.include),
        exclude: refsOf(op.exclude),
        autoLayout: str(op.autoLayout),
        title: str(op.title),
        description: str(op.description),
        renderAs: str(op.renderAs),
        sequenceOrder: refsOf(op.sequenceOrder),
      }, warnings)
      touched.views.add(key)
      return
    }
    case 'addStep': {
      const key = ref(op.view)!
      addStep(session, key, { from: ref(op.from)!, to: ref(op.to)!, description: str(op.description), response: op.response === true }, warnings)
      touched.views.add(key)
      return
    }
    case 'addDeploymentEnvironment':
      addEnvironment(session, str(op.name)!)
      return
    case 'addDeploymentNode': {
      const added = addNode(session, {
        environment: str(op.environment)!,
        name: str(op.name)!,
        parent: ref(op.parent),
        technology: str(op.technology),
        instances: op.instances === undefined ? undefined : String(op.instances),
        id: str(op.id),
      })
      define(added.id)
      touched.elements.add(added.id)
      return
    }
    case 'addInfrastructureNode': {
      const added = addInfrastructure(session, {
        node: ref(op.node)!,
        name: str(op.name)!,
        technology: str(op.technology),
        environment: str(op.environment),
        id: str(op.id),
      })
      define(added.id)
      touched.elements.add(added.id)
      return
    }
    case 'addInstance': {
      const added = addInstance(session, { node: ref(op.node)!, of: ref(op.of)!, environment: str(op.environment), id: str(op.id) })
      define(added.id)
      touched.elements.add(added.id)
      return
    }
    case 'addGroup': {
      const id = addGroup(
        session,
        { name: str(op.name)!, members: (op.members as string[] | undefined)?.map((m) => ref(m)!), parent: str(op.parent) },
        warnings,
        groupRefs,
      )
      if (typeof op.ref === 'string') groupRefs[op.ref] = id
      touched.groups.add(id)
      return
    }
    case 'updateGroup': {
      const parent = str(op.parent)
      const id = updateGroup(
        session,
        str(op.group)!,
        {
          name: str(op.name),
          addMembers: (op.addMembers as string[] | undefined)?.map((m) => ref(m)!),
          removeMembers: (op.removeMembers as string[] | undefined)?.map((m) => ref(m)!),
          parent: parent === undefined ? undefined : parent === '' ? null : parent,
        },
        warnings,
        groupRefs,
      )
      touched.groups.add(id)
      return
    }
    case 'deleteGroup':
      touched.removedGroups.push(deleteGroup(session, str(op.group)!, groupRefs))
      return
    case 'setElementStyle': {
      const style: ElementStyle = { tag: str(op.tag)! }
      for (const name of ['background', 'color', 'shape', 'border', 'stroke', 'icon'] as const) {
        if (op[name] !== undefined) style[name] = str(op[name])
      }
      if (op.fontSize !== undefined) style.fontSize = op.fontSize as number
      if (op.opacity !== undefined) style.opacity = op.opacity as number
      if (op.thickness !== undefined) style.strokeWidth = op.thickness as number
      setElementStyle(session, style)
      touched.styles.add(`element:${style.tag}`)
      return
    }
    case 'setRelationshipStyle': {
      const style: RelationshipStyle = { tag: str(op.tag)! }
      if (op.color !== undefined) style.color = str(op.color)
      if (op.thickness !== undefined) style.thickness = op.thickness as number
      if (op.fontSize !== undefined) style.fontSize = op.fontSize as number
      if (op.opacity !== undefined) style.opacity = op.opacity as number
      if (op.dashed !== undefined) style.dashed = op.dashed as boolean
      setRelationshipStyle(session, style)
      touched.styles.add(`relationship:${style.tag}`)
      return
    }
  }
}

interface Entry {
  index: number
  op: PlanOp
  status: 'applied' | 'skipped' | 'rejected'
  reason?: string
}

function readPlan(file: string): unknown[] {
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'))
  } catch (err) {
    throw new CliFailure('USAGE', `Cannot read plan ${file}: ${(err as Error).message}`)
  }
  const ops = (raw as { operations?: unknown } | null)?.operations
  if (!Array.isArray(ops)) throw new CliFailure('VALIDATION', 'Plan must be a JSON object { "operations": [...] }')
  return ops
}

function failureReason(err: CliFailure): string {
  const candidates = err.candidates?.length ? ` Candidates: ${err.candidates.slice(0, 5).join(', ')}.` : ''
  return `${err.message}${candidates}`
}

export const apply: CommandModule = {
  name: 'apply',
  summary: 'Apply an EditPlan JSON file to the workspace',
  flags: { values: ['plan'], booleans: MUTATING_BOOLEANS },
  usage: 'apply --plan <file.json> [--file <dsl>] [--dry-run] [--force]',
  run(args, ctx: CommandContext): CliResult {
    const planFile = flag(args, 'plan')
    if (!planFile) throw new CliFailure('USAGE', 'apply requires --plan <file.json>')
    const raw = readPlan(path.resolve(ctx.cwd, planFile))

    const file = discoverWorkspace({ file: flag(args, 'file'), cwd: ctx.cwd })
    const session = openSession(file, { force: boolFlag(args, 'force') })
    const before = session.workspace()

    // Validate every entry before touching the model.
    const existing = takenIds(before)
    for (const v of allViewsOf(before)) existing.add(v.key)
    const definedAt = new Map<string, number>()
    const entries: Entry[] = raw.map((candidate, index) => {
      const op = (isRecord(candidate) ? candidate : { op: String((candidate as { op?: unknown } | null)?.op ?? '') }) as PlanOp
      if (index >= MAX_PLAN_OPS) return { index, op, status: 'rejected', reason: `plan exceeds ${MAX_PLAN_OPS} operations` }
      const problem = planOpProblem(candidate)
      if (problem) return { index, op, status: 'rejected', reason: problem }
      if (typeof op.ref === 'string') {
        if (existing.has(op.ref)) {
          return { index, op, status: 'rejected', reason: `ref '${op.ref}' is already an id or view key in the workspace; use another ref` }
        }
        if (definedAt.has(op.ref)) {
          return { index, op, status: 'rejected', reason: `ref '${op.ref}' is already defined by operation ${definedAt.get(op.ref)}` }
        }
        definedAt.set(op.ref, index)
      }
      return { index, op, status: 'applied' }
    })

    // Phase 1: model ops through the shared applier.
    const modelOps: EditOp[] = []
    const entryOf = new Map<EditOp, { entry: Entry; extras: Extras }>()
    for (const entry of entries) {
      if (entry.status !== 'applied' || PLAN_OPS[entry.op.op].phase !== 'model') continue
      const { edit, extras } = splitModelOp(entry.op)
      const clean = isEditOp(edit) ? sanitizeEditOp(edit) : null
      if (!clean) {
        entry.status = 'rejected'
        entry.reason = 'an id, ref, parent, source or destination is too long'
        continue
      }
      modelOps.push(clean)
      entryOf.set(clean, { entry, extras })
    }
    const beforeIds = new Set(flattenElements(before).map((e) => e.id))
    const beforeViews = new Set(allViewsOf(before).map((v) => v.key))
    const created: string[] = []
    const createdRels: string[] = []
    const result = applyEditPlan({ operations: modelOps }, editActions(() => session.actions(), created, createdRels), before)

    const touched: Touched = { elements: new Set(), relationships: new Set(), views: new Set(), styles: new Set(), groups: new Set(), removedGroups: [] }
    const elementCreates: AppliedOp[] = []
    let relIndex = 0
    for (const a of result.applied) {
      const { entry, extras } = entryOf.get(a.op)!
      if (!a.ok) {
        entry.status = 'skipped'
        entry.reason = a.reason
        continue
      }
      if (/^add(Person|SoftwareSystem|Container|Component)$/.test(a.op.op)) {
        const id = created[elementCreates.length]
        elementCreates.push(a)
        const tags = mergeTags(elementTags(session, id), extras.tags)
        if (tags || extras.status || extras.owner) {
          session.actions().updateElement(id, { ...(tags ? { tags } : {}), ...(extras.status ? { status: extras.status } : {}), ...(extras.owner ? { owner: extras.owner } : {}) })
        }
      } else if (a.op.op === 'addRelationship') {
        const id = createdRels[relIndex++]
        const rel = session.workspace().model.relationships.find((r) => r.id === id)
        if (rel) {
          const tags = mergeTags(rel.tags, extras.tags)
          if (tags || extras.interactionStyle || extras.lineStyle) {
            session.actions().updateRelationship(id, {
              ...(tags ? { tags } : {}),
              ...(extras.interactionStyle ? { interactionStyle: extras.interactionStyle } : {}),
              ...(extras.lineStyle ? { lineStyle: extras.lineStyle } : {}),
            })
          }
        }
      }
    }

    // Deleted elements (and their cascaded descendants) leave the sidecar.
    const afterApply = session.workspace()
    const surviving = new Set(flattenElements(afterApply).map((e) => e.id))
    for (const id of beforeIds) if (!surviving.has(id)) session.recordRemoved(id)

    // Phase 2: created elements get readable ids. Renaming after the apply keeps
    // applyEditPlan's ref resolution on the store-minted ids.
    const refs: Record<string, string> = {}
    if (elementCreates.length > 0) {
      const ws = structuredClone(afterApply)
      const taken = takenIds(ws)
      const names = new Map(flattenElements(ws).map((e) => [e.id, e.name]))
      elementCreates.forEach((a, i) => {
        const oldId = created[i]
        const newId = deriveIdentifier(names.get(oldId) ?? 'item', taken)
        taken.add(newId)
        try {
          renameElementId(ws, oldId, newId)
        } catch (err) {
          throw new CliFailure('VALIDATION', `Cannot give ${oldId} the id ${newId}: ${(err as Error).message}`)
        }
        session.recordRename(oldId, newId)
        const ref = (a.op as { ref?: string }).ref
        refs[ref || oldId] = newId
      })
      session.actions().loadWorkspace(ws)
    }
    for (const id of createdRels) {
      const rel = session.workspace().model.relationships.find((r) => r.id === id)
      if (rel) touched.relationships.add(`${rel.sourceId}->${rel.destinationId}`)
    }
    // Views the adds created get their readable keys now, so later ops can use them.
    session.settleViewKeys()

    // Phase 3: everything else, in plan order. A failing op is rolled back and skipped.
    const warnings: string[] = []
    const groupRefs: GroupRefs = {}
    const ref = (token: unknown) => (typeof token === 'string' ? (refs[token] ?? token) : undefined)
    for (const entry of entries) {
      if (entry.status !== 'applied' || PLAN_OPS[entry.op.op].phase !== 'cli') continue
      const snapshot = session.workspace()
      const opWarnings: string[] = []
      try {
        runCliOp(entry.op, session, ref, refs, groupRefs, opWarnings, touched)
        warnings.push(...opWarnings.map((w) => `index ${entry.index} (${entry.op.op}): ${w}`))
      } catch (err) {
        if (!(err instanceof CliFailure)) throw err
        session.actions().resetWorkspaceTo(structuredClone(snapshot))
        entry.status = 'skipped'
        entry.reason = failureReason(err)
      }
    }

    const dryRun = boolFlag(args, 'dry-run')
    const save = session.save({ dryRun })
    const final = session.workspace()
    const finalIds = new Set(flattenElements(final).map((e) => e.id))

    const listed = (status: Entry['status']) => entries.filter((e) => e.status === status)
    const skipped = listed('skipped')
    const rejected = listed('rejected')
    const describeEntries = (list: Entry[]) => list.map((e) => `index ${e.index} (${e.op.op}): ${e.reason}`).join('; ')
    if (skipped.length > 0) warnings.unshift(`Skipped ${skipped.length} operation(s): ${describeEntries(skipped)}`)
    if (rejected.length > 0) warnings.unshift(`Rejected ${rejected.length} invalid operation(s): ${describeEntries(rejected)}`)

    // Group refs map to the group's final ref; group ids are not stable across parses.
    const finalGroups = new Map(final.model.groups.map((g) => [g.id, g]))
    for (const [r, id] of Object.entries(groupRefs)) {
      const g = finalGroups.get(id)
      if (g) refs[r] = groupRef(final, g)
    }
    const changedGroups = [
      ...[...touched.groups].flatMap((id) => (finalGroups.has(id) ? [groupRef(final, finalGroups.get(id)!)] : [])),
      ...touched.removedGroups.filter((p) => !final.model.groups.some((g) => groupPath(final, g) === p)),
    ]
    const newViews = allViewsOf(final).map((v) => v.key).filter((k) => !beforeViews.has(k))
    const views = [...new Set([...newViews, ...touched.views])].filter((k) => allViewsOf(final).some((v) => v.key === k))
    return {
      ok: true,
      command: 'apply',
      file: session.file,
      changed: save.changed
        ? {
            elements: [...[...finalIds].filter((id) => !beforeIds.has(id)), ...touched.elements],
            views,
            ...(touched.relationships.size > 0 ? { relationships: [...touched.relationships] } : {}),
            ...(touched.styles.size > 0 ? { styles: [...touched.styles] } : {}),
            ...(changedGroups.length > 0 ? { groups: [...new Set(changedGroups)] } : {}),
          }
        : {},
      data: {
        applied: listed('applied').length,
        skipped: skipped.length + rejected.length,
        ops: entries.map((e) => ({
          index: e.index,
          op: e.op.op,
          ...(typeof e.op.ref === 'string' ? { ref: e.op.ref } : {}),
          ...(typeof e.op.name === 'string' ? { name: e.op.name } : {}),
          status: e.status,
          ...(e.reason ? { reason: e.reason } : {}),
        })),
        rejected: rejected.map((e) => ({ index: e.index, reason: e.reason! })),
        refs,
        saved: !dryRun && save.changed,
        ...(Object.keys(save.renamedViews).length > 0 ? { renamedViews: save.renamedViews } : {}),
        ...(save.diff !== undefined ? { diff: save.diff } : {}),
      },
      warnings,
    }
  },
}

/** Current tags of a model element (flattenElements drops them). */
function elementTags(session: Session, id: string): string[] {
  const { model } = session.workspace()
  for (const sys of model.softwareSystems) {
    if (sys.id === id) return sys.tags
    for (const c of sys.containers) {
      if (c.id === id) return c.tags
      for (const comp of c.components) if (comp.id === id) return comp.tags
    }
  }
  return model.people.find((p) => p.id === id)?.tags ?? []
}

export const applyCommands: CommandModule[] = [apply]
