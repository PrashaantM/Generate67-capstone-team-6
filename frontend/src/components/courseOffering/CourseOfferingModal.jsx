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
  const [sectionLoading, setSectionLoading] = useState(false)
  const [sectionPreviewError, setSectionPreviewError] = useState('')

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
  // The most recent in-flight (or just-settled) template lookup. Submitting
  // awaits this so Create/Save can't beat the lookup it just triggered.
  const latestRequestIdRef = useRef(0)
  const pendingLoadRef = useRef(null)
  const pendingTemplateYearRef = useRef(null)
  const loadedTemplateYearRef = useRef(null)
  // Section previews use a separate request token because changing the year
  // or term can start a new request while the previous response is still in
  // flight. Only the newest response may update the displayed section.
  const latestSectionRequestIdRef = useRef(0)
  const pendingSectionLoadRef = useRef(null)
  const pendingSectionKeyRef = useRef(null)
  const completedSectionKeyRef = useRef(null)
  const submittingRef = useRef(false)

  // Offerings created before this dropdown existed (or seeded with an
  // arbitrary term string) may not match one of the 5 canonical options —
  // show the true stored value instead of silently coercing it.
  const termOptions =
    !form.term ||
    TERM_SELECT_OPTIONS.some((option) => option.value === form.term)
      ? TERM_SELECT_OPTIONS
      : [
          {
            value: form.term,
            label: `${form.term} (as recorded)`,
          },
          ...TERM_SELECT_OPTIONS,
        ]

  useEffect(() => {
    loadTemplates(form.year)

    if (!isEditing) {
      loadNextSection(form.term, form.year)
    }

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
    mutateForm((current) => ({ ...current, start_date: template.start_date, end_date: template.end_date }))
  }

  async function loadTemplates(year) {
  const numericYear = Number(year)

  if (!numericYear || Number.isNaN(numericYear)) {
    return
  }

  // Reuse an existing request for this same year instead of starting a
  // duplicate lookup when clicking Create/Save blurs the Year field.
  if (
    pendingLoadRef.current &&
    pendingTemplateYearRef.current === numericYear
  ) {
    return pendingLoadRef.current
  }

  // Templates for this year have already been loaded. A second blur with
  // the same value should not start another request.
  if (loadedTemplateYearRef.current === numericYear) {
    return
  }

  const requestId = ++latestRequestIdRef.current

  const request = (async () => {
    try {
      const response = await fetchTermTemplates(numericYear)

      if (requestId !== latestRequestIdRef.current) {
        return
      }

      templatesRef.current = response.data
      loadedTemplateYearRef.current = numericYear

      if (termTouchedRef.current && formRef.current.term) {
        applyTemplateDates(
          formRef.current.term,
          response.data
        )
      }
    } catch {
      if (requestId !== latestRequestIdRef.current) {
        return
      }

      templatesRef.current = []
      loadedTemplateYearRef.current = numericYear
    }
  })()

  pendingLoadRef.current = request
  pendingTemplateYearRef.current = numericYear

  try {
    await request
  } finally {
    if (pendingLoadRef.current === request) {
      pendingLoadRef.current = null
      pendingTemplateYearRef.current = null
    }
  }
}

  async function loadNextSection(term, year) {
  if (isEditing) {
    return
  }

  const normalizedTerm = term?.trim()
  const numericYear = Number(year)

  if (
    !normalizedTerm ||
    !numericYear ||
    Number.isNaN(numericYear)
  ) {
    latestSectionRequestIdRef.current += 1
    pendingSectionLoadRef.current = null
    pendingSectionKeyRef.current = null
    completedSectionKeyRef.current = null

    setSectionLoading(false)
    setSectionPreviewError('')

    mutateForm((current) => ({
      ...current,
      section: '',
    }))

    return
  }

  const lookupKey = `${courseId}:${normalizedTerm}:${numericYear}`

  // Reuse an in-flight request for the same combination. This prevents a
  // second Year blur from launching another section lookup.
  if (
    pendingSectionLoadRef.current &&
    pendingSectionKeyRef.current === lookupKey
  ) {
    return pendingSectionLoadRef.current
  }

  // The preview for this exact course/term/year combination has already
  // completed, successfully or unsuccessfully. Do not rerun it merely
  // because clicking Create blurred the Year input again.
  if (completedSectionKeyRef.current === lookupKey) {
    return
  }

  const requestId = ++latestSectionRequestIdRef.current

  setSectionLoading(true)
  setSectionPreviewError('')

  const request = (async () => {
    try {
      const response = await fetchNextCourseOfferingSection(
        courseId,
        normalizedTerm,
        numericYear
      )

      if (requestId !== latestSectionRequestIdRef.current) {
        return
      }

      mutateForm((current) => ({
        ...current,
        section: response.data.section,
      }))

      completedSectionKeyRef.current = lookupKey
    } catch {
      if (requestId !== latestSectionRequestIdRef.current) {
        return
      }

      // The backend creation endpoint remains authoritative and calculates
      // the section inside the creation transaction.
      mutateForm((current) => ({
        ...current,
        section: '',
      }))

      setSectionPreviewError(
        'The section will be assigned automatically when the offering is created.'
      )

      completedSectionKeyRef.current = lookupKey
    } finally {
      if (requestId === latestSectionRequestIdRef.current) {
        setSectionLoading(false)
      }
    }
  })()

  pendingSectionLoadRef.current = request
  pendingSectionKeyRef.current = lookupKey

  try {
    await request
  } finally {
    if (pendingSectionLoadRef.current === request) {
      pendingSectionLoadRef.current = null
      pendingSectionKeyRef.current = null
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

    mutateForm((current) => ({
      ...current,
      term,
      section: isEditing ? current.section : '',
    }))

    applyTemplateDates(term, templatesRef.current)

    if (!isEditing) {
      loadNextSection(term, formRef.current.year)
    }
  }

  function handleYearChange(year) {
    // A deliberate year edit means the instructor wants this offering's
    // dates to match the new year, even if they never touch the Term
    // dropdown again — otherwise an edited year can be saved alongside the
    // previous year's dates.
    termTouchedRef.current = true

    mutateForm((current) => ({
      ...current,
      year,
      section: isEditing ? current.section : '',
    }))

    if (!isEditing) {
      setSectionPreviewError('')
    }
  }

  async function handleYearBlur(year) {
    await Promise.all([
      loadTemplates(year),
      loadNextSection(formRef.current.term, year),
    ])
  }

  async function handleSubmit(event) {
    event.preventDefault()

    if (submittingRef.current) return

    submittingRef.current = true

    try {
      // Create/Save may blur the Year field first, which can start date and
      // section lookups. Wait for both so the form never submits stale dates
      // or displays an obsolete preview while the save begins.
      const pendingRequests = [
        pendingLoadRef.current,
        pendingSectionLoadRef.current,
      ].filter(Boolean)

      if (pendingRequests.length > 0) {
        await Promise.all(pendingRequests)
      }

      const latest = formRef.current

      const payload = {
        course_id: Number(courseId),
        term: latest.term,
        year: Number(latest.year),
        start_date: latest.start_date || null,
        end_date: latest.end_date || null,
      }

      // New sections are generated by the backend inside the creation
      // transaction. Existing offerings retain their recorded section and
      // continue supporting section edits.
      if (isEditing) {
        payload.section = latest.section.trim()
      }

      await onSubmit(payload)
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
              onChange={(event) =>
                handleTermChange(event.target.value)
              }
              required
            >
              <option value="" disabled>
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
              onChange={(event) =>
                handleYearChange(event.target.value)
              }
              onBlur={(event) =>
                handleYearBlur(event.target.value)
              }
              required
            />

            <span className={styles.fieldHint}>
              {yearFieldHint(form.term, form.year)}
            </span>
          </label>

          <label>
            Section
            <input
              className={styles.textInput}
              value={
                sectionLoading
                  ? ''
                  : form.section
              }
              onChange={
                isEditing
                  ? (event) =>
                      updateForm('section', event.target.value)
                  : undefined
              }
              placeholder={
                sectionLoading
                  ? 'Assigning...'
                  : '001'
              }
              readOnly={!isEditing}
              required={isEditing}
              aria-describedby={
                !isEditing
                  ? 'course-offering-section-hint'
                  : undefined
              }
            />

            {!isEditing && (
              <span
                id="course-offering-section-hint"
                className={styles.fieldHint}
              >
                {sectionLoading
                  ? 'Assigning the next available section...'
                  : sectionPreviewError ||
                    'Sections are assigned automatically for the selected course, term, and year.'}
              </span>
            )}
          </label>

          <label>
            Start date
            <MiniCalendar
              value={form.start_date}
              onChange={(value) =>
                updateForm('start_date', value)
              }
            />
          </label>

          <label>
            End date
            <MiniCalendar
              value={form.end_date}
              onChange={(value) =>
                updateForm('end_date', value)
              }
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
              disabled={
                saving ||
                sectionLoading ||
                !form.term ||
                !form.year
              }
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
