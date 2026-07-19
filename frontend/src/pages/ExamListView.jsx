import React, { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  duplicateExam,
  fetchExams,
  getBackendErrorMessage,
  unarchiveExam,
  updateExam,
} from '../api/client'
import styles from './ExamListView.module.css'
import StatusBadge from '../components/common/StatusBadge'
import IconButton from '../components/common/IconButton'

function getErrorMessage (error, fallback) {
  return getBackendErrorMessage(error, fallback)
}

function formatDate (value) {
  return value || 'N/A'
}

function formatMarks (value) {
  if (value === 0) return '0'
  if (value === null || value === undefined) return 'N/A'
  return value
}

const COLUMNS = [
  { key: 'serial', label: '#' },
  { key: 'exam', label: 'Exam' },
  { key: 'date', label: 'Date' },
  { key: 'marks', label: 'Total Marks' },
  { key: 'questions', label: 'Number of Questions' },
  { key: 'course', label: 'Courses & Q-Banks' },
  { key: 'status', label: 'Status' },
  { key: 'actions', label: 'Actions' },
]

// Only columns with meaningfully variable content are resizable; the rest
// stay as thin/fixed as their content allows.
const RESIZABLE_COLUMNS = new Set(['exam', 'course'])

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
  const [courseFilter, setCourseFilter] = useState('all')
  const [searchTerm, setSearchTerm] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [examsOpen, setExamsOpen] = useState(true)

  const courseOptions = useMemo(() => {
    const byCourse = new Map()
    exams.forEach(exam => {
      if (exam.course_id != null && !byCourse.has(exam.course_id)) {
        byCourse.set(exam.course_id, exam.course_name)
      }
    })
    return [...byCourse.entries()].sort((left, right) => left[1].localeCompare(right[1]))
  }, [exams])

  const filteredExams = useMemo(() => {
    return exams.filter(exam => {
      const matchesStatus =
        exam.status === 'archived'
          ? statusFilter === 'archived'
          : statusFilter === 'all' || exam.status === statusFilter

      const matchesCourse =
        courseFilter === 'all' || String(exam.course_id) === courseFilter

      const haystack = [
        exam.exam_title,
        exam.status,
        exam.exam_date,
        exam.offering_id,
        exam.exam_id,
        exam.course_name,
        exam.course_code,
      ]
        .join(' ')
        .toLowerCase()

      return matchesStatus && matchesCourse && haystack.includes(searchTerm.toLowerCase())
    })
  }, [exams, searchTerm, statusFilter, courseFilter])

  const counts = useMemo(() => {
    return exams.reduce(
      (acc, exam) => {
        acc.total += 1
        acc[exam.status] = (acc[exam.status] || 0) + 1
        return acc
      },
      { total: 0, draft: 0, finalized: 0, published: 0, archived: 0, results_uploaded: 0 }
    )
  }, [exams])

  async function loadExams () {
    setLoading(true)
    setError('')

    try {
      const response = await fetchExams()
      setExams(response.data || [])
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Unable to load exams. Refresh the page and try again.'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadExams()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!success) return undefined
    const timer = window.setTimeout(() => setSuccess(''), 4000)
    return () => window.clearTimeout(timer)
  }, [success])

  function handleUploadResults (exam) {
    navigate(`/exams/${exam.exam_id}/results/upload`, {
      state: {
        examTitle: exam.exam_title,
        uploadOrigin: 'exam-list',
      },
    })
  }

  async function handleDuplicate (examId) {
    if (saving) return

    setSaving(true)
    setError('')
    setSuccess('')

    try {
      const response = await duplicateExam(examId)
      navigate(`/exams/${response.data.exam_id}`)
    } catch (requestError) {
      setError(
        getErrorMessage(
          requestError,
          'Unable to duplicate this exam. It may have been deleted or you may no longer have access.'
        )
      )
    } finally {
      setSaving(false)
    }
  }

  async function handleFinalize (examId) {
    if (saving) return
    if (!window.confirm('Finalize this exam? Its questions, order, and marks will be locked.')) return

    setSaving(true)
    setError('')
    setSuccess('')

    try {
      await updateExam(examId, { status: 'finalized' })
      setSuccess('Exam finalized.')
      await loadExams()
    } catch (requestError) {
      setError(
        getErrorMessage(
          requestError,
          'Unable to finalize this exam. Open Exam Details to check its questions, marks, and order first.'
        )
      )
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
      setError(getErrorMessage(requestError, 'Unable to archive this exam. Please try again.'))
    } finally {
      setSaving(false)
    }
  }

  async function handleUnarchive (examId) {
    if (saving) return

    setSaving(true)
    setError('')
    setSuccess('')

    try {
      await unarchiveExam(examId)
      setSuccess('Exam unarchived successfully.')
      await loadExams()
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Unable to unarchive this exam. Please try again.'))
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
            Open Exam Details for draft exams and manage existing exams.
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

      <section className={styles.panel}>
        <button
          type="button"
          className={styles.sectionToggle}
          onClick={() => setExamsOpen(current => !current)}
          aria-expanded={examsOpen}
        >
          <span className={styles.chevron} aria-hidden="true">{examsOpen ? '▾' : '▸'}</span>
          Exams ({counts.total})
        </button>

        {examsOpen && (
          <>
            <div className={styles.toolbar}>
              <div className={styles.stats}>
                <span className={styles.stat}>{counts.total} total</span>
                <span className={styles.stat}>{counts.draft} draft</span>
                <span className={styles.stat}>{counts.finalized || 0} finalized</span>
                <span className={styles.stat}>{counts.results_uploaded || 0} analytics available</span>
                <span className={styles.stat}>{counts.archived} archived</span>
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
                  <option value="results_uploaded">Analytics Available</option>
                  <option value="archived">Archived</option>
                </select>

                <select
                  className={styles.filter}
                  value={courseFilter}
                  onChange={event => setCourseFilter(event.target.value)}
                  aria-label="Filter by course"
                >
                  <option value="all">All courses</option>
                  {courseOptions.map(([id, name]) => (
                    <option key={id} value={String(id)}>{name}</option>
                  ))}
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
                      {COLUMNS.map(column => (
                        <th
                          key={column.key}
                          scope="col"
                          className={
                            column.key === 'serial'
                              ? styles.serialCell
                              : RESIZABLE_COLUMNS.has(column.key)
                                ? styles.resizableHeader
                                : styles.fixedHeader
                          }
                        >
                          {column.label}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody>
                    {filteredExams.map((exam, index) => (
                      <tr
                        key={exam.exam_id}
                        className={styles.clickableRow}
                        tabIndex={0}
                        onClick={() => navigate(`/exams/${exam.exam_id}`)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') navigate(`/exams/${exam.exam_id}`)
                        }}
                      >
                        <td className={styles.serialCell}>{index + 1}</td>
                        <td>
                          <span className={styles.examTitle}>{exam.exam_title}</span>
                        </td>
                        <td className={styles.fixedCell}>{formatDate(exam.exam_date)}</td>
                        <td className={styles.fixedCell}>{formatMarks(exam.total_marks)}</td>
                        <td className={styles.fixedCell}>{exam.question_count ?? 0}</td>
                        <td>
                          <div className={styles.courseCell}>
                            <div className={styles.courseName}>
                              {exam.course_code}
                              {exam.course_name ? <span className={styles.courseCode}> ({exam.course_name})</span> : null}
                            </div>
                            <div className={styles.bankChips}>
                              {(exam.banks || []).length === 0 ? (
                                <span className={styles.muted}>No banks</span>
                              ) : (
                                exam.banks.map(bank => (
                                  <span key={bank.bank_id} className={styles.bankChip}>{bank.bank_name}</span>
                                ))
                              )}
                            </div>
                          </div>
                        </td>
                        <td className={styles.fixedCell} onClick={(event) => event.stopPropagation()}>
                          <StatusBadge status={exam.status} />
                        </td>
                        <td
                          className={`${styles.actionsCell} ${styles.fixedCell}`}
                          onClick={(event) => event.stopPropagation()}
                        >
                          <div className={styles.actionsRow}>
                            {exam.status === 'archived' ? (
                              <IconButton
                                icon="unarchive"
                                label="Unarchive"
                                disabled={saving}
                                onClick={() => handleUnarchive(exam.exam_id)}
                              />
                            ) : (
                              <>
                                <IconButton
                                  icon="duplicate"
                                  label="Duplicate"
                                  disabled={saving}
                                  onClick={() => handleDuplicate(exam.exam_id)}
                                />
                                {exam.status === 'draft' && (
                                  <IconButton
                                    icon="finalize"
                                    label="Finalize"
                                    disabled={saving}
                                    onClick={() => handleFinalize(exam.exam_id)}
                                  />
                                )}
                                {exam.status === 'finalized' && (
                                  <IconButton
                                    icon="upload"
                                    label="Upload Results"
                                    disabled={saving}
                                    onClick={() => handleUploadResults(exam)}
                                  />
                                )}
                                {exam.status === 'results_uploaded' && (
                                  <IconButton
                                    icon="analytics"
                                    label="View Analytics"
                                    disabled={saving}
                                    onClick={() => navigate(`/exams/${exam.exam_id}/analysis`)}
                                  />
                                )}
                                <IconButton
                                  icon="archive"
                                  label="Archive"
                                  danger
                                  disabled={saving}
                                  onClick={() => handleArchive(exam.exam_id)}
                                />
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  )
}
