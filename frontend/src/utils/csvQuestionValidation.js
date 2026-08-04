const REQUIRED_COLUMNS = ['prompt', 'option_a', 'option_b', 'correct', 'difficulty']
const OPTION_COLUMNS = Array.from({ length: 26 }, (_, i) => `option_${String.fromCharCode(97 + i)}`)
const DIFFICULTIES = ['easy', 'medium', 'hard']
const STATUSES = ['draft', 'active', 'archived']

function normalizeHeaderName (name) {
  return String(name ?? '').trim().toLowerCase()
}

// Mirrors question_csv.py's duplicate_headers check: normalized (trimmed,
// lowercased) header names that appear more than once in the raw header row.
export function getDuplicateHeaders (headers) {
  const normalized = headers.map(normalizeHeaderName)
  const duplicates = new Set(
    normalized.filter((name, index) => normalized.indexOf(name) !== index)
  )
  return Array.from(duplicates).sort()
}

export function getMissingQuestionColumns (headers) {
  const normalized = new Set(headers.map(normalizeHeaderName))
  return REQUIRED_COLUMNS.filter((column) => !normalized.has(column))
}

export function buildQuestionStructuralChecks (headers, rowCount) {
  const checks = []

  checks.push({
    ok: rowCount > 0,
    message: rowCount > 0
      ? `${rowCount} data row(s) found.`
      : 'No data rows found in this file.',
  })

  const duplicateHeaders = getDuplicateHeaders(headers)
  checks.push({
    ok: duplicateHeaders.length === 0,
    message: duplicateHeaders.length === 0
      ? 'No duplicate column headers.'
      : `Duplicate column header(s): ${duplicateHeaders.join(', ')}.`,
  })

  const missingColumns = getMissingQuestionColumns(headers)
  checks.push({
    ok: missingColumns.length === 0,
    message: missingColumns.length === 0
      ? 'All required columns are present.'
      : `Missing required column(s): ${missingColumns.join(', ')}.`,
  })

  return checks
}

// Builds a row object keyed by the raw header text, matching what
// Papa.parse({ header: true }) produces, while also flagging rows that carry
// more values than the header row (backend: "Row contains more values than
// the CSV header").
export function buildCsvRowFromValues (headers, values) {
  const row = {}
  headers.forEach((header, index) => {
    row[header] = values[index] ?? ''
  })
  if (values.length > headers.length) {
    row.__hasExtraValues = true
  }
  return row
}

// Re-keys a raw row (keyed by original header text) to normalized
// (trimmed, lowercased) column names, mirroring the backend's
// `normalized_headers` lookup so header case/whitespace does not affect
// validation.
function normalizeRow (row, headers) {
  const normalized = {}
  for (const header of headers) {
    normalized[normalizeHeaderName(header)] = row[header]
  }
  return normalized
}

// Mirrors _extract_options() in question_csv.py: option columns must be
// contiguous starting at option_a, with no blank or missing column allowed
// before a later populated one.
function extractOptions (normalizedRow) {
  const options = []
  let encounteredGap = false

  for (const column of OPTION_COLUMNS) {
    const present = column in normalizedRow
    const value = String(normalizedRow[column] ?? '').trim()

    if (!present) {
      if (column === 'option_a' || column === 'option_b') {
        return { options: [], error: `Missing required field: ${column}` }
      }
      encounteredGap = true
      continue
    }

    if ((column === 'option_a' || column === 'option_b') && !value) {
      return { options: [], error: `Missing required field: ${column}` }
    }

    if (!value) {
      encounteredGap = true
      continue
    }

    if (encounteredGap) {
      return {
        options: [],
        error: 'Answer option columns must be contiguous without blank or missing columns',
      }
    }

    options.push(value)
  }

  if (options.length < 2) {
    return { options: [], error: 'At least two answer options are required' }
  }

  return { options, error: null }
}

// Mirrors the backend's semicolon-separated label parsing (see
// app/parsers/question_csv.py::_parse_labels): trims each name, drops blanks,
// and dedups case-insensitively while keeping first-seen casing.
export function parseLabelsCell (raw) {
  const seen = new Set()
  const names = []
  String(raw ?? '').split(';').forEach((part) => {
    const name = part.trim()
    if (!name) return
    const key = name.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    names.push(name)
  })
  return names
}

// Finds the CSV column matching "labels" case-insensitively and collects
// every distinct label name referenced across all preview rows.
export function collectCsvLabelNames (headers, rows) {
  const labelsHeader = (headers || []).find((header) => header.trim().toLowerCase() === 'labels')
  if (!labelsHeader) return []

  const seen = new Set()
  const names = []
  rows.forEach((row) => {
    parseLabelsCell(row[labelsHeader]).forEach((name) => {
      const key = name.toLowerCase()
      if (seen.has(key)) return
      seen.add(key)
      names.push(name)
    })
  })
  return names
}

function hasDuplicateOptionText (options) {
  const seen = new Set()
  for (const text of options) {
    const key = text.toLowerCase()
    if (seen.has(key)) return true
    seen.add(key)
  }
  return false
}

export function validateQuestionRows (rows, headers) {
  return rows.map((row, index) => {
    const rowNumber = index + 2
    const errors = []
    const rowHeaders = headers ?? Object.keys(row)
    const normalizedRow = normalizeRow(row, rowHeaders)

    if (row.__hasExtraValues) {
      errors.push('Row contains more values than the CSV header')
    }

    const prompt = String(normalizedRow.prompt ?? '').trim()
    if (!prompt) errors.push('Missing required field: prompt')

    const { options, error: optionError } = extractOptions(normalizedRow)
    if (optionError) {
      errors.push(optionError)
    } else if (hasDuplicateOptionText(options)) {
      errors.push('Answer options must not contain duplicate text')
    }
    const optionCount = options.length

    const correctRaw = String(normalizedRow.correct ?? '').trim()
    if (!correctRaw) {
      errors.push('Missing correct answer')
    } else {
      const labels = correctRaw.split(',').map((part) => part.trim().toUpperCase()).filter(Boolean)
      const seenIndices = new Set()
      labels.forEach((label) => {
        if (label.length !== 1 || !/[A-Z]/.test(label)) {
          errors.push(`Invalid correct answer: ${label}`)
          return
        }
        const optionIndex = label.charCodeAt(0) - 65
        if (optionIndex < 0 || optionIndex >= optionCount) {
          errors.push(`Correct answer ${label} does not match any option`)
          return
        }
        if (seenIndices.has(optionIndex)) {
          errors.push('correct must not contain duplicate answers')
        }
        seenIndices.add(optionIndex)
      })
    }

    const difficulty = String(normalizedRow.difficulty ?? '').trim().toLowerCase()
    if (!difficulty) {
      errors.push('Missing required field: difficulty')
    } else if (!DIFFICULTIES.includes(difficulty)) {
      errors.push('difficulty must be easy, medium, or hard')
    }

    const status = String(normalizedRow.status ?? '').trim().toLowerCase()
    if (status && !STATUSES.includes(status)) {
      errors.push('status must be draft, active, or archived')
    }

    const sourceYear = String(normalizedRow.source_year ?? '').trim()
    if (sourceYear && !/^\d+$/.test(sourceYear)) {
      errors.push('source_year must be a valid integer')
    }

    return { rowNumber, data: row, errors }
  })
}

// Maps CSV rows into the same preview-row shape QuestionImportPreviewTable
// expects from every other import format (AIKEN/Blackboard/Respondus),
// reusing `rowResults` (validateQuestionRows's output) rather than
// re-validating. `options`/`correctLabels` are derived best-effort even for
// invalid rows, purely for display -- `issues` (from rowResults) is what
// actually drives invalid-row styling/submit-blocking, unchanged from
// today. Unlike the other formats, CSV rows already carry their own
// `difficulty` -- QuestionImportPreviewTable renders it read-only.
export function buildCsvPreviewQuestions (headers, rows, rowResults) {
  return rows.map((row, index) => {
    const rowHeaders = headers ?? Object.keys(row)
    const normalizedRow = normalizeRow(row, rowHeaders)

    const { options: optionTexts } = extractOptions(normalizedRow)
    const options = optionTexts.map((text, optionIndex) => ({
      label: String.fromCharCode(65 + optionIndex),
      text,
    }))

    const correctLabels = String(normalizedRow.correct ?? '')
      .split(',')
      .map((part) => part.trim().toUpperCase())
      .filter((label) => label.length === 1 && /[A-Z]/.test(label))

    return {
      row: rowResults[index]?.rowNumber ?? index + 2,
      questionText: String(normalizedRow.prompt ?? '').trim(),
      questionType: 'mc',
      options,
      correctLabels,
      difficulty: String(normalizedRow.difficulty ?? '').trim().toLowerCase(),
      labels: parseLabelsCell(normalizedRow.labels),
      issues: rowResults[index]?.errors ?? [],
      warnings: [],
    }
  })
}
