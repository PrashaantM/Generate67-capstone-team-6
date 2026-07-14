import React from 'react'
import Modal from '../common/Modal'
import styles from './ExamAutoGenerationPanel.module.css'

export default function GenerationPreviewModal({
  preview,
  loading,
  onClose,
  onConfirm,
}) {
  const open = Boolean(preview || loading)

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Generation Preview"
      wide
      footer={
        !loading && preview && (
          <>
            <button type="button" className={styles.secondary} onClick={onClose}>
              Back to configuration
            </button>
            <button
              type="button"
              className={styles.primary}
              onClick={onConfirm}
              disabled={!preview.is_valid}
            >
              Generate exam draft
            </button>
          </>
        )
      }
    >
      {loading ? (
        <p>Generating preview...</p>
      ) : preview ? (
        <>
          <p>
            {preview.is_valid
              ? 'This configuration can generate an exam draft.'
              : 'Fix the issues below before generating.'}
          </p>

          <p className={styles.meta}>
            {preview.total_questions} questions · {preview.total_marks} marks
          </p>

          {(preview.errors?.length > 0 || preview.warnings?.length > 0) && (
            <div className={styles.inlineErrors}>
              {preview.errors?.length > 0 && (
                <>
                  <strong>Errors</strong>
                  <ul>
                    {preview.errors.map((message) => (
                      <li key={message}>{message}</li>
                    ))}
                  </ul>
                </>
              )}
              {preview.warnings?.length > 0 && (
                <>
                  <strong>Warnings</strong>
                  <ul>
                    {preview.warnings.map((message) => (
                      <li key={message}>{message}</li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}

          {preview.sample_questions?.length > 0 && (
            <>
              <h4>Sample selection</h4>
              <ul className={styles.previewList}>
                {preview.sample_questions.map((question) => (
                  <li key={question.question_id}>
                    {question.question_text || `Question #${question.question_id}`}
                    {' · '}
                    {question.difficulty}
                    {' · '}
                    {question.marks} marks
                    {question.is_mandatory ? ' · mandatory' : ''}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      ) : null}
    </Modal>
  )
}
