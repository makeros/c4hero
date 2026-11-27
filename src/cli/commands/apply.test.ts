/// <reference types="node" />
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseDSL, serializeDSL } from '@/lib/dsl'
import { createBlankWorkspace, createMicroservicesTemplate } from '@/lib/templates'
import { parseArgs } from '../args'
import type { CliResult } from '../output'
import { apply, planOpProblem } from './apply'
import { readCommands } from './read'

let dir: string
let file: string

interface Op { index: number; op: string; status: string; reason?: string; ref?: string }
interface Data {
  applied: number
  skipped: number
  ops: Op[]
  rejected: { index: number; reason: string }[]
  refs: Record<string, string>
  saved: boolean
  diff?: string
}

beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'c4hero-apply-'))
  file = path.join(dir, 'workspace.dsl')
  writeFileSync(file, serializeDSL(createMicroservicesTemplate()))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

async function applyPlan(operations: unknown[], ...flags: string[]): Promise<CliResult & { data: Data }> {
  const planFile = path.join(dir, 'plan.json')
  writeFileSync(planFile, JSON.stringify({ operations }))
  return (await apply.run(parseArgs(['apply', '--plan', planFile, '--file', file, ...flags]), { cwd: dir })) as CliResult & { data: Data }
}

function saved() {
  const { workspace, errors } = parseDSL(readFileSync(file, 'utf8'))
  expect(errors).toEqual([])
  return workspace
}

const op = (res: { data: Data }, index: number) => res.data.ops.find((o) => o.index === index)!

describe('apply: model operations', () => {
  it('applies per op, gives readable ids, and reports skips and rejections by index', async () => {
    writeFileSync(file, serializeDSL(createBlankWorkspace()))
    const res = await applyPlan([
      { op: 'addSoftwareSystem', ref: 's', name: 'Order Service', description: 'Orders' },
      { op: 'addContainer', ref: 'c', parent: 's', name: 'Order API', technology: 'Node' },
      { op: 'addRelationship', source: 'c', destination: 'ghost', description: 'x' },
      { op: 'bogus' },
    ])
    expect(res.ok).toBe(true)
    expect(res.data.applied).toBe(2)
    expect(res.data.skipped).toBe(2)
    expect(res.data.refs).toEqual({ s: 'orderService', c: 'orderApi' })
    expect(res.data.ops.map((o) => [o.index, o.status])).toEqual([[0, 'applied'], [1, 'applied'], [2, 'skipped'], [3, 'rejected']])
    expect(op(res, 2).reason).toBe('unknown source or destination')
    expect(op(res, 3).reason).toMatch(/^unknown op 'bogus' \(known ops: addPerson, /)
    expect(res.warnings.join(' ')).toMatch(/Skipped 1 operation\(s\): index 2 \(addRelationship\): unknown source or destination/)
    expect(res.warnings.join(' ')).toMatch(/Rejected 1 invalid operation\(s\): index 3/)
    expect(res.changed?.elements).toEqual(expect.arrayContaining(['orderService', 'orderApi']))
    expect(saved().model.softwareSystems[0].containers[0].id).toBe('orderApi')
  })

  it('--dry-run leaves the file untouched', async () => {
    const before = readFileSync(file, 'utf8')
    const res = await applyPlan([{ op: 'addPerson', ref: 'p', name: 'Clerk' }], '--dry-run')
    expect(res.data.diff).toContain('clerk')
    expect(res.data.saved).toBe(false)
    expect(readFileSync(file, 'utf8')).toBe(before)
  })

  it('applies tags, status and owner on element adds, and styles on relationship adds', async () => {
    const res = await applyPlan([
      { op: 'addContainer', ref: 'db', parent: 'platform', name: 'Orders Database', technology: 'PostgreSQL', tags: ['Database'], status: 'Planned', owner: 'Team Orders' },
      { op: 'addRelationship', source: 'orderService', destination: 'db', description: 'Stores orders in', interactionStyle: 'Asynchronous', lineStyle: 'Orthogonal', tags: ['Critical'] },
    ])
    expect(res.data.rejected).toEqual([])
    const ws = saved()
    const db = ws.model.softwareSystems[0].containers.find((c) => c.id === 'ordersDatabase')!
    expect(db.tags).toEqual(expect.arrayContaining(['Element', 'Container', 'Database']))
    expect(db.status).toBe('Planned')
    expect(db.owner).toBe('Team Orders')
    const rel = ws.model.relationships.find((r) => r.sourceId === 'orderService' && r.destinationId === 'ordersDatabase')!
    expect(rel.interactionStyle).toBe('Asynchronous')
    expect(rel.lineStyle).toBe('Orthogonal')
    expect(rel.tags).toContain('Critical')
    expect(res.changed?.relationships).toContain('orderService->ordersDatabase')
  })

  it('rejects a ref that is already an id or used earlier in the plan', async () => {
    const res = await applyPlan([
      { op: 'addContainer', ref: 'redis', parent: 'platform', name: 'Cache 2' },
      { op: 'addPerson', ref: 'p', name: 'A' },
      { op: 'addPerson', ref: 'p', name: 'B' },
    ])
    expect(res.data.rejected).toEqual([
      { index: 0, reason: "ref 'redis' is already an id or view key in the workspace; use another ref" },
      { index: 2, reason: "ref 'p' is already defined by operation 1" },
    ])
  })
})

describe('apply: relationship operations', () => {
  it('updates a relationship by source and destination, with match for parallel edges', async () => {
    await applyPlan([{ op: 'addRelationship', source: 'orderService', destination: 'postgres', description: 'Reads reports from' }])
    const ambiguous = await applyPlan([{ op: 'updateRelationship', source: 'orderService', destination: 'postgres', technology: 'SQL' }])
    expect(op(ambiguous, 0).status).toBe('skipped')
    expect(op(ambiguous, 0).reason).toMatch(/^2 relationships from 'orderService' to 'postgres'.*Candidates:/)

    const res = await applyPlan([
      { op: 'updateRelationship', source: 'orderService', destination: 'postgres', match: 'Reads reports from', technology: 'SQL', interactionStyle: 'Asynchronous', tags: ['Reporting'] },
    ])
    expect(op(res, 0).status).toBe('applied')
    const rel = saved().model.relationships.find((r) => r.description === 'Reads reports from')!
    expect(rel.technology).toBe('SQL')
    expect(rel.interactionStyle).toBe('Asynchronous')
    expect(rel.tags).toContain('Reporting')
    expect(res.changed?.relationships).toEqual(['orderService->postgres'])
  })

  it('updates a relationship created earlier in the same plan through its refs', async () => {
    const res = await applyPlan([
      { op: 'addContainer', ref: 'search', parent: 'platform', name: 'Search Service' },
      { op: 'addRelationship', source: 'apiGateway', destination: 'search', description: 'Routes search to' },
      { op: 'updateRelationship', source: 'apiGateway', destination: 'search', technology: 'gRPC' },
    ])
    expect(res.data.ops.map((o) => o.status)).toEqual(['applied', 'applied', 'applied'])
    expect(saved().model.relationships.find((r) => r.destinationId === 'searchService')!.technology).toBe('gRPC')
  })

  it('deletes a relationship by source and destination', async () => {
    const res = await applyPlan([{ op: 'deleteRelationship', source: 'apiGateway', destination: 'redis' }])
    expect(op(res, 0).status).toBe('applied')
    expect(saved().model.relationships.some((r) => r.sourceId === 'apiGateway' && r.destinationId === 'redis')).toBe(false)
    const again = await applyPlan([{ op: 'deleteRelationship', source: 'apiGateway', destination: 'redis' }])
    expect(op(again, 0)).toMatchObject({ status: 'skipped', reason: "No relationship from 'apiGateway' to 'redis'." })
  })
})

describe('apply: views, steps, deployment and styles', () => {
  it('builds a dynamic view drawn as a sequence diagram, addressed by its ref', async () => {
    const res = await applyPlan([
      { op: 'addView', ref: 'checkout', viewType: 'dynamic', scope: 'platform', key: 'checkout', title: 'Checkout' },
      { op: 'addStep', view: 'checkout', from: 'customer', to: 'apiGateway', description: 'Submits the order' },
      { op: 'addStep', view: 'checkout', from: 'apiGateway', to: 'orderService' },
      { op: 'addStep', view: 'checkout', from: 'orderService', to: 'postgres' },
      { op: 'updateView', view: 'checkout', renderAs: 'sequence', sequenceOrder: ['customer', 'apiGateway', 'orderService', 'postgres'] },
    ])
    expect(res.data.ops.map((o) => o.status)).toEqual(['applied', 'applied', 'applied', 'applied', 'applied'])
    expect(res.data.refs.checkout).toBe('checkout')
    const view = saved().views.dynamicViews!.find((v) => v.key === 'checkout')!
    expect(view.relationships.map((s) => [s.sourceId, s.destinationId])).toEqual([
      ['customer', 'apiGateway'], ['apiGateway', 'orderService'], ['orderService', 'postgres'],
    ])
    const sidecar = JSON.parse(readFileSync(path.join(dir, 'workspace.c4hero.json'), 'utf8'))
    expect(sidecar.views.checkout).toMatchObject({ renderAs: 'sequence', sequenceOrder: ['customer', 'apiGateway', 'orderService', 'postgres'] })

    const views = await readCommands.find((c) => c.name === 'views')!.run(parseArgs(['views', '--file', file]), { cwd: dir })
    const listed = (views.data as { views: { key: string; renderAs: string | null; sequenceOrder: string[] | null }[] }).views
    expect(listed.find((v) => v.key === 'checkout')).toMatchObject({ renderAs: 'sequence', sequenceOrder: ['customer', 'apiGateway', 'orderService', 'postgres'] })
    expect(listed.find((v) => v.key === 'Containers')).toMatchObject({ renderAs: null, sequenceOrder: null })
  })

  it('rolls back a failing view op and keeps going', async () => {
    const res = await applyPlan([
      { op: 'addView', ref: 'flow', viewType: 'dynamic', scope: 'platform' },
      { op: 'addStep', view: 'flow', from: 'customer', to: 'apiGateway' },
      { op: 'updateView', view: 'flow', sequenceOrder: ['redis'] },
      { op: 'updateView', view: 'Containers', renderAs: 'sequence' },
      { op: 'updateView', view: 'flow', title: 'Customer flow' },
    ])
    expect(res.data.ops.map((o) => o.status)).toEqual(['applied', 'applied', 'skipped', 'skipped', 'applied'])
    expect(op(res, 2).reason).toMatch(/^'redis' takes no part in the steps of view 'platform-dynamic'/)
    expect(op(res, 3).reason).toMatch(/^Only a dynamic view can be drawn as a sequence/)
    const view = saved().views.dynamicViews!.find((v) => v.key === 'platform-dynamic')!
    expect(view.title).toBe('Customer flow')
    expect(existsSync(path.join(dir, 'workspace.c4hero.json'))).toBe(false)
  })

  it('updates a view the plan’s own adds created, by its readable key', async () => {
    writeFileSync(file, serializeDSL(createBlankWorkspace()))
    const res = await applyPlan([
      { op: 'addSoftwareSystem', ref: 'shop', name: 'Shop' },
      { op: 'addContainer', ref: 'api', parent: 'shop', name: 'API' },
      { op: 'updateView', view: 'shop-container', autoLayout: 'LR', title: 'Shop containers' },
    ])
    expect(res.data.ops.map((o) => o.status)).toEqual(['applied', 'applied', 'applied'])
    const view = saved().views.containerViews.find((v) => v.key === 'shop-container')!
    expect(view.title).toBe('Shop containers')
    expect(view.autoLayout?.direction).toBe('LR')
  })

  it('authors a deployment environment with nodes, instances and infrastructure', async () => {
    const res = await applyPlan([
      { op: 'addContainer', ref: 'worker', parent: 'platform', name: 'Worker', technology: 'Go' },
      { op: 'addDeploymentEnvironment', name: 'Production' },
      { op: 'addDeploymentNode', ref: 'aws', environment: 'Production', name: 'AWS', technology: 'Amazon Web Services' },
      { op: 'addDeploymentNode', ref: 'eks', environment: 'Production', name: 'EKS', parent: 'aws', instances: 3 },
      { op: 'addInstance', node: 'eks', of: 'worker' },
      { op: 'addInfrastructureNode', node: 'aws', name: 'Load Balancer', technology: 'ALB' },
      { op: 'addView', viewType: 'deployment', scope: 'platform', environment: 'Production', key: 'prod' },
    ])
    expect(res.data.ops.map((o) => o.status)).toEqual(['applied', 'applied', 'applied', 'applied', 'applied', 'applied', 'applied'])
    const env = saved().model.deploymentEnvironments!.find((e) => e.name === 'Production')!
    const aws = env.deploymentNodes.find((n) => n.name === 'AWS')!
    expect(aws.id).toBe(res.data.refs.aws)
    expect(aws.infrastructureNodes.map((n) => n.name)).toEqual(['Load Balancer'])
    const eks = aws.children.find((n) => n.name === 'EKS')!
    expect(eks.instances).toBe('3')
    expect(eks.containerInstances.map((i) => i.containerId)).toEqual(['worker'])
    expect(saved().views.deploymentViews!.map((v) => v.key)).toContain('prod')
  })

  it('sets element and relationship styles', async () => {
    const res = await applyPlan([
      { op: 'setElementStyle', tag: 'Database', shape: 'Cylinder', background: '#1168bd' },
      { op: 'setRelationshipStyle', tag: 'Async', dashed: true, thickness: 2 },
      { op: 'setElementStyle', tag: 'Empty' },
    ])
    expect(res.data.ops.map((o) => o.status)).toEqual(['applied', 'applied', 'skipped'])
    expect(res.changed?.styles).toEqual(['element:Database', 'relationship:Async'])
    const styles = saved().views.configuration.styles
    expect(styles.elements.find((s) => s.tag === 'Database')).toMatchObject({ shape: 'Cylinder', background: '#1168bd' })
    expect(styles.relationships.find((s) => s.tag === 'Async')).toMatchObject({ dashed: true, thickness: 2 })
  })
})

describe('apply: group operations', () => {
  const groupsOf = (ws: ReturnType<typeof saved>) =>
    Object.fromEntries(ws.model.groups.map((g) => {
      const chain = [g.name]
      for (let p = g.parentId; p; p = ws.model.groups.find((x) => x.id === p)?.parentId) chain.unshift(ws.model.groups.find((x) => x.id === p)!.name)
      return [chain.join('/'), [...g.elementIds].sort()]
    }))

  it('adds a nested group of elements created in the same plan; the DSL re-parses with the same members', async () => {
    writeFileSync(file, serializeDSL(createBlankWorkspace()))
    const res = await applyPlan([
      { op: 'addPerson', ref: 'u', name: 'Shopper' },
      { op: 'addSoftwareSystem', ref: 'shop', name: 'Shop' },
      { op: 'addSoftwareSystem', ref: 'pay', name: 'Payments' },
      { op: 'addGroup', ref: 'zone', name: 'Zone', members: ['u'] },
      { op: 'addGroup', ref: 'team', name: 'Team', parent: 'zone', members: ['shop', 'pay'] },
    ])
    expect(res.data.ops.map((o) => o.status)).toEqual(['applied', 'applied', 'applied', 'applied', 'applied'])
    expect(res.data.refs).toMatchObject({ zone: 'Zone', team: 'Zone/Team' })
    expect(res.changed?.groups).toEqual(['Zone', 'Zone/Team'])
    const ws = saved()
    expect(groupsOf(ws)).toEqual({ Zone: ['payments', 'shop', 'shopper'], 'Zone/Team': ['payments', 'shop'] })
    // A second save starts from the written file, so it must not trip the lossy guard.
    const again = await applyPlan([{ op: 'updateGroup', group: 'Team', name: 'Core' }])
    expect(op(again, 0).status).toBe('applied')
    expect(groupsOf(saved())).toEqual({ Zone: ['payments', 'shop', 'shopper'], 'Zone/Core': ['payments', 'shop'] })
  })

  it('updates members and parent, deletes a group, and skips an invalid group op with a rollback', async () => {
    const res = await applyPlan([
      { op: 'addGroup', ref: 'data', name: 'Data', members: ['postgres', 'redis'] },
      { op: 'addGroup', ref: 'svc', name: 'Services', members: ['userService', 'orderService'] },
      { op: 'updateGroup', group: 'svc', addMembers: ['productService'], removeMembers: ['userService'] },
      { op: 'addGroup', name: 'Mixed', members: ['customer', 'redis'] },
      { op: 'addGroup', ref: 'cache', name: 'Cache', parent: 'data', members: ['redis'] },
      { op: 'updateGroup', group: 'cache', parent: '' },
      { op: 'deleteGroup', group: 'Services' },
    ])
    expect(res.data.ops.map((o) => o.status)).toEqual(['applied', 'applied', 'applied', 'skipped', 'applied', 'applied', 'applied'])
    expect(op(res, 3).reason).toMatch(/would mix/)
    expect(res.data.refs).toEqual({ data: 'Data', cache: 'Cache' })
    expect(res.changed?.groups).toEqual(['Data', 'Cache', 'Services'])
    expect(groupsOf(saved())).toEqual({ Data: ['postgres'], Cache: ['redis'] })
  })

  it('validates group op fields', () => {
    expect(planOpProblem({ op: 'addGroup', members: ['a'] })).toBe('addGroup needs name')
    expect(planOpProblem({ op: 'updateGroup', group: 'G', addMembers: 'a' })).toBe('updateGroup.addMembers must be an array of strings')
    expect(planOpProblem({ op: 'deleteGroup', id: 'g' })).toMatch(/^deleteGroup does not take 'id'/)
  })
})

describe('planOpProblem', () => {
  it('names unknown fields, wrong types and missing required fields', () => {
    expect(planOpProblem({ op: 'addPerson', ref: 'p', name: 'P', technology: 'x' })).toBe(
      "addPerson does not take 'technology' (it takes ref, name, description, tags, status, owner).",
    )
    expect(planOpProblem({ op: 'updateElement', id: 'a', status: 'Retired' })).toBe('updateElement.status must be one of Live, Planned, Deprecated, Removed')
    expect(planOpProblem({ op: 'addContainer', ref: 'c', name: 'C', tags: 'Database' })).toBe('addContainer.tags must be an array of strings')
    expect(planOpProblem({ op: 'addContainer', ref: 'c', name: 'C' })).toBe('addContainer needs ref, parent and name')
    expect(planOpProblem({ op: 'deleteRelationship', source: 'a' })).toBe('deleteRelationship needs id, or source and destination')
    expect(planOpProblem({ op: 'addDeploymentNode', environment: 'E', name: 'N', instances: -1 })).toMatch(/^addDeploymentNode.instances must be/)
    expect(planOpProblem({ op: 'addView', viewType: 'dynamic' })).toBeNull()
    expect(planOpProblem('nope')).toBe('not an object with an "op" field')
  })
})

describe('apply: plan file errors', () => {
  it('fails on a missing or malformed plan', async () => {
    const run = async (...argv: string[]) => apply.run(parseArgs(['apply', ...argv, '--file', file]), { cwd: dir })
    await expect(run()).rejects.toMatchObject({ code: 'USAGE' })
    const bad = path.join(dir, 'bad.json')
    writeFileSync(bad, '{"nope":1}')
    await expect(run('--plan', bad)).rejects.toMatchObject({ code: 'VALIDATION' })
  })
})
