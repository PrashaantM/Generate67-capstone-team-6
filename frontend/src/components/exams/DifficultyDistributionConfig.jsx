import React from 'react'
import { DIFFICULTY_LEVELS, distributionTotal, validateDistribution } from './autoGenerationUtils'
import styles from './ExamAutoGenerationPanel.module.css'

export default function DifficultyDistributionConfig({
  questionsPerExam, distribution, onQuestionsPerExamChange, onDistributionChange,
  availability, marksByDifficulty, onMarksChange, markErrors = [], compact = false,
}) {
  const distributionErrors = validateDistribution(questionsPerExam, distribution)
  const total = distributionTotal(distribution)

  return (
    <section className={`${styles.section} ${compact ? styles.compactSection : ''}`} aria-label="Difficulty Distribution">
      <div className={styles.configurationRows}>
        <div className={styles.configurationGroup}>
          <h4>Question Counts</h4>
          <p>Choose the exam size and how many questions to select at each difficulty.</p>

          <div className={styles.field}>
            <label htmlFor="questions-per-exam">
              Questions per exam
              <input id="questions-per-exam" type="number" min="1" value={questionsPerExam} onChange={(event) => onQuestionsPerExamChange(event.target.value)} />
            </label>
          </div>

          <div className={styles.configurationFieldGrid}>
            {DIFFICULTY_LEVELS.map((level) => (
              <div key={level} className={styles.field}>
                <label htmlFor={`distribution-${level}`}>
                  {level.charAt(0).toUpperCase() + level.slice(1)}
                  <input id={`distribution-${level}`} type="number" min="0" value={distribution[level] ?? 0} onChange={(event) => onDistributionChange(level, event.target.value)} />
                </label>
                {availability?.available_by_difficulty && <span className={styles.meta}>{availability.available_by_difficulty[level] ?? 0} available · {availability.required_by_difficulty?.[level] ?? 0} required</span>}
              </div>
            ))}
          </div>

          <p className={styles.configurationTotal}>Total selected: {total} / {questionsPerExam}</p>
        </div>

        {marksByDifficulty && (
          <div className={styles.configurationGroup}>
            <h4>Marks by Difficulty</h4>
            <p>Set the marks assigned to each generated question based on its difficulty.</p>
            <div className={styles.configurationFieldGrid}>
              {DIFFICULTY_LEVELS.map((level) => (
                <div key={level} className={styles.field}>
                  <label htmlFor={`marks-${level}`}>
                    {level.charAt(0).toUpperCase() + level.slice(1)} marks
                    <input id={`marks-${level}`} type="number" min="0.5" step="0.5" value={marksByDifficulty[level]} onChange={(event) => onMarksChange(level, event.target.value)} />
                  </label>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {[...distributionErrors, ...markErrors].map((message) => <p key={message} className={styles.errorText} role="alert">{message}</p>)}
    </section>
  )
}
