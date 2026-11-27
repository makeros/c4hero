---
title: "Resolve the npm audit advisories failing the security job"
id: "016"
status: pending
priority: high
type: chore
tags: ["ci", "security", "deps"]
created_at: "2026-11-27"
effort: medium
touches: ["deps"]
context:
  - "scripts/audit-allowlist.mjs"
  - "package.json"
  - "package-lock.json"
verify:
  - type: bash
    run: "npm run audit"
  - type: bash
    run: "npm run check"
  - type: assert
    check: "Every new allowlist entry states why the advisory does not apply and a review date"
---

# Resolve the npm audit advisories failing the security job

## Context

CI run 45977980742 on main fails the security job: `npm run audit` (`scripts/audit-allowlist.mjs`, fails at moderate and above) reports 20 advisories that are not allowlisted: undici (8, 4 high), vite and launch-editor (5, 1 high), @vitest/mocker (2), fast-uri (2), glob, minimatch and zod (high).

## Goal

The security job passes: dependencies are upgraded where a fix exists, and every remaining advisory has an allowlist entry with the reason it does not apply and a review date, as the script requires.

Out of scope: major framework upgrades beyond what the fixes need (separate tasks).

## Evidence

- `npm run audit` exits 0 and `npm run check` passes.
- Every new allowlist entry has a reason and a review date.

## Tasks

- [ ] Run `npm audit` and group advisories by package
- [ ] Upgrade packages with fixes and re-run the test suites
- [ ] Allowlist the rest with reasons and review dates
- [ ] Confirm the security job in CI

## Notes

- Source: c4hero plugin review, 2026-11-25.
