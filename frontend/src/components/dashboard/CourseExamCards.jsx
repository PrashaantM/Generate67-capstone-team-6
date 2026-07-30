import React from 'react'
import StatusBadge from '../common/StatusBadge'
import EmptyState from '../common/EmptyState'
import styles from './CourseExamCards.module.css'

function formatExamDate (value) {
  if (!value) return 'No date set'
  const [year, month, day] = value.split('-')
  const date = new Date(Number(year), Number(month) - 1, Number(day))
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function formatAvgScore (value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—'
  return `${Number(value).toFixed(0)}%`
}

// Instructor-only, UI-level status overrides ("Ongoing" pins a card to the
// top of the list, "Graded" adds a badge) — cosmetic only, never sent to
// the backend or read by exam workflow/permission checks.
export default function CourseExamCards ({
  exams,
  loading,
  error,
  performanceMap = {},
  overrides = {},
  onToggleOverride,
  onOpenExam,
  showOverrideControls = true,
  emptyTitle = 'No exams yet',
  emptyDescription = 'Create an exam for this course to see it here.',
}) {
  if (loading) {
    return <p className={styles.muted}>Loading exams…</p>
  }

  if (error) {
    return (
      <p className={styles.error} role="alert">
        {error}
      </p>
    )
  }

  if (exams.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />
  }

  const sortedExams = [...exams].sort((a, b) => {
    const aOngoing = overrides[a.exam_id]?.ongoing ? 1 : 0
    const bOngoing = overrides[b.exam_id]?.ongoing ? 1 : 0
    return bOngoing - aOngoing
  })

  return (
    <div className={styles.grid}>
      {sortedExams.map((exam) => {
        const override = overrides[exam.exam_id] || {}
        return (
          <div key={exam.exam_id} className={styles.card}>
            <button
              type="button"
              className={styles.cardMain}
              onClick={() => onOpenExam(exam)}
            >
              <div className={styles.cardHeader}>
                <span className={styles.cardTitle}>{exam.exam_title}</span>
                <StatusBadge status={exam.status} />
              </div>

              {(override.ongoing || override.graded) && (
                <div className={styles.overrideBadges}>
                  {override.ongoing && (
                    <span className={`${styles.overridePill} ${styles.ongoingPill}`}>Ongoing</span>
                  )}
                  {override.graded && (
                    <span className={`${styles.overridePill} ${styles.gradedPill}`}>Graded</span>
                  )}
                </div>
              )}

              <div className={styles.cardMeta}>
                <span>{formatExamDate(exam.exam_date)}</span>
                <span>{exam.question_count ?? 0} question{exam.question_count === 1 ? '' : 's'}</span>
                <span>{exam.variant_count ?? 0} variant{exam.variant_count === 1 ? '' : 's'}</span>
                <span>Avg. Score: {formatAvgScore(performanceMap[exam.exam_id])}</span>
              </div>
            </button>

            <div className={styles.cardFooter}>
              <button type="button" className={styles.openExamBtn} onClick={() => onOpenExam(exam)}>
                Open Exam
              </button>

              {showOverrideControls && (
                <div className={styles.overrideControls}>
                  <button
                    type="button"
                    className={`${styles.overrideToggle}${override.ongoing ? ` ${styles.overrideToggleActive}` : ''}`}
                    aria-pressed={Boolean(override.ongoing)}
                    onClick={() => onToggleOverride(exam.exam_id, 'ongoing')}
                  >
                    {override.ongoing ? '✓ Ongoing' : 'Mark Ongoing'}
                  </button>
                  <button
                    type="button"
                    className={`${styles.overrideToggle}${override.graded ? ` ${styles.overrideToggleActive}` : ''}`}
                    aria-pressed={Boolean(override.graded)}
                    onClick={() => onToggleOverride(exam.exam_id, 'graded')}
                  >
                    {override.graded ? '✓ Graded' : 'Mark Graded'}
                  </button>
                </div>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
