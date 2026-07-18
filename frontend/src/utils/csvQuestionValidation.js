const REQUIRED_COLUMNS = ['prompt', 'option_a', 'option_b', 'correct']
const OPTION_COLUMNS = Array.from({ length: 26 }, (_, i) => `option_${String.fromCharCode(97 + i)}`)
const DIFFICULTIES = ['easy', 'medium', 'hard']
const STATUSES = ['draft', 'active', 'archived']

export function getMissingQuestionColumns (headers) {
  return REQUIRED_COLUMNS.filter((column) => !headers.includes(column))
}

export function buildQuestionStructuralChecks (headers, rowCount) {
  const checks = []

  checks.push({
    ok: rowCount > 0,
    message: rowCount > 0
      ? `${rowCount} data row(s) found.`
      : 'No data rows found in this file.',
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

function extractOptionCount (row) {
  let count = 0
  for (const column of OPTION_COLUMNS) {
    if (String(row[column] ?? '').trim()) count += 1
  }
  return count
}

export function validateQuestionRows (rows) {
  return rows.map((row, index) => {
    const rowNumber = index + 2
    const errors = []

    const prompt = String(row.prompt ?? '').trim()
    if (!prompt) errors.push('Missing required field: prompt')

    if (!String(row.option_a ?? '').trim()) errors.push('Missing required field: option_a')
    if (!String(row.option_b ?? '').trim()) errors.push('Missing required field: option_b')

    const optionCount = extractOptionCount(row)

    const correctRaw = String(row.correct ?? '').trim()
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

    const difficulty = String(row.difficulty ?? '').trim().toLowerCase()
    if (difficulty && !DIFFICULTIES.includes(difficulty)) {
      errors.push('difficulty must be easy, medium, or hard')
    }

    const status = String(row.status ?? '').trim().toLowerCase()
    if (status && !STATUSES.includes(status)) {
      errors.push('status must be draft, active, or archived')
    }

    const sourceYear = String(row.source_year ?? '').trim()
    if (sourceYear && !/^\d+$/.test(sourceYear)) {
      errors.push('source_year must be a valid integer')
    }

    return { rowNumber, data: row, errors }
  })
}
