---
title: "Model deployment views from infrastructure files"
id: "008"
status: pending
priority: high
type: feature
tags: ["plugin", "skill"]
created_at: "2026-11-27"
effort: medium
touches: ["plugin/skills"]
context:
  - "plugins/c4hero/skills/model-from-codebase/SKILL.md"
  - "src/cli/commands/deployment.ts"
  - "src/cli/commands/apply.ts"
verify:
  - type: assert
    check: "On a fixture with docker-compose and k8s manifests, the proposal lists environments, nodes and instances with source files"
  - type: assert
    check: "After applying, `c4hero check` is ok and `c4hero views` lists a deployment view per environment"
  - type: bash
    run: "node scripts/check-skill-dsl-examples.mjs"
---

# Model deployment views from infrastructure files

## Context

`model-from-codebase` already reads docker-compose, Kubernetes, Helm, Terraform and serverless files but turns them only into containers. Plans now support deployment environments, nodes, instances and deployment views.

## Goal

`model-from-codebase` (and `/c4hero:sync-from-code`) propose a deployment environment per environment found in the infrastructure files (for example compose as Local, Kubernetes overlays as Staging and Production, Terraform workspaces) with nodes, container instances and infrastructure nodes citing their files, and write them with the plan's deployment operations plus a deployment view.

Out of scope: cost or sizing data; reading live cloud state.

## Evidence

- On a fixture with docker-compose and Kubernetes manifests, the proposal lists environments, nodes and instances with their source files.
- The applied plan passes `check`, and the deployment view exports.

## Tasks

- [ ] Add a deployment step to model-from-codebase (discovery table and mapping rules)
- [ ] Add a deployment example to the skill's plan
- [ ] Cover update mode in sync-from-code
- [ ] Try it on a fixture with compose and Kubernetes files

## Notes

- Source: c4hero plugin review, 2026-11-25.
