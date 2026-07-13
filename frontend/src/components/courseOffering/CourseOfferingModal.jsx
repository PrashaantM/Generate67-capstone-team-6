import React, { useState } from 'react'
import styles from '../../pages/CourseDetail.module.css'

const TERM_OPTIONS = [
  'Winter Term 1',
  'Winter Term 2',
  'Summer Term 1',
  'Summer Term 2',
]

function getInitialTerms(offering) {
  if (!offering?.term) return []
  return TERM_OPTIONS.filter((term) => offering.term.includes(term))
}

function buildInitialForm(offering) {
  return {
    section: offering?.section || '',
    terms: getInitialTerms(offering),
    year: offering?.year ? String(offering.year) : '',
    start_date: offering?.start_date || '',
    end_date: offering?.end_date || '',
  }
}

export default function CourseOfferingModal({
  courseId,
  offering = null,
  saving,
  error = '',
  onClose,
  onSubmit,
}) {
  const [form, setForm] = useState(() => buildInitialForm(offering))
  const isEditing = Boolean(offering)
  const currentYear = new Date().getFullYear()

  function updateForm(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  function toggleTerm(term) {
    setForm((current) => ({
      ...current,
      terms: current.terms.includes(term)
        ? current.terms.filter((item) => item !== term)
        : [...current.terms, term],
    }))
  }

  function handleSubmit(event) {
    event.preventDefault()

    onSubmit({
      course_id: Number(courseId),
      term: form.terms.join(' and '),
      year: Number(form.year),
      section: form.section.trim(),
      start_date: form.start_date || null,
      end_date: form.end_date || null,
    })
  }

  return (
    <div className={styles.overlay}>
      <div className={styles.modal}>
        <h2>{isEditing ? 'Edit Course Offering' : 'Create Course Offering'}</h2>

        <form onSubmit={handleSubmit} className={styles.form}>
          <fieldset className={styles.termFieldset}>
            <legend>Term</legend>
            {TERM_OPTIONS.map((term) => (
              <label key={term} className={styles.checkboxLabel}>
                <input
                  type="checkbox"
                  checked={form.terms.includes(term)}
                  onChange={() => toggleTerm(term)}
                />
                {term}
              </label>
            ))}
          </fieldset>

          <label>
            Year
            <input
              type="number"
              min={isEditing ? '2000' : currentYear}
              max="2100"
              value={form.year}
              onChange={(event) => updateForm('year', event.target.value)}
              required
            />
          </label>

          <label>
            Section
            <input
              value={form.section}
              onChange={(event) => updateForm('section', event.target.value)}
              placeholder="001"
              required
            />
          </label>

          <label>
            Start date
            <input
              type="date"
              value={form.start_date}
              onChange={(event) => updateForm('start_date', event.target.value)}
            />
          </label>

          <label>
            End date
            <input
              type="date"
              value={form.end_date}
              onChange={(event) => updateForm('end_date', event.target.value)}
            />
          </label>

          {error && <p className={styles.error} role="alert">{error}</p>}

          <div className={styles.modalActions}>
            <button type="button" className={styles.secondaryButton} onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className={styles.primaryButton} disabled={saving || form.terms.length === 0}>
              {saving ? 'Saving...' : isEditing ? 'Save Offering' : 'Create Offering'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}