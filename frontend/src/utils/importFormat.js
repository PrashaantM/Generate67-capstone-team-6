// Detects a question bank import file's format from its content, mirroring
// backend/app/parsers/common.py detect_import_format so the client-side
// preview and the server agree on which parser to use.
//
// Scans every line of the file (not just the first non-blank one), since a
// Respondus file commonly opens with "Title:"/"Points:" lines that carry no
// signal of their own, and a signal may otherwise sit anywhere in the file.
// Checked in this order, first match wins:
//
// 1. Blackboard: any line starts with a known type code (e.g. "MC")
//    immediately followed by a tab. A tab anywhere else in the file is not
//    a signal on its own -- Blackboard's format guarantees a tab right
//    after the type code, so nothing weaker is needed or safe to accept.
// 2. AIKEN: any line is exactly "ANSWER:" followed by a single letter, e.g.
//    "ANSWER: B".
// 3. Respondus: any line starts with "Type:", "Title:", "Points:", is a
//    standalone "Answers:" section header, is a starred option (e.g.
//    "*B. ..."), or is a numbered question line (e.g. "1. ..." / "1) ...").
//
// If nothing matches, "unknown" is returned -- the file could not be
// matched to any format, and the caller must ask the user rather than
// silently guessing.

// Every type code Blackboard's tab-delimited export format uses, whether or
// not blackboardParser.js can actually import it yet -- a file made
// entirely of a not-yet-supported type (e.g. ESS) must still be *detected*
// as Blackboard.
const BLACKBOARD_TYPE_CODES = ['MC', 'MA', 'TF', 'ESS', 'SR', 'FIB_PLUS', 'FIB', 'MAT', 'ORD', 'NUM', 'OP']
const BLACKBOARD_LINE_RE = new RegExp(`^(?:${BLACKBOARD_TYPE_CODES.join('|')})\\t`)

// Kept in sync with aikenParser.js's own ANSWER: line regex. Deliberately
// excludes Respondus's plural "Answers:" section header -- the trailing "s"
// before the colon means that header can never match this.
const AIKEN_ANSWER_LINE_RE = /^ANSWER:\s*[A-Z]\s*$/i

const RESPONDUS_TYPE_RE = /^Type:/i
const RESPONDUS_TITLE_RE = /^Title:/i
const RESPONDUS_POINTS_RE = /^Points:/i
const RESPONDUS_ANSWERS_HEADER_RE = /^Answers:\s*$/i
const RESPONDUS_STARRED_OPTION_RE = /^\*[A-Za-z][.)]\s/
const RESPONDUS_NUMBERED_QUESTION_RE = /^\d+[.)]\s/

function isRespondusSignalLine (line) {
  return (
    RESPONDUS_TYPE_RE.test(line) ||
    RESPONDUS_TITLE_RE.test(line) ||
    RESPONDUS_POINTS_RE.test(line) ||
    RESPONDUS_ANSWERS_HEADER_RE.test(line) ||
    RESPONDUS_STARRED_OPTION_RE.test(line) ||
    RESPONDUS_NUMBERED_QUESTION_RE.test(line)
  )
}

export function detectImportFormat (text) {
  const lines = text.split(/\r\n|\r|\n/).map((line) => line.trim()).filter(Boolean)

  if (lines.some((line) => BLACKBOARD_LINE_RE.test(line))) return 'blackboard'
  if (lines.some((line) => AIKEN_ANSWER_LINE_RE.test(line))) return 'aiken'
  if (lines.some((line) => isRespondusSignalLine(line))) return 'respondus'
  return 'unknown'
}

// Extension-based dispatch for the formats that can't be content-sniffed
// (CSV is ambiguous with AIKEN/Blackboard's own delimiters, and RTF/DOC/DOCX
// are binary, not plain text). Mirrors the backend's _extension_of + branch
// in app/routers/question_banks.py. Any other extension (including .txt)
// falls back to detectImportFormat on the file's decoded text content.
export function getRespondusExtensionCategory (filename) {
  const match = /\.([^./\\]+)$/.exec(filename || '')
  if (!match) return null
  const extension = match[1].toLowerCase()
  if (extension === 'csv' || extension === 'rtf' || extension === 'doc' || extension === 'docx') {
    return extension
  }
  return null
}
