import React, { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { fetchQuestionBanks } from '../../api/question_bank'
import { getBackendErrorMessage } from '../../api/client'
import StatusBadge from '../common/StatusBadge'
import EmptyState from '../common/EmptyState'
import styles from './CourseQuestionBanksPanel.module.css'

export default function CourseQuestionBanksPanel({ courseId }) {
  const navigate = useNavigate()
  const [banks, setBanks] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // The panel is now mounted directly in Course Details, so switching
  // courses quickly can let an older, slower request for course A resolve
  // after course B's — this token lets a response tell whether it's still
  // the latest request before applying it.
  const latestRequestRef = useRef(0)

  useEffect(() => {
    const requestId = ++latestRequestRef.current
    async function load() {
      setLoading(true)
      setError('')
      try {
        const res = await fetchQuestionBanks(courseId)
        if (latestRequestRef.current !== requestId) return
        setBanks(res.data)
      } catch (err) {
        if (latestRequestRef.current !== requestId) return
        setError(getBackendErrorMessage(err, 'Failed to load question banks.'))
        setBanks([])
      } finally {
        if (latestRequestRef.current === requestId) setLoading(false)
      }
    }
    load()
  }, [courseId])

  if (loading) {
    return <p className={styles.loading}>Loading question banks…</p>
  }

  if (error) {
    return <p className={styles.error} role="alert">{error}</p>
  }

  if (banks.length === 0) {
    return (
      <EmptyState
        title="No question banks yet"
        description="Create a question bank for this course to see it here."
      />
    )
  }

  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Name</th>
            <th>Questions</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {banks.map((bank) => (
            <tr
              key={bank.bank_id}
              className={styles.clickableRow}
              role="link"
              tabIndex={0}
              aria-label={`Open question bank ${bank.bank_name}`}
              onClick={() => navigate(`/banks/${bank.bank_id}`)}
              onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  navigate(`/banks/${bank.bank_id}`)
                }
              }}
            >
              <td className={styles.nameCell}>
                <Link to={`/banks/${bank.bank_id}`} onClick={(event) => event.stopPropagation()}>
                  {bank.bank_name}
                </Link>
              </td>
              <td>{bank.question_count ?? 0}</td>
              <td><StatusBadge status={bank.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
