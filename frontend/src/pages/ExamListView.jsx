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

function defaultCreateForm (offeringId = '') {
  return {
    offering_id: offeringId,
    exam_title: 'New Draft Exam',
    exam_date: '',
    instructions: '',
    total_marks: 0,
  }
}

export default function ExamListView () {
  const navigate = useNavigate()

  const [exams, setExams] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [statusFilter, setStatusFilter] = useState('all')
  const [searchTerm, setSearchTerm] = useState('')
  const [createForm, setCreateForm] = useState(defaultCreateForm())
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

      if (!createForm.offering_id && rows.length > 0) {
        setCreateForm(current => ({
          ...current,
          offering_id: rows[0].offering_id,
        }))
      }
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

  function updateCreateField (field, value) {
    setCreateForm(current => ({
      ...current,
      [field]: value,
    }))
    setSuccess('')
  }

  async function handleCreateExam (event) {
    event.preventDefault()

    if (saving) return

    const offeringId = Number(createForm.offering_id)
    if (!offeringId || Number.isNaN(offeringId)) {
      setError('Choose an offering ID before creating an exam.')
      return
    }

    if (!createForm.exam_title.trim()) {
      setError('Exam title is required.')
      return
    }

    setSaving(true)
    setError('')
    setSuccess('')

    try {
      const payload = {
        offering_id: offeringId,
        exam_title: createForm.exam_title.trim(),
        exam_date: createForm.exam_date || null,
        instructions: createForm.instructions.trim() || null,
        total_marks: Number(createForm.total_marks || 0),
      }

      const response = await createExam(payload)
      const newExam = response.data

      setSuccess(`Created ${newExam.exam_title}. Opening builder...`)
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

  function openCreateForm () {
    setShowCreate(true)
    setError('')
    setSuccess('')
    setCreateForm(current => ({
      ...defaultCreateForm(current.offering_id || offeringIds[0] || ''),
      exam_title: current.exam_title || 'New Draft Exam',
    }))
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
            onClick={openCreateForm}
          >
            + Create New Exam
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

      {showCreate && (
        <section className={styles.createPanel} aria-labelledby="create-heading">
          <div className={styles.createHeader}>
            <div>
              <h2 id="create-heading">Create Draft Exam</h2>
              <p>
                Start with exam metadata, then continue in the builder to add questions.
              </p>
            </div>
            <span className={styles.createNote}>
              Uses existing offering IDs until the offerings API is available.
            </span>
          </div>

          <form className={styles.formGrid} onSubmit={handleCreateExam}>
            <label className={styles.field}>
              Offering
              <select
                value={createForm.offering_id}
                onChange={event => updateCreateField('offering_id', event.target.value)}
              >
                <option value="">Choose offering</option>
                {offeringIds.map(offeringId => (
                  <option key={offeringId} value={offeringId}>
                    Offering #{offeringId}
                  </option>
                ))}
              </select>
            </label>

            <label className={styles.field}>
              Title
              <input
                value={createForm.exam_title}
                onChange={event => updateCreateField('exam_title', event.target.value)}
              />
            </label>

            <label className={styles.field}>
              Date
              <input
                type="date"
                value={createForm.exam_date}
                onChange={event => updateCreateField('exam_date', event.target.value)}
              />
            </label>

            <label className={styles.field}>
              Total marks
              <input
                type="number"
                min="0"
                step="0.5"
                value={createForm.total_marks}
                onChange={event => updateCreateField('total_marks', event.target.value)}
              />
            </label>

            <label className={styles.field}>
              Instructions
              <input
                value={createForm.instructions}
                onChange={event => updateCreateField('instructions', event.target.value)}
                placeholder="Optional"
              />
            </label>

            <div className={styles.formActions}>
              <button
                type="submit"
                className={styles.primary}
                disabled={saving}
              >
                {saving ? 'Creating...' : 'Create and Build'}
              </button>

              <button
                type="button"
                className={styles.secondary}
                onClick={() => setShowCreate(false)}
                disabled={saving}
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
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
