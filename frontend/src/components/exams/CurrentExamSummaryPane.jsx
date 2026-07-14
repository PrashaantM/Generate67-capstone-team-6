import React from 'react'
import EmptyState from '../common/EmptyState'
import styles from './CurrentExamSummaryPane.module.css'

export default function CurrentExamSummaryPane ({
  attachedQuestions,
  totalMarks,
  draftDirty,
  saving,
  validExamId,
  onMoveQuestion,
  onUpdateMarks,
  onUpdateMandatory,
  onRemoveQuestion,
  onSaveDraft,
}) {
  return (
    <section className={styles.pane} aria-labelledby="current-exam-heading">
      <div className={styles.header}>
        <h2 id="current-exam-heading">Current Exam</h2>
        <span className={styles.summary}>
          {attachedQuestions.length} question{attachedQuestions.length === 1 ? '' : 's'} ·{' '}
          {totalMarks} marks · {draftDirty ? 'Unsaved changes' : 'Saved'}
        </span>
      </div>

      {attachedQuestions.length === 0 ? (
        <EmptyState
          title="No questions yet"
          description="Add questions from the browser to start building this exam draft."
        />
      ) : (
        <ol className={styles.list}>
          {attachedQuestions.map((question, index) => (
            <li key={question.exam_question_id} className={styles.row}>
              <div className={styles.rowHeader}>
                <span className={styles.number}>{question.question_number}</span>
                <strong className={styles.text}>{question.question_text}</strong>
              </div>

              <div className={styles.rowControls}>
                <label className={styles.checkboxField}>
                  <input
                    type="checkbox"
                    checked={Boolean(question.is_mandatory)}
                    aria-label={`Mandatory for ${question.question_text}`}
                    onChange={event =>
                      onUpdateMandatory(question.exam_question_id, event.target.checked)
                    }
                  />
                  Mandatory
                </label>

                <label className={styles.marksField}>
                  Marks
                  <input
                    type="number"
                    min="0.5"
                    step="0.5"
                    value={question.marks}
                    aria-label={`Marks for ${question.question_text}`}
                    onChange={event =>
                      onUpdateMarks(question.exam_question_id, event.target.value)
                    }
                  />
                </label>
              </div>

              <div className={styles.rowActions}>
                <button
                  type="button"
                  className={styles.smallButton}
                  onClick={() => onMoveQuestion(question.exam_question_id, -1)}
                  disabled={saving || index === 0}
                >
                  Move up
                </button>

                <button
                  type="button"
                  className={styles.smallButton}
                  onClick={() => onMoveQuestion(question.exam_question_id, 1)}
                  disabled={saving || index === attachedQuestions.length - 1}
                >
                  Move down
                </button>

                <button
                  type="button"
                  className={styles.dangerButton}
                  onClick={() => onRemoveQuestion(question.exam_question_id)}
                  disabled={saving}
                >
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}

      <div className={styles.footer}>
        <button
          type="button"
          className={styles.primary}
          onClick={() => onSaveDraft()}
          disabled={!validExamId || saving || attachedQuestions.length === 0 || !draftDirty}
        >
          {saving ? 'Saving...' : 'Save Draft'}
        </button>
      </div>
    </section>
  )
}
