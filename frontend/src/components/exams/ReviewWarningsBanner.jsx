import React from 'react'
import styles from './ReviewWarningsBanner.module.css'

export default function ReviewWarningsBanner ({ attachedQuestions, examInstructions }) {
  const warnings = []

  if (!examInstructions?.trim()) {
    warnings.push('This exam has no instructions set. Students will see a blank instructions section.')
  }

  const zeroOrNegativeMarks = attachedQuestions.filter(
    question => Number(question.marks) <= 0 || Number.isNaN(Number(question.marks))
  )
  if (zeroOrNegativeMarks.length > 0) {
    warnings.push(
      `${zeroOrNegativeMarks.length} question(s) have zero or negative marks.`
    )
  }

  const questionIds = attachedQuestions.map(question => question.question_id)
  const duplicateIds = questionIds.filter(
    (questionId, index) => questionIds.indexOf(questionId) !== index
  )
  if (duplicateIds.length > 0) {
    warnings.push(
      `${new Set(duplicateIds).size} question(s) are attached more than once.`
    )
  }

  if (attachedQuestions.length === 0) {
    warnings.push('No questions are attached to this exam yet.')
  }

  if (warnings.length === 0) {
    return (
      <p className={styles.success} role="status">
        ✓ No issues found — this exam looks ready to generate.
      </p>
    )
  }

  return (
    <div className={styles.warning} role="alert">
      <ul>
        {warnings.map(warning => (
          <li key={warning}>⚠ {warning}</li>
        ))}
      </ul>
    </div>
  )
}
