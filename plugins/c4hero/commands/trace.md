---
description: Trace a scenario through the code across containers, data stores, queues and external APIs, propose cited steps, and on approval write a dynamic view drawn as a sequence diagram.
argument-hint: "<scenario> [export]"
allowed-tools: Bash(node *c4hero.mjs*), Read, Glob, Grep, Write
---

Trace one scenario through the code and record it as a dynamic view drawn as a sequence diagram. Follow the `c4hero-modeling` skill for CLI usage.

The CLI is `node "${CLAUDE_PLUGIN_ROOT}/bin/c4hero.mjs"`; below it is written `c4hero`. Start every Bash call with `node` and the full bundle path, one CLI command per call: a shell variable or a `;` chain does not match this command's allowed tools and is denied.

Scenario: `$ARGUMENTS`, for example `checkout` or `password reset`. If it is empty, ask which scenario to trace. A trailing `export` (or `png`, `svg`) means export the view at the end.

Rules:
- NEVER write to the model before the user has approved the proposed steps.
- Every step cites the code it comes from as `path:line`. A hop you inferred without a call site (from config, compose files or naming) is marked "unverified" with the reason.
- Trace at container level: a step crosses a deployable, data store, queue or external system. Calls inside one container are not steps. Component-level traces and parallel step groups are out of scope.
- Write only through `c4hero apply --plan`, then `check`.

## 1. Read the model

Run `c4hero list --pretty`, `c4hero graph` and `c4hero views --pretty`. If there is no workspace, stop and suggest `/c4hero:sync-from-code` (or the `model-from-codebase` skill) first. Note each container's technology: it tells you which code belongs to which element. If a dynamic view for this scenario already exists, ask whether to replace it (destructive: `c4hero view remove <key>`, confirmed separately) or write a new key.

## 2. Find the entry point

Grep for the scenario's words and their synonyms (`checkout`, `placeOrder`, `/orders`) where requests enter the system:

| Kind | Look for |
| --- | --- |
| HTTP routes | `router.post(`, `app.get(`, `@PostMapping`, `@app.post`, `HandleFunc`, `[HttpPost]`, Rails `routes.rb`, Next.js `app/api/**/route.ts` |
| RPC and GraphQL | `.proto` service methods and their server implementations, resolvers and mutations |
| UI actions | form submits, button handlers and the `fetch`, `axios` or generated-client call they make |
| Async starts | queue and topic consumers, cron and scheduled jobs, webhook handlers |
| CLI | command definitions |

The entry point is the outermost one: if a UI action calls the route, start at the UI and its actor (the person in the model who uses that UI). If several candidates remain, list them with `path:line` and ask which one; do not pick between them yourself.

## 3. Follow the calls across deployables

Read the handler and the functions it calls in order, through service and repository layers, and record a step only when the call leaves the container:

| Call in the code | Step to |
| --- | --- |
| HTTP client (`fetch`, `axios`, `RestTemplate`, `WebClient`, `requests`, `http.Client`) or a generated client | The container that serves that URL. Resolve the base URL from env and config (`.env.example`, `docker-compose*.yml`, k8s manifests), then find the route that handles it there and keep tracing inside that container. |
| gRPC stub | The container that implements the service; keep tracing in its implementation. |
| ORM or driver call (`prisma.`, `repository.save`, `db.query`, `JdbcTemplate`, `SQLAlchemy`) | The database container. One step per distinct purpose ("Inserts the order"), not one per query. |
| Cache client (`redis.get`, `cache.set`) | The cache container. |
| Publish or send (`channel.publish`, `producer.send`, `sns.publish`, `sqs.sendMessage`) | The broker. Note the topic, exchange or queue name. |
| Consumer of that topic (Grep for the name) | Continue the trace there as later steps: the consumer's own calls follow the publish. |
| SDK of a third party (`stripe.`, `@sendgrid`, `twilio`, `aws-sdk` for a service the system does not own) | The external software system. The trace stops there. |

Order steps as the code runs. For calls the code makes concurrently (`Promise.all`, goroutines), keep the order they appear in the source and say they run in parallel. Stop when the scenario's work is done, when the trace leaves the codebase, or when the code goes beyond what the user asked for (mention what you left out).

Map each step's ends to model elements by name, technology and the code's location. A step whose relationship already exists in the model (from `graph`) reuses it; follow the model's direction, so if the model has `worker -> broker "Consumes ..."`, the step is `worker -> broker`, not the reverse. A hop with no relationship gets a new one in the plan (verb phrase plus technology), and a hop to code with no element in the model is a proposed new element. Draw a reply as a response step (`"response": true`) only when the user wants replies drawn. A reply from B back to A reuses the request's relationship `A -> B` and adds none; the CLI refuses it when `A -> B` does not exist, or when `B -> A` exists too (then the step is an ordinary forward call).

For a large codebase, read targeted excerpts (Grep, then Read with offsets), not whole trees.

## 4. Propose and stop

Present, before any write:

1. The view: key (kebab-case scenario, e.g. `checkout`), title, description, and scope (the software system that owns the entry point).
2. The steps as a table: `#`, from, to, step description (what this call does in the scenario, e.g. "Creates a payment intent"), technology, citation `path:line`, and the relationship it uses (existing `src->dst`, or new).
3. Model additions: new relationships (`src->dst`, label, technology) and new elements (type, name, technology, parent), each with its citation.
4. Lifeline order: the participants in order of first appearance in the steps.
5. Unverified hops, skipped calls and anything you left out.

Ask the user to approve, change or drop steps, and whether to export. Then STOP. Proceed only on an explicit yes.

## 5. Write

Write the plan to a JSON file outside the repository (a temporary directory or the scratchpad). Model additions first, then the view, its steps in order, and an `updateView` that draws it as a sequence with the lifelines in call order:

```json plan microservices
{ "operations": [
  { "op": "addSoftwareSystem", "ref": "stripe", "name": "Stripe", "description": "Card payments", "external": true },
  { "op": "addRelationship", "source": "orderService", "destination": "stripe",
    "description": "Charges cards using", "technology": "HTTPS" },
  { "op": "addView", "ref": "checkout", "key": "checkout", "viewType": "dynamic", "scope": "platform",
    "title": "Checkout", "description": "A customer places an order and pays" },
  { "op": "addStep", "view": "checkout", "from": "customer", "to": "apiGateway", "description": "POST /orders" },
  { "op": "addStep", "view": "checkout", "from": "apiGateway", "to": "orderService", "description": "CreateOrder" },
  { "op": "addStep", "view": "checkout", "from": "orderService", "to": "postgres", "description": "Inserts the order" },
  { "op": "addStep", "view": "checkout", "from": "orderService", "to": "stripe", "description": "Creates a payment intent" },
  { "op": "addStep", "view": "checkout", "from": "orderService", "to": "rabbitMQ", "description": "Publishes OrderPlaced" },
  { "op": "addStep", "view": "checkout", "from": "orderService", "to": "apiGateway",
    "description": "Returns the order id", "response": true },
  { "op": "updateView", "view": "checkout", "renderAs": "sequence",
    "sequenceOrder": ["customer", "apiGateway", "orderService", "postgres", "stripe", "rabbitMQ"] }
] }
```

A step without an existing relationship would create one labelled with the step text and no technology; adding the relationship first, as above, keeps the model's labels clean.

1. `c4hero apply --plan <file> --dry-run` and summarise the diff.
2. `c4hero apply --plan <file>`. Read `data.ops`: report any `skipped` or `rejected` entry with its reason and fix it with a follow-up plan or `step` command. `data.refs` gives the final view key.
3. `c4hero views` and confirm the view has `renderAs: "sequence"`, the `sequenceOrder` you proposed, and the expected number of elements.
4. `c4hero check` and report errors and warnings.

## 6. Export (if asked)

Run `c4hero export --view <key> --format png` (or `svg`), as `/c4hero:export` describes, and report the output path. Exit code 4 means no Chromium-based browser or no export viewer; relay the message.

Finish with the view key, the steps written, the model additions, and the `check` result.
