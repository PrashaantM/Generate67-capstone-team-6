import React, { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { fetchExam, finalizeExam } from '../api/exams'
import { getBackendErrorMessage } from '../api/client'
import ExamVariantPanel from '../components/exams/ExamVariantPanel'
import ExamParametersPanel from '../components/exams/ExamParametersPanel'
import VariantAssignmentPanel from '../components/exams/VariantAssignmentPanel'
import styles from './ExamDetailPage.module.css'

export default function ExamDetailPage() {
  const { examId } = useParams()
  const navigate = useNavigate()
  const [exam, setExam] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [finalizing, setFinalizing] = useState(false)

  const loadExam = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const data = await fetchExam(examId)
      setExam(data)
    } catch (err) {
      setLoadError(getBackendErrorMessage(err, 'Failed to load exam'))
      setExam(null)
    } finally {
      setLoading(false)
    }
  }, [examId])

  useEffect(() => {
    loadExam()
  }, [loadExam])

  async function handleFinalizeExam() {
    const confirmed = window.confirm(
      'Finalize this exam? Structural edits will be locked, and this cannot be undone.'
    )
    if (!confirmed) return

    setFinalizing(true)
    setActionError(null)
    try {
      const updated = await finalizeExam(examId)
      setExam(updated)
    } catch (err) {
      setActionError(getBackendErrorMessage(err, 'Failed to finalize exam.'))
    } finally {
      setFinalizing(false)
    }
  }

  if (loading) {
    return <div className={styles.loading}>Loading exam…</div>
  }

  if (loadError) {
    return <div className={styles.alertError}>{loadError}</div>
  }

  return (
    <div className={styles.page}>
      <header className={styles.pageHeader}>
        <button
          type="button"
          className={styles.backLink}
          onClick={() => navigate('/exams')}
        >
          Back to Exams
        </button>
        <h1 className={styles.title}>{exam.exam_title}</h1>
        <p className={styles.subtitle}>Exam #{exam.exam_id}</p>
        <p className={styles.meta}>
          Status:{' '}
          <span className={exam.status === 'finalized' ? styles.statusFinalized : styles.statusDraft}>
            {exam.status}
          </span>
          {exam.exam_date ? ` · Date: ${new Date(exam.exam_date).toLocaleDateString()}` : ''}
        </p>
        {exam.status === 'draft' && (
          <div className={styles.headerActions}>
            <button
              type="button"
              className={styles.finalizeButton}
              onClick={handleFinalizeExam}
              disabled={finalizing}
            >
              {finalizing ? 'Finalizing…' : 'Finalize Exam'}
            </button>
            <p className={styles.finalizeHint}>
              Finalize this exam to unlock variant generation and student assignments.
            </p>
          </div>
        )}
        {actionError && <div className={styles.alertError}>{actionError}</div>}
      </header>

      <section className={styles.panel}>
        <ExamParametersPanel examId={examId} examStatus={exam.status} />
      </section>

      <section className={styles.panel}>
        <ExamVariantPanel examId={examId} examStatus={exam.status} />
      </section>

      <section className={styles.panel}>
        <VariantAssignmentPanel
          examId={examId}
          offeringId={exam.offering_id}
          examStatus={exam.status}
        />
      </section>
    </div>
  )
}
