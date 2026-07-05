import React, { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  createExam,
  fetchExamById,
  fetchExams,
  updateExam,
} from '../api/client'
import styles from './ExamListView.module.css'

function getErrorMessage (error) {
  const detail = error.response?.data?.detail

  if (typeof detail === 'string') return detail

  if (Array.isArray(detail)) {
    return detail
      .map(item => item.msg || item.message)
      .filter(Boolean)
      .join(' ')
  }

  return error.message || 'Unable to complete the request. Please try again.'
}

function getTomorrowDateString () {
  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  return tomorrow.toISOString().slice(0, 10)
}

export default function ExamCreatePage ({ mode = 'create' }) {
  const navigate = useNavigate()
  const { examId } = useParams()
  const isEditMode = mode === 'edit'
  const metadataExamId = isEditMode ? examId : null
  const tomorrowDate = getTomorrowDateString()

  const [exams, setExams] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const [form, setForm] = useState({
    offering_id: '',
    exam_title: '',
    exam_date: '',
    instructions: '',
    total_marks: '0',
  })

  const offeringIds = useMemo(() => {
    const ids = [
      ...new Set([
        ...exams.map(exam => exam.offering_id).filter(Boolean),
        form.offering_id ? Number(form.offering_id) : null,
      ].filter(Boolean)),
    ]
    return ids.sort((left, right) => Number(right) - Number(left))
  }, [exams, form.offering_id])

  useEffect(() => {
    let active = true

    async function loadExamContext () {
      setLoading(true)
      setError('')

      try {
        const [examsResponse, examResponse] = await Promise.all([
          fetchExams(),
          isEditMode ? fetchExamById(metadataExamId) : Promise.resolve(null),
        ])

        if (!active) return

        const rows = examsResponse.data || []
        setExams(rows)

        if (isEditMode && examResponse?.data) {
          const exam = examResponse.data

          setForm({
            offering_id: String(exam.offering_id || ''),
            exam_title: exam.exam_title || '',
            exam_date: exam.exam_date || '',
            instructions: exam.instructions || '',
            total_marks: String(exam.total_marks ?? 0),
          })
          return
        }

        const latestOfferingId = [...new Set(rows.map(exam => exam.offering_id).filter(Boolean))]
          .sort((left, right) => Number(right) - Number(left))[0]

        if (latestOfferingId) {
          setForm(current => ({
            ...current,
            offering_id: String(latestOfferingId),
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
  }, [metadataExamId, isEditMode])

  function updateField (field, value) {
    setForm(current => ({
      ...current,
      [field]: value,
    }))
  }

  async function handleSubmit (event) {
    event.preventDefault()

    if (saving) return

    const offeringId = Number(form.offering_id)
    const totalMarks = Number(form.total_marks || 0)
    const title = form.exam_title.trim()

    if (!offeringId || Number.isNaN(offeringId)) {
      setError('Offering ID is required.')
      return
    }

    if (!title) {
      setError('Exam title is required.')
      return
    }

    if (form.exam_date && form.exam_date < tomorrowDate) {
      setError('Exam date cannot be before tomorrow.')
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
              Offering ID
              <select
                id="offering-id"
                className={styles.input}
                value={form.offering_id}
                onChange={event => updateField('offering_id', event.target.value)}
              >
                <option value="">Select an offering</option>
                {offeringIds.map(offeringId => (
                  <option key={offeringId} value={String(offeringId)}>
                    Offering #{offeringId}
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
                value={form.exam_date}
                onChange={event => updateField('exam_date', event.target.value)}
              />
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
