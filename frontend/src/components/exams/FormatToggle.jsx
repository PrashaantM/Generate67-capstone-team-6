import React from 'react'
import styles from './FormatToggle.module.css'

// A compact two-way PDF/Docx switch -- shared by every export action on the
// Exports page (Export Original, Export Selected, Export All) so picking a
// format is one small control next to the button instead of two separate
// buttons per format.
export default function FormatToggle ({ value, onChange, label = 'Export format', disabled = false }) {
  return (
    <div className={styles.toggle} role="radiogroup" aria-label={label}>
      {['pdf', 'docx'].map((format) => (
        <button
          key={format}
          type="button"
          role="radio"
          aria-checked={value === format}
          className={`${styles.option} ${value === format ? styles.optionActive : ''}`}
          disabled={disabled}
          onClick={() => onChange(format)}
        >
          {format.toUpperCase()}
        </button>
      ))}
    </div>
  )
}
