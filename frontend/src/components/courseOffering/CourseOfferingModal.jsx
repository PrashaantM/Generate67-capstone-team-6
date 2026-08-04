import React, { useEffect, useRef, useState } from 'react'
import MiniCalendar from '../common/MiniCalendar'
import { fetchTermTemplates } from '../../api/courses'
import styles from './CourseOfferingModal.module.css'

const TERM_SELECT_OPTIONS = [
  { value: 'Winter Term 1', label: 'Winter Term 1' },
  { value: 'Winter Term 2', label: 'Winter Term 2' },
  { value: 'Summer Term 1', label: 'Summer Term 1' },
  { value: 'Summer Term 2', label: 'Summer Term 2' },
  { value: 'Summer Term 1 and Summer Term 2', label: 'Summer Term 1 + 2' },
]

const SUMMER_TERMS = new Set([
  'Summer Term 1',
  'Summer Term 2',
  'Summer Term 1 and Summer Term 2',
])

// Deliberately avoids the word "term" — this hint is rendered inside the
// Year <label>, and tests locate the Term <select> via getByLabelText(/term/i);
// that regex would otherwise also match this label's accessible text.
function yearFieldHint(term, year) {
  const numericYear = Number(year)
  const hasYear = Number.isFinite(numericYear) && numericYear > 0

  if (SUMMER_TERMS.has(term)) {
    return hasYear
      ? `Runs within calendar year ${numericYear}.`
      : 'Enter the calendar year this offering runs in.'
  }

  return hasYear
    ? `Winter session start year — January dates fall in ${numericYear + 1}.`
    : "Enter the Winter session's September start year (January dates fall in the following year)."
}

function buildInitialForm(offering) {
  return {
    section: offering?.section || '',
    term: offering?.term || '',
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
  const [templates, setTemplates] = useState([])
  // For a brand-new offering, changing the year should auto-fill dates for
  // whichever term is already selected. For an existing offering, its
  // recorded dates shouldn't be overwritten until the instructor explicitly
  // picks a (possibly different) term.
  const [termTouched, setTermTouched] = useState(!offering)
  const isEditing = Boolean(offering)
  const currentYear = new Date().getFullYear()
  // Guards against two races on the year request: a response arriving after
  // the user has since picked a term (stale closure), and an older year's
  // request resolving after a newer one (out-of-order response).
  const latestRequestIdRef = useRef(0)

  // Offerings created before this dropdown existed (or seeded with an
  // arbitrary term string) may not match one of the 5 canonical options —
  // show the true stored value instead of silently coercing it.
  const termOptions = !form.term || TERM_SELECT_OPTIONS.some((option) => option.value === form.term)
    ? TERM_SELECT_OPTIONS
    : [{ value: form.term, label: `${form.term} (as recorded)` }, ...TERM_SELECT_OPTIONS]

  useEffect(() => {
    loadTemplates(form.year)
    // Only ever run once, for offerings that already have a year on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Applies template dates off the latest term/templates in state, rather
  // than a value closed over when a fetch started, so a term picked while a
  // request is still in flight still gets its dates once it resolves.
  useEffect(() => {
    if (!termTouched || !form.term) return
    applyTemplateDates(form.term, templates)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templates, form.term, termTouched])

  function applyTemplateDates(term, templateList) {
    const template = templateList.find((entry) => entry.term === term)
    if (!template) return
    setForm((current) => ({ ...current, start_date: template.start_date, end_date: template.end_date }))
  }

  async function loadTemplates(year) {
    const numericYear = Number(year)
    if (!numericYear || Number.isNaN(numericYear)) return

    const requestId = ++latestRequestIdRef.current
    try {
      const response = await fetchTermTemplates(numericYear)
      if (requestId !== latestRequestIdRef.current) return // superseded by a newer year request
      setTemplates(response.data)
    } catch {
      // Auto-fill is a convenience on top of manual date entry — if the
      // lookup fails, the instructor can still type dates in directly.
      if (requestId !== latestRequestIdRef.current) return
      setTemplates([])
    }
  }

  function updateForm(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  function handleTermChange(term) {
    setTermTouched(true)
    updateForm('term', term)
  }

  function handleSubmit(event) {
    event.preventDefault()

    onSubmit({
      course_id: Number(courseId),
      term: form.term,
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
          <label>
            Term
            <select
              className={styles.textInput}
              value={form.term}
              onChange={(event) => handleTermChange(event.target.value)}
              required
            >
              <option value="" disabled>Select a term</option>
              {termOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>

          <label>
            Year
            <input
              className={styles.textInput}
              type="number"
              min={isEditing ? '2000' : currentYear}
              max="2100"
              value={form.year}
              onChange={(event) => updateForm('year', event.target.value)}
              onBlur={(event) => loadTemplates(event.target.value)}
              required
            />
            <span className={styles.fieldHint}>{yearFieldHint(form.term, form.year)}</span>
          </label>

          <label>
            Section
            <input
              className={styles.textInput}
              value={form.section}
              onChange={(event) => updateForm('section', event.target.value)}
              placeholder="001"
              required
            />
          </label>

          <label>
            Start date
            <MiniCalendar
              value={form.start_date}
              onChange={(value) => updateForm('start_date', value)}
            />
          </label>

          <label>
            End date
            <MiniCalendar
              value={form.end_date}
              onChange={(value) => updateForm('end_date', value)}
              min={form.start_date || undefined}
            />
          </label>

          {error && <p className={styles.error} role="alert">{error}</p>}

          <div className={styles.modalActions}>
            <button type="button" className={styles.secondaryButton} onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className={styles.primaryButton} disabled={saving || !form.term}>
              {saving ? 'Saving...' : isEditing ? 'Save Offering' : 'Create Offering'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
