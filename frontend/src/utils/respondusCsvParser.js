// Client-side Respondus CSV parser used for the import preview step.
//
// Mirrors backend/app/parsers/question_respondus_csv.py so the preview
// shown before confirming matches what the server will actually create.
// Nothing is sent to the backend until the user confirms the import.
//
// Columns, in this fixed order (no header row): Type, Title/ID, Points,
// Question Wording, Correct Answer, Choice 1 through Choice 10, Feedback 1
// through Feedback 10, Topic, Difficulty Level, and Meta 1 through Meta 4.
// Title/ID and Topic/Difficulty Level/Meta 1-4 are still discarded; Points
// and Feedback N (paired positionally with Choice N) are read. This format
// has no column for general (~/@) feedback -- only per-choice feedback
// survives, matching the real Respondus CSV layout.
//
// Type codes differ from the text format: MC, TF, MR, FB, ES. MC, TF, MR,
// and FB (fill in the blank → short_answer) are supported; ES and any
// other/unrecognized code are skipped and reported as unsupported.
//
// Blank lines between records are ignored entirely -- they produce no row
// at all. Line numbers are not meaningful for a CSV file, so `row` on each
// returned question holds its 1-based position among all located records
// (blank lines excluded), not a file line number.

import Papa from 'papaparse'

const SUPPORTED_TYPES = new Set(['MC', 'TF', 'MR', 'FB'])
const CHOICE_COUNT = 10
const FEEDBACK_COUNT = 10

// Returns { points, warning }. A blank field is fine (no points set); a
// non-blank field that isn't a valid non-negative number is ignored with a
// warning rather than invalidating the whole row, matching how a malformed
// "Points:" line is handled in the text format.
function parsePointsField (raw) {
  const trimmed = (raw || '').trim()
  if (!trimmed) return { points: null, warning: null }
  const value = Number(trimmed)
  if (!Number.isFinite(value)) {
    return { points: null, warning: `Points '${raw}' is not a valid number and was ignored` }
  }
  if (value < 0) {
    return { points: null, warning: `Points '${raw}' must be zero or greater and was ignored` }
  }
  return { points: value, warning: null }
}

function letterOrNumberToIndex (token, optionCount) {
  const trimmed = token.trim()
  if (!trimmed) return null
  if (/^\d+$/.test(trimmed)) {
    const number = Number(trimmed)
    if (number >= 1 && number <= optionCount) return number - 1
    return null
  }
  if (/^[a-zA-Z]$/.test(trimmed)) {
    const index = trimmed.toUpperCase().charCodeAt(0) - 'A'.charCodeAt(0)
    if (index >= 0 && index < optionCount) return index
    return null
  }
  return null
}

function extractChoices (rawChoices) {
  const options = []
  let encounteredGap = false

  for (const rawValue of rawChoices) {
    const value = (rawValue || '').trim()
    if (!value) {
      encounteredGap = true
      continue
    }
    if (encounteredGap) {
      return { options: [], error: 'Answer option columns must be contiguous without blank columns' }
    }
    options.push(value)
  }

  if (options.length === 0) {
    return { options: [], error: 'Missing required field: Choice 1' }
  }

  return { options, error: null }
}

function resolveMcAnswer (correctRaw, optionCount) {
  const index = letterOrNumberToIndex(correctRaw, optionCount)
  if (index === null) {
    return { indices: null, error: `Correct answer '${correctRaw}' does not match any option` }
  }
  return { indices: [index], error: null }
}

function resolveTfAnswer (correctRaw) {
  const value = correctRaw.trim().toLowerCase()
  if (value === '1' || value === 'a' || value === 'true') return { indices: [0], error: null }
  if (value === '2' || value === 'b' || value === 'false') return { indices: [1], error: null }
  return { indices: null, error: 'TF answer must be 1/A/true or 2/B/false' }
}

function resolveMrAnswer (correctRaw, optionCount) {
  const tokens = correctRaw.trim().split(/[,\s]+/).filter(Boolean)
  if (tokens.length === 0) {
    return { indices: null, error: 'Missing required field: Correct Answer' }
  }

  const indices = []
  for (const token of tokens) {
    const index = letterOrNumberToIndex(token, optionCount)
    if (index === null) {
      return { indices: null, error: `Correct answer '${token}' does not match any option` }
    }
    indices.push(index)
  }

  return { indices: [...new Set(indices)].sort((a, b) => a - b), error: null }
}

function labelFor (index) {
  return String.fromCharCode('A'.charCodeAt(0) + index)
}

function finalizeRecord (position, fields) {
  const typeCode = (fields[0] || '').trim().toUpperCase()
  const questionText = (fields[3] || '').trim()
  const correctRaw = (fields[4] || '').trim()
  const rawChoices = Array.from({ length: CHOICE_COUNT }, (_, i) => fields[5 + i] || '')
  const rawFeedbacks = Array.from(
    { length: FEEDBACK_COUNT },
    (_, i) => fields[5 + CHOICE_COUNT + i] || ''
  )
  const { points, warning: pointsWarning } = parsePointsField(fields[2])
  const warnings = pointsWarning ? [pointsWarning] : []

  if (!SUPPORTED_TYPES.has(typeCode)) {
    return {
      row: position,
      questionText: '',
      options: [],
      correctLabels: [],
      issues: [`Unsupported question type (${typeCode})`],
    }
  }

  const issues = []
  if (!questionText) issues.push('Missing required field: Question Wording')

  if (typeCode === 'FB') {
    if (issues.length > 0) {
      return {
        row: position,
        questionText,
        questionType: 'short_answer',
        acceptedAnswers: [],
        options: [],
        correctLabels: [],
        issues,
      }
    }

    const acceptedAnswers = correctRaw
      .split(/[,;]+/)
      .map((part) => part.trim())
      .filter(Boolean)
      .map((text) => ({ text, blankKey: null }))

    if (acceptedAnswers.length < 1) {
      return {
        row: position,
        questionText,
        questionType: 'short_answer',
        acceptedAnswers: [],
        options: [],
        correctLabels: [],
        issues: ['FB requires at least one accepted answer in Correct Answer'],
      }
    }

    return {
      row: position,
      questionText,
      questionType: 'short_answer',
      acceptedAnswers,
      options: [],
      correctLabels: acceptedAnswers.map((entry) => entry.text),
      issues: [],
      points,
      warnings,
    }
  }

  let optionTexts
  if (typeCode === 'TF') {
    optionTexts = ['True', 'False']
  } else {
    const { options, error } = extractChoices(rawChoices)
    if (error) {
      issues.push(error)
      optionTexts = []
    } else if (options.length < 2) {
      issues.push('At least two answer options are required')
      optionTexts = options
    } else {
      optionTexts = options
    }
  }

  if (issues.length > 0) {
    return { row: position, questionText, options: [], correctLabels: [], issues }
  }

  // Mirrors question_respondus_csv.py's stored_type: MR is stored as ma.
  const questionType = typeCode === 'MC' ? 'mc' : typeCode === 'TF' ? 'tf' : 'ma'

  let resolved
  if (typeCode === 'MC') resolved = resolveMcAnswer(correctRaw, optionTexts.length)
  else if (typeCode === 'TF') resolved = resolveTfAnswer(correctRaw)
  else resolved = resolveMrAnswer(correctRaw, optionTexts.length)

  const options = optionTexts.map((text, index) => {
    const trimmedFeedback = (rawFeedbacks[index] || '').trim()
    return {
      label: labelFor(index),
      text,
      feedback: trimmedFeedback || null,
    }
  })

  if (resolved.error) {
    return { row: position, questionText, questionType, options, correctLabels: [], issues: [resolved.error] }
  }

  return {
    row: position,
    questionText,
    questionType,
    options,
    correctLabels: resolved.indices.map(labelFor),
    issues: [],
    points,
    warnings,
  }
}

// Returns { questions, noQuestionsFound }. `questions` includes every located
// record, valid or not — check `issues.length === 0` per question for validity.
export function parseRespondusCsvText (text) {
  if (!text.trim()) {
    return { questions: [], noQuestionsFound: true }
  }

  const { data } = Papa.parse(text, { skipEmptyLines: false })
  const records = data.filter((row) => row.some((cell) => (cell || '').trim()))

  if (records.length === 0) {
    return { questions: [], noQuestionsFound: true }
  }

  const questions = records.map((fields, index) => finalizeRecord(index + 1, fields))
  return { questions, noQuestionsFound: false }
}
