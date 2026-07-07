import React, { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { fetchUpcomingExams } from '../../api/client'
import styles from './UpcomingExams.module.css'

const MAX_VISIBLE_EXAMS = 5

const STATUS_LABEL = {
  scheduled: 'Scheduled',
  'in-progress': 'In Progress',
  completed: 'Completed',
}

function StatusBadge({ status }) {
  return (
    <span className={`${styles.badge} ${styles[status.replace('-', '_')]}`}>
      {STATUS_LABEL[status] ?? status}
    </span>
  )
}

function formatDate(dateStr) {
  if (!dateStr) return '—'
  const [year, month, day] = dateStr.split('-')
  return new Date(Number(year), Number(month) - 1, Number(day)).toLocaleDateString(
    undefined,
    { month: 'short', day: 'numeric', year: 'numeric' }
  )
}

export default function UpcomingExams() {
  const navigate = useNavigate()
  const [exams, setExams] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const load = useCallback(() => {
    setLoading(true)
    setError(null)
    fetchUpcomingExams()
      .then((res) => {
        setExams(res.data.exams)
        setLoading(false)
      })
      .catch((err) => {
        if (err.response?.status === 401) {
          setError('Session expired. Please log in again.')
        } else {
          setError('Failed to load upcoming exams.')
        }
        setLoading(false)
      })
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const visibleExams = exams.slice(0, MAX_VISIBLE_EXAMS)

  return (
    <section className={styles.section} aria-label="Upcoming exams">
      <h2 className={styles.heading}>Upcoming Exams</h2>

      {loading && (
        <div className={styles.skeleton} aria-busy="true" aria-label="Loading upcoming exams">
          {[1, 2, 3].map((i) => (
            <div key={i} className={styles.skeletonRow} />
          ))}
        </div>
      )}

      {!loading && error && (
        <div className={styles.error} role="alert">
          <span>{error}</span>
          <button className={styles.retryBtn} onClick={load}>Retry</button>
        </div>
      )}

      {!loading && !error && exams.length === 0 && (
        <p className={styles.empty}>No upcoming exams scheduled.</p>
      )}

      {!loading && !error && exams.length > 0 && (
        <table className={styles.table}>
          <thead>
            <tr>
              <th className={styles.th}>Exam</th>
              <th className={styles.th}>Date</th>
              <th className={styles.th}>Status</th>
            </tr>
          </thead>
          <tbody>
            {visibleExams.map((exam) => (
              <tr
                key={exam.exam_id}
                className={styles.row}
                onClick={() => navigate(`/exams/${exam.exam_id}`)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && navigate(`/exams/${exam.exam_id}`)}
                aria-label={`View exam: ${exam.exam_title}`}
              >
                <td className={styles.td}>{exam.exam_title}</td>
                <td className={styles.td}>{formatDate(exam.exam_date)}</td>
                <td className={styles.td}>
                  <StatusBadge status={exam.display_status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {!loading && !error && exams.length > MAX_VISIBLE_EXAMS && (
        <div className={styles.footer}>
          <button
            type="button"
            className={styles.viewAllLink}
            onClick={() => navigate('/exams')}
          >
            View all {exams.length} exams
          </button>
        </div>
      )}
    </section>
  )
}
