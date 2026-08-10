import React from 'react'
import { DIFFICULTY_LEVELS, distributionTotal, validateDistribution } from './autoGenerationUtils'
import styles from './ExamAutoGenerationPanel.module.css'

const LEVEL_LABELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard' }

// A single plain number input -- no extra +/- stepper buttons. Steppers
// used to sit next to every one of these fields (7 of them: questions per
// exam, 3 counts, 3 marks), which read as a wall of near-identical arrow
// controls. A native number input already has its own (much smaller)
// browser spinner, so nothing about incrementing/decrementing is lost.
function NumberField ({ id, ariaLabel, value, min, step = 1, onChange }) {
  return (
    <input
      id={id}
      type="number"
      aria-label={ariaLabel}
      min={min}
      step={step}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={styles.numberInput}
    />
  )
}

export default function DifficultyDistributionConfig({
  questionsPerExam, distribution, onQuestionsPerExamChange, onDistributionChange,
  availability, marksByDifficulty, onMarksChange, markErrors = [], targetTotalMarks = 0,
  compact = false,
}) {
  const distributionErrors = validateDistribution(questionsPerExam, distribution)
  const total = distributionTotal(distribution)
  const calculatedTotalMarks = DIFFICULTY_LEVELS.reduce(
    (sum, level) =>
      sum + Number(distribution[level] || 0) * Number(marksByDifficulty?.[level] || 0),
    0
  )

  return (
    <section className={`${styles.section} ${compact ? styles.compactSection : ''}`} aria-label="Difficulty Distribution">
      <div className={styles.questionsPerExamRow}>
        <label htmlFor="questions-per-exam">Questions per exam</label>
        <NumberField id="questions-per-exam" ariaLabel="Questions per exam" min="1" value={questionsPerExam} onChange={onQuestionsPerExamChange} />
        <span className={styles.configurationTotal}>{total} of {questionsPerExam} assigned by difficulty</span>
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
                <NumberField id={`distribution-${level}`} ariaLabel={`${level} question count`} min="0" value={distribution[level] ?? 0} onChange={(value) => onDistributionChange(level, value)} />
              </div>
              {marksByDifficulty && (
                <div className={styles.difficultyCardField}>
                  <label htmlFor={`marks-${level}`}>Marks each</label>
                  <NumberField id={`marks-${level}`} ariaLabel={`${level} marks`} min="0.5" step="0.5" value={marksByDifficulty[level]} onChange={(value) => onMarksChange(level, value)} />
                </div>
              )}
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

      {/* An estimate in every case, not only when the marks fields are left
          untouched: an untouched level falls back to the question's own
          points or, for a fill in the blank question, to the difficulty
          default scaled by its blanks, and a mandatory question keeps
          whatever marks it was already attached with. None of that is known
          until the questions are actually drawn. */}
      <p className={styles.totalMarksSummary}>
        Estimated total marks (current / expected): <strong>{calculatedTotalMarks}/{Number(targetTotalMarks) || 0}</strong>
        <span>
          Estimate only. A question&apos;s own points, or the blanks in a fill in the
          blank question, can raise the actual total.
        </span>
      </p>

      {[...distributionErrors, ...markErrors].map((message) => <p key={message} className={styles.errorText} role="alert">{message}</p>)}
    </section>
  )
}
