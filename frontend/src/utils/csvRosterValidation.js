const REQUIRED_COLUMNS = ['student_number', 'first_name', 'last_name', 'email']
const STUDENT_NUMBER_PATTERN = /^\d{8}$/
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function normalizeHeaderName (name) {
  return String(name ?? '').trim().toLowerCase()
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

// Builds a row object keyed by the raw header text, matching what
// Papa.parse({ header: true }) produces. Used with Papa.parse({ header: false })
// so exact duplicate headers (e.g. "email","email") are not silently renamed
// by PapaParse before reaching the duplicate-header check below.
export function buildCsvRowFromValues (headers, values) {
  const row = {}
  headers.forEach((header, index) => {
    row[header] = values[index] ?? ''
  })
  return row
}

export function getMissingRosterColumns (headers) {
  const normalized = new Set(headers.map(normalizeHeaderName))
  return REQUIRED_COLUMNS.filter((column) => !normalized.has(column))
}

// Mirrors _parse_csv_rows()'s duplicate_headers check in roster.py: normalized
// (trimmed, lowercased) header names that appear more than once in the raw
// header row.
export function getDuplicateHeaders (headers) {
  const normalized = headers.map(normalizeHeaderName)
  const duplicates = new Set(
    normalized.filter((name, index) => normalized.indexOf(name) !== index)
  )
  return Array.from(duplicates).sort()
}

export function buildRosterStructuralChecks (headers, rowCount) {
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

  const missingColumns = getMissingRosterColumns(headers)
  checks.push({
    ok: missingColumns.length === 0,
    message: missingColumns.length === 0
      ? 'All required columns are present.'
      : `Missing required column(s): ${missingColumns.join(', ')}.`,
  })

  return checks
}

export function validateRosterRows (rows, headers) {
  const seenNumbers = new Set()
  const seenEmails = new Set()

  return rows.map((row, index) => {
    const rowNumber = index + 2
    const errors = []
    const rowHeaders = headers ?? Object.keys(row)
    const normalizedRow = normalizeRow(row, rowHeaders)

    REQUIRED_COLUMNS.forEach((column) => {
      if (!String(normalizedRow[column] ?? '').trim()) {
        errors.push(`Missing required field: ${column}`)
      }
    })

    const studentNumber = String(normalizedRow.student_number ?? '').trim()
    if (studentNumber && !STUDENT_NUMBER_PATTERN.test(studentNumber)) {
      errors.push('student_number must be an 8-digit number')
    }

    const email = String(normalizedRow.email ?? '').trim()
    if (email && !EMAIL_PATTERN.test(email)) {
      errors.push('Invalid email address')
    }

    if (studentNumber) {
      if (seenNumbers.has(studentNumber)) {
        errors.push('Duplicate student_number in CSV file')
      }
      seenNumbers.add(studentNumber)
    }

    const normalizedEmail = email.toLowerCase()
    if (normalizedEmail) {
      if (seenEmails.has(normalizedEmail)) {
        errors.push('Duplicate email in CSV file')
      }
      seenEmails.add(normalizedEmail)
    }

    return { rowNumber, data: row, errors }
  })
}
