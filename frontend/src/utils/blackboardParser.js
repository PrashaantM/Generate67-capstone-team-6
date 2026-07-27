// Client-side Blackboard tab-delimited parser used for the import preview step.
//
// Mirrors backend/app/parsers/question_blackboard.py so the preview shown
// before confirming matches what the server will actually create. Nothing is
// sent to the backend until the user confirms the import.
//
// One question per line. Fields are separated by TAB characters. The first
// field is the question type code:
//
//   MC   Multiple Choice, exactly one correct option
//        MC <TAB> question text <TAB> option <TAB> correct/incorrect ...
//   MA   Multiple Answer, one or more correct options
//        same structure as MC
//   TF   True/False
//        TF <TAB> question text <TAB> true/false
//   FIB / FIB_PLUS / SR  Fill-in / short response (FR3.5)
//        → cloze or short_answer with accepted answers (not lettered options)
//
// Any other type code (ESS, MAT, ORD, NUM, OP, or an unrecognized code) is
// skipped and reported as unsupported.
//
// Unlike AIKEN, Blackboard has no blank-line block separator — one line is
// always one question. A blank line between records is not valid Blackboard
// and is not silently skipped: it is parsed like any other line (yielding
// an empty type code) and reported as an unsupported-type row, same as any
// other malformed line.
//
// Parsing is lenient: every line that can be located is returned, valid or
// not, so a full preview can always be rendered and only the invalid lines
// are skipped at import time. The only case with no lines at all is a file
// with no question line whatsoever.

const SUPPORTED_TYPES = ['MC', 'MA', 'TF', 'FIB', 'FIB_PLUS', 'SR']
const MALFORMED_LINE = 'Malformed line: fewer fields than the type requires'

function finalizeMcMa (typeCode, fields, row) {
  const issues = []

  const questionText = fields.length > 1 ? fields[1].trim() : ''
  if (fields.length < 2) {
    issues.push(MALFORMED_LINE)
  } else if (!questionText) {
    issues.push('Missing question text')
  }

  const trailing = fields.slice(2)
  if (trailing.length < 4 || trailing.length % 2 !== 0) {
    issues.push(MALFORMED_LINE)
  }

  const parsedOptions = []
  const pairCount = Math.floor(trailing.length / 2)
  for (let index = 0; index < pairCount; index += 1) {
    const optionText = (trailing[2 * index] || '').trim()
    const flagRaw = (trailing[2 * index + 1] || '').trim()
    const flag = flagRaw.toLowerCase()

    if (!optionText) {
      issues.push(`Empty option text (option ${index + 1})`)
      continue
    }
    if (flag !== 'correct' && flag !== 'incorrect') {
      issues.push(`Expected 'correct' or 'incorrect' for option ${index + 1}, got '${flagRaw}'`)
      continue
    }
    parsedOptions.push({ text: optionText, correct: flag === 'correct' })
  }

  if (parsedOptions.length < 2) {
    issues.push('At least two answer options are required')
  }

  const correctCount = parsedOptions.filter((option) => option.correct).length
  if (typeCode === 'MC' && correctCount !== 1) {
    issues.push('MC must have exactly one option marked correct')
  }
  if (typeCode === 'MA' && correctCount < 1) {
    issues.push('MA must have at least one option marked correct')
  }

  const options = parsedOptions.map((option, index) => ({
    label: String.fromCharCode('A'.charCodeAt(0) + index),
    text: option.text,
  }))
  const correctLabels = parsedOptions
    .map((option, index) => (option.correct ? String.fromCharCode('A'.charCodeAt(0) + index) : null))
    .filter((label) => label !== null)

  return {
    row,
    questionText,
    questionType: typeCode === 'MA' ? 'ma' : 'mc',
    acceptedAnswers: [],
    options,
    correctLabels,
    issues,
  }
}

function finalizeTf (fields, row) {
  const issues = []

  const questionText = fields.length > 1 ? fields[1].trim() : ''
  if (fields.length < 3) {
    issues.push(MALFORMED_LINE)
  } else if (!questionText) {
    issues.push('Missing question text')
  }

  const answerRaw = fields.length > 2 ? fields[2].trim().toLowerCase() : ''
  if (fields.length > 2 && answerRaw !== 'true' && answerRaw !== 'false') {
    issues.push('TF answer must be true or false')
  }

  let options = []
  let correctLabels = []
  if (answerRaw === 'true' || answerRaw === 'false') {
    options = [
      { label: 'A', text: 'True' },
      { label: 'B', text: 'False' },
    ]
    correctLabels = [answerRaw === 'true' ? 'A' : 'B']
  }

  return {
    row,
    questionText,
    questionType: 'tf',
    acceptedAnswers: [],
    options,
    correctLabels,
    issues,
  }
}

function finalizeFillIn (typeCode, fields, row) {
  const issues = []
  const questionText = fields.length > 1 ? fields[1].trim() : ''
  if (!questionText) {
    issues.push('Missing question text')
  }

  const acceptedAnswers = []

  if (typeCode === 'FIB_PLUS') {
    let currentKey = null
    for (let index = 2; index < fields.length; index += 1) {
      const cell = (fields[index] || '').trim()
      if (cell === '') {
        currentKey = null
        continue
      }
      if (currentKey === null) {
        currentKey = cell
        continue
      }
      acceptedAnswers.push({ text: cell, blankKey: currentKey })
    }
    if (acceptedAnswers.length < 1) {
      issues.push('FIB_PLUS requires at least one accepted answer')
    }
  } else {
    for (const cell of fields.slice(2)) {
      const text = (cell || '').trim()
      if (text) {
        acceptedAnswers.push({ text, blankKey: null })
      }
    }
    if (acceptedAnswers.length < 1) {
      issues.push(`${typeCode} requires at least one accepted answer`)
    }
  }

  const questionType = typeCode === 'SR' ? 'short_answer' : 'cloze'
  const correctLabels = acceptedAnswers.map((entry) => (
    entry.blankKey ? `${entry.blankKey}:${entry.text}` : entry.text
  ))

  return {
    row,
    questionText,
    questionType,
    acceptedAnswers,
    options: [],
    correctLabels,
    issues,
  }
}

function finalizeLine (rawLine, row) {
  const fields = rawLine.split('\t')
  const typeCode = fields[0].trim().toUpperCase()

  if (!SUPPORTED_TYPES.includes(typeCode)) {
    return {
      row,
      questionText: fields.length > 1 ? fields[1].trim() : '',
      questionType: null,
      acceptedAnswers: [],
      options: [],
      correctLabels: [],
      issues: [`Unsupported question type (${typeCode})`],
    }
  }

  if (typeCode === 'TF') {
    return finalizeTf(fields, row)
  }
  if (typeCode === 'FIB' || typeCode === 'FIB_PLUS' || typeCode === 'SR') {
    return finalizeFillIn(typeCode, fields, row)
  }
  return finalizeMcMa(typeCode, fields, row)
}

// Splits like Python's str.splitlines(): every line terminator splits, but a
// terminator at the very end of the string does not produce a trailing
// empty element. Matters here because (unlike AIKEN, where blank lines are
// inert block separators) every Blackboard line becomes its own row, so a
// spurious trailing element from a file's closing newline would render as a
// bogus extra invalid question.
function splitLines (text) {
  const lines = text.split(/\r\n|\r|\n/)
  if (lines.length > 0 && lines[lines.length - 1] === '' && /\r\n$|\r$|\n$/.test(text)) {
    lines.pop()
  }
  return lines
}

// Returns { questions, noQuestionsFound }. `questions` includes every located
// line, valid or not — check `issues.length === 0` per question for validity.
export function parseBlackboardText (text) {
  if (!text.trim()) {
    return { questions: [], noQuestionsFound: true }
  }

  const lines = splitLines(text)
  const questions = lines.map((rawLine, index) => finalizeLine(rawLine, index + 1))

  return { questions, noQuestionsFound: questions.length === 0 }
}
