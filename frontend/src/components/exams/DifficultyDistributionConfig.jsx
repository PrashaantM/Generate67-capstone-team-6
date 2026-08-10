import React from 'react'
import { DIFFICULTY_LEVELS, distributionTotal, validateDistribution } from './autoGenerationUtils'
import styles from './ExamAutoGenerationPanel.module.css'

const LEVEL_LABELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard' }

// A single plain number input -- no extra +/- stepper buttons. Steppers
// used to sit next to every one of these fields (7 of them: questions per
// exam, 3 counts, 3 marks), which read as a wall of near-identical arrow
// controls. A native number input already has its own (much smaller)
// browser spinner, so nothing about incrementing/decrementing is lost.
function NumberField ({ id, ariaLabel, value, min, max, step = 1, onChange }) {
  return (
    <input
      id={id}
      type="number"
      aria-label={ariaLabel}
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={styles.numberInput}
    />
  )
}

// `showQuestionsPerExam` is off wherever the count is already presented as the
// exam's headline setting (the Auto-Generate panel puts it directly under
// Generation Configuration, since with difficulty targeting off it is the only
// setting there is) and on where this component is the whole editor.
export default function DifficultyDistributionConfig({
  questionsPerExam, distribution, onQuestionsPerExamChange, onDistributionChange,
  availability, compact = false, showQuestionsPerExam = true,
}) {
  const distributionErrors = validateDistribution(questionsPerExam, distribution)
  const total = distributionTotal(distribution)

  return (
    <section className={`${styles.section} ${compact ? styles.compactSection : ''}`} aria-label="Difficulty Distribution">
      <div className={styles.questionsPerExamRow}>
        {showQuestionsPerExam && (
          <>
            <label htmlFor="questions-per-exam">Questions per exam</label>
            <NumberField id="questions-per-exam" ariaLabel="Questions per exam" min="1" value={questionsPerExam} onChange={onQuestionsPerExamChange} />
          </>
        )}
        <span className={styles.configurationTotal}>{total} question{total === 1 ? '' : 's'} in total</span>
      </div>

      {/* One compact card per difficulty -- count and marks for that level
          sit together, since "how many, worth how much" is one decision
          an instructor makes per level, not two separate fields spread
          across two different groups. */}
      <div className={styles.difficultyCards}>
        {DIFFICULTY_LEVELS.map((level) => {
          const availableCount = availability?.available_by_difficulty?.[level]
          const requiredCount = availability?.required_by_difficulty?.[level]
          return (
            <div key={level} className={styles.difficultyCard}>
              <h4>{LEVEL_LABELS[level]}</h4>
              <div className={styles.difficultyCardField}>
                <label htmlFor={`distribution-${level}`}>Questions</label>
                <NumberField id={`distribution-${level}`} ariaLabel={`${level} question count`} min="0" max={availableCount} value={distribution[level] ?? 0} onChange={(value) => onDistributionChange(level, value)} />
              </div>
              {availableCount != null && (
                <span className={`${styles.meta} ${styles.availabilityMeta}`}>
                  <span>{availableCount} available</span>
                  <span>{requiredCount ?? 0} required</span>
                </span>
              )}
            </div>
          )
        })}
      </div>

      {distributionErrors.map((message) => <p key={message} className={styles.errorText} role="alert">{message}</p>)}
    </section>
  )
}
