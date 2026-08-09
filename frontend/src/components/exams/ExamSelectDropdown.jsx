import React, { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import StatusBadge from '../common/StatusBadge'
import styles from './ExamSelectDropdown.module.css'

function formatCreatedDate (value) {
  if (!value) return 'No date'
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function formatVariantCount (count) {
  const n = count ?? 0
  return `${n} variant${n === 1 ? '' : 's'}`
}

// A rich, card-styled replacement for a plain <select> -- native <option>s
// can't carry a colored StatusBadge, so the exam list is its own portaled
// listbox (same pattern as QuestionBankSelect) whose rows look like the
// exam cards on the Courses page. The closed trigger stays plain text.
export default function ExamSelectDropdown ({
  id = 'exam-select',
  label = 'Exam',
  groupedExams,
  value,
  onChange,
  loading = false,
  placeholder = '— Select an exam —',
}) {
  const [open, setOpen] = useState(false)
  const [menuPosition, setMenuPosition] = useState(null)
  const wrapRef = useRef(null)
  const menuRef = useRef(null)
  const labelId = `${id}-label`

  useLayoutEffect(() => {
    if (!open) {
      setMenuPosition(null)
      return undefined
    }

    function updatePosition () {
      if (!wrapRef.current) return
      const rect = wrapRef.current.getBoundingClientRect()
      setMenuPosition({ top: rect.bottom + 4, left: rect.left, width: rect.width })
    }
    updatePosition()

    function handlePointerDown (event) {
      if (wrapRef.current?.contains(event.target)) return
      if (menuRef.current?.contains(event.target)) return
      // Interacting with the filters above the dropdown (course/term/sort/
      // status) narrows which exams are listed rather than dismissing the
      // picker -- those controls opt out of the outside-click close via
      // data-preserve-dropdown.
      if (event.target.closest?.('[data-preserve-dropdown]')) return
      setOpen(false)
    }
    function handleEscape (event) {
      if (event.key === 'Escape') setOpen(false)
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleEscape)
    window.addEventListener('scroll', updatePosition, true)
    window.addEventListener('resize', updatePosition)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleEscape)
      window.removeEventListener('scroll', updatePosition, true)
      window.removeEventListener('resize', updatePosition)
    }
  }, [open])

  const selectedExam = groupedExams
    .flatMap(group => group.exams)
    .find(exam => String(exam.exam_id) === String(value))

  return (
    <div className={styles.wrap} ref={wrapRef}>
      <span id={labelId} className={styles.fieldLabel}>{label}</span>
      <button
        type="button"
        id={id}
        className={styles.trigger}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={`${labelId} ${id}`}
        onClick={() => setOpen(current => !current)}
        disabled={loading}
      >
        {loading ? (
          <span className={styles.triggerPlaceholder}>Loading exams…</span>
        ) : selectedExam ? (
          <span className={styles.triggerValue}>
            {selectedExam.exam_title}
            <span className={styles.triggerMeta}>
              {' · '}
              {selectedExam.status !== 'archived' ? selectedExam.status : 'archived'}
              {' · '}
              {formatCreatedDate(selectedExam.created_at)}
              {' · '}
              {formatVariantCount(selectedExam.variant_count)}
            </span>
          </span>
        ) : (
          <span className={styles.triggerPlaceholder}>{placeholder}</span>
        )}
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true" className={styles.caret}>
          <path d="M5 8l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && menuPosition && createPortal(
        <ul
          ref={menuRef}
          className={styles.menu}
          role="listbox"
          aria-labelledby={labelId}
          style={{
            position: 'fixed',
            top: menuPosition.top,
            left: menuPosition.left,
            width: Math.max(menuPosition.width, 320),
          }}
        >
          {groupedExams.length === 0 && (
            <li className={styles.emptyState}>No exams match the current filters.</li>
          )}
          {groupedExams.map(group => (
            <li key={group.key} role="presentation">
              <div role="group" aria-label={group.label}>
                <p className={styles.groupHeading}>{group.label}</p>
                <ul className={styles.groupList}>
                  {group.exams.map(exam => (
                    <li key={exam.exam_id} role="option" aria-selected={String(exam.exam_id) === String(value)}>
                      <button
                        type="button"
                        className={styles.examRow}
                        onClick={() => {
                          onChange(String(exam.exam_id))
                          setOpen(false)
                        }}
                      >
                        <span className={styles.examRowMain}>
                          <span className={styles.examRowTitle}>{exam.exam_title}</span>
                          <StatusBadge status={exam.status} />
                        </span>
                        <span className={styles.examRowMeta}>
                          <span>{formatCreatedDate(exam.created_at)}</span>
                          <span>{formatVariantCount(exam.variant_count)}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
        </ul>,
        document.body
      )}
    </div>
  )
}
