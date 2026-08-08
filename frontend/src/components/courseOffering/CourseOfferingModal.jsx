import React, { useEffect, useRef, useState } from 'react'
import MiniCalendar from '../common/MiniCalendar'
import {
  fetchNextCourseOfferingSection,
  fetchTermTemplates,
} from '../../api/courses'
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
  const [nextSection, setNextSection] = useState('')
  const [loadingSection, setLoadingSection] = useState(false)

  const isEditing = Boolean(offering)
  const currentYear = new Date().getFullYear()

  // Mirrors of state kept in sync synchronously — not via useEffect, which
  // would lag a render behind — so the async lookup and submit flows always
  // read the truly latest values instead of ones captured in a stale
  // closure from when they started. None of these drive rendering directly,
  // so plain refs (not state) are enough.
  const formRef = useRef(form)

  // For a brand-new offering, changing the year should auto-fill dates for
  // whichever term is already selected. For an existing offering, its
  // recorded dates shouldn't be overwritten until the instructor explicitly
  // picks a (possibly different) term or edits the year themselves.
  const termTouchedRef = useRef(!offering)
  const templatesRef = useRef([])
  const latestRequestIdRef = useRef(0)
  const latestSectionRequestIdRef = useRef(0)

  // The most recent in-flight (or just-settled) template lookup. Submitting
  // awaits this so Create/Save can't beat the lookup it just triggered.
  const pendingLoadRef = useRef(null)
  const submittingRef = useRef(false)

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

  function mutateForm(updater) {
    formRef.current = updater(formRef.current)
    setForm(formRef.current)
  }

  function applyTemplateDates(term, templateList) {
    const template = templateList.find((entry) => entry.term === term)
    if (!template) return

    mutateForm((current) => ({
      ...current,
      start_date: template.start_date,
      end_date: template.end_date,
    }))
  }

  async function loadTemplates(year) {
    const numericYear = Number(year)
    if (!numericYear || Number.isNaN(numericYear)) return

    const requestId = ++latestRequestIdRef.current

    const request = (async () => {
      try {
        const response = await fetchTermTemplates(numericYear)

        if (requestId !== latestRequestIdRef.current) return

        templatesRef.current = response.data

        if (termTouchedRef.current && formRef.current.term) {
          applyTemplateDates(
            formRef.current.term,
            response.data,
          )
        }
      } catch {
        // Auto-fill is a convenience on top of manual date entry — if the
        // lookup fails, the instructor can still type dates in directly.
        if (requestId !== latestRequestIdRef.current) return

        templatesRef.current = []
      }
    })()

    pendingLoadRef.current = request

    try {
      await request
    } finally {
      if (pendingLoadRef.current === request) {
        pendingLoadRef.current = null
      }
    }
  }

  async function loadNextSection(term, year) {
    if (isEditing) return

    const numericYear = Number(year)

    if (
      !term
      || !numericYear
      || Number.isNaN(numericYear)
      || numericYear < currentYear
      || numericYear > 2100
    ) {
      latestSectionRequestIdRef.current += 1
      setNextSection('')
      setLoadingSection(false)
      return
    }

    const requestId = ++latestSectionRequestIdRef.current
    setLoadingSection(true)

    try {
      const response = await fetchNextCourseOfferingSection(
        courseId,
        term,
        numericYear,
      )

      if (requestId !== latestSectionRequestIdRef.current) return

      setNextSection(response.data.section)
    } catch {
      if (requestId !== latestSectionRequestIdRef.current) return

      setNextSection('')
    } finally {
      if (requestId === latestSectionRequestIdRef.current) {
        setLoadingSection(false)
      }
    }
  }

  function updateForm(field, value) {
    mutateForm((current) => ({
      ...current,
      [field]: value,
    }))
  }

  function handleTermChange(term) {
    termTouchedRef.current = true
    updateForm('term', term)
    applyTemplateDates(term, templatesRef.current)

    if (!isEditing) {
      loadNextSection(
        term,
        formRef.current.year,
      )
    }
  }

  function handleYearChange(year) {
    // A deliberate year edit means the instructor wants this offering's
    // dates to match the new year, even if they never touch the Term
    // dropdown again — otherwise an edited year can be saved alongside the
    // previous year's dates.
    termTouchedRef.current = true
    updateForm('year', year)

    if (!isEditing) {
      loadNextSection(
        formRef.current.term,
        year,
      )
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()

    if (submittingRef.current) return

    submittingRef.current = true

    try {
      // Create/Save blurs the Year field first, which may have just kicked
      // off a lookup — wait for it so we never submit blank or stale dates.
      if (pendingLoadRef.current) {
        await pendingLoadRef.current
      }

      const latest = formRef.current

      const payload = {
        course_id: Number(courseId),
        term: latest.term,
        year: Number(latest.year),
        start_date: latest.start_date || null,
        end_date: latest.end_date || null,
      }

      if (isEditing) {
        payload.section = latest.section.trim()
      }

      onSubmit(payload)
    } finally {
      submittingRef.current = false
    }
  }

  return (
    <div className={styles.overlay}>
      <div className={styles.modal}>
        <h2>
          {isEditing
            ? 'Edit Course Offering'
            : 'Create Course Offering'}
        </h2>

        <form
          onSubmit={handleSubmit}
          className={styles.form}
        >
          <label>
            Term
            <select
              className={styles.textInput}
              value={form.term}
              onChange={(event) => handleTermChange(event.target.value)}
              required
            >
              <option
                value=""
                disabled
              >
                Select a term
              </option>

              {termOptions.map((option) => (
                <option
                  key={option.value}
                  value={option.value}
                >
                  {option.label}
                </option>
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
              onChange={(event) => handleYearChange(event.target.value)}
              onBlur={(event) => loadTemplates(event.target.value)}
              required
            />

            <span className={styles.fieldHint}>
              {yearFieldHint(
                form.term,
                form.year,
              )}
            </span>
          </label>

          {isEditing ? (
            <label>
              Section
              <input
                className={styles.textInput}
                value={form.section}
                onChange={(event) => updateForm('section', event.target.value)}
                required
              />
            </label>
          ) : (
            <label>
              Section
              <input
                className={styles.textInput}
                value={loadingSection ? 'Loading...' : nextSection}
                placeholder="Select a term and year"
                readOnly
                aria-readonly="true"
              />

              <span className={styles.fieldHint}>
                Section is assigned automatically for this term and year.
              </span>
            </label>
          )}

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

          {error && (
            <p
              className={styles.error}
              role="alert"
            >
              {error}
            </p>
          )}

          <div className={styles.modalActions}>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>

            <button
              type="submit"
              className={styles.primaryButton}
              disabled={saving || !form.term}
            >
              {saving
                ? 'Saving...'
                : isEditing
                  ? 'Save Offering'
                  : 'Create Offering'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
