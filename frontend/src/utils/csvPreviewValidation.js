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

  const hasVariantId = headers.includes('variant_id')
  const hasGenerationId = headers.includes('generation_id')
  checks.push({
    ok: true,
    message: hasVariantId
      ? 'variant_id uniquely identifies the variant; its label and optional generation_id must match.'
      : hasGenerationId
        ? 'generation_id and variant_label identify the generated variant together.'
        : 'Label-only import works only when each variant_label is unique across generations.',
  })

  return checks
}
