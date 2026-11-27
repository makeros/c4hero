/// <reference types="node" />
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseDSL } from '@/lib/dsl'
import type { Workspace } from '@/types/model'
import { parseArgs } from '../args'
import { CliFailure } from '../errors'
import type { CliResult } from '../output'
import { groupCommands, groupPath } from './groups'
import { readCommands } from './read'

const FIXTURE = `workspace "Groups" {
  model {
    alice = person "Alice"
    bob = person "Bob"
    shop = softwareSystem "Shop" {
      web = container "Web" {
        ui = component "UI"
        api = component "API"
      }
      db = container "DB"
    }
    crm = softwareSystem "CRM"
  }
  views {
    systemLandscape "landscape" {
      include *
    }
  }
}
`

let dir: string
let file: string

beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'c4hero-groups-'))
  file = path.join(dir, 'ws.dsl')
  writeFileSync(file, FIXTURE)
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const commands = [...groupCommands, ...readCommands]

async function run(...argv: string[]): Promise<CliResult> {
  const args = parseArgs([...argv, '--file', file])
  return commands.find((c) => c.name === args.command)!.run(args, { cwd: dir })
}

async function fails(argv: string[], code: string): Promise<CliFailure> {
  const err = await run(...argv).then(
    () => undefined,
    (e: unknown) => e,
  )
  expect(err).toBeInstanceOf(CliFailure)
  expect((err as CliFailure).code).toBe(code)
  return err as CliFailure
}

function saved(): Workspace {
  const { workspace, errors } = parseDSL(readFileSync(file, 'utf8'))
  expect(errors).toEqual([])
  return workspace
}

/** `path -> sorted members` for every group in the saved file. */
function groupsOf(ws: Workspace = saved()): Record<string, string[]> {
  return Object.fromEntries(ws.model.groups.map((g) => [groupPath(ws, g), [...g.elementIds].sort()]))
}

describe('group add', () => {
  it('adds a top-level group of people and systems that the DSL keeps', async () => {
    const res = await run('group', 'add', 'Customers', '--members', 'alice,bob')
    expect(res.ok).toBe(true)
    expect(res.changed).toEqual({ groups: ['Customers'] })
    expect(res.data).toMatchObject({ ref: 'Customers', path: 'Customers', parent: null, scope: null, members: ['alice', 'bob'] })
    expect(readFileSync(file, 'utf8')).toMatch(/group "Customers" \{/)
    expect(groupsOf()).toEqual({ Customers: ['alice', 'bob'] })
  })

  it('nests a group and puts its members in the enclosing groups too', async () => {
    await run('group', 'add', 'Zone')
    const res = await run('group', 'add', 'Team', '--parent', 'Zone', '--members', 'shop')
    expect(res.data).toMatchObject({ path: 'Zone/Team', parent: 'Zone', members: ['shop'] })
    const ws = saved()
    expect(groupsOf(ws)).toEqual({ Zone: ['shop'], 'Zone/Team': ['shop'] })
    const team = ws.model.groups.find((g) => g.name === 'Team')!
    expect(ws.model.groups.find((g) => g.id === team.parentId)?.name).toBe('Zone')
  })

  it('groups containers inside their system and components inside their container', async () => {
    await run('group', 'add', 'Storage', '--members', 'db')
    await run('group', 'add', 'Layers', '--members', 'ui,api')
    const text = readFileSync(file, 'utf8')
    expect(text).toMatch(/shop = softwareSystem "Shop"[^]*group "Storage" \{[^]*db = container "DB"/)
    expect(text).toMatch(/web = container "Web"[^]*group "Layers" \{[^]*ui = component "UI"/)
    expect(groupsOf()).toEqual({ Storage: ['db'], Layers: ['api', 'ui'] })
    expect((await run('groups')).data).toMatchObject({ groups: [{ ref: 'Storage', scope: 'shop' }, { ref: 'Layers', scope: 'web' }] })
  })

  it('moves an element out of an unrelated group, with a warning', async () => {
    await run('group', 'add', 'A', '--members', 'alice,bob')
    const res = await run('group', 'add', 'B', '--members', 'bob')
    expect(res.warnings).toEqual(["'bob' left group 'A'"])
    expect(groupsOf()).toEqual({ A: ['alice'], B: ['bob'] })
  })

  it('refuses a group that mixes levels, a slash in the name and a duplicate sibling', async () => {
    const mixed = await fails(['group', 'add', 'Mixed', '--members', 'alice,db'], 'VALIDATION')
    expect(mixed.message).toContain("containers of 'shop'")
    await fails(['group', 'add', 'A/B'], 'VALIDATION')
    await run('group', 'add', 'Customers', '--members', 'alice')
    await fails(['group', 'add', 'Customers', '--members', 'bob'], 'VALIDATION')
    expect(groupsOf()).toEqual({ Customers: ['alice'] })
  })

  it('reports unknown members and parents before writing', async () => {
    await fails(['group', 'add', 'X', '--members', 'ghost'], 'NOT_FOUND')
    await fails(['group', 'add', 'X', '--parent', 'Nope'], 'NOT_FOUND')
    expect(saved().model.groups).toEqual([])
  })

  it('writes nothing on --dry-run and returns the diff', async () => {
    const res = await run('group', 'add', 'Customers', '--members', 'alice', '--dry-run')
    expect((res.data as { diff: string }).diff).toMatch(/\+\s+group "Customers" \{/)
    expect(readFileSync(file, 'utf8')).toBe(FIXTURE)
  })
})

describe('group update', () => {
  beforeEach(async () => {
    await run('group', 'add', 'Zone', '--members', 'alice,bob,shop')
    await run('group', 'add', 'Team', '--parent', 'Zone', '--members', 'shop,bob')
  })

  it('renames a group; nested paths follow', async () => {
    const res = await run('group', 'update', 'Zone', '--name', 'Region')
    expect(res.changed).toEqual({ groups: ['Region'] })
    expect(groupsOf()).toEqual({ Region: ['alice', 'bob', 'shop'], 'Region/Team': ['bob', 'shop'] })
  })

  it('adds members to a nested group and its parents, and removes them from nested groups', async () => {
    await run('group', 'update', 'Team', '--add-member', 'crm')
    expect(groupsOf()).toEqual({ Zone: ['alice', 'bob', 'crm', 'shop'], 'Zone/Team': ['bob', 'crm', 'shop'] })
    await run('group', 'update', 'Zone', '--remove-member', 'shop')
    expect(groupsOf()).toEqual({ Zone: ['alice', 'bob', 'crm'], 'Zone/Team': ['bob', 'crm'] })
    const res = await run('group', 'update', 'Zone/Team', '--remove-member', 'bob')
    expect(res.warnings).toEqual([])
    expect(groupsOf()).toEqual({ Zone: ['alice', 'bob', 'crm'], 'Zone/Team': ['crm'] })
  })

  it('moves a group to the top level and back under a parent', async () => {
    await run('group', 'update', 'Team', '--parent', '')
    expect(groupsOf()).toEqual({ Zone: ['alice'], Team: ['bob', 'shop'] })
    await run('group', 'update', 'Team', '--parent', 'Zone')
    expect(groupsOf()).toEqual({ Zone: ['alice', 'bob', 'shop'], 'Zone/Team': ['bob', 'shop'] })
  })

  it('refuses a cycle, an empty update and adding and removing the same element', async () => {
    await fails(['group', 'update', 'Zone', '--parent', 'Team'], 'VALIDATION')
    await fails(['group', 'update', 'Zone'], 'USAGE')
    await fails(['group', 'update', 'Zone', '--add-member', 'crm', '--remove-member', 'crm'], 'USAGE')
  })

  it('reports a name shared by two groups as ambiguous, and resolves it by path', async () => {
    await run('group', 'add', 'Other', '--members', 'crm')
    await run('group', 'add', 'Team', '--parent', 'Other', '--members', 'crm')
    const err = await fails(['group', 'update', 'Team', '--name', 'X'], 'AMBIGUOUS')
    expect(err.candidates).toEqual(['Zone/Team', 'Other/Team'])
    await run('group', 'update', 'Zone/Team', '--name', 'Inner')
    expect(Object.keys(groupsOf()).sort()).toEqual(['Other', 'Other/Team', 'Zone', 'Zone/Inner'])
  })

  it('addresses twins at different levels by plain path (top level) or <element>:<path>', async () => {
    await run('group', 'add', 'Core', '--members', 'crm')
    await run('group', 'add', 'Core', '--members', 'db')
    const listed = (await run('groups')).data as { groups: { ref: string; path: string }[] }
    expect(listed.groups.filter((g) => g.path === 'Core').map((g) => g.ref).sort()).toEqual(['Core', 'shop:Core'])
    expect(((await run('show', 'db')).data as { group: string }).group).toBe('shop:Core')
    await run('group', 'update', 'shop:Core', '--name', 'Storage')
    await run('group', 'update', 'Core', '--name', 'Platform')
    expect(groupsOf()).toMatchObject({ Platform: ['crm'], Storage: ['db'] })
  })
})

describe('group remove', () => {
  it('removes a group, keeps its elements, and lifts nested groups to its parent', async () => {
    await run('group', 'add', 'Zone', '--members', 'alice,shop')
    await run('group', 'add', 'Team', '--parent', 'Zone', '--members', 'shop')
    await run('group', 'add', 'Core', '--parent', 'Zone/Team', '--members', 'shop')
    const res = await run('group', 'remove', 'Team')
    expect(res.data).toMatchObject({ removed: 'Zone/Team' })
    expect(res.changed).toEqual({ groups: ['Zone/Team'] })
    expect(groupsOf()).toEqual({ Zone: ['alice', 'shop'], 'Zone/Core': ['shop'] })
    expect(saved().model.softwareSystems.map((s) => s.id)).toEqual(['shop', 'crm'])
  })
})

describe('list and show', () => {
  it('report the innermost group of grouped elements', async () => {
    await run('group', 'add', 'Zone', '--members', 'alice,shop')
    await run('group', 'add', 'Team', '--parent', 'Zone', '--members', 'shop')
    const show = (await run('show', 'shop')).data as { group: string | null }
    expect(show.group).toBe('Zone/Team')
    expect(((await run('show', 'crm')).data as { group: string | null }).group).toBeNull()
    const list = (await run('list', '--type', 'person')).data as { elements: { id: string; group?: string }[] }
    expect(list.elements).toEqual([expect.objectContaining({ id: 'alice', group: 'Zone' }), expect.not.objectContaining({ group: expect.anything() })])
  })
})
