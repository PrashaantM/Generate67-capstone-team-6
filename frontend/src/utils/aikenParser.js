// Client-side AIKEN parser used for the import preview step.
//
// Mirrors backend/app/parsers/question_aiken.py so the preview shown before
// confirming matches what the server will actually create. Nothing is sent
// to the backend until the user confirms the import.
//
// Blocks are delimited by BLANK LINES ONLY:
// - A question block starts after a blank line and ends at the next blank
//   line (or the end of the file).
// - The first line of a block is always the question text. It is never
//   joined with any other line, and never crosses a blank line.
// - An ANSWER line never ends a block — everything up to the next blank line
//   still belongs to the same question, whether that's a legitimate second
//   ANSWER line or stray text, and is reported as an issue on that question
//   rather than starting a new one.
//
// Parsing is lenient: every question block that can be located is returned,
// valid or not, so a full preview can always be rendered and only the
// invalid blocks are skipped at import time. The only case with no blocks at
// all is a file with no question block whatsoever.

const OPTION_RE = /^([A-Z])[.)]\s+(.+)$/
const ANSWER_RE = /^ANSWER:\s*([A-Z])\s*$/i
const MALFORMED_ANSWER_RE = /^ANSWER\b/i
const UNRECOGNIZED_OPTION_RE = /^(?:[0-9]+|[a-z])[.)]\s+(.+)$/

// Mirrors MAX_IMPORT_FILE_SIZE_BYTES / MAX_IMPORT_QUESTION_BLOCKS in
// backend/app/parsers/question_import_dispatch.py — keep both in sync.
// backend/tests/test_import_limit_constants.py asserts these values match,
// so a change on one side without the other fails CI instead of silently
// drifting into a "the UI accepted it but the server rejected it" bug.
export const MAX_IMPORT_FILE_SIZE_BYTES = 2 * 1024 * 1024
export const MAX_IMPORT_QUESTION_BLOCKS = 500

function finalizeBlock (blockLines) {
  const [firstRow, questionText] = blockLines[0]
  const issues = []
  const options = []
  let correctLabel = null
  let seenAnswer = false
  let malformedAnswerSeen = false

  for (let i = 1; i < blockLines.length; i += 1) {
    const [row, line] = blockLines[i]
    const optionMatch = line.match(OPTION_RE)
    const answerMatch = line.match(ANSWER_RE)

    if (!seenAnswer) {
      if (optionMatch) {
        options.push({ label: optionMatch[1].toUpperCase(), text: optionMatch[2].trim() })
        continue
      }
      if (answerMatch) {
        correctLabel = answerMatch[1].toUpperCase()
        seenAnswer = true
        continue
      }
      if (MALFORMED_ANSWER_RE.test(line)) {
        issues.push('Malformed ANSWER line')
        malformedAnswerSeen = true
        seenAnswer = true
        continue
      }
      if (UNRECOGNIZED_OPTION_RE.test(line)) {
        issues.push(`Unrecognized option format (line ${row})`)
        continue
      }
      issues.push(`Unexpected content in question block (line ${row})`)
      continue
    }

    // An ANSWER line was already found (well-formed or malformed) —
    // everything from here on is content after that answer, never the
    // start of a new question.
    if (answerMatch) {
      issues.push('Multiple ANSWER lines')
    } else {
      issues.push(`Unexpected text after ANSWER line (line ${row})`)
    }
  }

  const labels = options.map((option) => option.label)

  if (options.length < 2) issues.push('At least two answer options are required')
  if (new Set(labels).size !== labels.length) issues.push('Duplicate answer option label')

  if (options.length > 0) {
    const expectedLabels = options.map((_, index) => String.fromCharCode('A'.charCodeAt(0) + index))
    if (labels.join('') !== expectedLabels.join('')) {
      issues.push('AIKEN options must use sequential labels starting at A')
    }
  }

  if (correctLabel === null) {
    if (!malformedAnswerSeen) issues.push('Missing ANSWER line')
  } else if (!labels.includes(correctLabel)) {
    issues.push(`Correct answer ${correctLabel} does not match any option`)
  }

  return {
    row: firstRow,
    questionText,
    // AIKEN has no type marker: every block is multiple choice, which is
    // what question_aiken.py stores too.
    questionType: 'mc',
    options,
    correctLabels: correctLabel === null ? [] : [correctLabel],
    issues,
  }
}

// Returns { questions, noQuestionsFound }. `questions` includes every located
// block, valid or not — check `issues.length === 0` per question for validity.
export function parseAikenText (text) {
  if (!text.trim()) {
    return { questions: [], noQuestionsFound: true }
  }

  const lines = text.split(/\r\n|\r|\n/)
  const rawBlocks = []
  let current = []

  lines.forEach((rawLine, index) => {
    const row = index + 1
    const line = rawLine.trim()
    if (!line) {
      if (current.length > 0) {
        rawBlocks.push(current)
        current = []
      }
      return
    }
    current.push([row, line])
  })
  if (current.length > 0) rawBlocks.push(current)

  const questions = rawBlocks.map(finalizeBlock)
  return { questions, noQuestionsFound: questions.length === 0 }
}

export function suggestBankNameFromFilename (filename) {
  return filename.replace(/\.[^./\\]+$/, '')
}
