import React, { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  createExam,
  fetchExams,
  updateExam,
} from '../api/client'
import styles from './ExamListView.module.css'

function getErrorMessage (error) {
  const detail = error.response?.data?.detail

  if (typeof detail === 'string') return detail

  if (Array.isArray(detail)) {
    return detail
      .map(item => item.msg || item.message)
      .filter(Boolean)
      .join(' ')
  }

  return 'Unable to complete the request. Please try again.'
}

function formatDate (value) {
  if (!value) return 'No date set'
  return value
}

function normalizeStatus (status) {
  if (status === 'finalized') return 'Finalized'
  if (status === 'archived') return 'Archived'
  return 'Draft'
}

function getStatusClass (status) {
  if (status === 'finalized') return styles.finalized
  if (status === 'archived') return styles.archived
  return styles.draft
}


export default function ExamListView () {
  const navigate = useNavigate()

  const [exams, setExams] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [statusFilter, setStatusFilter] = useState('all')
  const [searchTerm, setSearchTerm] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const offeringIds = useMemo(() => {
    const ids = [...new Set(exams.map(exam => exam.offering_id).filter(Boolean))]
    return ids.sort((left, right) => Number(right) - Number(left))
  }, [exams])

  const filteredExams = useMemo(() => {
    return exams.filter(exam => {
      const matchesStatus =
        statusFilter === 'all' || exam.status === statusFilter

      const haystack = [
        exam.exam_title,
        exam.status,
        exam.exam_date,
        exam.offering_id,
        exam.exam_id,
      ]
        .join(' ')
        .toLowerCase()

      return matchesStatus && haystack.includes(searchTerm.toLowerCase())
    })
  }, [exams, searchTerm, statusFilter])

  const counts = useMemo(() => {
    return exams.reduce(
      (acc, exam) => {
        acc.total += 1
        acc[exam.status] = (acc[exam.status] || 0) + 1
        return acc
      },
      { total: 0, draft: 0, finalized: 0, archived: 0 }
    )
  }, [exams])

  async function loadExams () {
    setLoading(true)
    setError('')

    try {
      const response = await fetchExams()
      const rows = response.data || []
      setExams(rows)

    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadExams()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])


  async function handleCreateExam () {
    if (saving) return

    const offeringId = Number(offeringIds[0])
    if (!offeringId || Number.isNaN(offeringId)) {
      setError('Cannot create an exam yet because no offering ID is available.')
      return
    }

    setSaving(true)
    setError('')
    setSuccess('')

    try {
      const response = await createExam({
        offering_id: offeringId,
        exam_title: 'New Draft Exam',
        exam_date: null,
        instructions: null,
        total_marks: 0,
      })
      const newExam = response.data

      navigate(`/exams/${newExam.exam_id}/build`)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSaving(false)
    }
  }

  async function handleArchive (examId) {
    if (saving) return
    if (!window.confirm('Archive this exam?')) return

    setSaving(true)
    setError('')
    setSuccess('')

    try {
      await updateExam(examId, { status: 'archived' })
      setSuccess('Exam archived successfully.')
      await loadExams()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSaving(false)
    }
  }


  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Exam Management</p>
          <h1>Manage Exams</h1>
          <p className={styles.description}>
            Create draft exams, open the builder for drafts, and archive old work.
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.primary}
            onClick={handleCreateExam}
            disabled={saving}
          >
            {saving ? 'Creating...' : '+ Create New Exam'}
          </button>
        </div>
      </div>

      {success && (
        <p className={styles.success} role="status">
          {success}
        </p>
      )}

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}


      <section className={styles.panel} aria-labelledby="exam-list-heading">
        <div className={styles.toolbar}>
          <div>
            <h2 id="exam-list-heading">Exams</h2>
            <div className={styles.stats}>
              <span className={styles.stat}>{counts.total} total</span>
              <span className={styles.stat}>{counts.draft} draft</span>
              <span className={styles.stat}>{counts.finalized} finalized</span>
              <span className={styles.stat}>{counts.archived} archived</span>
            </div>
          </div>

          <div className={styles.headerActions}>
            <input
              className={styles.search}
              placeholder="Search exams..."
              value={searchTerm}
              onChange={event => setSearchTerm(event.target.value)}
            />

            <select
              className={styles.filter}
              value={statusFilter}
              onChange={event => setStatusFilter(event.target.value)}
              aria-label="Filter by status"
            >
              <option value="all">All statuses</option>
              <option value="draft">Draft</option>
              <option value="finalized">Finalized</option>
              <option value="archived">Archived</option>
            </select>
          </div>
        </div>

        {loading ? (
          <p className={styles.muted}>Loading exams...</p>
        ) : filteredExams.length === 0 ? (
          <div className={styles.empty}>
            <h3>No exams found</h3>
            <p>Create a draft exam or adjust your filters.</p>
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table} data-testid="exam-table">
              <thead>
                <tr>
                  <th>Exam</th>
                  <th>Date</th>
                  <th>Total Marks</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>

              <tbody>
                {filteredExams.map(exam => (
                  <tr key={exam.exam_id}>
                    <td className={styles.titleCell}>
                      <strong>{exam.exam_title}</strong>
                      <span className={styles.meta}>
                        Exam #{exam.exam_id} · Offering #{exam.offering_id}
                      </span>
                    </td>
                    <td>{formatDate(exam.exam_date)}</td>
                    <td>{exam.total_marks ?? 0}</td>
                    <td>
                      <span className={`${styles.badge} ${getStatusClass(exam.status)}`}>
                        {normalizeStatus(exam.status)}
                      </span>
                    </td>
                    <td>
                      <div className={styles.tableActions}>
                        <button
                          type="button"
                          className={styles.primary}
                          onClick={() => navigate(`/exams/${exam.exam_id}/build`)}
                          disabled={exam.status !== 'draft'}
                        >
                          {exam.status === 'draft' ? 'Build Exam' : 'Draft Only'}
                        </button>

                        <button
                          type="button"
                          className={styles.danger}
                          onClick={() => handleArchive(exam.exam_id)}
                          disabled={saving || exam.status !== 'draft'}
                        >
                          Archive
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
