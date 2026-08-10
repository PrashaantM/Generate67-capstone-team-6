import React from 'react'
import DifficultyBadge from '../questions/DifficultyBadge'
import QuestionLabelBadge from '../questions/QuestionLabelBadge'
import styles from './ExamAutoGenerationPanel.module.css'

export default function MandatoryQuestionsSelector ({
  questions,
  selectedQuestionIds,
  onToggleQuestion,
}) {
  return (
    <section className={styles.section} aria-labelledby="mandatory-heading">
      <h3 id="mandatory-heading">Select Mandatory Questions</h3>

      {questions.length === 0 ? (
        <p className={styles.meta}>Link question banks to choose mandatory questions from eligible pool questions.</p>
      ) : (
        <div className={styles.questionTableWrap}>
          <table className={styles.questionTable}>
            <thead>
              <tr><th>Question</th><th>Difficulty</th><th>Labels</th><th>Options</th><th>Mandatory</th></tr>
            </thead>
            <tbody>
              {questions.map(question => (
                <tr key={`${question.question_id}-${question.bank_id}`}>
                  <td className={styles.questionText}>
                    <strong>{question.question_text}</strong>
                    <span className={styles.meta}>{question.bank_name}</span>
                  </td>
                  <td>{question.difficulty ? <DifficultyBadge difficulty={question.difficulty} /> : '—'}</td>
                  <td>
                    <span className={styles.labelList}>
                      {(question.labels || []).length > 0
                        ? question.labels.map(label => <QuestionLabelBadge key={label.label_id || label.name} label={label} />)
                        : '—'}
                    </span>
                  </td>
                  <td>{question.answer_options?.length ?? question.option_count ?? 0}</td>
                  <td className={styles.mandatoryCell}>
                    <input
                      type="checkbox"
                      checked={selectedQuestionIds.includes(question.question_id)}
                      onChange={() => onToggleQuestion(question.question_id)}
                      aria-label={`Mandatory: ${question.question_text}`}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
