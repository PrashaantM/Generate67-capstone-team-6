import React from 'react'
import styles from './CollapsibleSection.module.css'

export default function CollapsibleSection ({ title, defaultOpen = true, children }) {
  return (
    <details className={styles.section} open={defaultOpen}>
      <summary className={styles.summary}>{title}</summary>
      <div className={styles.content}>{children}</div>
    </details>
  )
}
