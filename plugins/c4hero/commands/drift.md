---
description: Check the current branch against the c4hero model, report architecture drift with file citations, and propose a plan to apply on approval.
argument-hint: "[base]"
allowed-tools: Bash(node *c4hero.mjs*), Bash(git rev-parse *), Bash(git merge-base *), Bash(git diff *), Bash(git log *), Bash(git show *), Bash(git status *), Bash(git grep *), Read, Glob, Grep, Write
---

Check whether this branch changed the architecture without changing the model. Look only at what the branch changed (`git diff <base>...HEAD`), compare it with the c4hero model, and report the drift with the files that show it and a ready plan. Follow the `c4hero-modeling` skill for CLI usage and the `model-from-codebase` skill for mapping code to C4.

The CLI is `node "${CLAUDE_PLUGIN_ROOT}/bin/c4hero.mjs"`; below it is written `c4hero`. Start every Bash call with `node` and the full bundle path, or with `git`, one command per call: a shell variable, a pipe or a `;` chain does not match this command's allowed tools and is denied.

Base: `$ARGUMENTS`, a branch, tag or commit. If empty, use `origin/main`.

Rules:
- NEVER write to the model before the user has approved the plan. Removals are confirmed separately.
- Every drift item cites the diff as `path:line`: the line on `HEAD` for added code, `path:line (base)` for removed code. A mapping you inferred without a direct line (from naming, a folder name, an env var with no caller) is marked "unverified" with the reason.
- Look only at the branch's changes. Code the branch did not touch is out of scope, even when the model misses it; `/c4hero:sync-from-code` covers the whole repository.
- Run only read-only `git` commands. Never fetch, check out, stash or commit.
- Write only through `c4hero apply --plan` (and `c4hero deploy remove` for confirmed deployment removals), then `check`.

## 1. Resolve the base

1. `git rev-parse --verify <base>`. If the default `origin/main` does not resolve, try `main`, then `master`, and say which base you used. If a base the user named does not resolve, say so and stop; suggest `git fetch` for a remote branch.
2. `git merge-base <base> HEAD`. No merge base means unrelated histories: stop and ask for another base. If the merge base equals `HEAD`, the branch has no commits of its own: report "No drift: the branch has no changes against <base>" and stop.
3. `git log --oneline <base>..HEAD` for the commits in scope.
4. `git status --porcelain`. Uncommitted changes are not part of the check; if any of them would be architecture-relevant by step 3, name them in the report so the user can commit them and run again.

## 2. Read the model

Run `c4hero list --pretty`, `c4hero graph` and `c4hero views`. If `list` fails with `NOT_FOUND`, there is no model to drift from: say so and stop, `/c4hero:bootstrap` creates one. If the `.dsl` has `deploymentEnvironment` blocks, Read them: the CLI has no read command for deployment.

This is the model on `HEAD`. If the branch already changed the `.dsl` (it appears in the diff), changes it models are in sync, not drift.

## 3. List and sort the changed files

Run `git diff --name-status --find-renames <base>...HEAD`. Sort each path into one row of this table; the first row that matches wins.

| Changed file | Architecture-relevant when the diff | Drift it can show |
| --- | --- | --- |
| The workspace `.dsl`, `.c4hero.json` | Never: this is the model itself | None, but note it (step 2) |
| Markdown and text (`*.md`, `*.mdx`, `*.txt`, `*.rst`), `docs/`, ADRs, `LICENSE`, `CHANGELOG*` | Never | None |
| Tests and fixtures (`test/`, `tests/`, `__tests__/`, `*.test.*`, `*.spec.*`, `*_test.go`, `e2e/`, `fixtures/`), stories, snapshots | Never | None |
| Styles, images, fonts, translations, lint, format and editor config (`.eslintrc*`, `.prettierrc*`, `.editorconfig`) | Never | None |
| Lockfiles alone (`package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, `go.sum`, `poetry.lock`, `Cargo.lock`) | Never; read the manifest next to them instead | None |
| A build manifest that is added or deleted (`package.json`, `go.mod`, `pom.xml`, `build.gradle*`, `pyproject.toml`, `Cargo.toml`, `*.csproj`) | It is a new deployable or a removed one; check for an entry point (`main`, `bin`, `start` script, `Dockerfile`) before calling it a container, a library is not one | New or removed container |
| A changed build manifest | It adds or removes a dependency on a database driver or ORM, cache client, broker client, HTTP or gRPC framework, or a third party's SDK, or changes the framework | Relationship to a data store, queue or external system; changed technology |
| `Dockerfile*`, `docker-compose*.yml`, `compose*.yaml` | It adds or removes a service or image, or changes an image's engine or major version | Container or data store; deployment |
| `k8s/`, `helm/`, `charts/`, kustomize overlays, `*.tf`, `*.tfvars`, `serverless.yml`, `template.yaml`, CDK | It adds or removes a workload, managed database, cache, queue or bucket, an environment, or changes replicas or engines | Container or data store; deployment |
| CI deploy jobs (`.github/workflows/*`, `.gitlab-ci.yml`) | It adds or removes a deploy target or environment | Deployment environment |
| API contracts (`openapi*`, `asyncapi*`, `*.proto`, GraphQL schemas) | It adds or removes a service, topic, consumer or producer, or moves an interface between protocols | Relationship; changed protocol |
| `.env.example`, `config/`, `application*.yml`, `appsettings*.json`, `settings.py` | It adds or removes a connection string or endpoint (`DATABASE_URL`, `REDIS_URL`, `*_API_URL`, `*_API_KEY`, broker hosts) | Relationship to a data store, queue or external system |
| Application source code | Its added or removed lines create a client or call across a container boundary (step 4) or start a server, worker or consumer | Container, relationship, changed protocol |
| Anything else | Read it once and decide; say what you decided | Any |

If no file is architecture-relevant, skip to step 6 and report no drift.

## 4. Read the relevant changes

For each relevant file run `git diff <base>...HEAD -- <path>` and read the added (`+`) and removed (`-`) lines. Read the whole file on `HEAD` (Read) or on the base (`git show <base>:<path>`) only when a hunk alone does not say what a call reaches.

Do not cite line numbers counted from hunk headers: counting lines inside a hunk is easy to get wrong by one. Take the number of an added line from Grep with line numbers (`-n`) on the file in the working tree, or from Read. For a removed line, count from the `a` in the hunk header `@@ -a,b +c,d @@`, and mark it `(base)`.

Look for the signals `/c4hero:trace` follows across containers:

| In added or removed lines | Signals |
| --- | --- |
| A new entry point: `listen(`, `createServer`, `app = express()`, `FastAPI()`, `@SpringBootApplication`, `func main` with a server, a queue consumer loop, a cron schedule | A deployable: new container (or removed, when the lines are deleted with their package) |
| ORM or driver setup and calls (`new PrismaClient`, `pg.Pool`, `createConnection`, `mongoose.connect`, `SQLAlchemy`, `JdbcTemplate`, `gorm.Open`) | Relationship to a database; a new database when the connection points to one the model lacks |
| Cache clients (`createClient` from `redis`, `ioredis`, `memcached`) | Relationship to a cache |
| Publish, send and subscribe (`channel.publish`, `producer.send`, `consumer.subscribe`, `sns.publish`, `sqs.sendMessage`, Kafka, NATS, Pub/Sub clients) | Relationship to a broker, with the topic or queue name; asynchronous |
| HTTP and gRPC clients to a base URL from config (`fetch`, `axios.create`, `RestTemplate`, `WebClient`, `requests`, `http.Client`, generated clients, gRPC stubs) | Relationship to the container or external system that serves the URL; resolve it as `/c4hero:trace` does |
| A third party's SDK (`stripe`, `@sendgrid/mail`, `twilio`, `@aws-sdk/*` for a service the system does not own, `auth0`) | Relationship to an external software system |
| A client swapped for another (REST to gRPC, `amqplib` to `kafkajs`, `pg` to `mysql2`), or an image engine changed | Changed technology on a relationship or container |
| A client or service deleted with no replacement | Stale relationship or element |

Ignore calls inside one container, renamed variables, refactors that keep the same calls, logging and metrics.

For a branch with many relevant files (more than about 30), suggest delegating steps 3 to 5 to the `architecture-modeler` agent, so the diffs stay out of this conversation.

## 5. Compare with the model

Map each change to C4 as `model-from-codebase` Step 2 describes (and Step 3 for infrastructure files), and match it to existing elements by name, technology and code location, as its Step 6 does, never by position. Each change is one of:

| Kind | When | Plan operation |
| --- | --- | --- |
| Missing element | A new deployable, data store, queue or external system with no element | `addContainer` (with `parent`) or `addSoftwareSystem` (`external: true`) |
| Missing relationship | A new call between two elements with no relationship in `graph` | `addRelationship`, with the system-level relationship too when one end is a person or an external system (`model-from-codebase` Step 2) |
| Changed technology | The model's technology on an element or relationship no longer matches the code | `updateElement` or `updateRelationship` (`source`, `destination`, `technology`) |
| Stale relationship | The branch removed the only code that made a call the model shows | `deleteRelationship` (`source`, `destination`, plus `match` for parallel edges) |
| Stale element | The branch removed a deployable, data store or external client entirely | `deleteElement`, or `updateElement` with `status: "Deprecated"` when the code is being phased out |
| Deployment | Infrastructure files changed nodes, instances or environments | Additions in the plan as `model-from-codebase` Step 3 shows; removals with `c4hero deploy remove` |
| In sync | The change is already in the model | None; list it so the user sees it was checked |

A new external system or person does not join an existing container view on its own: add `updateView` with `include` for each container view whose containers it relates to (`c4hero views` lists them). A new container joins its system's container view.

## 6. Report

Start with the scope: the base and the merge base (short hash), the number of commits, files changed and relevant files.

If nothing drifted, say "No drift", and give the relevant files that were checked and found in sync, or "none of the changed files is architecture-relevant" with the counts per kind from step 3 (for example "4 Markdown files, 1 test"). Stop there.

Otherwise give the drift as a table: `#`, kind, what the model lacks or has wrong, the proposed change, and the citations (`path:line`, `path:line (base)`), with "unverified" where it applies. Then list removals separately, as questions. Then the in-sync changes and any skipped or uncommitted files.

## 7. Prepare the plan and dry-run it

Write the plan to a JSON file outside the repository (a temporary directory or the scratchpad): elements first, then relationships, updates, deletions, and view updates. For example, against the `microservices` template, a branch that adds a notification service with its own SendGrid client, moves the gateway's order calls from gRPC to HTTP, and drops the product service's inventory consumer:

```json plan microservices
{ "operations": [
  { "op": "addSoftwareSystem", "ref": "sendgrid", "name": "SendGrid", "description": "Sends transactional email", "external": true },
  { "op": "addContainer", "ref": "notificationService", "parent": "platform", "name": "Notification Service",
    "description": "Emails customers about their orders", "technology": "Node.js" },
  { "op": "addRelationship", "source": "notificationService", "destination": "rabbitMQ",
    "description": "Consumes order events from", "technology": "AMQP", "interactionStyle": "Asynchronous" },
  { "op": "addRelationship", "source": "notificationService", "destination": "postgres",
    "description": "Records sent notifications in", "technology": "SQL" },
  { "op": "addRelationship", "source": "notificationService", "destination": "sendgrid",
    "description": "Sends email through", "technology": "HTTPS" },
  { "op": "addRelationship", "source": "platform", "destination": "sendgrid", "description": "Sends email through", "technology": "HTTPS" },
  { "op": "updateRelationship", "source": "apiGateway", "destination": "orderService", "technology": "JSON/HTTPS" },
  { "op": "deleteRelationship", "source": "productService", "destination": "rabbitMQ" },
  { "op": "updateView", "view": "Containers", "include": ["sendgrid"] }
] }
```

Run `c4hero apply --plan <file> --dry-run` and read `data.ops`. A `rejected` or `skipped` entry is a mistake in the plan: fix the plan and dry-run again until every operation applies. Show the plan's path, the operations as a short list, and the dry-run's `changed`.

Ask the user to apply all of it, apply it without the removals, change items, or leave the model as it is. Then STOP. Proceed only on an explicit yes.

## 8. Apply and check

1. For each confirmed deployment removal: `c4hero deploy remove <id> --env <environment>`, one call each. A deployment node whose technology or `instances` changed is removed here and re-added with the same `id` and its instances in a second plan, applied after step 2; keep it out of the main plan, whose dry-run would skip it while the node still exists.
2. Drop the removals the user did not confirm from the plan, then `c4hero apply --plan <file>`. Read `data.ops` and report any `skipped` or `rejected` entry with its reason.
3. `c4hero check`, and report the changed ids, the views that changed, and the result.
