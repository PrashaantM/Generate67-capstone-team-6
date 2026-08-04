import React, { useLayoutEffect, useRef } from 'react'
import StatusBadge from '../common/StatusBadge'
import EmptyState from '../common/EmptyState'
import Tooltip from '../common/Tooltip'
import useDragReorder from '../../hooks/useDragReorder'
import { applyOrder } from '../../utils/dragOrder'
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

// Ongoing/Graded are instructor-only, UI-level status overrides ("Ongoing"
// pins a card to the top of the list, "Graded" adds a badge) — cosmetic
// only, never sent to the backend. "Mark Complete" is the one real action
// here: it's the same PATCH-to-completed call as Manage Exams' "Exam
// Complete" (see useExamCompletion), so it's gated by the real exam status
// rather than by an override.
export default function CourseExamCards ({
  exams,
  loading,
  error,
  performanceMap = {},
  overrides = {},
  onToggleOverride,
  onMarkComplete,
  onOpenExam,
  order = [],
  onReorder = () => {},
  showOverrideControls = true,
  emptyTitle = 'No exams yet',
  emptyDescription = 'Create an exam for this course to see it here.',
}) {
  const cardRefs = useRef(new Map())
  const prevRectsRef = useRef(new Map())

  const orderedExams = applyOrder(exams, order, 'exam_id')
  // Ongoing always takes priority over manual drag order — it's meant to
  // surface a card regardless of where it was dragged. The sort is stable,
  // so drag order is fully preserved within the ongoing/non-ongoing groups.
  const sortedExams = [...orderedExams].sort((a, b) => {
    const aOngoing = overrides[a.exam_id]?.ongoing ? 1 : 0
    const bOngoing = overrides[b.exam_id]?.ongoing ? 1 : 0
    return bOngoing - aOngoing
  })

  const dragEnabled = showOverrideControls
  const { handleProps, dropProps, draggedId } = useDragReorder(sortedExams, 'exam_id', onReorder)

  // FLIP: whenever a render reorders the cards (an override toggle pinning
  // one to the top, or a manual drag), slide each one from its previous
  // screen position into its new one instead of letting it silently jump —
  // a reorder is otherwise easy to miss.
  useLayoutEffect(() => {
    const prevRects = prevRectsRef.current
    const nextRects = new Map()
    cardRefs.current.forEach((el, id) => {
      if (!el) return
      const rect = el.getBoundingClientRect()
      nextRects.set(id, rect)
      const prevRect = prevRects.get(id)
      if (!prevRect) return
      const dx = prevRect.left - rect.left
      const dy = prevRect.top - rect.top
      if (!dx && !dy) return
      el.style.transition = 'none'
      el.style.transform = `translate(${dx}px, ${dy}px)`
      requestAnimationFrame(() => {
        el.style.transition = 'transform 320ms ease'
        el.style.transform = ''
      })
    })
    prevRectsRef.current = nextRects
  })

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

  return (
    <div className={styles.grid}>
      {sortedExams.map((exam) => {
        const override = overrides[exam.exam_id] || {}
        return (
          <div
            key={exam.exam_id}
            ref={(el) => {
              if (el) cardRefs.current.set(exam.exam_id, el)
              else cardRefs.current.delete(exam.exam_id)
            }}
            className={`${styles.card}${draggedId === exam.exam_id ? ` ${styles.dragging}` : ''}`}
            {...(dragEnabled ? dropProps(exam) : {})}
          >
            {dragEnabled && (
              <Tooltip content="Drag to reorder">
                <span
                  className={styles.dragHandle}
                  aria-label="Drag to reorder"
                  {...handleProps(exam)}
                >
                  <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                    <circle cx="7" cy="5" r="1.4" /><circle cx="13" cy="5" r="1.4" />
                    <circle cx="7" cy="10" r="1.4" /><circle cx="13" cy="10" r="1.4" />
                    <circle cx="7" cy="15" r="1.4" /><circle cx="13" cy="15" r="1.4" />
                  </svg>
                </span>
              </Tooltip>
            )}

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

              {showOverrideControls && exam.status === 'completed' && (
                <div className={styles.overrideControls}>
                  <span className={`${styles.overrideToggle} ${styles.overrideTogglePurpleActive}`}>
                    Completed
                  </span>
                </div>
              )}

              {showOverrideControls && (exam.status === 'draft' || exam.status === 'finalized') && (
                <div className={styles.overrideControls}>
                  {override.graded ? (
                    <button
                      type="button"
                      className={`${styles.overrideToggle} ${styles.overrideTogglePurple}`}
                      onClick={() => onMarkComplete(exam)}
                    >
                      Mark Complete
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={`${styles.overrideToggle}${override.ongoing ? ` ${styles.overrideToggleActive}` : ''}`}
                      aria-pressed={Boolean(override.ongoing)}
                      onClick={() => onToggleOverride(exam, 'ongoing')}
                    >
                      {override.ongoing ? '✓ Ongoing' : 'Mark Ongoing'}
                    </button>
                  )}
                  <button
                    type="button"
                    className={`${styles.overrideToggle}${override.graded ? ` ${styles.overrideToggleActive}` : ''}`}
                    aria-pressed={Boolean(override.graded)}
                    onClick={() => onToggleOverride(exam, 'graded')}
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
