import React from 'react'
import DifficultyBadge from '../questions/DifficultyBadge'
import QuestionLabelBadge from '../questions/QuestionLabelBadge'
import Tooltip from '../common/Tooltip'
import styles from './ExamAutoGenerationPanel.module.css'

// The questions currently attached to this exam, with the two properties that
// govern how generation treats them. Both live here and only here: Manual
// Selection decides which questions are on the exam at all, and this decides
// what generation is allowed to do with them.
//
//   Mandatory — always kept, and counted against Questions per exam.
//   Exclude   — never drawn, never counted as available, and never offered
//               back when the exam grows (unlike a question reconciliation
//               parks, which is restored for free).
export default function AutoGenerationQuestionList ({
  questions,
  busyQuestionIds = [],
  onToggleMandatory,
  onToggleExcluded,
}) {
  return (
    <section className={styles.section} aria-labelledby="auto-questions-heading">
      <h3 id="auto-questions-heading">Attached Questions</h3>

      {questions.length === 0 ? (
        <p className={styles.meta}>
          No questions attached yet. Add them in Manual Selection, or generate
          them above.
        </p>
      ) : (
        <div className={styles.questionTableWrap}>
          <table className={styles.questionTable}>
            <thead>
              <tr>
                <th>Question</th>
                <th>Difficulty</th>
                <th>Labels</th>
                <th>Mandatory</th>
                <th>Exclude</th>
              </tr>
            </thead>
            <tbody>
              {questions.map((question) => {
                const busy = busyQuestionIds.includes(question.exam_question_id)
                const excluded = Boolean(question.is_user_excluded)
                return (
                  <tr
                    key={question.exam_question_id}
                    className={excluded ? styles.excludedQuestionRow : undefined}
                  >
                    <td className={styles.questionText}>
                      <strong>{question.question_text}</strong>
                      <span className={styles.meta}>{question.bank_name}</span>
                    </td>
                    <td>
                      {question.difficulty
                        ? <DifficultyBadge difficulty={question.difficulty} />
                        : '—'}
                    </td>
                    <td>
                      <span className={styles.labelList}>
                        {(question.labels || []).length > 0
                          ? question.labels.map((label) => (
                            <QuestionLabelBadge key={label.label_id || label.name} label={label} />
                          ))
                          : '—'}
                      </span>
                    </td>
                    <td className={styles.mandatoryCell}>
                      <Tooltip content={excluded
                        ? 'An excluded question cannot also be required'
                        : 'Always included, and counted against Questions per exam'}>
                        <input
                          type="checkbox"
                          checked={Boolean(question.is_mandatory)}
                          disabled={busy || excluded}
                          onChange={(event) => onToggleMandatory(question, event.target.checked)}
                          aria-label={`Mandatory: ${question.question_text}`}
                        />
                      </Tooltip>
                    </td>
                    <td className={styles.mandatoryCell}>
                      <Tooltip content="Never drawn by auto-generation">
                        <input
                          type="checkbox"
                          checked={excluded}
                          disabled={busy}
                          onChange={(event) => onToggleExcluded(question, event.target.checked)}
                          aria-label={`Exclude: ${question.question_text}`}
                        />
                      </Tooltip>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
