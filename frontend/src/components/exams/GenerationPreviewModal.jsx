import React from 'react'
import DifficultyBadge from '../questions/DifficultyBadge'
import styles from './ExamAutoGenerationPanel.module.css'

export default function GenerationPreviewModal({
  preview,
  loading,
  onClose,
  onConfirm,
}) {
  if (!preview && !loading) {
    return null
  }

  return (
    <div className={styles.modalBackdrop} role="presentation">
      <div
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="preview-title"
      >
        <div className={styles.modalHeader}>
          <h3 id="preview-title">Generation Preview</h3>
          <button type="button" className={styles.secondary} onClick={onClose}>
            Close
          </button>
        </div>

        {loading ? (
          <p>Generating preview...</p>
        ) : (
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
                      <DifficultyBadge difficulty={question.difficulty} />
                      {' · '}
                      {question.marks} marks
                      {question.is_mandatory ? ' · mandatory' : ''}
                    </li>
                  ))}
                </ul>
              </>
            )}

            <div className={styles.actions}>
              <button
                type="button"
                className={styles.primary}
                onClick={onConfirm}
                disabled={!preview.is_valid}
              >
                Generate exam draft
              </button>
              <button type="button" className={styles.secondary} onClick={onClose}>
                Back to configuration
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
