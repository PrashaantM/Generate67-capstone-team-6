import React from 'react'
import Modal from '../common/Modal'
import DifficultyBadge from '../questions/DifficultyBadge'
import styles from '../../pages/ExamDetailPage.module.css'

export default function FinalizeExamModal ({
  open,
  attachedQuestions,
  totalMarks,
  targetTotalMarks,
  finalizeAcknowledged,
  finalizing,
  onClose,
  onFinalize,
  onAcknowledgeChange,
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Finalize Exam"
      footer={(
        <>
          <button type="button" className={styles.secondary} onClick={onClose} disabled={finalizing}>
            Back to Editing
          </button>
          <button
            type="button"
            className={styles.primary}
            onClick={onFinalize}
            disabled={finalizing || !finalizeAcknowledged}
          >
            {finalizing ? 'Finalizing...' : 'Finalize Exam'}
          </button>
        </>
      )}
    >
      <p>
        <strong>{attachedQuestions.length}</strong> questions, <strong>{totalMarks}</strong> / {targetTotalMarks} marks.
      </p>

      <ol className={styles.previewQuestionList}>
        {attachedQuestions.map(question => (
          <li key={question.exam_question_id}>
            <div className={styles.previewQuestionHeading}>
              <strong>{question.question_number}. {question.question_text}</strong>
              <span>{Number(question.marks)} marks</span>
            </div>
            <p>
              {question.difficulty || (question.labels || []).length > 0 ? (
                <>
                  {question.difficulty && <DifficultyBadge difficulty={question.difficulty} />}
                  {question.difficulty && (question.labels || []).length > 0 ? ' · ' : ''}
                  {(question.labels || []).map(label => label.name).join(' · ')}
                </>
              ) : 'No question metadata'}
              {question.is_mandatory ? ' · Mandatory' : ''}
            </p>
            {question.answer_options?.length > 0 && (
              <ol className={styles.previewOptions}>
                {question.answer_options.map((option, index) => (
                  <li key={`${question.exam_question_id}-${index}`}>
                    <span>{String.fromCharCode(65 + index)}.</span> {option}
                  </li>
                ))}
              </ol>
            )}
          </li>
        ))}
      </ol>

      <div className={styles.finalizeConfirmation}>
      <p>Finalizing is permanent: questions, order, and marks will be locked.</p>
      <label className={styles.acknowledgement}>
        <input
          type="checkbox"
          checked={finalizeAcknowledged}
          onChange={event => onAcknowledgeChange(event.target.checked)}
          disabled={finalizing}
        />
        <span>I reviewed this exam and understand that structural editing will be locked.</span>
      </label>
      </div>
    </Modal>
  )
}
