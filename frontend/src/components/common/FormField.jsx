import React, { useId } from 'react'
import styles from './FormField.module.css'

export default function FormField ({ label, error, hint, children, htmlFor }) {
  const generatedId = useId()
  const fieldId = htmlFor || generatedId
  const child = React.isValidElement(children)
    ? React.cloneElement(children, { id: children.props.id || fieldId })
    : children

  return (
    <div className={styles.field}>
      {label && (
        <label className={styles.label} htmlFor={fieldId}>
          {label}
        </label>
      )}
      {child}
      {hint && !error && <p className={styles.hint}>{hint}</p>}
      {error && <p className={styles.error}>{error}</p>}
    </div>
  )
}
