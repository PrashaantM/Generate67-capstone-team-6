import React, { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  createExam,
  fetchExamById,
  fetchExams,
  getBackendErrorMessage,
  updateExam,
} from '../api/client'
import {
  fetchCourseOfferings,
  fetchCourses,
} from '../api/courses'
import ExamWizardSteps from '../components/exams/ExamWizardSteps'
import ExamSettingsForm, {
  getTomorrowDateString,
  isBeforeTomorrow,
  normalizeExamDateValue,
} from '../components/exams/ExamSettingsForm'
import styles from './ExamListView.module.css'

const WIZARD_STEPS = [
  { key: 'details', label: 'Exam Details' },
  { key: 'select', label: 'Select Questions' },
  { key: 'review', label: 'Order & Marks' },
]

function getErrorMessage (error) {
  return getBackendErrorMessage(error, error.message || 'Unable to complete the request. Please try again.')
}

export default function ExamCreatePage ({ mode = 'create' }) {
  const navigate = useNavigate()
  const { examId } = useParams()
  const isEditMode = mode === 'edit'
  const metadataExamId = isEditMode ? examId : null
  const tomorrowDate = getTomorrowDateString()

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
        const [coursesResponse, examResponse, examsResponse] = await Promise.all([
          fetchCourses(),
          isEditMode ? fetchExamById(metadataExamId) : Promise.resolve(null),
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

        let nextOfferingOptions = ownedOfferings

        if (isEditMode && examResponse?.data) {
          const exam = examResponse.data
          const currentOfferingId = Number(exam.offering_id)

          if (
            currentOfferingId &&
            !nextOfferingOptions.some(offering => Number(offering.offering_id) === currentOfferingId)
          ) {
            nextOfferingOptions = [
              ...nextOfferingOptions,
              {
                offering_id: currentOfferingId,
                course_id: exam.course_id,
              },
            ]
          }

          setOfferingOptions(nextOfferingOptions)
          setForm({
            offering_id: String(exam.offering_id || ''),
            exam_title: exam.exam_title || '',
            exam_date: normalizeExamDateValue(exam.exam_date || '', tomorrowDate),
            instructions: exam.instructions || '',
            total_marks: String(exam.total_marks ?? 0),
          })
          return
        }

        setOfferingOptions(nextOfferingOptions)

        if (nextOfferingOptions.length > 0) {
          setForm(current => ({
            ...current,
            offering_id: String(nextOfferingOptions[0].offering_id),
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
  }, [metadataExamId, isEditMode, tomorrowDate])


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

    if (!isEditMode && (!offeringId || Number.isNaN(offeringId))) {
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
          title.toLocaleLowerCase() &&
        String(exam.exam_id) !== String(metadataExamId)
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
      exam_title: title,
      exam_date: form.exam_date || null,
      instructions: form.instructions.trim() || null,
      total_marks: totalMarks,
    }

    if (!isEditMode) {
      payload.offering_id = offeringId
    }

    try {
      if (isEditMode) {
        await updateExam(metadataExamId, payload)
        navigate('/exams')
        return
      }

      const response = await createExam(payload)
      navigate(`/exams/${response.data.exam_id}/build`)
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
          <p className={styles.eyebrow}>Exam Management</p>
          <h1>{isEditMode ? 'Edit Exam Metadata' : 'Create New Exam'}</h1>
          <p className={styles.description}>
            Set exam metadata first, then continue into the builder to select questions.
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.secondary}
            onClick={() => navigate('/exams')}
          >
            Back to Exams
          </button>
        </div>
      </div>

      {!isEditMode && (
        <ExamWizardSteps activeStep="details" steps={WIZARD_STEPS} />
      )}

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <section className={styles.panel} aria-labelledby="create-exam-heading">
        <div className={styles.toolbar}>
          <div>
            <h2 id="create-exam-heading">Exam Details</h2>
            <p className={styles.muted}>
              Draft details can be adjusted before building exam questions.
            </p>
          </div>
        </div>

        {loading ? (
          <p className={styles.muted}>Loading exam context...</p>
        ) : (
          <form className={styles.form} onSubmit={handleSubmit}>
            <label className={styles.field} htmlFor="offering-id">
              Course Offering
              <select
                id="offering-id"
                className={styles.input}
                value={form.offering_id}
                onChange={event => updateField('offering_id', event.target.value)}
                disabled={isEditMode}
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
              {isEditMode && (
                <span className={styles.muted}>
                  Offering cannot be changed after exam creation.
                </span>
              )}
            </label>

            <label className={styles.field} htmlFor="total-marks">
              Initial Total Marks
              <input
                id="total-marks"
                className={styles.input}
                type="number"
                min="0"
                step="0.5"
                value={form.total_marks}
                onChange={event => updateField('total_marks', event.target.value)}
              />
            </label>

            <ExamSettingsForm
              examTitle={form.exam_title}
              examDate={form.exam_date}
              instructions={form.instructions}
              tomorrowDate={tomorrowDate}
              onTitleChange={value => updateField('exam_title', value)}
              onDateChange={updateExamDate}
              onInstructionsChange={value => updateField('instructions', value)}
            />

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
                {saving
                  ? 'Saving...'
                  : isEditMode
                    ? 'Save Metadata'
                    : 'Create Draft and Build'}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  )
}
