import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  duplicateExam,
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

  return 'Failed to load exams. Please try again.'
}

function formatDate (value) {
  return value || 'N/A'
}

function formatMarks (value) {
  if (value === 0) return '0'
  if (value === null || value === undefined) return 'N/A'
  return value
}

function normalizeStatus (status) {
  if (status === 'finalized') return 'Finalized'
  if (status === 'published') return 'Published'
  if (status === 'archived') return 'Archived'
  return 'Draft'
}

function getStatusClass (status) {
  if (status === 'finalized' || status === 'published') return styles.finalized
  if (status === 'archived') return styles.archived
  return styles.draft
}

export default function ExamListView () {
  const navigate = useNavigate()

  const [searchParams] = useSearchParams()
  const courseId = searchParams.get('courseId')
  const offeringId = searchParams.get('offeringId')
  const statusParam = searchParams.get('status')
  const [exams, setExams] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [statusFilter, setStatusFilter] = useState(statusParam || 'all')
  const [searchTerm, setSearchTerm] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [openMenu, setOpenMenu] = useState(null)
  const tableRef = useRef(null)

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
      { total: 0, draft: 0, finalized: 0, published: 0, archived: 0 }
    )
  }, [exams])

  async function loadExams () {
    setLoading(true)
    setError('')

    try {
      const response = await fetchExams()
      setExams(response.data || [])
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

  useEffect(() => {
    if (!openMenu) return
    function handlePointerDown (event) {
      const wrapper = event.target.closest('[data-exam-menu]')
      if (!wrapper || wrapper.dataset.examMenu !== String(openMenu)) {
        setOpenMenu(null)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [openMenu])

  function handleEdit (examId) {
    navigate(`/exams/${examId}/edit`)
  }

  function handleBuild (examId) {
    navigate(`/exams/${examId}/build`)
  }

  function handleViewVariants (examId) {
    navigate(`/exams/${examId}`)
  }

  async function handleDuplicate (examId) {
    if (saving) return

    setSaving(true)
    setError('')
    setSuccess('')

    try {
      const response = await duplicateExam(examId)
      navigate(`/exams/${response.data.exam_id}/edit`)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSaving(false)
    }
  }

  async function handleFinalize (examId) {
    if (saving) return

    setSaving(true)
    setError('')
    setSuccess('')

    try {
      await updateExam(examId, { status: 'finalized' })
      setSuccess('Exam finalized successfully.')
      await loadExams()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSaving(false)
    }
  }

  async function handleRevertToDraft (examId) {
    if (saving) return

    setSaving(true)
    setError('')
    setSuccess('')

    try {
      await updateExam(examId, { status: 'draft' })
      setSuccess('Exam reverted to draft.')
      await loadExams()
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
      if (typeof window.alert === 'function') {
        window.alert('Exam archived successfully.')
      }
      await loadExams()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={styles.page}>
      {courseId && offeringId && (
        <button
          type="button"
          className={styles.backLink}
          onClick={() => navigate(`/courses/${courseId}/offerings/${offeringId}`)}
        >
          Back to Course Offering
        </button>
      )}
      <div className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Exam Management</p>
          <h1>Manage Exams</h1>
          <p className={styles.description}>
            Open the builder for draft exams and manage existing exams.
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.primary}
            onClick={() => navigate('/exams/new')}
            disabled={saving}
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

      <section className={styles.panel} aria-labelledby="exam-list-heading">
        <div className={styles.toolbar}>
          <div>
            <h2 id="exam-list-heading">Exams</h2>
            <div className={styles.stats}>
              <span className={styles.stat}>{counts.total} total</span>
              <span className={styles.stat}>{counts.draft} draft</span>
              <span className={styles.stat}>
                {(counts.finalized || 0) + (counts.published || 0)} finalized
              </span>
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
              <option value="published">Published</option>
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
            <table className={styles.table} data-testid="exam-table" ref={tableRef}>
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
                    <td>{exam.exam_title}</td>
                    <td>{formatDate(exam.exam_date)}</td>
                    <td>{formatMarks(exam.total_marks)}</td>
                    <td>
                      <span className={getStatusClass(exam.status)}>
                        {normalizeStatus(exam.status)}
                      </span>
                    </td>
                    <td className={styles.actionsCell}>
                      <div
                        className={styles.menuWrapper}
                        data-exam-menu={exam.exam_id}
                      >
                        <button
                          type="button"
                          className={styles.menuTrigger}
                          aria-label={`Actions for ${exam.exam_title}`}
                          aria-haspopup="menu"
                          aria-expanded={openMenu === exam.exam_id}
                          disabled={saving}
                          onClick={() =>
                            setOpenMenu(prev =>
                              prev === exam.exam_id ? null : exam.exam_id
                            )
                          }
                        >
                          ⋮
                        </button>

                        {openMenu === exam.exam_id && (
                          <div className={styles.menu} role="menu">
                            {exam.status === 'draft' && (
                              <>
                                <button
                                  type="button"
                                  role="menuitem"
                                  className={styles.menuItem}
                                  onClick={() => {
                                    setOpenMenu(null)
                                    handleBuild(exam.exam_id)
                                  }}
                                >
                                  Edit Exam
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  className={styles.menuItem}
                                  aria-label={`Edit Metadata ${exam.exam_title}`}
                                  onClick={() => {
                                    setOpenMenu(null)
                                    handleEdit(exam.exam_id)
                                  }}
                                >
                                  Edit Metadata
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  className={styles.menuItem}
                                  aria-label={`Finalize ${exam.exam_title}`}
                                  onClick={() => {
                                    setOpenMenu(null)
                                    handleFinalize(exam.exam_id)
                                  }}
                                >
                                  Finalize
                                </button>
                              </>
                            )}
                            {(exam.status === 'finalized' || exam.status === 'published') && (
                              <button
                                type="button"
                                role="menuitem"
                                className={styles.menuItem}
                                aria-label={`Generate variants for ${exam.exam_title}`}
                                onClick={() => {
                                  setOpenMenu(null)
                                  handleViewVariants(exam.exam_id)
                                }}
                              >
                                Generate Variants
                              </button>
                            )}
                            {(exam.status === 'finalized' || exam.status === 'published') && (
                              <button
                                type="button"
                                role="menuitem"
                                className={styles.menuItem}
                                aria-label={`Revert to Draft ${exam.exam_title}`}
                                onClick={() => {
                                  setOpenMenu(null)
                                  handleRevertToDraft(exam.exam_id)
                                }}
                              >
                                Revert to Draft
                              </button>
                            )}
                            <button
                              type="button"
                              role="menuitem"
                              className={styles.menuItem}
                              aria-label={`Duplicate ${exam.exam_title}`}
                              onClick={() => {
                                setOpenMenu(null)
                                handleDuplicate(exam.exam_id)
                              }}
                            >
                              Duplicate
                            </button>
                            {exam.status !== 'archived' && (
                              <button
                                type="button"
                                role="menuitem"
                                className={`${styles.menuItem} ${styles.menuItemDanger}`}
                                aria-label={`Archive ${exam.exam_title}`}
                                onClick={() => {
                                  setOpenMenu(null)
                                  handleArchive(exam.exam_id)
                                }}
                              >
                                Archive
                              </button>
                            )}
                          </div>
                        )}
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
