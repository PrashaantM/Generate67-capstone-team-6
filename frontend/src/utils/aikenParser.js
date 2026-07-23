// Client-side AIKEN parser used for the import preview step.
//
// Mirrors backend/app/parsers/question_aiken.py so the preview shown before
// confirming matches what the server will actually create. Nothing is sent
// to the backend until the user confirms the import.

const OPTION_RE = /^([A-Z])[.)]\s+(.+)$/
const ANSWER_RE = /^ANSWER:\s*([A-Z])\s*$/i

function buildQuestion (questionTextParts, options, answerLabel, startRow) {
  const questionText = questionTextParts.join(' ').trim()

  if (!questionText) {
    return { error: 'Missing question text' }
  }
  if (options.length < 2) {
    return { error: 'At least two answer options are required' }
  }

  const labels = options.map(([label]) => label)
  if (new Set(labels).size !== labels.length) {
    return { error: 'Duplicate answer option label' }
  }

  const expectedLabels = options.map((_, index) => String.fromCharCode('A'.charCodeAt(0) + index))
  if (labels.join('') !== expectedLabels.join('')) {
    return { error: 'AIKEN options must use sequential labels starting at A' }
  }

  if (!labels.includes(answerLabel)) {
    return { error: `Correct answer ${answerLabel} does not match any option` }
  }

  return {
    question: {
      row: startRow,
      questionText,
      options: options.map(([label, text]) => ({ label, text })),
      correctLabel: answerLabel,
    },
  }
}

// Returns { questions: [{ row, questionText, options: [{label, text}], correctLabel }], errors: [{ row, message }] }
export function parseAikenText (text) {
  if (!text.trim()) {
    return { questions: [], errors: [{ row: 1, message: 'AIKEN file is empty' }] }
  }

  const lines = text.split(/\r\n|\r|\n/)
  const questions = []
  const errors = []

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
      if (options.length === 0) {
        errors.push({ row: rowNumber, message: 'ANSWER line found without any answer options' })
        questionTextParts = []
        options = []
        startRow = rowNumber + 1
        continue
      }

      const result = buildQuestion(questionTextParts, options, answerLabel, startRow)
      if (result.error) {
        errors.push({ row: startRow, message: result.error })
      } else {
        questions.push(result.question)
      }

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
      errors.push({ row: rowNumber, message: 'Unexpected text after answer options. Missing ANSWER line?' })
      questionTextParts = []
      options = []
      startRow = rowNumber + 1
      continue
    }

    if (questionTextParts.length === 0) {
      startRow = rowNumber
    }
    questionTextParts.push(line)
  }

  if (questionTextParts.length > 0 || options.length > 0) {
    errors.push({ row: startRow, message: 'Incomplete AIKEN question. Missing ANSWER line?' })
  }

  if (questions.length === 0 && errors.length === 0) {
    errors.push({ row: 1, message: 'AIKEN file has no question rows' })
  }

  return { questions, errors }
}

export function suggestBankNameFromFilename (filename) {
  return filename.replace(/\.[^./\\]+$/, '')
}
