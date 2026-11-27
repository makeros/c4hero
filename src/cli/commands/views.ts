import type { ElementStyle, RelationshipStyle, View, ViewType, Workspace } from '@/types/model'
import { allViewsOf, buildInitialViewContent, findViewHelper } from '@/store/workspace-helpers'
import { boolFlag, flag, flagAll, type ParsedArgs } from '../args'
import { CliFailure } from '../errors'
import type { CliResult } from '../output'
import { resolveElement } from '../resolve'
import type { Session } from '../session'
import { VIEW_TYPE_WORDS, defaultViewKey, withRenamedViews } from '../viewKeys'
import { openForEdit } from './shared'
import { MUTATING_BOOLEANS, type CommandModule } from './types'

const DIRECTIONS = ['TB', 'BT', 'LR', 'RL']
const KEY_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/

function finish(command: string, session: Session, args: ParsedArgs, changed: CliResult['changed'], warnings: string[]): CliResult {
  const saved = session.save({ dryRun: boolFlag(args, 'dry-run') })
  return withRenamedViews(
    {
      ok: true,
      command,
      file: session.file,
      changed: saved.changed ? changed : {},
      ...(saved.diff !== undefined ? { data: { diff: saved.diff } } : {}),
      warnings,
    },
    saved.renamedViews,
  )
}

/** Replaces the workspace with an edited clone. For the few edits the store has
 *  no action for (view key and description, relationship styles). */
function patchWorkspace(session: Session, edit: (ws: Workspace) => void): void {
  const next = structuredClone(session.workspace())
  edit(next)
  session.actions().resetWorkspaceTo(next)
}

function requireView(ws: Workspace, key: string | undefined): View {
  if (!key) throw new CliFailure('USAGE', 'A view key is required')
  const view = findViewHelper(ws, key)
  if (!view) throw new CliFailure('NOT_FOUND', `No view '${key}'.`, allViewsOf(ws).map((v) => v.key).slice(0, 5))
  return view
}

function number(args: ParsedArgs, name: string): number | undefined {
  const raw = flag(args, name)
  if (raw === undefined) return undefined
  const value = Number(raw)
  if (!Number.isFinite(value)) throw new CliFailure('USAGE', `--${name} must be a number`)
  return value
}

function defaultTitle(type: ViewType, scopeName: string | undefined): string {
  switch (type) {
    case 'systemLandscape': return 'System Landscape'
    case 'systemContext': return `${scopeName} — System Context`
    case 'container': return `${scopeName} — Containers`
    case 'component': return `${scopeName} — Components`
    case 'dynamic': return `${scopeName ?? 'Workspace'} — Dynamic`
    case 'deployment': return `${scopeName ?? 'Workspace'} — Deployment`
  }
}

function csv(value: string | undefined): string[] {
  return (value ?? '').split(',').map((t) => t.trim()).filter(Boolean)
}

export interface AddViewInput {
  type: ViewType
  /** Element ref: a software system (context, container, dynamic, deployment) or a container (component). */
  scope?: string
  key?: string
  title?: string
  description?: string
  /** Deployment views only: the deployment environment's name. */
  environment?: string
}

/** Adds a view and returns its key, which is final: the one given, or the
 *  readable default `<scopeId>-<type>`. Shared by `view add` and `apply`. */
export function addView(session: Session, input: AddViewInput): string {
  const ws = session.workspace()
  const { type } = input
  let scopeId: string | undefined
  let scopeName: string | undefined
  if (input.scope === undefined && (type === 'systemContext' || type === 'container' || type === 'component')) {
    throw new CliFailure('USAGE', `A ${type} view needs a scope.`)
  }
  if (input.scope !== undefined) {
    const scope = resolveElement(ws, input.scope)
    const wanted = type === 'component' ? 'container' : 'softwareSystem'
    if (type === 'systemLandscape' || scope.type !== wanted) {
      throw new CliFailure('VALIDATION', `A ${type} view cannot be scoped to ${scope.type} '${scope.id}'.`)
    }
    scopeId = scope.id
    scopeName = scope.name
  }
  if (type === 'deployment' && !input.environment) throw new CliFailure('USAGE', 'A deployment view needs an environment.')

  if (input.key !== undefined) {
    if (!KEY_PATTERN.test(input.key)) throw new CliFailure('VALIDATION', `Invalid view key '${input.key}'.`)
    if (findViewHelper(ws, input.key)) throw new CliFailure('VALIDATION', `A view with key '${input.key}' already exists.`)
  }
  const key = input.key ?? defaultViewKey(ws, type, scopeId)
  const title = input.title ?? defaultTitle(type, scopeName)

  const generated = session.actions().addView(type, scopeId, title, input.environment ? { environment: input.environment } : undefined)
  patchWorkspace(session, (next) => {
    const view = findViewHelper(next, generated)!
    view.key = key
    if (input.description !== undefined) view.description = input.description
  })
  session.markExplicitViewKey(key)
  return key
}

function viewAdd(args: ParsedArgs, session: Session): CliResult['changed'] & { views: string[] } {
  const typeFlag = flag(args, 'type')
  const type = typeFlag === undefined ? undefined : VIEW_TYPE_WORDS[typeFlag]
  if (!type) throw new CliFailure('USAGE', `--type must be one of ${Object.keys(VIEW_TYPE_WORDS).join(', ')}`)
  const key = addView(session, {
    type,
    scope: flag(args, 'scope'),
    key: flag(args, 'key'),
    title: flag(args, 'title'),
    description: flag(args, 'description'),
    environment: flag(args, 'environment'),
  })
  return { views: [key] }
}

export interface UpdateViewInput {
  /** Element refs to add, or `*` for the view's default content. */
  include?: string[]
  exclude?: string[]
  autoLayout?: string
  title?: string
  description?: string
  /** Dynamic views: `sequence` draws the steps as a sequence diagram, `diagram` as a graph. */
  renderAs?: string
  /** Dynamic views: element refs, left to right; unlisted participants follow
   *  in first-appearance order. An empty list resets to that order. */
  sequenceOrder?: string[]
}

/** Updates a view's content, layout and presentation. Validates everything it
 *  can before changing anything. Shared by `view update` and `apply`. */
export function updateView(session: Session, key: string, input: UpdateViewInput, warnings: string[]): void {
  const ws = session.workspace()
  const view = requireView(ws, key)
  const include = input.include ?? []
  const exclude = input.exclude ?? []
  const { autoLayout, title, description, renderAs, sequenceOrder } = input
  if (autoLayout !== undefined && !DIRECTIONS.includes(autoLayout)) {
    throw new CliFailure('USAGE', `auto-layout must be one of ${DIRECTIONS.join(', ')}`)
  }
  if (renderAs !== undefined && renderAs !== 'sequence' && renderAs !== 'diagram') {
    throw new CliFailure('USAGE', `render-as must be sequence or diagram, not '${renderAs}'`)
  }
  if ((renderAs !== undefined || sequenceOrder !== undefined) && view.type !== 'dynamic') {
    throw new CliFailure('USAGE', `Only a dynamic view can be drawn as a sequence; '${key}' is a ${view.type} view.`)
  }
  const nothing = include.length + exclude.length === 0 && autoLayout === undefined && title === undefined
    && description === undefined && renderAs === undefined && sequenceOrder === undefined
  if (nothing) {
    throw new CliFailure(
      'USAGE',
      `Nothing to update in view '${key}': give at least one of include, exclude, auto-layout, title, description, render-as, sequence-order.`,
    )
  }
  if (view.locked) warnings.push(`view '${key}' is layout-locked; layout changes were ignored`)

  const actions = session.actions()
  for (const ref of include) {
    const current = new Set(requireView(session.workspace(), key).elements.map((e) => e.id))
    const ids =
      ref === '*'
        ? buildInitialViewContent(ws.model, view.type, view.containerId ?? view.softwareSystemId).elements.map((e) => e.id)
        : [resolveElement(ws, ref).id]
    for (const id of ids) if (!current.has(id)) actions.toggleElementInView(key, id)
  }
  if (exclude.length > 0) {
    const ids = exclude.map((ref) => resolveElement(ws, ref).id)
    actions.removeElementsFromView(key, ids)
    const remaining = new Set(requireView(session.workspace(), key).elements.map((e) => e.id))
    for (const id of ids) if (remaining.has(id)) warnings.push(`'${id}' is the view's scope and cannot be excluded`)
  }
  if (autoLayout) actions.setLayoutDirection(key, autoLayout as 'TB' | 'BT' | 'LR' | 'RL')
  if (title !== undefined) actions.renameView(key, title)
  if (description !== undefined) {
    patchWorkspace(session, (next) => {
      findViewHelper(next, key)!.description = description || undefined
    })
  }
  if (renderAs !== undefined) actions.setViewRenderAs(key, renderAs as 'sequence' | 'diagram')
  if (sequenceOrder !== undefined) {
    const participants = requireView(session.workspace(), key).elements.map((e) => e.id)
    const ids = sequenceOrder.map((ref) => resolveElement(session.workspace(), ref).id)
    for (const id of ids) {
      if (!participants.includes(id)) {
        throw new CliFailure('USAGE', `'${id}' takes no part in the steps of view '${key}'.`, participants)
      }
    }
    const duplicate = ids.find((id, i) => ids.indexOf(id) !== i)
    if (duplicate) throw new CliFailure('USAGE', `'${duplicate}' is listed twice in the sequence order.`)
    actions.setSequenceOrder(key, ids)
  }
}

function viewUpdate(args: ParsedArgs, session: Session, warnings: string[]): { views: string[] } {
  const key = args.positionals[1]
  requireView(session.workspace(), key)
  const order = flag(args, 'sequence-order')
  updateView(session, key, {
    include: flagAll(args, 'include'),
    exclude: flagAll(args, 'exclude'),
    autoLayout: flag(args, 'auto-layout'),
    title: flag(args, 'title'),
    description: flag(args, 'description'),
    renderAs: flag(args, 'render-as'),
    sequenceOrder: order === undefined ? undefined : csv(order),
  }, warnings)
  return { views: [key] }
}

function viewRemove(args: ParsedArgs, session: Session): { views: string[] } {
  const key = args.positionals[1]
  requireView(session.workspace(), key)
  session.actions().deleteView(key)
  return { views: [key] }
}

const view: CommandModule = {
  name: 'view',
  summary: 'Add, update or remove a view',
  flags: {
    booleans: MUTATING_BOOLEANS,
    bySubcommand: {
      add: { values: ['type', 'scope', 'key', 'title', 'description', 'environment'] },
      update: { values: ['include', 'exclude', 'auto-layout', 'title', 'description', 'render-as', 'sequence-order'] },
      remove: {},
    },
  },
  usage: [
    'view add --type landscape|context|container|component|dynamic|deployment [--scope <ref>] [--key <key>] [--title <t>] [--description <d>] [--environment <env>]',
    'view update <key> [--include <ref|*>]... [--exclude <ref>]... [--auto-layout TB|BT|LR|RL] [--title <t>] [--description <d>] [--render-as sequence|diagram] [--sequence-order <ref,ref,...>]',
    'view remove <key>',
    '(all: [--file <dsl>] [--dry-run] [--force])',
  ].join('\n'),
  run(args, ctx) {
    const sub = args.positionals[0]
    if (sub !== 'add' && sub !== 'update' && sub !== 'remove') {
      throw new CliFailure('USAGE', 'view requires a subcommand: add, update or remove')
    }
    const session = openForEdit(args, ctx)
    const warnings: string[] = []
    const changed =
      sub === 'add' ? viewAdd(args, session) : sub === 'update' ? viewUpdate(args, session, warnings) : viewRemove(args, session)
    return finish('view', session, args, changed, warnings)
  },
}

function elementStyle(args: ParsedArgs, tag: string): ElementStyle {
  const style: ElementStyle = { tag }
  for (const name of ['background', 'color', 'shape', 'border', 'stroke', 'icon'] as const) {
    const value = flag(args, name)
    if (value !== undefined) style[name] = value
  }
  const fontSize = number(args, 'font-size')
  const opacity = number(args, 'opacity')
  const thickness = number(args, 'thickness')
  if (fontSize !== undefined) style.fontSize = fontSize
  if (opacity !== undefined) style.opacity = opacity
  if (thickness !== undefined) style.strokeWidth = thickness
  return style
}

function relationshipStyle(args: ParsedArgs, tag: string): RelationshipStyle {
  const style: RelationshipStyle = { tag }
  const color = flag(args, 'color')
  if (color !== undefined) style.color = color
  for (const [name, field] of [['thickness', 'thickness'], ['font-size', 'fontSize'], ['opacity', 'opacity']] as const) {
    const value = number(args, name)
    if (value !== undefined) style[field] = value
  }
  const dashed = flag(args, 'dashed')
  if (dashed !== undefined) {
    if (dashed !== 'true' && dashed !== 'false') throw new CliFailure('USAGE', '--dashed must be true or false')
    style.dashed = dashed === 'true'
  }
  return style
}

/** Merges `style` into the element style for its tag. Shared by `style element` and `apply`. */
export function setElementStyle(session: Session, style: ElementStyle): void {
  if (Object.keys(style).length === 1) throw new CliFailure('USAGE', `The element style for '${style.tag}' needs at least one property besides the tag.`)
  session.actions().updateElementStyle(style)
}

/** Merges `style` into the relationship style for its tag. Shared by `style relationship` and `apply`. */
export function setRelationshipStyle(session: Session, style: RelationshipStyle): void {
  if (Object.keys(style).length === 1) throw new CliFailure('USAGE', `The relationship style for '${style.tag}' needs at least one property besides the tag.`)
  patchWorkspace(session, (ws) => {
    const list = ws.views.configuration.styles.relationships
    const idx = list.findIndex((r) => r.tag === style.tag)
    if (idx >= 0) list[idx] = { ...list[idx], ...style }
    else list.push(style)
  })
}

const style: CommandModule = {
  name: 'style',
  summary: 'Set the style of an element or relationship tag',
  flags: {
    booleans: MUTATING_BOOLEANS,
    bySubcommand: {
      element: { values: ['tag', 'background', 'color', 'shape', 'border', 'stroke', 'thickness', 'font-size', 'opacity', 'icon'] },
      relationship: { values: ['tag', 'color', 'thickness', 'dashed', 'font-size', 'opacity'] },
    },
  },
  usage: [
    'style element --tag <tag> [--background <c>] [--color <c>] [--shape <s>] [--border <b>] [--stroke <c>] [--thickness <n>] [--font-size <n>] [--opacity <n>] [--icon <url>]',
    'style relationship --tag <tag> [--color <c>] [--thickness <n>] [--dashed true|false] [--font-size <n>] [--opacity <n>]',
    '(all: [--file <dsl>] [--dry-run] [--force])',
  ].join('\n'),
  run(args, ctx) {
    const sub = args.positionals[0]
    if (sub !== 'element' && sub !== 'relationship') {
      throw new CliFailure('USAGE', 'style requires a subcommand: element or relationship')
    }
    const tag = flag(args, 'tag')
    if (!tag || tag === 'true') throw new CliFailure('USAGE', `style ${sub} requires --tag`)
    const session = openForEdit(args, ctx)
    if (sub === 'element') setElementStyle(session, elementStyle(args, tag))
    else setRelationshipStyle(session, relationshipStyle(args, tag))
    return finish('style', session, args, { styles: [`${sub}:${tag}`] }, [])
  },
}

export const viewCommands: CommandModule[] = [view, style]
