import React from 'react'
import FormField from '../common/FormField'
import styles from './ExamSettingsForm.module.css'

export function isBeforeTomorrow (dateValue, tomorrowDate) {
  return Boolean(dateValue) && dateValue < tomorrowDate
}

export function normalizeExamDateValue (dateValue, tomorrowDate) {
  if (!dateValue) return ''
  return isBeforeTomorrow(dateValue, tomorrowDate) ? tomorrowDate : dateValue
}

export function getTomorrowDateString () {
  const tomorrow = new Date()
  tomorrow.setHours(0, 0, 0, 0)
  tomorrow.setDate(tomorrow.getDate() + 1)
  const year = tomorrow.getFullYear()
  const month = String(tomorrow.getMonth() + 1).padStart(2, '0')
  const day = String(tomorrow.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export default function ExamSettingsForm ({
  examTitle,
  examDate,
  instructions,
  tomorrowDate,
  onTitleChange,
  onDateChange,
  onInstructionsChange,
}) {
  return (
    <div className={styles.group}>
      <FormField label="Exam Title">
        <input
          value={examTitle}
          onChange={event => onTitleChange(event.target.value)}
          placeholder="Example: COSC 499 Midterm Draft"
        />
      </FormField>

      <FormField label="Exam Date">
        <input
          type="date"
          min={tomorrowDate}
          value={normalizeExamDateValue(examDate, tomorrowDate)}
          onChange={event => onDateChange(event.target.value)}
          onBlur={event => onDateChange(event.target.value)}
        />
      </FormField>

      <FormField label="Instructions">
        <textarea
          value={instructions}
          onChange={event => onInstructionsChange(event.target.value)}
          placeholder="Optional exam instructions for students."
          rows={5}
        />
      </FormField>
    </div>
  )
}
