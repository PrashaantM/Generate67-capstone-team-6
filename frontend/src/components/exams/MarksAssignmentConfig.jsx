import React from 'react'
import { DIFFICULTY_LEVELS, validateMarksByDifficulty } from './autoGenerationUtils'
import styles from './ExamAutoGenerationPanel.module.css'

export default function MarksAssignmentConfig({
  marksByDifficulty,
  onMarksChange,
  compact = false,
}) {
  const markErrors = validateMarksByDifficulty(marksByDifficulty)

  return (
    <section
      className={`${styles.section} ${compact ? styles.compactSection : ''}`}
      aria-labelledby="marks-heading"
    >
      <h3 id="marks-heading">Marks by Difficulty</h3>
      <p>Default marks applied to auto-selected questions by difficulty.</p>

      <div className={styles.grid}>
        {DIFFICULTY_LEVELS.map((level) => (
          <div key={level} className={styles.field}>
            <label htmlFor={`marks-${level}`}>
              {level.charAt(0).toUpperCase() + level.slice(1)} marks
              <input
                id={`marks-${level}`}
                type="number"
                min="0.5"
                step="0.5"
                value={marksByDifficulty[level]}
                onChange={(event) => onMarksChange(level, event.target.value)}
              />
            </label>
          </div>
        ))}
      </div>

      {markErrors.map((message) => (
        <p key={message} className={styles.errorText} role="alert">
          {message}
        </p>
      ))}
    </section>
  )
}
