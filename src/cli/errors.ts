import type { CliError } from './output'

/** A failure a command reports as `error` in its CliResult. `code` must be one
 *  of the strings in output.ts's exit-code map. */
export class CliFailure extends Error {
  readonly code: string
  readonly candidates?: string[]

  constructor(code: string, message: string, candidates?: string[]) {
    super(message)
    this.name = 'CliFailure'
    this.code = code
    this.candidates = candidates
  }

  toCliError(): CliError {
    return { code: this.code, message: this.message, ...(this.candidates ? { candidates: this.candidates } : {}) }
  }
}

export class LossyFileError extends CliFailure {
  constructor(findings: string[]) {
    super(
      'LOSSY_FILE',
      'Rewriting this file would drop content c4hero does not model. Edit the DSL by hand, or pass --force to accept the loss.',
      findings,
    )
  }
}

/** One parse or include error. `file` is set when the error sits in a file
 *  other than the workspace file (one the workspace `!include`s). */
export interface ParseErrorDetail {
  kind: 'parse' | 'include'
  line: number
  message: string
  file?: string
}

export class ParseFailedError extends CliFailure {
  readonly errors: ParseErrorDetail[]

  constructor(message: string, errors: string[] | ParseErrorDetail[]) {
    const details = errors.map((e) => (typeof e === 'string' ? stringDetail(e) : e))
    super('PARSE_FAILED', message, details.map(describeParseError))
    this.errors = details
  }
}

function stringDetail(text: string): ParseErrorDetail {
  const m = /^line (\d+): (.*)$/s.exec(text)
  return m ? { kind: 'parse', line: Number(m[1]), message: m[2] } : { kind: 'parse', line: 0, message: text }
}

/** `line N: message`, prefixed with the file for an error in an included file. */
export function describeParseError(e: ParseErrorDetail): string {
  const where = e.line > 0 ? `line ${e.line}: ` : ''
  return `${e.file ? `${e.file} ` : ''}${where}${e.message}`
}

/** A mutating command on a workspace that `!include`s other files. Writing
 *  back into included files is not supported, and a rewrite of the workspace
 *  file alone would inline them, so `--force` does not override this. */
export class IncludeRefusedError extends CliFailure {
  constructor(findings: string[]) {
    super(
      'LOSSY_FILE',
      'This workspace uses !include; the CLI only reads such workspaces and never rewrites them, even with --force. Edit the DSL files by hand.',
      findings,
    )
  }
}
