import React from 'react'
import {
  DIFFICULTY_LEVELS,
  distributionTotal,
  validateDistribution,
} from './autoGenerationUtils'
import styles from './ExamAutoGenerationPanel.module.css'

export default function DifficultyDistributionConfig({
  questionsPerExam,
  distribution,
  onQuestionsPerExamChange,
  onDistributionChange,
  availability,
  compact = false,
}) {
  const distributionErrors = validateDistribution(questionsPerExam, distribution)
  const total = distributionTotal(distribution)

  return (
    <section
      className={`${styles.section} ${compact ? styles.compactSection : ''}`}
      aria-labelledby="distribution-heading"
    >
      <h3 id="distribution-heading">Difficulty Distribution</h3>
      <p>
        Set how many questions of each difficulty the auto-generator should select.
      </p>

      <div className={styles.grid}>
        <div className={styles.field}>
          <label htmlFor="questions-per-exam">
            Questions per exam
            <input
              id="questions-per-exam"
              type="number"
              min="1"
              value={questionsPerExam}
              onChange={(event) => onQuestionsPerExamChange(event.target.value)}
            />
          </label>
        </div>

        {DIFFICULTY_LEVELS.map((level) => (
          <div key={level} className={styles.field}>
            <label htmlFor={`distribution-${level}`}>
              {level.charAt(0).toUpperCase() + level.slice(1)}
              <input
                id={`distribution-${level}`}
                type="number"
                min="0"
                value={distribution[level] ?? 0}
                onChange={(event) =>
                  onDistributionChange(level, event.target.value)
                }
              />
            </label>
            {availability?.available_by_difficulty && (
              <span className={styles.meta}>
                {availability.available_by_difficulty[level] ?? 0} available ·{' '}
                {availability.required_by_difficulty?.[level] ?? 0} required
              </span>
            )}
          </div>
        ))}
      </div>

      <p className={styles.meta}>
        Total selected: {total} / {questionsPerExam}
      </p>

      {distributionErrors.map((message) => (
        <p key={message} className={styles.errorText} role="alert">
          {message}
        </p>
      ))}
    </section>
  )
}
