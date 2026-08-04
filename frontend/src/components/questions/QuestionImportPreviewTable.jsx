import React from 'react'
import DifficultySelector from './DifficultySelector'
import styles from './QuestionImportPreviewTable.module.css'

function importQuestionTypeLabel (questionType) {
  switch (questionType) {
    case 'ma':
      return 'Multi-select'
    case 'tf':
      return 'True / False'
    case 'short_answer':
      return 'Short answer'
    case 'cloze':
      return 'Cloze'
    case 'mc':
      return 'Multiple choice'
    default:
      return '—'
  }
}

// Shared question-import preview table: one row per located question block,
// used by both the "create a new bank" and "append to an existing bank"
// import flows so a question looks the same regardless of which flow parsed
// it. Every format's parser returns the same row shape (row, questionText,
// options, correctLabels, issues, ...), so this component is format-agnostic.
//
// difficultyMode controls the Difficulty column: 'editable' renders the same
// DifficultySelector used elsewhere (AIKEN/Blackboard/Respondus carry no
// in-file difficulty, so the user sets it here); 'readonly' renders the
// row's own `difficulty` field as plain text (the labels-column CSV format
// already carries a difficulty per row, so it isn't editable here).
// showLabelsColumn adds a Labels column (CSV-only, since only that format
// has a `labels` column).
export default function QuestionImportPreviewTable ({
  questions,
  positionIsLine,
  difficultyMode,
  difficultyForRow,
  onRowDifficultyChange,
  submitting = false,
  showLabelsColumn = false,
}) {
  const totalCount = questions.length
  const invalidCount = questions.filter((question) => question.issues.length > 0).length

  return (
    <div className={styles.tableWrapper}>
      <div className={styles.tableScroll}>
        <table className={styles.table}>
          <colgroup>
            <col className={styles.colQuestionNumber} />
            <col className={styles.colType} />
            <col className={styles.colQuestion} />
            <col className={styles.colOptions} />
            <col className={styles.colAnswer} />
            {showLabelsColumn && <col className={styles.colLabels} />}
            <col className={styles.colDifficulty} />
            <col className={styles.colIssues} />
          </colgroup>
          <thead>
            <tr>
              <th><div className={styles.thResizer}>Q#</div></th>
              <th><div className={styles.thResizer}>Type</div></th>
              <th><div className={styles.thResizer}>Question</div></th>
              <th><div className={styles.thResizer}>Options</div></th>
              <th><div className={styles.thResizer}>Answer</div></th>
              {showLabelsColumn && <th><div className={styles.thResizer}>Labels</div></th>}
              <th><div className={styles.thResizer}>Difficulty</div></th>
              <th><div className={styles.thResizer}>Issues</div></th>
            </tr>
          </thead>
          <tbody>
            {questions.map((question, questionIndex) => {
              const isInvalid = question.issues.length > 0
              const hasWarning = !isInvalid && question.warnings?.length > 0
              const questionNumber = questionIndex + 1
              const isFillIn = (question.acceptedAnswers?.length > 0)
                || question.questionType === 'short_answer'
                || question.questionType === 'cloze'
              return (
                <tr
                  key={question.row}
                  className={
                    isInvalid
                      ? styles.invalidRow
                      : hasWarning
                        ? styles.warningRow
                        : undefined
                  }
                >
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
                  {showLabelsColumn && (
                    <td>
                      {question.labels?.length > 0 ? question.labels.join('; ') : '—'}
                    </td>
                  )}
                  <td>
                    {difficultyMode === 'editable' ? (
                      <DifficultySelector
                        value={difficultyForRow(questionNumber)}
                        onChange={(value) => onRowDifficultyChange(questionNumber, value)}
                        disabled={submitting || isInvalid}
                        ariaLabel={`Difficulty for question ${questionNumber}`}
                        compact
                      />
                    ) : (
                      <span className={styles.readonlyDifficulty}>
                        {question.difficulty
                          ? question.difficulty[0].toUpperCase() + question.difficulty.slice(1)
                          : '—'}
                      </span>
                    )}
                  </td>
                  <td
                    className={
                      isInvalid
                        ? styles.issueCell
                        : hasWarning
                          ? styles.warningCell
                          : undefined
                    }
                  >
                    {isInvalid
                      ? `${positionIsLine ? `Line ${question.row}: ` : ''}${question.issues.join('; ')}`
                      : hasWarning
                        ? question.warnings.join('; ')
                        : '—'}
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
