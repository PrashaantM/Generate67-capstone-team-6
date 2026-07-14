import React, { useState } from 'react'
import { finalizeExam } from '../../api/exams'
import { getBackendErrorMessage } from '../../api/client'
import ExamExportPanel from './ExamExportPanel'
import ExamVariantPanel from './ExamVariantPanel'
import styles from './ExamGeneratePanel.module.css'

export default function ExamGeneratePanel ({ examId, examStatus, onFinalized }) {
  const [finalizing, setFinalizing] = useState(false)
  const [error, setError] = useState('')

  async function handleFinalize () {
    const confirmed = window.confirm(
      'Finalize this exam? Structural edits will be locked, and this cannot be undone.'
    )
    if (!confirmed) return

    setFinalizing(true)
    setError('')

    try {
      await finalizeExam(examId)
      onFinalized?.()
    } catch (requestError) {
      setError(getBackendErrorMessage(requestError, 'Failed to finalize exam.'))
    } finally {
      setFinalizing(false)
    }
  }

  return (
    <div className={styles.page}>
      {examStatus === 'draft' && (
        <section className={styles.section}>
          <h3>Finalize</h3>
          <p>Finalize this exam to unlock variant generation and exports.</p>
          {error && (
            <p className={styles.errorText} role="alert">{error}</p>
          )}
          <button
            type="button"
            className={styles.primary}
            onClick={handleFinalize}
            disabled={finalizing}
          >
            {finalizing ? 'Finalizing...' : 'Finalize Exam'}
          </button>
        </section>
      )}

      <section className={styles.section}>
        <h3>Variants</h3>
        <ExamVariantPanel examId={examId} examStatus={examStatus} />
      </section>

      <section className={styles.section}>
        <h3>Export</h3>
        <ExamExportPanel examId={examId} />
      </section>
    </div>
  )
}
