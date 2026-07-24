// Detects a question bank import file's format from its content, mirroring
// backend/app/parsers/common.py detect_import_format so the client-side
// preview and the server agree on which parser to use.
//
// A Blackboard line starts with an all-caps type code immediately followed
// by a tab (e.g. "MC\t..."). A Respondus line starts with a number followed
// by "." or ")" and a space (e.g. "1. ..."). Anything else is treated as
// AIKEN.

const BLACKBOARD_LINE_RE = /^[A-Z][A-Z_]*\t/
const RESPONDUS_LINE_RE = /^\d+[.)]\s/

export function detectImportFormat (text) {
  const lines = text.split(/\r\n|\r|\n/)
  for (const line of lines) {
    if (!line.trim()) continue
    if (BLACKBOARD_LINE_RE.test(line)) return 'blackboard'
    if (RESPONDUS_LINE_RE.test(line)) return 'respondus'
    return 'aiken'
  }
  return 'aiken'
}
