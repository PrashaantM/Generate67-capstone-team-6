import React from 'react'
import CsvValidationSummary from './CsvValidationSummary'
import styles from './ResultImportValidationSummary.module.css'

function isFileLevelRejection (summary) {
  return (
    summary.rows_total === 0 &&
    summary.rows_accepted === 0 &&
    summary.rows_rejected === 0 &&
    (summary.error_count > 0 || (summary.issues || []).some((issue) => issue.severity === 'error'))
  )
}

function toChecks (summary) {
  if (!summary) return []

  if (isFileLevelRejection(summary)) {
    const checks = [
      {
        status: 'error',
        message: 'Upload rejected before any student rows were parsed.',
      },
    ]
    for (const issue of summary.issues || []) {
      checks.push({
        status: issue.severity === 'error' ? 'error' : 'warn',
        message: issue.message,
      })
    }
    return checks
  }

  const checks = [
    {
      status: summary.rows_accepted > 0 ? 'ok' : 'error',
      message: `Accepted ${summary.rows_accepted} of ${summary.rows_total} student row(s).`,
    },
  ]

  if (summary.rows_rejected > 0) {
    checks.push({
      status: 'error',
      message: `Rejected ${summary.rows_rejected} student row(s).`,
    })
  }

  if (summary.warning_count > 0) {
    checks.push({
      ok: false,
      message: `${summary.warning_count} warning(s) during import.`,
    })
  }

  for (const issue of summary.issues || []) {
    checks.push({
      status: issue.severity === 'error' ? 'error' : 'warn',
      message: issue.message,
    })
  }

  return checks
}

function metaLabel (summary) {
  if (isFileLevelRejection(summary)) {
    return `File rejected · ${summary.error_count} error(s) · ${summary.warning_count} warning(s)`
  }
  return `${summary.rows_accepted} accepted · ${summary.rows_rejected} rejected · ${summary.warning_count} warning(s)`
}

export default function ResultImportValidationSummary ({ summary, title = 'Import validation summary' }) {
  if (!summary) return null

  const checks = toChecks(summary)

  return (
    <section className={styles.panel} aria-labelledby="results-import-validation-heading">
      <h3 id="results-import-validation-heading">{title}</h3>
      <p className={styles.meta}>
        {metaLabel(summary)}
      </p>
      <CsvValidationSummary checks={checks} />
    </section>
  )
}

export { toChecks }
