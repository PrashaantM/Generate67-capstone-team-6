import React from 'react'
import Modal from '../common/Modal'
import DifficultyBadge from '../questions/DifficultyBadge'
import ExamFrontPage from './ExamFrontPage'
import styles from '../../pages/ExamDetailPage.module.css'

export default function FinalizeExamModal ({
  open,
  exam,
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
      xwide
      footer={(
        <div className={styles.finalizeFooter}>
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
          <div className={styles.finalizeFooterButtons}>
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
          </div>
        </div>
      )}
    >
      {/* A gray document-viewer canvas around a fixed-width white page --
          the same "page on a dark backdrop" look a PDF viewer or Google
          Docs uses, so the preview reads as the actual printed exam rather
          than another app panel. */}
      <div className={styles.finalizeCanvas}>
        <ExamFrontPage
          courseName={exam?.course_name}
          offeringSection={exam?.offering_section}
          offeringTerm={exam?.offering_term}
          offeringYear={exam?.offering_year}
          examTitle={exam?.exam_title}
          examDate={exam?.exam_date}
          totalMarks={targetTotalMarks}
          instructions={exam?.instructions}
        />

        <div className={styles.finalizeQuestionsPage}>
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
        </div>
      </div>
    </Modal>
  )
}
