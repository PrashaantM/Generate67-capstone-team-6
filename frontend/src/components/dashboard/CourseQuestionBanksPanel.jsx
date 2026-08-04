import React, { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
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

  const loadBanks = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await fetchQuestionBanks(courseId)
      setBanks(res.data)
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Failed to load question banks.'))
      setBanks([])
    } finally {
      setLoading(false)
    }
  }, [courseId])

  useEffect(() => {
    loadBanks()
  }, [loadBanks])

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
        description="Assign a question bank to this course to see it here."
        actionLabel="+ Assign Question Bank"
        onAction={() => navigate(`/courses/${courseId}/banks`)}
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
            <th className={styles.actionsHeader}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {banks.map((bank) => (
            <tr key={bank.bank_id} onClick={() => navigate(`/banks/${bank.bank_id}`)}>
              <td className={styles.nameCell}>{bank.bank_name}</td>
              <td>{bank.question_count ?? 0}</td>
              <td><StatusBadge status={bank.status} /></td>
              <td className={styles.actionsCell} onClick={(event) => event.stopPropagation()}>
                <button type="button" className={styles.openBtn} onClick={() => navigate(`/banks/${bank.bank_id}`)}>
                  Open
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
