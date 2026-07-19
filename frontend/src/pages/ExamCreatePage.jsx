import React, { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  createExam,
  fetchExams,
  getBackendErrorMessage,
} from '../api/client'
import {
  fetchCourseOfferings,
  fetchCourses,
} from '../api/courses'
import Breadcrumbs from '../components/common/Breadcrumbs'
import { useSetPageMeta } from '../components/Layout'
import styles from './ExamListView.module.css'

function getErrorMessage (error) {
  return getBackendErrorMessage(error, error.message || 'Unable to complete the request. Please try again.')
}

function formatDateInputValue (date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function getTomorrowDateString () {
  const tomorrow = new Date()
  tomorrow.setHours(0, 0, 0, 0)
  tomorrow.setDate(tomorrow.getDate() + 1)
  return formatDateInputValue(tomorrow)
}

function isBeforeTomorrow (dateValue, tomorrowDate) {
  return Boolean(dateValue) && dateValue < tomorrowDate
}

function normalizeExamDateValue (dateValue, tomorrowDate) {
  if (!dateValue) return ''
  return isBeforeTomorrow(dateValue, tomorrowDate) ? tomorrowDate : dateValue
}

export default function ExamCreatePage () {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const originOfferingId = searchParams.get('offering')
  const tomorrowDate = getTomorrowDateString()

  useSetPageMeta({ hideSidebar: true })

  const [offeringOptions, setOfferingOptions] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [existingExams, setExistingExams] = useState([])

  const [form, setForm] = useState({
    offering_id: '',
    exam_title: '',
    exam_date: '',
    instructions: '',
    total_marks: '0',
  })

  function formatOfferingLabel (offering) {
    const courseLabel = offering.course_code || offering.course_name || `Course #${offering.course_id}`
    const parts = [
      courseLabel,
      offering.term,
      offering.year,
      offering.section ? `Section ${offering.section}` : null,
    ].filter(Boolean)

    return `${parts.join(' · ')} — Offering #${offering.offering_id}`
  }

  useEffect(() => {
    let active = true

    async function loadExamContext () {
      setLoading(true)
      setError('')

      try {
        const [coursesResponse, examsResponse] = await Promise.all([
          fetchCourses(),
          fetchExams(),
        ])

        const courses = coursesResponse.data || []
        setExistingExams(examsResponse.data || [])
        const offeringResponses = await Promise.all(
          courses.map(course => fetchCourseOfferings(course.course_id))
        )

        if (!active) return

        const ownedOfferings = offeringResponses.flatMap((response, index) => {
          const course = courses[index]
          return (response.data || []).map(offering => ({
            ...offering,
            course_code: course.course_code,
            course_name: course.course_name,
          }))
        })

        setOfferingOptions(ownedOfferings)

        const matchingOriginOffering = originOfferingId
          ? ownedOfferings.find(
              offering => String(offering.offering_id) === String(originOfferingId)
            )
          : null

        const defaultOffering = matchingOriginOffering ?? ownedOfferings[0]

        if (defaultOffering) {
          setForm(current => ({
            ...current,
            offering_id: String(defaultOffering.offering_id),
          }))
        }
      } catch (requestError) {
        if (active) setError(getErrorMessage(requestError))
      } finally {
        if (active) setLoading(false)
      }
    }

    loadExamContext()

    return () => {
      active = false
    }
  }, [tomorrowDate, originOfferingId])

  const originOffering = originOfferingId
    ? offeringOptions.find(
        offering => String(offering.offering_id) === String(originOfferingId)
      )
    : null

  function updateField (field, value) {
    setForm(current => ({
      ...current,
      [field]: value,
    }))
  }

  function updateExamDate (value) {
    if (isBeforeTomorrow(value, tomorrowDate)) {
      setError('Exam date must be tomorrow or later.')
      updateField('exam_date', tomorrowDate)
      return
    }

    setError('')
    updateField('exam_date', value)
  }

  async function handleSubmit (event) {
    event.preventDefault()

    if (saving) return

    const offeringId = Number(form.offering_id)
    const totalMarks = Number(form.total_marks || 0)
    const title = form.exam_title.trim()

    if (!offeringId || Number.isNaN(offeringId)) {
      setError('Course offering is required.')
      return
    }

    if (!title) {
      setError('Exam title is required.')
      return
    }

    const duplicateTitle = existingExams.some(
      (exam) =>
        Number(exam.offering_id) === offeringId &&
        String(exam.exam_title || '').trim().toLocaleLowerCase() ===
          title.toLocaleLowerCase()
    )

    if (duplicateTitle) {
      setError(
        `An exam named "${title}" already exists for this course offering. Choose a different title.`
      )
      return
    }

    if (isBeforeTomorrow(form.exam_date, tomorrowDate)) {
      setError('Exam date must be tomorrow or later.')
      return
    }

    if (Number.isNaN(totalMarks) || totalMarks < 0) {
      setError('Total marks cannot be negative.')
      return
    }

    setSaving(true)
    setError('')

    const payload = {
      offering_id: offeringId,
      exam_title: title,
      exam_date: form.exam_date || null,
      instructions: form.instructions.trim() || null,
      total_marks: totalMarks,
    }

    try {
      const response = await createExam(payload)
      navigate(`/exams/${response.data.exam_id}`)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <Breadcrumbs
            items={originOfferingId && originOffering
              ? [
                  { label: 'Courses', to: '/courses' },
                  { label: `${originOffering.term} ${originOffering.year} · Section ${originOffering.section}`, to: `/courses/${originOffering.course_id}?offering=${originOffering.offering_id}` },
                  { label: 'New Exam' },
                ]
              : [
                  { label: 'Exams', to: '/exams' },
                  { label: 'New Exam' },
                ]}
          />
          <p className={styles.eyebrow}>Exam Management</p>
          <h1>Create New Exam</h1>
          <p className={styles.description}>Set the core exam details to get started.</p>
        </div>
      </div>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <section className={styles.panel} aria-labelledby="create-exam-heading">
        <div className={styles.toolbar}>
          <div>
            <h2 id="create-exam-heading">Exam Details</h2>
            <p className={styles.muted}>Add the exam's core details.</p>
          </div>
        </div>

        {loading ? (
          <p className={styles.muted}>Loading exam context...</p>
        ) : (
          <form className={styles.form} onSubmit={handleSubmit}>
            <label className={styles.field} htmlFor="exam-title">
              Exam Title
              <input
                id="exam-title"
                className={styles.input}
                value={form.exam_title}
                onChange={event => updateField('exam_title', event.target.value)}
                placeholder="Example: COSC 499 Midterm Draft"
              />
            </label>

            <label className={styles.field} htmlFor="offering-id">
              Course Offering
              <select
                id="offering-id"
                className={styles.input}
                value={form.offering_id}
                onChange={event => updateField('offering_id', event.target.value)}
              >
                <option value="">Select an offering</option>
                {offeringOptions.map(offering => (
                  <option
                    key={offering.offering_id}
                    value={String(offering.offering_id)}
                  >
                    {formatOfferingLabel(offering)}
                  </option>
                ))}
              </select>
            </label>

            <label className={styles.field} htmlFor="exam-date">
              Exam Date
              <input
                id="exam-date"
                className={styles.input}
                type="date"
                min={tomorrowDate}
                value={normalizeExamDateValue(form.exam_date, tomorrowDate)}
                onChange={event => updateExamDate(event.target.value)}
                onBlur={event => updateExamDate(event.target.value)}
              />
            </label>

            <label className={styles.field} htmlFor="total-marks">
              Target Total Marks
              <input
                id="total-marks"
                className={styles.input}
                type="number"
                min="0"
                step="0.5"
                value={form.total_marks}
                onChange={event => updateField('total_marks', event.target.value)}
              />
              <span className={styles.muted}>
                Assigned question marks are calculated on the Exam Details page against this target.
              </span>
            </label>

            <label className={styles.field} htmlFor="instructions">
              Instructions
              <textarea
                id="instructions"
                className={styles.textarea}
                value={form.instructions}
                onChange={event => updateField('instructions', event.target.value)}
                placeholder="Optional exam instructions for students."
                rows={5}
              />
            </label>

            <div className={styles.formActions}>
              <button
                type="button"
                className={styles.secondary}
                onClick={() => navigate('/exams')}
              >
                Cancel
              </button>

              <button
                type="submit"
                className={styles.primary}
                disabled={saving}
              >
                {saving ? 'Saving...' : 'Create Exam'}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  )
}
