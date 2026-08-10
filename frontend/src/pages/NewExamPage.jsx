import React, { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { createExam, getBackendErrorMessage, isDuplicateExamTitleError } from '../api/client'
import Breadcrumbs from '../components/common/Breadcrumbs'
import ExamMetadataForm from '../components/exams/ExamMetadataForm'
import { useSetPageMeta } from '../components/Layout'
import { getTomorrowDateString } from '../utils/examDates'
import styles from './ExamDetailPage.module.css'
import { checkDisplayName } from '../utils/nameValidation'

// Nothing is persisted until the instructor explicitly saves exam details
// here — the exam row is only created on a successful Save. Navigating away
// before that (breadcrumb, back button, another route) leaves no trace,
// unlike the old "create a blank draft on click" flow this replaced.
export default function NewExamPage () {
  const location = useLocation()
  const navigate = useNavigate()
  useSetPageMeta({ hideSidebar: true })

  const offeringId = location.state?.offeringId
  const courseId = location.state?.courseId
  const offeringLabel = location.state?.offeringLabel || ''
  const backTo = courseId ? `/?course=${courseId}` : '/exams'

  const [form, setForm] = useState({ exam_title: '', exam_date: '', instructions: '' })
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')
  // `error` is now only for problems with no field to sit under (the date
  // rule, a failed request); the title reports itself inline.
  const [titleSubmitAttempted, setTitleSubmitAttempted] = useState(false)
  const [titleServerError, setTitleServerError] = useState('')
  const tomorrowDate = getTomorrowDateString()

  if (!offeringId) {
    return <Navigate to="/exams" replace />
  }

  function updateField (field, value) {
    // The server's verdict was about the previous title, so editing it retires
    // the message rather than leaving it to contradict what is now on screen.
    if (field === 'exam_title') setTitleServerError('')
    setForm(current => ({ ...current, [field]: value }))
  }

  function updateExamDate (value) {
    if (value && value < tomorrowDate) {
      setError('Exam date must be tomorrow or later.')
      updateField('exam_date', tomorrowDate)
      return
    }
    setError('')
    updateField('exam_date', value)
  }

  async function handleCreate () {
    if (creating) return

    const title = form.exam_title.trim()
    if (checkDisplayName(title).code !== 'ok') {
      setTitleSubmitAttempted(true)
      return
    }
    if (form.exam_date && form.exam_date < tomorrowDate) {
      setError('Exam date must be tomorrow or later.')
      return
    }

    setCreating(true)
    setError('')
    setTitleServerError('')

    try {
      const response = await createExam({
        offering_id: Number(offeringId),
        exam_title: title,
        exam_date: form.exam_date || null,
        instructions: form.instructions || null,
      })
      navigate(`/exams/${response.data.exam_id}`, { state: { freshlyCreated: true } })
    } catch (err) {
      if (isDuplicateExamTitleError(err)) {
        setTitleServerError(getBackendErrorMessage(err))
      } else {
        setError(getBackendErrorMessage(err, 'Unable to create this exam.'))
      }
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className={styles.page}>
      <Breadcrumbs
        items={
          courseId
            ? [
                { label: 'Back to Course Details', to: backTo },
                { label: 'New Exam' },
              ]
            : [
                { label: 'Exams', to: '/exams' },
                { label: offeringLabel || 'Course', to: backTo },
                { label: 'New Exam' },
              ]
        }
      />
      <div className={styles.titleRow}>
        <h1 className={styles.title}>New Exam</h1>
      </div>

      {error && <p className={styles.error} role="alert">{error}</p>}

      <ExamMetadataForm
        form={form}
        isDraft
        savingMetadata={creating}
        metadataDirty
        totalMarksJustSynced={false}
        totalMarksSyncError=""
        targetTotalMarks={0}
        tomorrowDate={tomorrowDate}
        offeringLabel={offeringLabel}
        onFieldChange={updateField}
        onDateChange={updateExamDate}
        onSave={handleCreate}
        onCancel={() => navigate(backTo)}
        onRetryTotalMarksSync={() => {}}
        saveLabel="Save"
        cancelLabel="Cancel"
        titleSubmitAttempted={titleSubmitAttempted}
        titleServerError={titleServerError}
      />
    </div>
  )
}
