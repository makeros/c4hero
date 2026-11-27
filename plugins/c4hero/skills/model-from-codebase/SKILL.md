---
name: model-from-codebase
description: Builds or updates a C4 architecture model, including deployment environments and deployment views, from an existing codebase and its infrastructure files. Use when someone asks to model, diagram or document the architecture or deployment of a repository, to "reverse-engineer" services, data stores and docker-compose, Kubernetes, Helm, Terraform or serverless setups into a Structurizr/c4hero workspace, or to sync an existing model with what the code now contains.
---

# Model from codebase

Discover what the system is made of, show the user a proposal, and only then write it
through `c4hero apply --plan`. The c4hero CLI is run as described in the `c4hero-modeling`
skill (the plugin ships it as `node "${CLAUDE_PLUGIN_ROOT}/bin/c4hero.mjs"`); `<c4hero>` below
stands for that command.

## Rules

- NEVER write to the model before the user has confirmed the proposed element list.
- NEVER delete or rename existing elements without asking. Update mode proposes additions
  and changes; deletions are listed separately as questions.
- Write only through `<c4hero> apply --plan <file.json>`, then `check`. No hand-written DSL.
- Do not invent. Every element and relationship in the proposal cites the file it came from;
  mark guesses as "unverified".

## Step 1: Discover

Read, in this order, whatever exists (Glob/Grep, do not read whole trees):

| Source | Yields |
| --- | --- |
| `README*`, `docs/`, ADRs (`docs/adr*`, `docs/decisions`) | Product name, purpose, actors, existing markdown to link |
| `package.json` (and `workspaces`), `go.mod`, `pom.xml`, `build.gradle*`, `pyproject.toml`, `Cargo.toml`, `*.csproj` | Deployable units, frameworks (technology), client libraries for data stores and queues |
| `docker-compose*.yml`, `compose*.yaml`, `Dockerfile*` | Runnable services, databases, brokers, caches, ports, `depends_on` links; the Local environment (Step 3) |
| `k8s/`, `helm/`, `charts/`, `kustomization.yaml`, overlays, `values*.yaml` | Deployments, StatefulSets, ingress, service-to-service env vars; one environment per overlay or values file (Step 3) |
| `*.tf`, `*.tfvars`, `serverless.yml`, `template.yaml`, `samconfig.toml`, `cdk` | Managed databases, queues, buckets, functions; environments per workspace, tfvars file or stage (Step 3) |
| `.github/workflows/*`, `.gitlab-ci.yml` deploy jobs | Which files deploy to which environment, and the environment names |
| `openapi*.{yml,json}`, `asyncapi*`, `*.proto`, GraphQL schemas | Service interfaces, topics, consumers and producers |
| `.env.example`, config files | External endpoints and third-party APIs (Stripe, SendGrid, Auth0, ...) |

Existing model: if a workspace exists (`<c4hero> list`, `<c4hero> graph`, `<c4hero> views`), this is
update mode (Step 6). If none exists (`list` fails with `NOT_FOUND`), this is create mode:
confirm the product name and the `.dsl` location with the user, then, after the proposal is
confirmed, run `<c4hero> init --template blank --name "<Product>" --file <location>`. The
plugin's `/c4hero:bootstrap` command runs create mode end to end.

## Step 2: Map to C4

- One software system per product being modelled (not per repository).
- Containers: each deployable or runnable unit (API, web app, worker, function group) and
  each data store or queue the system owns (database, cache, broker, bucket).
- External software systems (`external: true`): third-party or other teams' systems the code
  calls (payment, email, identity, partner APIs). They get no containers.
- People: human actors named in docs, auth roles or UI entry points.
- Technology on every container and relationship (`Node.js, Express`, `PostgreSQL`, `HTTPS`,
  `AMQP`). Description is a short role, not a restatement of the name.
- Relationship labels are verb phrases: "Reads orders from", "Publishes events to".
- c4hero draws only explicit relationships (implied ones are off), so a system context view
  shows no arrows from container-level relationships alone. For each person or external
  system related to a container, also add the system-level relationship (`customer -> shop`,
  `shop -> stripe`) with the same label.
- Do not model libraries or internal packages as containers. Add components only if the
  user asks for that level.

## Step 3: Map deployment

Do this when Step 1 found infrastructure files; skip it otherwise. Deployment elements run
the containers from Step 2, so map those first. Read only files: no `kubectl`, cloud CLI or
live state. Leave out cost and sizing (instance types, CPU and memory limits, disk sizes).

**Environments.** One deployment environment per environment the files describe, named
the way the files and CI name it (`prod` becomes `Production`):

| Source | Environment |
| --- | --- |
| `docker-compose.yml`, `compose.yaml` (with its `.override`) | `Local` |
| `docker-compose.<name>.yml`, `compose.<name>.yaml` | One per `<name>` |
| Kustomize `overlays/<name>/` (or `k8s/<name>/` with its own `kustomization.yaml`) | One per overlay; `base/` alone is not an environment |
| Helm `values-<name>.yaml`, `values/<name>.yaml` | One per values file; chart defaults alone are not an environment |
| Terraform `envs/<name>/`, `environments/<name>/`, `<name>.tfvars`, `terraform.workspace` conditions | One per folder, tfvars file or workspace |
| `serverless.yml` stages, `samconfig.toml` `[<name>]`, CDK stages | One per stage |

Plain manifests with no split are one environment: take its name from CI or docs, else
propose `Production` marked "unverified" and ask. A CI deploy job confirms names; it is
never an environment on its own.

**Nodes, instances, infrastructure.** Within each environment:

| Found | Deployment element |
| --- | --- |
| Compose project | Top-level node `Docker Compose`, technology `Docker Compose` |
| Compose service, Kubernetes Deployment, StatefulSet or CronJob that runs a Step 2 container | Child node named after the service or workload, technology the kind or image (`Kubernetes Deployment`, `postgres:16`), holding an instance of that container |
| `replicas` (after the overlay's patches), HPA `minReplicas`/`maxReplicas` | The node's `instances`: `3`, or `"2..10"` with an HPA |
| Kubernetes cluster | Top-level node, technology `Kubernetes` plus the provider when Terraform or CI names it (`Amazon EKS`) |
| Namespace | A node level only when one environment spans several namespaces |
| Terraform managed database, cache, queue or bucket (`aws_db_instance`, `aws_elasticache_*`, `aws_sqs_queue`, `google_sql_database_instance`, `azurerm_*`) | Top-level node named after the service (`Amazon RDS`), technology the engine and version, holding an instance of the matching data-store container |
| Serverless functions | Node per function group, technology the runtime platform (`AWS Lambda`), holding an instance of the container |
| Ingress, LoadBalancer Service, API gateway, CDN, WAF, DNS zone, compose reverse proxy (`traefik`, `nginx` with no app code) | Infrastructure node in the node it belongs to |
| Cloud account or region (`provider` region, VPC) | Outer node (`AWS eu-west-1`) only when it groups more than one node or holds an infrastructure node that has no other parent (a CDN, a DNS zone) |

- An instance always runs a container from Step 2 (or a software system, when only the
  system is modelled). A workload that matches no container is proposed as a new Step 2
  container first, or listed as skipped; never deploy something the model does not have.
- Match workloads to containers by build context, image name, service name or
  `app.kubernetes.io/name` label, and cite what matched.
- For Kustomize and Helm, start from `base/` or the chart and apply the environment's
  patches and values. Cite the base file for what comes from it and the overlay or values
  file for what it changes.
- Skip ConfigMaps, Secrets, volume claims, service accounts, the HPA itself (it sets
  `instances`), sidecars that are not containers in the model, and developer tools in
  compose (`adminer`, `mailhog`); list them under "skipped".
- Give every deployment and infrastructure node an explicit `id`: the environment plus the
  name in camelCase (`prodOrderService`, `localPostgres`). An id derived from a node named
  like its container clashes with the container id and comes out as `orderService2`.
- One deployment view per environment, scoped to the software system, with `key`
  `<systemId>-deployment-<environment in kebab case>` and title `<System> - <Environment>`.
  Without a key, the second view on a system becomes `<systemId>-deployment-2`.

## Step 4: Propose and confirm

Present, before any write:

1. Elements: id (camelCase), type, name, technology, description, source file.
2. Relationships: source -> destination, label, technology, source file.
3. Views to create (system context, and a container view; adding the first containers auto-creates
   a container view keyed `<systemId>-container`, so do not add another. It holds only the
   containers; Step 5 adds the people and external systems around them).
4. Deployment (Step 3), per environment: its name and the files that define it; its nodes
   as an indented tree with id, name, technology, `instances` and source file; under each
   node the container instances and infrastructure nodes, each with its source file; the
   deployment view key. For example:

   ```text
   Production  <- k8s/overlays/production/, infra/envs/prod/main.tf
     node  prodCluster       Kubernetes Cluster [Amazon EKS]             infra/envs/prod/main.tf:12
       infra prodIngress     Ingress [NGINX Ingress Controller]          k8s/base/ingress.yaml
       node  prodOrderService order-service [Kubernetes Deployment] instances 2..6
                                                                         k8s/overlays/production/hpa.yaml
         instance of orderService (image orders-api)                     k8s/base/order-service.yaml
     node  prodRds           Amazon RDS [PostgreSQL 16]                  infra/envs/prod/main.tf:40
       instance of ordersDb (engine postgres)                            infra/envs/prod/main.tf:41
     view  shop-deployment-production
   ```
5. Existing markdown to link, with the element each file belongs to.
6. Uncertainties and anything skipped.

Then ask for confirmation or changes and STOP. Proceed only on an explicit yes.

## Step 5: Write

Write the plan to a temporary JSON file outside the repo (or in the scratchpad), preview, apply:

1. `<c4hero> apply --plan plan.json --dry-run` and show a summary of the diff.
2. `<c4hero> apply --plan plan.json`. Read `data.refs`: it maps each plan `ref` to the real
   element id (derived from the name, e.g. `Orders API` -> `ordersApi`). Use those ids from here on.
3. If the plan added the system's first containers, run
   `<c4hero> view update <systemId>-container --include '*'`: the auto-created container view
   holds only the containers, and `*` adds the people and external systems related to them.
4. `<c4hero> link-doc <id> --path <repo-relative.md> --title "<title>"` for each confirmed doc.
5. `<c4hero> check`. Fix errors; report warnings (missing descriptions, orphans) to the user.
6. With deployment: `<c4hero> views` lists one `deployment` view per environment. Offer to
   export them in one call (`<c4hero> export --views <a,b> --format png`, or `/c4hero:export`).

Plan format (an `EditPlan`; max 300 operations; validated on read, bad ops are listed in
`data.rejected`):

```json plan blank
{
  "operations": [
    { "op": "addPerson", "ref": "customer", "name": "Customer", "description": "Buys goods" },
    { "op": "addSoftwareSystem", "ref": "shop", "name": "Shop", "description": "Online shop" },
    { "op": "addSoftwareSystem", "ref": "stripe", "name": "Stripe", "description": "Card payments", "external": true },
    { "op": "addContainer", "ref": "web", "parent": "shop", "name": "Web App", "description": "Storefront SPA", "technology": "React" },
    { "op": "addContainer", "ref": "api", "parent": "shop", "name": "Orders API", "description": "Checkout logic", "technology": "Node.js, Express" },
    { "op": "addContainer", "ref": "db", "parent": "shop", "name": "Orders Database", "description": "Stores orders", "technology": "PostgreSQL", "tags": ["Database"] },
    { "op": "addRelationship", "source": "customer", "destination": "shop", "description": "Browses and orders", "technology": "HTTPS" },
    { "op": "addRelationship", "source": "customer", "destination": "web", "description": "Browses and orders", "technology": "HTTPS" },
    { "op": "addRelationship", "source": "web", "destination": "api", "description": "Calls", "technology": "JSON/HTTPS" },
    { "op": "addRelationship", "source": "api", "destination": "db", "description": "Reads and writes orders", "technology": "SQL" },
    { "op": "addRelationship", "source": "api", "destination": "stripe", "description": "Charges cards", "technology": "HTTPS" },
    { "op": "addRelationship", "source": "shop", "destination": "stripe", "description": "Charges cards", "technology": "HTTPS" },
    { "op": "addView", "viewType": "systemContext", "scope": "shop", "title": "Shop context" }
  ]
}
```

Ops used here: `addPerson`, `addSoftwareSystem` (`external`), `addContainer`/`addComponent`
(`parent`, `technology`), all with optional `tags`, `status` and `owner`; `addRelationship`
(`source`, `destination`, optional `interactionStyle`, e.g. `Asynchronous` for queues and
events); `updateElement`, `deleteElement`; `updateRelationship` and `deleteRelationship` (by
`source` and `destination`, plus `match` for parallel edges); `addView` (`viewType`, `scope`,
`title`). The plan format also covers groups, dynamic steps and styles; see the `c4hero-modeling`
CLI reference. Order is free within dependencies: a `ref` may be used by operations that
follow its definition. Existing elements are addressed by real id. Read `data.ops` after
applying: a rejected or skipped entry says why.

Deployment goes in the same plan, after the containers it runs. This example deploys the
`microservices` template's containers (`apiGateway`, `orderService`, `postgres`,
`rabbitMQ` in system `platform`) to a compose Local and a Kubernetes plus Terraform
Production environment:

```json plan microservices
{
  "operations": [
    { "op": "addDeploymentEnvironment", "name": "Local" },
    { "op": "addDeploymentNode", "id": "localCompose", "environment": "Local", "name": "Docker Compose", "technology": "Docker Compose" },
    { "op": "addDeploymentNode", "id": "localApiGateway", "environment": "Local", "parent": "localCompose", "name": "api-gateway", "technology": "Docker container" },
    { "op": "addInstance", "node": "localApiGateway", "of": "apiGateway" },
    { "op": "addDeploymentNode", "id": "localOrderService", "environment": "Local", "parent": "localCompose", "name": "order-service", "technology": "Docker container" },
    { "op": "addInstance", "node": "localOrderService", "of": "orderService" },
    { "op": "addDeploymentNode", "id": "localPostgres", "environment": "Local", "parent": "localCompose", "name": "postgres", "technology": "postgres:15" },
    { "op": "addInstance", "node": "localPostgres", "of": "postgres" },
    { "op": "addDeploymentNode", "id": "localRabbitMq", "environment": "Local", "parent": "localCompose", "name": "rabbitmq", "technology": "rabbitmq:3-management" },
    { "op": "addInstance", "node": "localRabbitMq", "of": "rabbitMQ" },
    { "op": "addDeploymentEnvironment", "name": "Production" },
    { "op": "addDeploymentNode", "id": "prodCluster", "environment": "Production", "name": "Kubernetes Cluster", "technology": "Amazon EKS" },
    { "op": "addInfrastructureNode", "id": "prodIngress", "node": "prodCluster", "name": "Ingress", "technology": "NGINX Ingress Controller" },
    { "op": "addDeploymentNode", "id": "prodApiGateway", "environment": "Production", "parent": "prodCluster", "name": "api-gateway", "technology": "Kubernetes Deployment", "instances": 3 },
    { "op": "addInstance", "node": "prodApiGateway", "of": "apiGateway" },
    { "op": "addDeploymentNode", "id": "prodOrderService", "environment": "Production", "parent": "prodCluster", "name": "order-service", "technology": "Kubernetes Deployment", "instances": "2..6" },
    { "op": "addInstance", "node": "prodOrderService", "of": "orderService" },
    { "op": "addDeploymentNode", "id": "prodRabbitMq", "environment": "Production", "parent": "prodCluster", "name": "rabbitmq", "technology": "Kubernetes StatefulSet" },
    { "op": "addInstance", "node": "prodRabbitMq", "of": "rabbitMQ" },
    { "op": "addDeploymentNode", "id": "prodRds", "environment": "Production", "name": "Amazon RDS", "technology": "PostgreSQL 15" },
    { "op": "addInstance", "node": "prodRds", "of": "postgres" },
    { "op": "addView", "key": "platform-deployment-local", "viewType": "deployment", "scope": "platform", "environment": "Local", "title": "E-Commerce Platform - Local" },
    { "op": "addView", "key": "platform-deployment-production", "viewType": "deployment", "scope": "platform", "environment": "Production", "title": "E-Commerce Platform - Production" }
  ]
}
```

Deployment ops: `addDeploymentEnvironment` (`name`; adding one that exists changes
nothing); `addDeploymentNode` (`environment`, `name`, `id`, optional `parent` node,
`technology`, `instances`); `addInfrastructureNode` (`node`, `name`, `id`, `technology`);
`addInstance` (`node`, `of`: a container or software system); `addView` with
`viewType: "deployment"`, `environment`, `scope` and `key`. Later operations refer to a
node by its `id`. Instances get ids such as `orderServiceInstance`; relationships between
instances follow from the container relationships, so add none. Plans cannot change or
remove deployment elements; see Step 6.

## Step 6: Update mode

1. Read the current model: `list`, `graph`, `views`, `show <id>` for anything near a change.
2. Match discovered units to existing elements by name and technology, not by position.
3. Propose: new elements and relationships (`add*`), changed technology or description
   (`updateElement`, `updateRelationship`), and, as questions, elements and relationships
   that no longer appear in the code (candidates for `status: "Deprecated"`, `deleteElement`
   or `deleteRelationship`).
4. After confirmation, apply as in Step 5 using existing ids as `parent`/`source`/`destination`.
   Run `check` at the end.

Deployment in update mode (Step 3 again, against what the model has):

1. Read the existing deployment: the CLI has no read command for it, so Grep the `.dsl`
   for `deploymentEnvironment` and Read those blocks (read only, never edit them by hand).
   `views` gives the deployment view keys.
2. Match environments by name, nodes by name and technology under the same parent,
   instances by the container they run.
3. Propose, citing files as in Step 4: new environments (with their view), new nodes,
   instances and infrastructure nodes under existing node ids (`parent` or `node` is the
   real id; elements added to an environment join its existing deployment views). Ask, as
   questions: nodes, instances or infrastructure that no longer appear in the files, and
   nodes whose technology or `instances` changed.
4. Apply additions with a plan. A confirmed removal is
   `<c4hero> deploy remove <id> --env <environment>` (it removes everything under the node).
   A confirmed change is a removal followed by re-adding the node with the same `id` and
   its instances in the plan. Removing a whole environment is not supported: say so and
   leave it.

If the CLI refuses with `LOSSY_FILE`, stop and use the `structurizr-dsl` skill; do not pass
`--force` without the user's answer.
