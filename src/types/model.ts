// Core C4 model types — aligned with Structurizr workspace JSON schema

export type Location = 'Internal' | 'External' | 'Unspecified'
export type InteractionStyle = 'Synchronous' | 'Asynchronous'
export type LayoutDirection = 'TB' | 'BT' | 'LR' | 'RL'
export type ElementStatus = 'Live' | 'Planned' | 'Deprecated' | 'Removed'
export type LineStyle = 'Curved' | 'Straight' | 'Orthogonal'

// Runtime guards for the unions above. The DSL parser validates untrusted
// input against these in two places each (legacy bare keyword + property
// hoist), so they live next to the type to keep the lists from diverging.
export function isElementStatus(v: string): v is ElementStatus {
  return v === 'Live' || v === 'Planned' || v === 'Deprecated' || v === 'Removed'
}
export function isInteractionStyle(v: string): v is InteractionStyle {
  return v === 'Synchronous' || v === 'Asynchronous'
}
export function isLineStyle(v: string): v is LineStyle {
  return v === 'Curved' || v === 'Straight' || v === 'Orthogonal'
}

// ─── Elements ────────────────────────────────────────────────────────

/** A link to a local markdown document, stored project-root-relative. */
export interface DocLink {
  path: string
  title: string
}

export interface BaseElement {
  id: string
  name: string
  description?: string
  tags: string[]
  properties: Record<string, string>
  url?: string
  status?: ElementStatus
  owner?: string
  documents?: DocLink[]
}

export interface Person extends BaseElement {
  type: 'person'
  location?: Location
}

export interface SoftwareSystem extends BaseElement {
  type: 'softwareSystem'
  location?: Location
  containers: Container[]
}

export interface Container extends BaseElement {
  type: 'container'
  technology?: string
  components: Component[]
}

export interface Component extends BaseElement {
  type: 'component'
  technology?: string
}

export interface Group {
  id: string
  name: string
  elementIds: string[]
  /** Explicit hierarchy retained from nested Structurizr group blocks.
   *  Older c4hero workspaces omit this; strict subset membership still lets
   *  the serializer infer their hierarchy. */
  parentId?: string
}

export type ModelElement = Person | SoftwareSystem | Container | Component

// ─── Deployment elements ─────────────────────────────────────────────

export interface DeploymentNode extends BaseElement {
  type: 'deploymentNode'
  technology?: string
  /** Structurizr `instances` — a number or range like "0..N", kept verbatim */
  instances?: string
  children: DeploymentNode[]
  infrastructureNodes: InfrastructureNode[]
  containerInstances: ContainerInstance[]
  softwareSystemInstances: SoftwareSystemInstance[]
}

export interface InfrastructureNode extends BaseElement {
  type: 'infrastructureNode'
  technology?: string
}

/** An instance of a model container running on a deployment node. Instances
 *  have no name of their own — display data comes from the referenced container. */
export interface ContainerInstance {
  id: string
  type: 'containerInstance'
  containerId: string
  tags: string[]
  properties: Record<string, string>
  url?: string
}

/** An instance of a model software system running on a deployment node. */
export interface SoftwareSystemInstance {
  id: string
  type: 'softwareSystemInstance'
  softwareSystemId: string
  tags: string[]
  properties: Record<string, string>
  url?: string
}

export interface DeploymentEnvironment {
  id: string
  name: string
  deploymentNodes: DeploymentNode[]
}

export type DeploymentElement =
  | DeploymentNode
  | InfrastructureNode
  | ContainerInstance
  | SoftwareSystemInstance

// ─── Relationships ───────────────────────────────────────────────────

export interface Relationship {
  id: string
  sourceId: string
  destinationId: string
  description?: string
  technology?: string
  interactionStyle?: InteractionStyle
  lineStyle?: LineStyle
  url?: string
  tags: string[]
  properties: Record<string, string>
  documents?: DocLink[]
}

// ─── Views ───────────────────────────────────────────────────────────

export type ViewType = 'systemLandscape' | 'systemContext' | 'container' | 'component' | 'dynamic' | 'deployment'

export interface ElementInView {
  id: string
  x?: number
  y?: number
  /** True when the user has manually dragged this node. Marks x/y as
   *  hand-authored, which is what the sidecar persists. */
  pinned?: boolean
  /** True when the user has locked this node in place. A locked node keeps its
   *  x/y through a full re-layout (Auto-arrange, layout-direction change) and
   *  can't be dragged until it's unlocked. Distinct from `pinned`: dragging
   *  something records a position, it doesn't defend it. */
  locked?: boolean
}

export interface RelationshipInView {
  id: string
  /** Dynamic views: the step's own endpoints, in travel order. A step may
   *  connect elements at a different granularity than the backing
   *  relationship (hierarchy-implied match, e.g. step `app -> sys` backed by
   *  `app -> sys.api`), so the arrow is drawn between these, not the
   *  relationship's endpoints. */
  sourceId?: string
  destinationId?: string
  /** Dynamic views: this step travels AGAINST the model relationship's
   *  direction (a response/return message — `b -> a` where the model holds
   *  `a -> b`). Structurizr renders these as reversed arrows. */
  response?: boolean
  /** Dynamic views: sequence label for this interaction ("1", "2", …).
   *  Interaction order is the array order; this is the rendered label. */
  order?: string
  /** Dynamic views: per-step description overriding the model relationship's. */
  description?: string
}

/** A hand-adjusted route for one orthogonal edge in one view. `stepPosition`
 *  places the edge's middle segment as a fraction (0–1) of the way from the
 *  source to the target, so the route follows its nodes when they move.
 *  A c4hero concept persisted in the sidecar, not the DSL. */
export interface EdgeRoute {
  stepPosition: number
}

export interface AutoLayout {
  direction: LayoutDirection
  rankSeparation?: number
  nodeSeparation?: number
}

export interface View {
  type: ViewType
  key: string
  /** True when `key` was synthesised by the parser because the DSL omitted one.
   *  The serializer skips emitting auto keys so the source DSL roundtrips
   *  byte-identical for views without explicit keys. */
  autoKey?: boolean
  /** True when this entire view was synthesised by the parser because the DSL
   *  defined no views at all. The serializer skips auto views so the source
   *  DSL roundtrips unchanged; users still see them on the canvas. */
  autoView?: boolean
  /** View-level layout lock: the whole diagram is frozen — Auto-arrange and
   *  layout-direction changes are no-ops, and no node can be dragged. Element
   *  locks stay independent underneath, so unlocking the view restores them.
   *  A c4hero concept persisted in the sidecar, not the DSL. */
  locked?: boolean
  /** Dynamic views: how the canvas draws the steps. Absent = 'diagram'.
   *  A c4hero concept persisted in the sidecar, not the DSL. */
  renderAs?: 'diagram' | 'sequence'
  /** Dynamic views drawn as a sequence: the user's left-to-right lifeline order
   *  (element ids). Participants not listed follow in first-appearance order;
   *  ids no longer in the view are ignored. Sidecar-persisted. */
  sequenceOrder?: string[]
  title?: string
  description?: string
  softwareSystemId?: string
  containerId?: string
  /** Deployment views: the deployment environment name this view renders. */
  environment?: string
  elements: ElementInView[]
  relationships: RelationshipInView[]
  /** Hand-adjusted orthogonal routes, keyed by canvas edge id (the
   *  relationship id, or `relId#stepIndex` for a dynamic-view step). */
  edgeRoutes?: Record<string, EdgeRoute>
  autoLayout?: AutoLayout
}

// ─── Styles ──────────────────────────────────────────────────────────

export interface ElementStyle {
  tag: string
  background?: string
  color?: string
  shape?: string
  fontSize?: number
  border?: string
  opacity?: number
  icon?: string
  stroke?: string
  strokeWidth?: number
}

export interface RelationshipStyle {
  tag: string
  color?: string
  thickness?: number
  dashed?: boolean
  fontSize?: number
  opacity?: number
}

export interface ViewConfiguration {
  styles: {
    elements: ElementStyle[]
    relationships: RelationshipStyle[]
  }
  themes?: string[]
}

// ─── Model ───────────────────────────────────────────────────────────

export interface Model {
  people: Person[]
  softwareSystems: SoftwareSystem[]
  relationships: Relationship[]
  groups: Group[]
  deploymentEnvironments: DeploymentEnvironment[]
}

// ─── Workspace ───────────────────────────────────────────────────────

export type WorkspaceScope = 'softwaresystem' | 'landscape' | 'none'

export interface Workspace {
  name?: string
  description?: string
  scope?: WorkspaceScope
  /** Set by `!impliedRelationships true`. Structurizr semantics: off by
   *  default. When on, views draw a dashed edge between ancestors of two
   *  elements that have no direct relationship of their own but whose
   *  descendants (components/containers) do — e.g. two software systems
   *  whose containers talk to each other. Computed on demand per view by
   *  impliedViewRelationships(), never materialized into model.relationships. */
  impliedRelationships?: boolean
  model: Model
  views: {
    systemLandscapeViews: View[]
    systemContextViews: View[]
    containerViews: View[]
    componentViews: View[]
    dynamicViews: View[]
    deploymentViews: View[]
    configuration: ViewConfiguration
  }
}
