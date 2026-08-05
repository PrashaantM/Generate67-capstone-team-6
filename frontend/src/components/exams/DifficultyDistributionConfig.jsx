import React from 'react'
import { DIFFICULTY_LEVELS, distributionTotal, validateDistribution } from './autoGenerationUtils'
import styles from './ExamAutoGenerationPanel.module.css'

// Number of decimal places implied by `step`, e.g. step="0.5" -> 1, so
// +/- clicks land on exact values (10.5, not 10.500000000000002).
function stepPrecision (step) {
  const text = String(step)
  return text.includes('.') ? text.split('.')[1].length : 0
}

function clamp (value, min, max) {
  let result = value
  if (min !== undefined && min !== '' && result < Number(min)) result = Number(min)
  if (max !== undefined && max !== '' && result > Number(max)) result = Number(max)
  return result
}

function Stepper ({ id, ariaLabel, value, min, max, step = 1, onChange }) {
  const numericStep = Number(step) || 1
  const precision = stepPrecision(step)
  const numericValue = Number(value) || 0
  const atMin = min !== undefined && min !== '' && numericValue <= Number(min)
  const atMax = max !== undefined && max !== '' && numericValue >= Number(max)

  function bump (delta) {
    const next = Number((numericValue + delta).toFixed(precision))
    onChange(String(clamp(next, min, max)))
  }

  return (
    <span className={styles.stepper}>
      <button
        type="button"
        className={styles.stepperButton}
        aria-label={`Decrease ${ariaLabel}`}
        disabled={atMin}
        onClick={() => bump(-numericStep)}
      >
        −
      </button>
      <input
        id={id}
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={styles.stepperInput}
      />
      <button
        type="button"
        className={styles.stepperButton}
        aria-label={`Increase ${ariaLabel}`}
        disabled={atMax}
        onClick={() => bump(numericStep)}
      >
        +
      </button>
    </span>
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
      <div className={styles.configurationRows}>
        <div className={`${styles.configurationGroup} ${styles.questionsPerExamGroup}`}>
          <h4>Questions per Exam</h4>

          <div className={styles.configurationFieldGrid}>
            <div className={styles.field}>
              <div className={styles.fieldRow}>
                <label className={styles.visuallyHidden} htmlFor="questions-per-exam">Questions per exam</label>
                <Stepper id="questions-per-exam" ariaLabel="questions per exam" min="1" value={questionsPerExam} onChange={onQuestionsPerExamChange} />
              </div>
            </div>
          </div>
          <p className={styles.configurationTotal}>Total selected: {total} / {questionsPerExam}</p>
        </div>

        <div className={styles.configurationGroup}>
          <h4>Question Counts</h4>
          <div className={styles.configurationFieldGrid}>
            {DIFFICULTY_LEVELS.map((level) => (
              <div key={level} className={styles.field}>
                <div className={styles.fieldRow}>
                  <label htmlFor={`distribution-${level}`}>{level.charAt(0).toUpperCase() + level.slice(1)}</label>
                  <Stepper id={`distribution-${level}`} ariaLabel={`${level} question count`} min="0" value={distribution[level] ?? 0} onChange={(value) => onDistributionChange(level, value)} />
                </div>
                {availability?.available_by_difficulty && (
                  <span className={`${styles.meta} ${styles.availabilityMeta}`}>
                    <span>{availability.available_by_difficulty[level] ?? 0} available</span>
                    <span>{availability.required_by_difficulty?.[level] ?? 0} required</span>
                  </span>
                )}
              </div>
            ))}
          </div>

        </div>

        {marksByDifficulty && (
          <div className={styles.configurationGroup}>
            <h4>Marks by Difficulty</h4>
            <div className={styles.configurationFieldGrid}>
              {DIFFICULTY_LEVELS.map((level) => (
                <div key={level} className={styles.field}>
                  <div className={styles.fieldRow}>
                    <label htmlFor={`marks-${level}`}>{level.charAt(0).toUpperCase() + level.slice(1)} marks</label>
                    <Stepper id={`marks-${level}`} ariaLabel={`${level} marks`} min="0.5" step="0.5" value={marksByDifficulty[level]} onChange={(value) => onMarksChange(level, value)} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <p className={styles.totalMarksSummary}>
        Total marks (current / expected): <strong>{calculatedTotalMarks}/{Number(targetTotalMarks) || 0}</strong>
      </p>

      {[...distributionErrors, ...markErrors].map((message) => <p key={message} className={styles.errorText} role="alert">{message}</p>)}
    </section>
  )
}
