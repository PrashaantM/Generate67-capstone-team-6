import React from 'react'
import Modal from '../common/Modal'
import DifficultyBadge from '../questions/DifficultyBadge'
import styles from './ExamAutoGenerationPanel.module.css'
import previewStyles from '../../pages/ExamDetailPage.module.css'

export default function GenerationPreviewModal ({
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
      footer={!loading && preview ? (
        <>
          <button type="button" className={styles.secondary} onClick={onClose}>
            Back to configuration
          </button>
          <button type="button" className={styles.primary} onClick={onConfirm} disabled={!preview.is_valid}>
            Generate exam
          </button>
        </>
      ) : null}
    >
      {loading ? (
        <p>Generating preview...</p>
      ) : preview ? (
        <>
          <p>
            {preview.is_valid
              ? 'This configuration can generate the exam.'
              : 'Fix the issues below before generating.'}
          </p>
          <p>
            <strong>{preview.total_questions}</strong> questions, <strong>{preview.total_marks}</strong> marks.
          </p>

          {(preview.errors?.length > 0 || preview.warnings?.length > 0) && (
            <div className={styles.inlineErrors}>
              {preview.errors?.length > 0 && <><strong>Errors</strong><ul>{preview.errors.map(message => <li key={message}>{message}</li>)}</ul></>}
              {preview.warnings?.length > 0 && <><strong>Warnings</strong><ul>{preview.warnings.map(message => <li key={message}>{message}</li>)}</ul></>}
            </div>
          )}

          {preview.sample_questions?.length > 0 && (
            <>
              <h4 className={styles.previewHeading}>Selected Questions</h4>
              <ol className={previewStyles.previewQuestionList}>
                {preview.sample_questions.map((question, index) => (
                  <li key={question.question_id}>
                    <div className={previewStyles.previewQuestionHeading}>
                      <strong>{index + 1}. {question.question_text || `Question #${question.question_id}`}</strong>
                      <span>{Number(question.marks)} marks</span>
                    </div>
                    <p>
                      <DifficultyBadge difficulty={question.difficulty} />
                      {question.is_mandatory ? ' · Mandatory' : ''}
                    </p>
                  </li>
                ))}
              </ol>
            </>
          )}
        </>
      ) : null}
    </Modal>
  )
}
