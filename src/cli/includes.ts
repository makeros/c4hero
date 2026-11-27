/// <reference types="node" />
// Expands Structurizr `!include` directives for read-only CLI sessions. The
// parser shared with the browser app keeps `!include` as an opaque line, so the
// CLI inlines local files here, before parsing, and keeps a per-line map back to
// the file and line each expanded line came from.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { isInsideRoot, isInsideRootReal } from '@/lib/docPath'
import { lex } from '@/lib/dsl/lexer'

export interface SourceLine {
  file: string
  line: number
}

export interface IncludeProblem {
  severity: 'error' | 'warning'
  file: string
  line: number
  message: string
}

export interface ExpandedSource {
  /** The workspace text with every resolvable `!include` replaced by the included text. */
  content: string
  /** `lines[n - 1]` is where line `n` of `content` came from. */
  lines: SourceLine[]
  /** Every file read, the entry file first, each once. */
  files: string[]
  problems: IncludeProblem[]
}

interface IncludeDirective {
  line: number
  /** 1-based column where `!include` starts. */
  column: number
  target: string
}

const REMOTE = /^[a-z][a-z0-9+.-]*:\/\//i

/** `!include` directives in `source`, found by the real lexer, so an `!include`
 *  inside a comment or a string is not one. At most one per line: the lexer
 *  reads a directive to the end of its line. */
export function includeDirectives(source: string): IncludeDirective[] {
  const out: IncludeDirective[] = []
  for (const token of lex(source).tokens) {
    if (token.type !== 'KEYWORD' || !/^!include(\s|$)/.test(token.value)) continue
    out.push({ line: token.line, column: token.column, target: includeTarget(token.value.slice('!include'.length)) })
  }
  return out
}

/** The path or URL an `!include` names: the first quoted string or
 *  whitespace-separated word after the directive. */
function includeTarget(rest: string): string {
  const trimmed = rest.trim()
  const quoted = /^"([^"]*)"/.exec(trimmed)
  if (quoted) return quoted[1]
  return trimmed.split(/\s+/)[0] ?? ''
}

/** True when `source` is a whole workspace (its first statement is
 *  `workspace`), false for a fragment meant to be included. */
export function isWorkspaceSource(source: string): boolean {
  const first = lex(source).tokens.find((t) => t.type !== 'COMMENT' && t.type !== 'NEWLINE')
  return first?.type === 'KEYWORD' && first.value === 'workspace'
}

/** The `.dsl` files below `dir`, recursively, sorted by path; dot entries are skipped. */
function dslFilesIn(dir: string): string[] {
  const out: string[] = []
  const walk = (d: string) => {
    const entries = readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue
      const full = path.join(d, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.isFile() && /\.dsl$/i.test(entry.name)) out.push(full)
    }
  }
  walk(dir)
  return out
}

/** Reads `entry` and inlines its local `!include`s, recursively. Paths resolve
 *  relative to the including file and must stay inside `root`. A directory
 *  includes every `.dsl` file below it in sorted order. Problems never throw:
 *  a missing path, a path outside `root` or a cycle is an error on the include
 *  line; a remote URL is a warning and its line is kept unresolved. */
export function expandIncludes(entry: string, root: string): ExpandedSource {
  const entryPath = path.resolve(entry)
  const out: ExpandedSource = { content: '', lines: [], files: [], problems: [] }
  const text: string[] = []
  const seen = new Set<string>()

  const emit = (value: string, file: string, line: number) => {
    text.push(value)
    out.lines.push({ file, line })
  }

  const expand = (file: string, content: string, stack: string[]) => {
    if (!seen.has(file)) {
      seen.add(file)
      out.files.push(file)
    }
    const byLine = new Map(includeDirectives(content).map((d) => [d.line, d]))
    const lines = content.split('\n')
    lines.forEach((value, index) => {
      const lineNo = index + 1
      const directive = byLine.get(lineNo)
      if (!directive) return emit(value, file, lineNo)

      const problem = (severity: IncludeProblem['severity'], message: string) =>
        out.problems.push({ severity, file, line: lineNo, message })
      const target = directive.target
      if (target === '') {
        problem('error', '!include needs a file or directory path')
        return emit(value, file, lineNo)
      }
      if (REMOTE.test(target)) {
        problem('warning', `!include ${target}: remote includes are not resolved; references into it are reported as unresolved`)
        return emit(value, file, lineNo)
      }

      const prefix = value.slice(0, directive.column - 1)
      if (prefix.trim() !== '') emit(prefix, file, lineNo)

      const abs = path.resolve(path.dirname(file), target)
      if (!isInsideRoot(root, abs) || !isInsideRootReal(root, abs)) {
        return problem('error', `!include ${target}: resolves outside the project root ${root}`)
      }
      if (!existsSync(abs)) return problem('error', `!include ${target}: no such file or directory`)

      const targets = statSync(abs).isDirectory() ? dslFilesIn(abs) : [abs]
      for (const included of targets) {
        if (stack.includes(included)) {
          const chain = [...stack.slice(stack.indexOf(included)), included].map((f) => path.relative(root, f) || f)
          problem('error', `!include ${target}: include cycle ${chain.join(' -> ')}`)
          continue
        }
        let body: string
        try {
          body = readFileSync(included, 'utf8')
        } catch (err) {
          problem('error', `!include ${target}: cannot read ${included}: ${(err as Error).message}`)
          continue
        }
        expand(included, body, [...stack, included])
      }
    })
  }

  expand(entryPath, readFileSync(entryPath, 'utf8'), [entryPath])
  out.content = text.join('\n')
  return out
}
