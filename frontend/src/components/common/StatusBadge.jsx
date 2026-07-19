import React from 'react'
import styles from './StatusBadge.module.css'

const STATUS_META = {
  draft: { label: 'Draft', className: styles.draft },
  finalized: { label: 'Finalized', className: styles.finalized },
  published: { label: 'Exported', className: styles.exported },
  results_uploaded: { label: 'Analytics Available', className: styles.results },
  archived: { label: 'Archived', className: styles.archived },
  active: { label: 'Active', className: styles.finalized },
  success: { label: 'Success', className: styles.finalized },
  failed: { label: 'Failed', className: styles.failed },
}

function formatUnknownStatus (status) {
  if (!status) return 'Unknown'
  return String(status)
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase())
}

export default function StatusBadge ({ status, label }) {
  const meta = STATUS_META[status]
  const className = meta ? meta.className : styles.unknown
  const displayLabel = label || meta?.label || formatUnknownStatus(status)

  return (
    <span className={`${styles.badge} ${className}`}>
      <span className={styles.dot} />
      {displayLabel}
    </span>
  )
}
