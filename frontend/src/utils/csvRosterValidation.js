const REQUIRED_COLUMNS = ['student_number', 'first_name', 'last_name', 'email']
const STUDENT_NUMBER_PATTERN = /^\d{8}$/
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// Single source of truth for "is this field missing, or present but the
// wrong format" so validateRosterRows (CSV import) and getRosterFieldErrors
// (manual Add a Student form) can't independently drift on which fields are
// required or what counts as a valid student_number/email — they render
// different message wording on purpose (CSV mirrors the backend's snake_case
// messages, the manual form uses humanized labels), but both derive that
// decision from here.
function fieldStatus (field, rawValue) {
  const value = String(rawValue ?? '').trim()
  if (!value) return 'missing'
  if (field === 'student_number' && !STUDENT_NUMBER_PATTERN.test(value)) return 'invalid'
  if (field === 'email' && !EMAIL_PATTERN.test(value)) return 'invalid'
  return null
}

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
// header row. Blank names are excluded — two blank headers aren't a
// meaningful "duplicate" to report and are already covered by the missing
// required column check.
export function getDuplicateHeaders (headers) {
  const normalized = headers.map(normalizeHeaderName)
  const duplicates = new Set(
    normalized.filter((name, index) => name !== '' && normalized.indexOf(name) !== index)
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

// existingRoster is the offering's current roster (as returned by
// fetchRoster: [{ student_number, email }, ...]). Rows that match an
// already-enrolled student are flagged the same way the backend's
// validate_enrollment_rows() rejects them, so the preview does not claim a
// CSV is "ready to import" when the server would reject it.
export function validateRosterRows (rows, headers, existingRoster = []) {
  const seenNumbers = new Set()
  const seenEmails = new Set()
  const enrolledNumbers = new Set(
    existingRoster.map((student) => String(student.student_number ?? '').trim())
  )
  const enrolledEmails = new Set(
    existingRoster.map((student) => String(student.email ?? '').trim().toLowerCase())
  )

  return rows.map((row, index) => {
    const rowNumber = index + 2
    const errors = []
    const rowHeaders = headers ?? Object.keys(row)
    const normalizedRow = normalizeRow(row, rowHeaders)

    REQUIRED_COLUMNS.forEach((column) => {
      if (fieldStatus(column, normalizedRow[column]) === 'missing') {
        errors.push(`Missing required field: ${column}`)
      }
    })

    const studentNumber = String(normalizedRow.student_number ?? '').trim()
    if (fieldStatus('student_number', studentNumber) === 'invalid') {
      errors.push('student_number must be an 8-digit number')
    }

    const email = String(normalizedRow.email ?? '').trim()
    if (fieldStatus('email', email) === 'invalid') {
      errors.push('Invalid email address')
    }

    if (studentNumber) {
      if (seenNumbers.has(studentNumber)) {
        errors.push('Duplicate student_number in CSV file')
      }
      seenNumbers.add(studentNumber)

      if (enrolledNumbers.has(studentNumber)) {
        errors.push('Student is already on this roster')
      }
    }

    const normalizedEmail = email.toLowerCase()
    if (normalizedEmail) {
      if (seenEmails.has(normalizedEmail)) {
        errors.push('Duplicate email in CSV file')
      }
      seenEmails.add(normalizedEmail)

      if (!enrolledNumbers.has(studentNumber) && enrolledEmails.has(normalizedEmail)) {
        errors.push('Email already in use by a different student')
      }
    }

    return { rowNumber, data: row, errors }
  })
}

// Same field-format rules as validateRosterRows (via fieldStatus), keyed by
// field name instead of a flat list, so the manual "Add a Student" form can
// show each message under its own input instead of one joined banner. The
// wording here is intentionally humanized ("student number" vs the CSV
// path's snake_case "student_number", which mirrors the backend) — only the
// missing/invalid decision is shared, not the message text. Cross-row
// duplicate checks are intentionally omitted since a single manual entry has
// no other rows to collide with.
const FIELD_LABELS = {
  student_number: 'student number',
  first_name: 'first name',
  last_name: 'last name',
  email: 'email',
}

export function getRosterFieldErrors (row) {
  const errors = {}

  REQUIRED_COLUMNS.forEach((field) => {
    const status = fieldStatus(field, row[field])
    if (status === 'missing') {
      errors[field] = `Missing required field: ${FIELD_LABELS[field]}`
    } else if (status === 'invalid') {
      errors[field] = field === 'email'
        ? 'Invalid email address'
        : `${FIELD_LABELS[field]} must be an 8-digit number`
    }
  })

  return errors
}

// Maps a FastAPI/Pydantic 422 response (detail: [{loc: [...], msg}]) to the
// same field-keyed shape as getRosterFieldErrors, so a validation error that
// somehow reaches the backend despite passing client-side checks still
// renders under the right input instead of falling back to a generic banner.
const ROSTER_FIELDS = ['student_number', 'first_name', 'last_name', 'email']

export function mapRosterFieldErrorsFromResponse (err) {
  const detail = err?.response?.data?.detail
  if (!Array.isArray(detail)) return null

  const fieldErrors = {}
  for (const item of detail) {
    const field = item?.loc?.[item.loc.length - 1]
    if (ROSTER_FIELDS.includes(field) && typeof item.msg === 'string') {
      fieldErrors[field] = item.msg
    }
  }

  return Object.keys(fieldErrors).length ? fieldErrors : null
}
