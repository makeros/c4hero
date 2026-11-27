#!/usr/bin/env node
// Fails when the plugin manifest and its marketplace entry disagree on the
// version, or when plugins/c4hero/CHANGELOG.md has no section for it. Claude
// Code compares this version to decide whether an installed plugin needs
// updating, so bump both together and add a changelog section whenever
// shipped files change.
// Usage: node scripts/check-plugin-version.mjs

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const readText = (rel) => readFileSync(path.join(root, rel), 'utf8')
const read = (rel) => JSON.parse(readText(rel))
const changelogPath = 'plugins/c4hero/CHANGELOG.md'

const plugin = read('plugins/c4hero/.claude-plugin/plugin.json')
const entry = read('.claude-plugin/marketplace.json').plugins.find((p) => p.name === plugin.name)

if (!entry) {
  console.error(`.claude-plugin/marketplace.json has no entry named '${plugin.name}'.`)
  process.exit(1)
}
if (entry.version !== plugin.version) {
  console.error(
    `Plugin version mismatch: plugin.json has ${plugin.version}, marketplace.json has ${entry.version}. Set both to the same version.`,
  )
  process.exit(1)
}
const heading = `## [${plugin.version}]`
if (!readText(changelogPath).split('\n').some((line) => line.startsWith(heading))) {
  console.error(
    `${changelogPath} has no '${heading}' section. Add one that describes what changed in this version.`,
  )
  process.exit(1)
}
console.log(
  `Plugin version ${plugin.version} matches in plugin.json and marketplace.json and has a section in ${changelogPath}.`,
)
