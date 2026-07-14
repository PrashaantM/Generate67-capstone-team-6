import React, { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { fetchExams } from '../../api/client'
import StatusBadge from '../common/StatusBadge'
import EmptyState from '../common/EmptyState'
import styles from './RecentExams.module.css'

const MAX_VISIBLE_EXAMS = 5
const RECENT_EXAMS_FETCH_LIMIT = 50

function sortRecentFirst (exams) {
  return [...exams]
    .filter((exam) => exam.status !== 'archived')
    .sort((a, b) => {
      if (a.status === 'draft' && b.status !== 'draft') return -1
      if (a.status !== 'draft' && b.status === 'draft') return 1
      return (b.exam_id ?? 0) - (a.exam_id ?? 0)
    })
}

export default function RecentExams () {
  const navigate = useNavigate()
  const [exams, setExams] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const load = useCallback(() => {
    setLoading(true)
    setError(null)
    fetchExams({ limit: RECENT_EXAMS_FETCH_LIMIT })
      .then((res) => {
        setExams(sortRecentFirst(res.data || []))
        setLoading(false)
      })
      .catch(() => {
        setError('Failed to load recent exams.')
        setLoading(false)
      })
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const visibleExams = exams.slice(0, MAX_VISIBLE_EXAMS)

  return (
    <section className={styles.section} aria-label="Recent and draft exams">
      <div className={styles.headingRow}>
        <h2 className={styles.heading}>Recent &amp; Draft Exams</h2>
        {!loading && !error && exams.length > 0 && (
          <button type="button" className={styles.viewAllLink} onClick={() => navigate('/exams')}>
            View all
          </button>
        )}
      </div>

      {loading && (
        <div className={styles.skeleton} aria-busy="true" aria-label="Loading recent exams">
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
        <EmptyState
          title="No exams yet"
          description="Create your first exam to see it here."
          actionLabel="Create New Exam"
          onAction={() => navigate('/exams/new')}
        />
      )}

      {!loading && !error && exams.length > 0 && (
        <ul className={styles.list}>
          {visibleExams.map((exam) => (
            <li
              key={exam.exam_id}
              className={styles.row}
              role="button"
              tabIndex={0}
              onClick={() => navigate(`/exams/${exam.exam_id}`)}
              onKeyDown={(e) => e.key === 'Enter' && navigate(`/exams/${exam.exam_id}`)}
              aria-label={`View exam: ${exam.exam_title}`}
            >
              <span className={styles.title}>{exam.exam_title}</span>
              <StatusBadge status={exam.status} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
