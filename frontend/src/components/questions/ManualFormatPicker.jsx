import React from 'react'
import styles from './ManualFormatPicker.module.css'

export const MANUAL_FORMAT_OPTIONS = [
  { value: 'aiken', label: 'AIKEN' },
  { value: 'blackboard', label: 'Blackboard' },
  { value: 'respondus', label: 'Respondus' },
]

// Shown when client-side format detection can't tell AIKEN/Blackboard/
// Respondus apart for a .txt-like file -- the user picks one manually
// before a preview can be generated.
export default function ManualFormatPicker ({ manualFormat, onSelect, disabled = false }) {
  return (
    <div className={styles.noteBox} role="alert">
      <strong>Could not automatically detect this file&apos;s format.</strong>
      <p className={styles.manualFormatPrompt}>
        Please choose the format that matches this file:
      </p>
      <div
        className={styles.manualFormatChoices}
        role="radiogroup"
        aria-label="Select the import format"
      >
        {MANUAL_FORMAT_OPTIONS.map((option) => (
          <label key={option.value} className={styles.manualFormatOption}>
            <input
              type="radio"
              name="manual-format"
              value={option.value}
              checked={manualFormat === option.value}
              onChange={() => onSelect(option.value)}
              disabled={disabled}
            />
            {option.label}
          </label>
        ))}
      </div>
    </div>
  )
}
