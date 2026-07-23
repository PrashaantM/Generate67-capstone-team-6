// Client-side AIKEN parser used for the import preview step.
//
// Mirrors backend/app/parsers/question_aiken.py so the preview shown before
// confirming matches what the server will actually create. Nothing is sent
// to the backend until the user confirms the import.
//
// Parsing is lenient: every question block that can be located is returned,
// valid or not, so a full preview can always be rendered and only the
// invalid blocks are skipped at import time. The only case with no blocks at
// all is a file with no question block whatsoever (effectively: blank input).

const OPTION_RE = /^([A-Z])[.)]\s+(.+)$/
const ANSWER_RE = /^ANSWER:\s*([A-Z])\s*$/i

function finalizeBlock (questionTextParts, options, answerLabel, noAnswerMessage, row) {
  const issues = []
  const questionText = questionTextParts.join(' ').trim()

  if (!questionText) issues.push('Missing question text')
  if (options.length < 2) issues.push('At least two answer options are required')

  const labels = options.map(([label]) => label)
  if (new Set(labels).size !== labels.length) issues.push('Duplicate answer option label')

  if (options.length > 0) {
    const expectedLabels = options.map((_, index) => String.fromCharCode('A'.charCodeAt(0) + index))
    if (labels.join('') !== expectedLabels.join('')) {
      issues.push('AIKEN options must use sequential labels starting at A')
    }
  }

  if (answerLabel === null) {
    issues.push(noAnswerMessage || 'Missing ANSWER line')
  } else if (!labels.includes(answerLabel)) {
    issues.push(`Correct answer ${answerLabel} does not match any option`)
  }

  return {
    row,
    questionText,
    options: options.map(([label, text]) => ({ label, text })),
    correctLabel: answerLabel,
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
  const questions = []

  let questionTextParts = []
  let options = []
  let startRow = 1

  const iterableLines = [...lines, '']

  for (let index = 0; index < iterableLines.length; index += 1) {
    const rowNumber = index + 1
    const line = iterableLines[index].trim()
    if (!line) continue

    const optionMatch = line.match(OPTION_RE)
    const answerMatch = line.match(ANSWER_RE)

    if (answerMatch) {
      const answerLabel = answerMatch[1].toUpperCase()
      questions.push(finalizeBlock(questionTextParts, options, answerLabel, null, startRow))
      questionTextParts = []
      options = []
      startRow = rowNumber + 1
      continue
    }

    if (optionMatch) {
      options.push([optionMatch[1].toUpperCase(), optionMatch[2].trim()])
      continue
    }

    if (options.length > 0) {
      // Stray text after options were already captured — a boundary
      // problem. Close out this block with that issue, then treat the
      // stray line as the start of the next block instead of losing it.
      questions.push(finalizeBlock(
        questionTextParts, options, null,
        'Unexpected text after answer options. Missing ANSWER line?',
        startRow
      ))
      questionTextParts = [line]
      options = []
      startRow = rowNumber
      continue
    }

    if (questionTextParts.length === 0) startRow = rowNumber
    questionTextParts.push(line)
  }

  if (questionTextParts.length > 0 || options.length > 0) {
    questions.push(finalizeBlock(
      questionTextParts, options, null,
      'Incomplete AIKEN question. Missing ANSWER line?',
      startRow
    ))
  }

  return { questions, noQuestionsFound: questions.length === 0 }
}

export function suggestBankNameFromFilename (filename) {
  return filename.replace(/\.[^./\\]+$/, '')
}
