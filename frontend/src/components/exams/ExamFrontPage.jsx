import React from 'react'
import styles from './ExamFrontPage.module.css'

function formatExamDate (value) {
  if (!value) return null
  const parsed = new Date(`${value}T00:00:00`)
  if (Number.isNaN(parsed.getTime())) return value
  return parsed.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
}

function formatMarks (value) {
  const num = Number(value)
  if (!Number.isFinite(num)) return null
  return Math.round(num * 100) / 100
}

// A UBC Okanagan-style exam cover/front page -- the same "paper" surface is
// reused everywhere an instructor or student needs to see what the printed
// exam actually looks like: the top of the Finalize preview, the Preview/
// Answer Key modals on ready+ exams, and the exports flow's Preview option.
// Deliberately theme-invariant (plain white/black, not the app's CSS
// variables) -- it represents a literal sheet of paper, so it should look
// identical regardless of whether the surrounding app is in light or dark
// mode, the same way a PDF viewer doesn't re-theme the document itself.
export default function ExamFrontPage ({
  courseName,
  offeringSection,
  offeringTerm,
  offeringYear,
  examTitle,
  examDate,
  totalMarks,
  instructions,
  variantLabel,
  className = '',
  editableInstructions = false,
  onInstructionsChange,
  instructionsInputProps,
}) {
  const formattedDate = formatExamDate(examDate)
  const formattedMarks = formatMarks(totalMarks)
  const termLine = [
    offeringTerm && offeringYear ? `${offeringTerm} ${offeringYear}` : null,
    offeringSection ? `Section ${offeringSection}` : null,
  ].filter(Boolean).join(' · ')

  return (
    <div className={`${styles.page} ${className}`}>
      <div className={styles.letterhead}>
        <p className={styles.university}>The University of British Columbia</p>
        <p className={styles.campus}>Okanagan Campus</p>
      </div>

      <div className={styles.courseBlock}>
        {courseName && <p className={styles.courseName}>{courseName}</p>}
        {termLine && <p className={styles.termLine}>{termLine}</p>}
      </div>

      <h1 className={styles.examTitle}>
        {examTitle || 'Untitled Exam'}
        {variantLabel ? <span className={styles.variantTag}> — {variantLabel}</span> : null}
      </h1>

      <div className={styles.factsRow}>
        <div className={styles.factCell}>
          <span className={styles.factLabel}>Date</span>
          <span className={styles.factValue}>{formattedDate || '—'}</span>
        </div>
        <div className={styles.factCell}>
          <span className={styles.factLabel}>Time Allowed</span>
          <span className={styles.factValue}>{'_'.repeat(24)}</span>
        </div>
        <div className={styles.factCell}>
          <span className={styles.factLabel}>Total Marks</span>
          <span className={styles.factValue}>{formattedMarks ?? '—'}</span>
        </div>
      </div>

      <div className={styles.studentInfoRow}>
        <label className={styles.studentInfoField}>
          Family Name
          <span className={styles.fillLine} aria-hidden="true" />
        </label>
        <label className={styles.studentInfoField}>
          First Name
          <span className={styles.fillLine} aria-hidden="true" />
        </label>
        <label className={styles.studentInfoField}>
          Student Number
          <span className={styles.fillLine} aria-hidden="true" />
        </label>
      </div>

      <div className={styles.instructionsSection}>
        <h2 className={styles.sectionHeading}>Instructions to Students</h2>
        {editableInstructions ? (
          <textarea
            className={styles.instructionsTextEditable}
            value={instructions ?? ''}
            onChange={(event) => onInstructionsChange?.(event.target.value)}
            placeholder="No additional instructions have been provided for this exam."
            rows={4}
            {...instructionsInputProps}
          />
        ) : (
          <p className={styles.instructionsText}>
            {instructions?.trim() || 'No additional instructions have been provided for this exam.'}
          </p>
        )}
        <ul className={styles.standardRules}>
          <li>This exam paper must not be removed from the examination room.</li>
          <li>No electronic devices, notes, or aids are permitted unless explicitly stated above.</li>
          <li>Read each question carefully and answer in the space or format provided.</li>
          <li>Do not open this exam until you are instructed to begin.</li>
        </ul>
      </div>

      <div className={styles.integritySection}>
        <p>
          By signing below, I confirm that I have read and understood the above instructions and
          that I will complete this examination in accordance with the University's Academic
          Integrity Policy.
        </p>
        <label className={styles.studentInfoField}>
          Signature
          <span className={styles.fillLine} aria-hidden="true" />
        </label>
      </div>
    </div>
  )
}
