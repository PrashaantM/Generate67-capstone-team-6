import React, { useEffect, useLayoutEffect, useRef } from 'react'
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

function isExamToday (examDate) {
  if (!examDate) return false
  const now = new Date()
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  return examDate === todayStr
}

// "Ongoing" is derived automatically (a finalized exam whose exam_date is
// today) rather than instructor-toggled. "Graded" is derived from the real
// analytics_available status. Both are display-only. "Mark Complete" is the
// one real action here: it's the same PATCH-to-completed call as Manage
// Exams' "Exam Complete" (see useExamCompletion).
export default function CourseExamCards ({
  exams,
  loading,
  error,
  performanceMap = {},
  pinnedIds = {},
  onPinExam = () => {},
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
  // A card that has ever been ongoing stays pinned to the top (via
  // pinnedIds) even once its ongoing day has passed or it's completed.
  const sortedExams = [...orderedExams].sort((a, b) => {
    const aPinned = pinnedIds[a.exam_id] || isExamToday(a.exam_date) ? 1 : 0
    const bPinned = pinnedIds[b.exam_id] || isExamToday(b.exam_date) ? 1 : 0
    return bPinned - aPinned
  })

  // Register newly-ongoing exams as permanently pinned so they keep their
  // top position after the ongoing day passes or the exam is completed.
  useEffect(() => {
    exams.forEach((exam) => {
      if (
        exam.status === 'finalized' &&
        isExamToday(exam.exam_date) &&
        !pinnedIds[exam.exam_id]
      ) {
        onPinExam(exam.exam_id)
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exams])

  const dragEnabled = showOverrideControls
  const { handleProps, dropProps, draggedId } = useDragReorder(sortedExams, 'exam_id', onReorder)

  // FLIP: whenever a render reorders the cards (an exam becoming ongoing and
  // pinning to the top, or a manual drag), slide each one from its previous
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
        const isOngoing = exam.status === 'finalized' && isExamToday(exam.exam_date)
        const isGraded = exam.status === 'analytics_available'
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

              {(isOngoing || isGraded) && (
                <div className={styles.overrideBadges}>
                  {isOngoing && (
                    <span className={`${styles.overridePill} ${styles.ongoingPill}`}>Ongoing</span>
                  )}
                  {isGraded && (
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

            {showOverrideControls && exam.status === 'completed' && (
              <div className={styles.cardFooter}>
                <div className={styles.overrideControls}>
                  <span className={`${styles.overrideToggle} ${styles.overrideTogglePurpleActive}`}>
                    Completed
                  </span>
                </div>
              </div>
            )}

            {showOverrideControls && exam.status === 'finalized' && (
              <div className={styles.cardFooter}>
                <div className={styles.overrideControls}>
                  <button
                    type="button"
                    className={`${styles.overrideToggle} ${styles.overrideTogglePurple}`}
                    onClick={() => onMarkComplete(exam)}
                  >
                    Mark Complete
                  </button>
                </div>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
