---
title: "Decide whether to wrap the c4hero CLI in an MCP server"
id: "018"
status: pending
priority: low
type: improvement
tags: ["plugin", "mcp"]
created_at: "2026-11-27"
effort: large
touches: ["plugin/packaging"]
context:
  - "plugins/c4hero/skills/c4hero-modeling/SKILL.md"
  - "src/cli/main.ts"
  - "plugins/c4hero/.claude-plugin/plugin.json"
verify:
  - type: assert
    check: "A decision record exists with the chosen and the rejected option and the reasons"
  - type: assert
    check: "The spike runs `check` through an MCP tool in Claude Code"
---

# Decide whether to wrap the c4hero CLI in an MCP server

## Context

The skills run the CLI as `node "${CLAUDE_PLUGIN_ROOT}/bin/c4hero.mjs"`, with a paragraph working around path resolution, and agents parse JSON from Bash output. An MCP server could expose typed tools (list, show, apply, check, export) with per-tool permissions, at the cost of a second interface to maintain.

## Goal

A decision record says whether the plugin ships an MCP server, based on a spike: a minimal server exposing `check` and `apply`, registered through the plugin's `.mcp.json`, compared with the CLI path on setup friction, permissions and maintenance.

Out of scope: full tool coverage, unless the decision is yes (then a follow-up task).

## Evidence

- A decision record names the chosen option and the rejected one, with reasons.
- The spike shows `check` running through MCP in Claude Code.

## Tasks

- [ ] Build the spike server for `check` and `apply`
- [ ] Register it in the plugin and try it in Claude Code
- [ ] Compare with the CLI path
- [ ] Write the decision record

## Notes

- Source: c4hero plugin review, 2026-11-25.
