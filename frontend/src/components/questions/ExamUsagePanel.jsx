import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchQuestionExamUsage } from '../../api/client'
import styles from './ExamUsagePanel.module.css'

const INITIAL_VISIBLE = 3

// exam_date is a calendar date ("YYYY-MM-DD", no time/timezone). `new
// Date(value)` would parse that as UTC midnight, which renders as the
// previous day for anyone west of UTC -- so build a local-time Date from
// the parsed components instead of letting Date interpret the string.
function formatExamDate (value) {
  if (!value) return '—'
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  if (!match) return '—'
  const [, year, month, day] = match
  const date = new Date(Number(year), Number(month) - 1, Number(day))
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

export default function ExamUsagePanel ({ bankId, questionId }) {
  const [entries, setEntries] = useState(null)
  const [error, setError] = useState('')
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetchQuestionExamUsage(bankId, questionId)
      .then(data => { if (!cancelled) setEntries(data) })
      .catch(() => { if (!cancelled) setError('Failed to load exam usage.') })
    return () => { cancelled = true }
  }, [bankId, questionId])

  if (error) {
    return (
      <div className={styles.panel}>
        <p className={styles.error}>{error}</p>
      </div>
    )
  }

  if (entries === null) {
    return (
      <div className={styles.panel}>
        <p className={styles.loading}>Loading exam usage...</p>
      </div>
    )
  }

  if (entries.length === 0) {
    return (
      <div className={styles.panel}>
        <p className={styles.heading}>Exam usage</p>
        <p className={styles.empty}>Not used on any exam yet.</p>
      </div>
    )
  }

  const visible = expanded ? entries : entries.slice(0, INITIAL_VISIBLE)
  const remaining = entries.length - visible.length

  return (
    <div className={styles.panel}>
      <p className={styles.heading}>Exam usage · {entries.length}</p>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Term</th>
            <th>Exam date</th>
            <th>Course / Exam</th>
            <th>Marks</th>
            <th>Correct</th>
          </tr>
        </thead>
        <tbody>
          {visible.map(entry => (
            <tr key={entry.exam_id}>
              <td className={styles.term}>{entry.year} {entry.term}</td>
              <td className={styles.examDate}>{formatExamDate(entry.exam_date)}</td>
              <td>
                <div className={styles.examLine}>
                  <Link to={`/exams/${entry.exam_id}`} className={styles.examLink}>
                    {entry.exam_title}
                    <svg
                      className={styles.linkIcon}
                      viewBox="0 0 16 16"
                      width="12"
                      height="12"
                      aria-hidden="true"
                    >
                      <path
                        fill="currentColor"
                        d="M6 3h7v7h-1.5V5.56L4.56 13 3.5 11.94 11 4.5H6V3Z"
                      />
                    </svg>
                  </Link>
                  {entry.is_mandatory && (
                    <span className={styles.mandatory}>Mandatory</span>
                  )}
                </div>
                <div className={styles.courseLine}>
                  {entry.course_code} · {entry.course_name}
                </div>
              </td>
              <td className={styles.marks}>{entry.marks}</td>
              <td>
                {entry.correct_percentage == null ? (
                  <span className={styles.noData}>No data</span>
                ) : (
                  <div className={styles.correctCell}>
                    <div className={styles.bar}>
                      <div
                        className={styles.barFill}
                        style={{ width: `${entry.correct_percentage}%` }}
                      />
                    </div>
                    <span className={styles.percentage}>{entry.correct_percentage}%</span>
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {remaining > 0 && (
        <button
          type="button"
          className={styles.showMore}
          onClick={() => setExpanded(true)}
        >
          Show {remaining} more
        </button>
      )}
    </div>
  )
}
