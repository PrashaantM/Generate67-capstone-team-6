import React, { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { fetchExam } from '../api/exams'
import ExamVariantPanel from '../components/exams/ExamVariantPanel'
import VariantAssignmentPanel from '../components/exams/VariantAssignmentPanel'
import styles from './ExamDetailPage.module.css'

export default function ExamDetailPage() {
  const { examId } = useParams()
  const [exam, setExam] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)

  const loadExam = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const data = await fetchExam(examId)
      setExam(data)
    } catch (err) {
      const detail = err.response?.data?.detail
      setLoadError(typeof detail === 'string' ? detail : 'Failed to load exam')
      setExam(null)
    } finally {
      setLoading(false)
    }
  }, [examId])

  useEffect(() => {
    loadExam()
  }, [loadExam])

  if (loading) {
    return <div className={styles.loading}>Loading exam…</div>
  }

  if (loadError) {
    return <div className={styles.alertError}>{loadError}</div>
  }

  return (
    <div className={styles.page}>
      <header className={styles.pageHeader}>
        <h1 className={styles.title}>{exam.exam_title}</h1>
        <p className={styles.subtitle}>Exam #{exam.exam_id}</p>
        <p className={styles.meta}>
          Status:{' '}
          <span className={exam.status === 'finalized' ? styles.statusFinalized : styles.statusDraft}>
            {exam.status}
          </span>
          {exam.exam_date ? ` · Date: ${new Date(exam.exam_date).toLocaleDateString()}` : ''}
        </p>
      </header>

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
