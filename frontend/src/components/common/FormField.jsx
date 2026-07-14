import { useId, Children, isValidElement, cloneElement } from 'react'
import styles from './FormField.module.css'

export default function FormField ({ label, error, hint, children, htmlFor }) {
  const generatedId = useId()
  const fieldId = htmlFor || generatedId
  let idAssigned = false
  const content = Children.map(children, (child) => {
    if (!idAssigned && isValidElement(child)) {
      idAssigned = true
      return cloneElement(child, { id: child.props.id || fieldId })
    }
    return child
  })

  return (
    <div className={styles.field}>
      {label && (
        <label className={styles.label} htmlFor={fieldId}>
          {label}
        </label>
      )}
      {content}
      {hint && !error && <p className={styles.hint}>{hint}</p>}
      {error && <p className={styles.error}>{error}</p>}
    </div>
  )
}
