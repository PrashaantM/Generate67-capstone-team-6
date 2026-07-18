const REQUIRED_COLUMNS = ['student_number', 'first_name', 'last_name', 'email']
const STUDENT_NUMBER_PATTERN = /^\d{8}$/
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function getMissingRosterColumns (headers) {
  return REQUIRED_COLUMNS.filter((column) => !headers.includes(column))
}

export function buildRosterStructuralChecks (headers, rowCount) {
  const checks = []

  checks.push({
    ok: rowCount > 0,
    message: rowCount > 0
      ? `${rowCount} data row(s) found.`
      : 'No data rows found in this file.',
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

export function validateRosterRows (rows) {
  const seenNumbers = new Set()
  const seenEmails = new Set()

  return rows.map((row, index) => {
    const rowNumber = index + 2
    const errors = []

    REQUIRED_COLUMNS.forEach((column) => {
      if (!String(row[column] ?? '').trim()) {
        errors.push(`Missing required field: ${column}`)
      }
    })

    const studentNumber = String(row.student_number ?? '').trim()
    if (studentNumber && !STUDENT_NUMBER_PATTERN.test(studentNumber)) {
      errors.push('student_number must be an 8-digit number')
    }

    const email = String(row.email ?? '').trim()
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
