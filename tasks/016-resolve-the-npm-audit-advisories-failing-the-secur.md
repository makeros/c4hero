---
title: "Resolve the npm audit advisories failing the security job"
id: "016"
status: completed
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
completed_at: 2026-11-27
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

- [x] Run `npm audit` and group advisories by package
- [x] Upgrade packages with fixes and re-run the test suites
- [x] Allowlist the rest with reasons and review dates (none left: every advisory had a fix; the stale brace-expansion entry was removed)
- [x] Confirm the security job in CI (its commands, `npm ci && npm run audit`, pass locally; the job itself runs once main is pushed)

## Notes

- Source: c4hero plugin review, 2026-11-25.

## Implementation Plan

**Approach.** `npm audit` shows every flagged package except glob and minimatch has a
fix inside its current major: vite 8.2.6, vitest/@vitest/mocker 4.1.12, undici 7.30.2
(inside the existing `^7.30.0` override), zod 4.6.7, fast-uri 3.1.9+ and a newer
typescript-eslint 8.x. A non-forced `npm audit fix` takes those. glob 11 and minimatch 10
come through workbox-build 7.4.1 (latest, needs `glob ^11`) and typescript-estree; the only
fixes are glob 14.0.2+ and minimatch 11.0.1+. I will try a scoped `overrides` entry and keep
it only if `npm run build` still generates the same service-worker precache list;
otherwise those two get allowlist entries (build-time only, patterns come from our own
config). Rejected: `npm audit fix --force`, which downgrades vite-plugin-pwa to 1.1.0.

**Steps.**
1. `npm audit fix` (no `--force`) — `package-lock.json`, and `package.json` ranges where
   a direct dependency moves. Check: `npm run audit` lists only glob/minimatch, then
   `npm run check` and `npm run test:e2e`.
2. glob/minimatch: scoped override in `package.json` `overrides` and reinstall, or, if
   the PWA build breaks or its precache list changes, allowlist entries with reason and
   review date in `scripts/audit-allowlist.mjs`. Check: `npm run audit` exits 0,
   `npm run build`, compare `dist/sw.js` precache entries with the step-1 build.
3. Review the existing brace-expansion entry (review date 2026-10-01 has passed): drop it
   if no longer reported, otherwise re-check and update the date. Check: `npm run audit`.
4. Final `npm run check`, `npm run test:e2e`, `taskmd verify 016`. The CI job itself runs
   only after the branch reaches GitHub; nothing is pushed in this flow, so the last
   `## Tasks` item is checked by running the same `npm ci && npm run audit` locally.

**Evidence mapping.**
- `npm run audit` exits 0 and `npm run check` passes — steps 1–4.
- Every new allowlist entry has a reason and a review date — steps 2–3 (only if entries
  are added).

**Risks.** A patch bump of vite or vitest could change behaviour the e2e or unit suites
depend on; I will pin the smallest fixed version if the latest breaks. glob 14 may break
workbox-build's API use; then allowlist instead. New advisories may be published while
working; they get the same fix-or-allowlist treatment.
