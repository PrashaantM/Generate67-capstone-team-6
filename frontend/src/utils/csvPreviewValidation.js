const REQUIRED_COLUMNS = ['student_number', 'first_name', 'last_name', 'email', 'variant_label']

export function validateCsvPreview (headers, rowCount) {
  const checks = []

  checks.push({
    ok: rowCount > 0,
    message: rowCount > 0
      ? `${rowCount} data row(s) found.`
      : 'No data rows found in this file.',
  })

  const missingColumns = REQUIRED_COLUMNS.filter(column => !headers.includes(column))
  checks.push({
    ok: missingColumns.length === 0,
    message: missingColumns.length === 0
      ? 'All required columns are present.'
      : `Missing required column(s): ${missingColumns.join(', ')}.`,
  })

  const hasQuestionColumn = headers.some(header => /^q\d+$/i.test(header))
  checks.push({
    ok: hasQuestionColumn,
    message: hasQuestionColumn
      ? 'At least one question column (q1, q2, ...) is present.'
      : 'No question columns (q1, q2, ...) were detected.',
  })

  return checks
}
