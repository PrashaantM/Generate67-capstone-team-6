import React from 'react'
import Tooltip from '../common/Tooltip'
import DifficultySelector from './DifficultySelector'
import { isBlockingDuplicate } from '../../utils/duplicateQuestions'
import styles from './QuestionImportPreviewTable.module.css'

// Module-level so the default prop keeps the same identity between renders.
const EMPTY_SKIPPED = new Set()

function importQuestionTypeLabel (questionType) {
  switch (questionType) {
    case 'ma':
      return 'Multi-select'
    case 'tf':
      return 'True / False'
    case 'short_answer':
      return 'Short answer'
    case 'cloze':
      return 'Fill In The Blank'
    case 'mc':
      return 'Multiple choice'
    default:
      return '—'
  }
}

// Respondus-only: builds a tooltip summary of general + per-choice feedback
// for a parsed question, or null if it has none. Other formats never set
// these fields, so this is a no-op for them.
function describeFeedback (question) {
  const parts = []
  if (question.generalFeedbackCorrect) {
    parts.push(`Correct: ${question.generalFeedbackCorrect}`)
  }
  if (question.generalFeedbackIncorrect) {
    parts.push(`Incorrect: ${question.generalFeedbackIncorrect}`)
  }
  for (const option of question.options || []) {
    if (option.feedback) {
      parts.push(`${option.label}: ${option.feedback}`)
    }
  }
  return parts.length > 0 ? parts.join('\n') : null
}

// Shared question-import preview table: one row per located question block,
// used by both the "create a new bank" and "append to an existing bank"
// import flows so a question looks the same regardless of which flow parsed
// it. Every format's parser returns the same row shape (row, questionText,
// options, correctLabels, issues, ...), so this component is format-agnostic.
//
// No supported format carries an in-file difficulty, so the Difficulty column
// is always the editable DifficultySelector used elsewhere.
//
// `duplicates` is one verdict per question, positionally (see
// findDuplicateQuestions). A duplicate is reported in the Issues column
// alongside parse issues and warnings -- it is an issue with the question --
// but unlike a parse failure it does not make the row unimportable: it starts
// excluded and the user can put it back with the Skip toggle.
export default function QuestionImportPreviewTable ({
  questions,
  positionIsLine,
  difficultyForRow,
  onRowDifficultyChange,
  submitting = false,
  duplicates = [],
  skippedNumbers = EMPTY_SKIPPED,
  onToggleSkip,
}) {
  const totalCount = questions.length
  const invalidCount = questions.filter((question) => question.issues.length > 0).length

  return (
    <div className={styles.tableWrapper}>
      <div className={styles.tableScroll}>
        <table className={styles.table}>
          <colgroup>
            <col className={styles.colSkip} />
            <col className={styles.colQuestionNumber} />
            <col className={styles.colType} />
            <col className={styles.colQuestion} />
            <col className={styles.colOptions} />
            <col className={styles.colAnswer} />
            <col className={styles.colPoints} />
            <col className={styles.colFeedback} />
            <col className={styles.colDifficulty} />
            <col className={styles.colIssues} />
          </colgroup>
          <thead>
            <tr>
              <th className={styles.skipHeading}>Skip</th>
              <th><div className={styles.thResizer}>Q#</div></th>
              <th><div className={styles.thResizer}>Type</div></th>
              <th><div className={styles.thResizer}>Question</div></th>
              <th><div className={styles.thResizer}>Options</div></th>
              <th><div className={styles.thResizer}>Answer</div></th>
              <th><div className={styles.thResizer}>Points</div></th>
              <th><div className={styles.thResizer}>Feedback</div></th>
              <th><div className={styles.thResizer}>Difficulty</div></th>
              <th className={styles.stickyIssues}><div className={styles.thResizer}>Issues</div></th>
            </tr>
          </thead>
          <tbody>
            {questions.map((question, questionIndex) => {
              const isInvalid = question.issues.length > 0
              const duplicate = duplicates[questionIndex] ?? null
              const isRedDuplicate = isBlockingDuplicate(duplicate)
              const hasWarning = !isInvalid && question.warnings?.length > 0
              const questionNumber = questionIndex + 1
              // A row that could not be parsed is skipped whatever the user
              // does, so its toggle is fixed on rather than interactive.
              const isSkipped = isInvalid || skippedNumbers.has(questionNumber)
              const feedbackSummary = describeFeedback(question)
              const isFillIn = (question.acceptedAnswers?.length > 0)
                || question.questionType === 'short_answer'
                || question.questionType === 'cloze'
              const rowClassName = [
                isInvalid || isRedDuplicate
                  ? styles.invalidRow
                  : (duplicate || hasWarning) ? styles.warningRow : '',
                isSkipped ? styles.skippedRow : '',
              ].filter(Boolean).join(' ') || undefined
              return (
                <tr key={question.row} className={rowClassName}>
                  <td className={styles.skipCell}>
                    <button
                      type="button"
                      className={isSkipped ? `${styles.skipToggle} ${styles.skipToggleOn}` : styles.skipToggle}
                      aria-pressed={isSkipped}
                      aria-label={`Skip question ${questionNumber}`}
                      disabled={submitting || isInvalid || !onToggleSkip}
                      onClick={() => onToggleSkip?.(questionNumber)}
                    >
                      {isSkipped ? '\u2715' : ''}
                    </button>
                  </td>
                  <td>{questionNumber}</td>
                  <td className={styles.typeCell}>
                    {importQuestionTypeLabel(question.questionType)}
                  </td>
                  <td className={styles.questionCell}>{question.questionText || '—'}</td>
                  <td className={styles.optionsCell}>
                    {isFillIn
                      ? '—'
                      : question.options.length === 0
                        ? '—'
                        : question.options.map((option, index) => (
                          <React.Fragment key={`${index}-${option.label}`}>
                            {index > 0 && ' / '}
                            <span
                              className={
                                question.correctLabels.includes(option.label)
                                  ? styles.correctOption
                                  : undefined
                              }
                            >
                              {option.label}. {option.text}
                            </span>
                          </React.Fragment>
                        ))}
                  </td>
                  <td>
                    {isFillIn
                      ? (question.acceptedAnswers?.length > 0
                        ? question.acceptedAnswers.map((entry, index) => (
                          <React.Fragment key={`${index}-${entry.text}`}>
                            {index > 0 && ' / '}
                            <span className={styles.correctOption}>
                              {entry.blankKey
                                ? `${entry.blankKey}: ${entry.text}`
                                : entry.text}
                            </span>
                          </React.Fragment>
                        ))
                        : '—')
                      : question.correctLabels.length > 0
                        ? question.correctLabels.join(', ')
                        : '—'}
                  </td>
                  <td>{question.points ?? '—'}</td>
                  <td>
                    {feedbackSummary
                      ? (
                        <Tooltip content={feedbackSummary}>
                          <span className={styles.feedbackBadge} aria-label="Has feedback">💬</span>
                        </Tooltip>
                      )
                      : '—'}
                  </td>
                  <td>
                    <DifficultySelector
                      value={difficultyForRow(questionNumber)}
                      onChange={(value) => onRowDifficultyChange(questionNumber, value)}
                      disabled={submitting || isInvalid}
                      ariaLabel={`Difficulty for question ${questionNumber}`}
                      compact
                    />
                  </td>
                  <td
                    className={
                      isInvalid || isRedDuplicate
                        ? `${styles.stickyIssues} ${styles.issueCell}`
                        : (duplicate || hasWarning)
                          ? `${styles.stickyIssues} ${styles.warningCell}`
                          : styles.stickyIssues
                    }
                  >
                    {isInvalid
                      ? `${positionIsLine ? `Line ${question.row}: ` : ''}${question.issues.join('; ')}`
                      : [duplicate?.message, ...(question.warnings ?? [])]
                        .filter(Boolean).join('; ') || '—'}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className={styles.tableMeta}>
        {totalCount} question{totalCount === 1 ? '' : 's'} detected · {invalidCount} invalid
      </p>
    </div>
  )
}
