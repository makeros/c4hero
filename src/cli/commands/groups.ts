import type { Group, Workspace } from '@/types/model'
import { GroupSerializationError, parseDSL, serializeDSL } from '@/lib/dsl'
import { useWorkspaceStore } from '@/store/workspace'
import { boolFlag, flag, flagAll, type ParsedArgs } from '../args'
import { discoverWorkspace } from '../discover'
import { CliFailure } from '../errors'
import type { CliResult } from '../output'
import { parentMap, resolveElement } from '../resolve'
import { openSession, type Session } from '../session'
import { openForEdit } from './shared'
import { MUTATING_BOOLEANS, type CommandModule } from './types'

// Groups have no identifier in Structurizr DSL: the parser mints a new id for
// every group on every parse, so the CLI never shows or accepts group ids.
// A group is addressed by its path of names from the outermost group
// (`Zone/Team`), or by its name alone when that is unique. When groups at
// different levels share a path, the plain path means the top-level one and
// `<elementId>:<path>` the one inside that element: the software system for
// container groups, the container for component groups.
//
// Membership follows Structurizr: an element belongs to one chain of nested
// groups, and a group holds every member of the groups nested in it. Adding an
// element to a group therefore moves it out of any unrelated group, and
// removing it from a group removes it from that group's nested groups too.

const SEPARATOR = '/'

/** Plan refs for groups created earlier in the same plan: ref -> session group id. */
export type GroupRefs = Record<string, string>

function byId(ws: Workspace): Map<string, Group> {
  return new Map(ws.model.groups.map((g) => [g.id, g]))
}

function chainOf(groups: Map<string, Group>, g: Group): Group[] {
  const chain = [g]
  const seen = new Set([g.id])
  let parentId = g.parentId
  while (parentId && !seen.has(parentId)) {
    const parent = groups.get(parentId)
    if (!parent) break
    chain.push(parent)
    seen.add(parentId)
    parentId = parent.parentId
  }
  return chain
}

function isWithin(groups: Map<string, Group>, g: Group, ancestor: Group): boolean {
  return chainOf(groups, g).some((c) => c.id === ancestor.id)
}

/** `Outer/Inner`: the group's name preceded by the names of its enclosing groups. */
export function groupPath(ws: Workspace, g: Group): string {
  return chainOf(byId(ws), g).map((c) => c.name).reverse().join(SEPARATOR)
}

interface Level {
  key: string
  /** The element the group lives in: a software system or a container; undefined at the top level. */
  scope?: string
  label: string
}

function levelOf(parents: Map<string, { id: string; type: string } | undefined>, elementId: string): Level | undefined {
  if (!parents.has(elementId)) return undefined
  const parent = parents.get(elementId)
  if (!parent) return { key: 'model', label: 'people and software systems' }
  if (parent.type === 'softwareSystem') return { key: `system:${parent.id}`, scope: parent.id, label: `containers of '${parent.id}'` }
  return { key: `container:${parent.id}`, scope: parent.id, label: `components of '${parent.id}'` }
}

/** The element a group lives in (system or container), or undefined for top-level and empty groups. */
function scopeOf(ws: Workspace, g: Group): string | undefined {
  const parents = parentMap(ws)
  for (const id of g.elementIds) {
    const level = levelOf(parents, id)
    if (level) return level.scope
  }
  return undefined
}

/** The shortest unambiguous way to address `g`: its path, or `<scope>:<path>`
 *  when another group shares the path and `g` lives inside an element. */
export function groupRef(ws: Workspace, g: Group): string {
  const path = groupPath(ws, g)
  const twins = ws.model.groups.filter((o) => o.id !== g.id && groupPath(ws, o) === path)
  if (twins.length === 0) return path
  const scope = scopeOf(ws, g)
  return scope ? `${scope}:${path}` : path
}

/** Resolves a group by plan ref, path, `<scope>:<path>` or unique name.
 *  Throws AMBIGUOUS or NOT_FOUND with group refs as candidates. */
export function resolveGroup(ws: Workspace, ref: string, planRefs: GroupRefs = {}): Group {
  const groups = ws.model.groups
  if (Object.hasOwn(planRefs, ref)) {
    const g = groups.find((x) => x.id === planRefs[ref])
    if (g) return g
  }
  const pick = (matches: Group[], what: string): Group | undefined => {
    if (matches.length === 1) return matches[0]
    if (matches.length > 1) {
      throw new CliFailure(
        'AMBIGUOUS',
        `'${ref}' matches ${matches.length} groups by ${what}. Use the group's path, or <system or container id>:<path>.`,
        matches.map((g) => groupRef(ws, g)),
      )
    }
    return undefined
  }
  // Twins sharing a path: the plain path means the top-level one.
  const samePath = groups.filter((g) => groupPath(ws, g) === ref)
  const topLevel = samePath.filter((g) => scopeOf(ws, g) === undefined)
  const byPath = pick(samePath.length > 1 && topLevel.length === 1 ? topLevel : samePath, 'path')
  if (byPath) return byPath
  const colon = ref.indexOf(':')
  if (colon > 0) {
    const scope = ref.slice(0, colon)
    const path = ref.slice(colon + 1)
    const scoped = pick(groups.filter((g) => groupPath(ws, g) === path && scopeOf(ws, g) === scope), 'path')
    if (scoped) return scoped
  }
  const byName = pick(groups.filter((g) => g.name === ref), 'name')
  if (byName) return byName
  throw new CliFailure('NOT_FOUND', `No group '${ref}'.`, groups.slice(0, 5).map((g) => groupRef(ws, g)))
}

/** The innermost group `elementId` belongs to, or undefined when it is in none. */
export function innermostGroup(ws: Workspace, elementId: string): Group | undefined {
  const groups = byId(ws)
  const holding = ws.model.groups.filter((g) => g.elementIds.includes(elementId))
  return holding.find((g) => !holding.some((o) => o !== g && isWithin(groups, o, g))) ?? holding[0]
}

/** Puts `elementId` into `target` and every group enclosing it, and takes it
 *  out of every other group. Returns the paths of groups it left that are not
 *  on the new chain, for warnings. Mutates `groups`. */
function place(ws: Workspace, groups: Group[], elementId: string, target: Group | undefined): string[] {
  const index = new Map(groups.map((g) => [g.id, g]))
  const chain = new Set(target ? chainOf(index, target).map((g) => g.id) : [])
  const left: string[] = []
  for (const g of groups) {
    const has = g.elementIds.includes(elementId)
    if (chain.has(g.id)) {
      if (!has) g.elementIds = [...g.elementIds, elementId]
    } else if (has) {
      g.elementIds = g.elementIds.filter((id) => id !== elementId)
      left.push(g.id)
    }
  }
  // Report only the outermost group left behind; its nested groups go with it.
  return left
    .filter((id) => !left.some((o) => o !== id && isWithin(index, index.get(id)!, index.get(o)!)))
    .map((id) => groupPath(ws, ws.model.groups.find((g) => g.id === id)!))
}

/** Writes the edited group list back through the store: names and members
 *  through `updateGroup`, the parent (which no store action sets) through a
 *  draft edit, as `setProperties` in elements.ts does for properties. */
function commit(next: Group[]): void {
  const store = useWorkspaceStore.getState()
  const current = byId(store.workspace!)
  for (const g of next) {
    const before = current.get(g.id)
    if (!before) continue
    const patch: { name?: string; elementIds?: string[] } = {}
    if (before.name !== g.name) patch.name = g.name
    if (before.elementIds.join('\n') !== g.elementIds.join('\n')) patch.elementIds = g.elementIds
    if (Object.keys(patch).length > 0) store.updateGroup(g.id, patch)
  }
  const parents = new Map(next.map((g) => [g.id, g.parentId]))
  if (next.every((g) => current.get(g.id)?.parentId === g.parentId)) return
  useWorkspaceStore.setState((s) => {
    for (const g of s.workspace!.model.groups) {
      if (!parents.has(g.id)) continue
      const parentId = parents.get(g.id)
      if (parentId) g.parentId = parentId
      else delete g.parentId
    }
  })
}

function checkName(name: string): void {
  if (!name.trim()) throw new CliFailure('USAGE', 'A group name cannot be empty')
  if (name.includes(SEPARATOR)) {
    throw new CliFailure('VALIDATION', `A group name cannot contain '${SEPARATOR}', which separates nested group names: '${name}'`)
  }
}

/** Refuses an edit the DSL cannot carry. Every group on a touched group's
 *  chain must hold elements of one level, no two groups may share parent,
 *  name and level, and serializing then re-parsing must bring every touched
 *  group back with the same path and members. */
function validate(session: Session, touchedIds: string[]): void {
  const ws = session.workspace()
  const groups = byId(ws)
  const parents = parentMap(ws)
  const touched = touchedIds.map((id) => groups.get(id)).filter((g): g is Group => g !== undefined)
  const levelKey = (g: Group) => (g.elementIds.length > 0 ? levelOf(parents, g.elementIds[0])?.key : 'model') ?? 'model'

  const checked = new Set<string>()
  for (const g of touched.flatMap((t) => chainOf(groups, t))) {
    if (checked.has(g.id)) continue
    checked.add(g.id)
    const levels = new Map<string, string>()
    for (const id of g.elementIds) {
      const level = levelOf(parents, id)
      if (level && !levels.has(level.key)) levels.set(level.key, `${level.label} ('${id}')`)
    }
    if (levels.size > 1) {
      throw new CliFailure(
        'VALIDATION',
        `Group '${groupPath(ws, g)}' would mix ${[...levels.values()].join(' and ')}. A group holds people and software systems, or containers of one system, or components of one container; nested groups follow their parent.`,
      )
    }
  }
  for (const g of touched) {
    const twin = ws.model.groups.find((o) => o.id !== g.id && o.name === g.name && o.parentId === g.parentId && levelKey(o) === levelKey(g))
    if (twin) throw new CliFailure('VALIDATION', `There is already a group '${groupPath(ws, g)}' at that level. Use another name.`)
  }

  let dsl: string
  try {
    dsl = serializeDSL(ws)
  } catch (err) {
    if (err instanceof GroupSerializationError) throw new CliFailure('VALIDATION', err.message)
    throw err
  }
  const reparsed = parseDSL(dsl).workspace
  const signature = (w: Workspace, g: Group) => `${groupPath(w, g)}\n${[...g.elementIds].sort().join(',')}`
  const back = new Set(reparsed.model.groups.map((g) => signature(reparsed, g)))
  for (const g of touched) {
    if (!back.has(signature(ws, g))) {
      throw new CliFailure(
        'VALIDATION',
        `Group '${groupPath(ws, g)}' would not survive the round trip through the DSL with the same members. An empty group can only be top level or nested in a group of people and software systems.`,
      )
    }
  }
}

function resolveMembers(session: Session, refs: string[]): string[] {
  return [...new Set(refs.map((r) => resolveElement(session.workspace(), r).id))]
}

export interface AddGroupInput {
  name: string
  /** Element refs. */
  members?: string[]
  /** Group ref of the enclosing group. */
  parent?: string
}

/** Adds a group and returns its id (valid for this session only). Shared by `group add` and `apply`. */
export function addGroup(session: Session, input: AddGroupInput, warnings: string[], planRefs: GroupRefs = {}): string {
  checkName(input.name)
  const members = resolveMembers(session, input.members ?? [])
  const parent = input.parent === undefined ? undefined : resolveGroup(session.workspace(), input.parent, planRefs)
  const id = session.actions().addGroup(input.name, [])
  if (!id) throw new CliFailure('VALIDATION', `Could not add group '${input.name}'`)
  const ws = session.workspace()
  const next = structuredClone(ws.model.groups)
  const created = next.find((g) => g.id === id)!
  if (parent) created.parentId = parent.id
  for (const m of members) {
    for (const left of place(ws, next, m, created)) warnings.push(`'${m}' left group '${left}'`)
  }
  commit(next)
  validate(session, [id])
  return id
}

export interface UpdateGroupInput {
  name?: string
  addMembers?: string[]
  removeMembers?: string[]
  /** Group ref of the new enclosing group; null makes the group top level. */
  parent?: string | null
}

/** Renames a group, changes its members or its parent. Shared by `group update` and `apply`. */
export function updateGroup(session: Session, ref: string, input: UpdateGroupInput, warnings: string[], planRefs: GroupRefs = {}): string {
  const ws = session.workspace()
  const group = resolveGroup(ws, ref, planRefs)
  const add = resolveMembers(session, input.addMembers ?? [])
  const remove = resolveMembers(session, input.removeMembers ?? [])
  const both = add.filter((id) => remove.includes(id))
  if (both.length > 0) throw new CliFailure('USAGE', `Cannot both add and remove ${both.map((id) => `'${id}'`).join(', ')}`)
  if (input.name === undefined && add.length === 0 && remove.length === 0 && input.parent === undefined) {
    throw new CliFailure('USAGE', 'Nothing to update: give a name, members to add or remove, or a parent.')
  }

  const next = structuredClone(ws.model.groups)
  const index = new Map(next.map((g) => [g.id, g]))
  const target = index.get(group.id)!
  if (input.name !== undefined) {
    checkName(input.name)
    target.name = input.name
  }
  if (input.parent !== undefined) {
    const parent = input.parent === null ? undefined : resolveGroup(ws, input.parent, planRefs)
    if (parent && isWithin(index, index.get(parent.id)!, target)) {
      throw new CliFailure('VALIDATION', `Group '${groupPath(ws, group)}' cannot be nested in itself or in a group nested in it ('${groupPath(ws, parent)}').`)
    }
    if (parent) target.parentId = parent.id
    else delete target.parentId
    // Every member keeps its innermost group; only the chains above it change.
    for (const id of target.elementIds) {
      const innermost = innermostGroup(ws, id)
      place(ws, next, id, innermost ? index.get(innermost.id) : target)
    }
  }
  for (const id of remove) {
    if (!target.elementIds.includes(id)) {
      warnings.push(`'${id}' is not in group '${groupPath(ws, group)}'`)
      continue
    }
    place(ws, next, id, target.parentId ? index.get(target.parentId) : undefined)
  }
  for (const id of add) {
    const innermost = innermostGroup(ws, id)
    if (innermost && isWithin(index, index.get(innermost.id)!, target)) continue
    for (const left of place(ws, next, id, target)) warnings.push(`'${id}' left group '${left}'`)
  }
  commit(next)
  validate(session, [group.id])
  return group.id
}

/** Removes a group. Its nested groups move up to its parent, and its members
 *  stay in the parent group (or become ungrouped). Elements are never removed.
 *  Shared by `group remove` and `apply`. Returns the removed group's path. */
export function deleteGroup(session: Session, ref: string, planRefs: GroupRefs = {}): string {
  const ws = session.workspace()
  const group = resolveGroup(ws, ref, planRefs)
  const path = groupPath(ws, group)
  const children = ws.model.groups.filter((g) => g.parentId === group.id).map((g) => g.id)
  session.actions().deleteGroup(group.id)
  validate(session, children)
  return path
}

function describeGroup(ws: Workspace, g: Group) {
  const parent = g.parentId ? ws.model.groups.find((p) => p.id === g.parentId) : undefined
  return {
    ref: groupRef(ws, g),
    path: groupPath(ws, g),
    name: g.name,
    parent: parent ? groupRef(ws, parent) : null,
    scope: scopeOf(ws, g) ?? null,
    members: g.elementIds,
  }
}

function finish(session: Session, args: ParsedArgs, groups: string[], warnings: string[], data: Record<string, unknown>): CliResult {
  const saved = session.save({ dryRun: boolFlag(args, 'dry-run') })
  return {
    ok: true,
    command: 'group',
    file: session.file,
    changed: saved.changed ? { groups } : {},
    data: { ...data, ...(saved.diff !== undefined ? { diff: saved.diff } : {}) },
    warnings,
  }
}

function csv(value: string | undefined): string[] {
  return (value ?? '').split(',').map((t) => t.trim()).filter(Boolean)
}

function requiredRef(args: ParsedArgs, sub: string): string {
  const ref = args.positionals[1]
  if (!ref) throw new CliFailure('USAGE', `group ${sub} requires <group>`)
  if (args.positionals.length > 2) throw new CliFailure('USAGE', `group ${sub} takes one group; quote names with spaces`)
  return ref
}

const group: CommandModule = {
  name: 'group',
  summary: 'Add, rename, regroup, nest or remove a group of elements',
  flags: {
    booleans: MUTATING_BOOLEANS,
    bySubcommand: {
      add: { values: ['members', 'parent'] },
      update: { values: ['name', 'add-member', 'remove-member', 'parent'] },
      remove: {},
    },
  },
  usage: [
    'group add <name> [--members <ref,ref,...>] [--parent <group>]',
    'group update <group> [--name <name>] [--add-member <ref>]... [--remove-member <ref>]... [--parent <group>|\'\']',
    'group remove <group>',
    '(all: [--file <dsl>] [--dry-run] [--force])',
  ].join('\n'),
  run(args, ctx) {
    const sub = args.positionals[0]
    const warnings: string[] = []
    if (sub === 'add') {
      const name = requiredRef(args, 'add')
      const parent = flag(args, 'parent')
      if (parent === 'true' || parent === '') throw new CliFailure('USAGE', '--parent requires a group')
      const session = openForEdit(args, ctx)
      const id = addGroup(session, { name, members: csv(flag(args, 'members')), parent }, warnings)
      const g = session.workspace().model.groups.find((x) => x.id === id)!
      const described = describeGroup(session.workspace(), g)
      return finish(session, args, [described.ref], warnings, described)
    }
    if (sub === 'update') {
      const ref = requiredRef(args, 'update')
      const name = flag(args, 'name')
      if (name === 'true') throw new CliFailure('USAGE', '--name requires a value')
      const rawParent = flag(args, 'parent')
      if (rawParent === 'true') throw new CliFailure('USAGE', "--parent requires a group, or '' for top level")
      const session = openForEdit(args, ctx)
      const id = updateGroup(
        session,
        ref,
        {
          name,
          addMembers: flagAll(args, 'add-member'),
          removeMembers: flagAll(args, 'remove-member'),
          parent: rawParent === undefined ? undefined : rawParent === '' ? null : rawParent,
        },
        warnings,
      )
      const g = session.workspace().model.groups.find((x) => x.id === id)!
      const described = describeGroup(session.workspace(), g)
      return finish(session, args, [described.ref], warnings, described)
    }
    if (sub === 'remove') {
      const ref = requiredRef(args, 'remove')
      const session = openForEdit(args, ctx)
      const path = deleteGroup(session, ref)
      return finish(session, args, [path], warnings, { removed: path })
    }
    throw new CliFailure('USAGE', 'group requires a subcommand: add, update or remove')
  },
}

const groups: CommandModule = {
  name: 'groups',
  summary: 'List groups with their members',
  flags: {},
  usage: 'groups [--file <dsl>]',
  run(args, ctx) {
    const file = discoverWorkspace({ file: flag(args, 'file'), cwd: ctx.cwd })
    const ws = openSession(file, { force: true }).workspace()
    return { ok: true, command: 'groups', file, data: { groups: ws.model.groups.map((g) => describeGroup(ws, g)) }, warnings: [] }
  },
}

export const groupCommands: CommandModule[] = [group, groups]
