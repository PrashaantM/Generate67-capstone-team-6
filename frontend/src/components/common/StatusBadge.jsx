import React from 'react'
import styles from './StatusBadge.module.css'

const STATUS_META = {
  draft: { label: 'Draft', className: styles.draft },
  finalized: { label: 'Finalized', className: styles.finalized },
  published: { label: 'Exported', className: styles.exported },
  results_uploaded: { label: 'Results Uploaded', className: styles.results },
  archived: { label: 'Archived', className: styles.archived },
  active: { label: 'Active', className: styles.finalized },
}

export default function StatusBadge ({ status, label }) {
  const meta = STATUS_META[status] || STATUS_META.draft
  return (
    <span className={`${styles.badge} ${meta.className}`}>
      <span className={styles.dot} />
      {label || meta.label}
    </span>
  )
}
