import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  deleteExam,
  duplicateExam,
  fetchExams,
  getBackendErrorMessage,
  unarchiveExam,
  updateExam,
} from '../api/client'
import { fetchCourseOfferings, fetchCourses } from '../api/courses'
import { removeExamResults } from '../api/results'
import styles from './ExamListView.module.css'
import StatusBadge from '../components/common/StatusBadge'
import IconButton from '../components/common/IconButton'
import Tooltip from '../components/common/Tooltip'
import Modal from '../components/common/Modal'
import PopoverCard from '../components/common/PopoverCard'
import ContextMenu from '../components/common/ContextMenu'

function formatOfferingLabel (offering) {
  const courseLabel = offering.course_code || offering.course_name || `Course #${offering.course_id}`
  const parts = [
    courseLabel,
    offering.term,
    offering.year,
    offering.section ? `Section ${offering.section}` : null,
  ].filter(Boolean)

  return parts.join(' · ')
}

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
  const [pinnedStatus, setPinnedStatus] = useState(null)
  const [courseFilter, setCourseFilter] = useState('all')
  const [searchTerm, setSearchTerm] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [completionBlockedExam, setCompletionBlockedExam] = useState(null)
  const [examsOpen, setExamsOpen] = useState(true)

  const [createMenuOpen, setCreateMenuOpen] = useState(false)
  const [offeringOptions, setOfferingOptions] = useState([])
  const [offeringsLoading, setOfferingsLoading] = useState(false)
  const [offeringsError, setOfferingsError] = useState('')
  const [selectedOfferingId, setSelectedOfferingId] = useState('')
  const createButtonRef = useRef(null)

  const [duplicateDialogExam, setDuplicateDialogExam] = useState(null)

  const [selectedIds, setSelectedIds] = useState(() => new Set())
  const [contextMenu, setContextMenu] = useState(null)
  // Mirrors `saving` for a synchronous reentrancy check -- `saving` is React
  // state, so a second bulk action triggered in the same tick (before the
  // re-render that disables the toolbar/menu lands) would still read the
  // stale `false` from closure. The ref is updated immediately instead.
  const savingRef = useRef(false)
  const dragRef = useRef({ dragging: false, moved: false })
  // Shared anchor for range selection -- kept in sync across drag-select,
  // Ctrl/Cmd-click, and Shift-click so they don't disagree about where a
  // range starts.
  const anchorIndexRef = useRef(null)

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

  const sortedExams = useMemo(() => {
    if (!pinnedStatus) return filteredExams
    return [...filteredExams].sort(
      (left, right) => (right.status === pinnedStatus) - (left.status === pinnedStatus)
    )
  }, [filteredExams, pinnedStatus])

  const counts = useMemo(() => {
    return exams.reduce(
      (acc, exam) => {
        if (exam.status !== 'archived') acc.total += 1
        acc[exam.status] = (acc[exam.status] || 0) + 1
        return acc
      },
      {
        total: 0,
        draft: 0,
        finalized: 0,
        completed: 0,
        analytics_available: 0,
        archived: 0,
      }
    )
  }, [exams])

  const selectedExams = useMemo(
    () => exams.filter(exam => selectedIds.has(exam.exam_id)),
    [exams, selectedIds]
  )
  const archivableSelected = useMemo(
    () => selectedExams.filter(exam => exam.status !== 'archived'),
    [selectedExams]
  )
  const unarchivableSelected = useMemo(
    () => selectedExams.filter(exam =>
      exam.status === 'archived' && exam.course_status !== 'archived' && exam.offering_status !== 'archived'
    ),
    [selectedExams]
  )
  const deletableSelected = useMemo(
    () => selectedExams.filter(exam => exam.status === 'draft' || exam.status === 'archived'),
    [selectedExams]
  )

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
    setSelectedIds(new Set())
    anchorIndexRef.current = null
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

  // Selection is scoped to the current filter view -- re-scoping invalidates it.
  useEffect(() => {
    setSelectedIds(new Set())
    anchorIndexRef.current = null
  }, [statusFilter, courseFilter, searchTerm, pinnedStatus])

  useEffect(() => {
    function handleMouseUp () {
      dragRef.current.dragging = false
    }
    function handleKeyDown (event) {
      if (event.key === 'Escape') {
        setSelectedIds(new Set())
        anchorIndexRef.current = null
      }
    }
    document.addEventListener('mouseup', handleMouseUp)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mouseup', handleMouseUp)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  function handleRowMouseDown (event, index) {
    if (event.button !== 0) return
    if (event.target.closest('[data-row-selection-ignore]')) return
    if (event.shiftKey) {
      // A Shift-click's mousedown fires before its click handler runs --
      // don't clobber the anchor the click handler needs to read, and don't
      // start a drag-select from here (Shift-click is a discrete range
      // selection, not a drag).
      dragRef.current = { dragging: false, moved: false }
      return
    }
    dragRef.current = { dragging: true, moved: false }
    anchorIndexRef.current = index
  }

  function handleRowMouseEnter (index) {
    if (!dragRef.current.dragging) return
    dragRef.current.moved = true
    const [start, end] = [anchorIndexRef.current, index].sort((a, b) => a - b)
    setSelectedIds(new Set(sortedExams.slice(start, end + 1).map(exam => exam.exam_id)))
  }

  function handleRowClick (event, exam, index) {
    if (dragRef.current.moved) {
      dragRef.current.moved = false
      return
    }

    if (event.shiftKey) {
      // No prior anchor (e.g. a cold-start Shift-click) selects just this
      // row and plants the anchor here, instead of falling through to
      // navigation.
      const anchor = anchorIndexRef.current ?? index
      const [start, end] = [anchor, index].sort((a, b) => a - b)
      setSelectedIds(new Set(sortedExams.slice(start, end + 1).map(item => item.exam_id)))
      anchorIndexRef.current = anchor
      return
    }

    if (event.metaKey || event.ctrlKey) {
      setSelectedIds(current => {
        const next = new Set(current)
        if (next.has(exam.exam_id)) next.delete(exam.exam_id)
        else next.add(exam.exam_id)
        return next
      })
      anchorIndexRef.current = index
      return
    }

    if (selectedIds.size > 0) {
      // A click while a selection is active cancels the selection instead
      // of navigating -- click-and-drag (or Ctrl/Shift-click) to select,
      // then use the selection toolbar or right-click menu to act on it.
      setSelectedIds(new Set())
      anchorIndexRef.current = null
      return
    }

    navigate(`/exams/${exam.exam_id}`)
  }

  function handleRowContextMenu (event, exam, index) {
    event.preventDefault()
    if (savingRef.current) return
    setSelectedIds(current => (current.has(exam.exam_id) ? current : new Set([exam.exam_id])))
    anchorIndexRef.current = index
    setContextMenu({ x: event.clientX, y: event.clientY })
  }

  async function runBulkAction (targets, actionFn, { confirmMessage, successVerb }) {
    if (targets.length === 0) return
    if (savingRef.current) return
    if (confirmMessage && !window.confirm(confirmMessage)) return

    savingRef.current = true
    setSaving(true)
    setError('')
    setSuccess('')
    setContextMenu(null)

    try {
      const failedExams = []
      for (const exam of targets) {
        try {
          // eslint-disable-next-line no-await-in-loop
          await actionFn(exam)
        } catch {
          failedExams.push(exam)
        }
      }

      const succeeded = targets.length - failedExams.length
      await loadExams()

      if (failedExams.length > 0) {
        // Keep the failed exams selected (loadExams clears the selection) so
        // the user can see exactly which ones need a retry.
        setSelectedIds(new Set(failedExams.map(exam => exam.exam_id)))
        const names = failedExams.map(exam => exam.exam_title).join(', ')
        setError(`${successVerb} ${succeeded} of ${targets.length} exam(s); failed: ${names}.`)
      } else {
        setSuccess(`${successVerb} ${succeeded} exam(s).`)
      }
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  function handleBulkArchive () {
    return runBulkAction(
      archivableSelected,
      exam => updateExam(exam.exam_id, { status: 'archived' }),
      { confirmMessage: `Archive ${archivableSelected.length} exam(s)?`, successVerb: 'Archived' }
    )
  }

  function handleBulkUnarchive () {
    return runBulkAction(
      unarchivableSelected,
      exam => unarchiveExam(exam.exam_id),
      { confirmMessage: null, successVerb: 'Unarchived' }
    )
  }

  function handleBulkDeletePermanently () {
    return runBulkAction(
      deletableSelected,
      exam => deleteExam(exam.exam_id),
      {
        confirmMessage: `Permanently delete ${deletableSelected.length} exam(s)? This cannot be undone.`,
        successVerb: 'Deleted',
      }
    )
  }

  function clearSelection () {
    setSelectedIds(new Set())
    setContextMenu(null)
    anchorIndexRef.current = null
  }

  function handleUploadResults (exam) {
    navigate(`/exams/${exam.exam_id}/results/upload`, {
      state: {
        examTitle: exam.exam_title,
        uploadOrigin: 'exam-list',
      },
    })
  }

  async function handleRemoveResults(exam) {
    if (savingRef.current) return

    const confirmed = window.confirm(
      `Remove all uploaded results for "${exam.exam_title}"?\n\n` +
      'This will delete student responses, scores, upload history, and the ' +
      'current analysis. You will be able to import a new results CSV afterward.'
    )

    if (!confirmed) return

    savingRef.current = true
    setSaving(true)
    setError('')
    setSuccess('')

    try {
      const result = await removeExamResults(exam.exam_id)

      await loadExams()

      setSuccess(
        result?.message ||
        'Exam results and analysis removed successfully. You can now import new results.'
      )
    } catch (requestError) {
      setError(
        getErrorMessage(
          requestError,
          'Unable to remove the uploaded results. Please try again.'
        )
      )
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  async function openCreateMenu () {
    setCreateMenuOpen(true)
    if (offeringOptions.length > 0 || offeringsLoading) return

    setOfferingsLoading(true)
    setOfferingsError('')

    try {
      const coursesResponse = await fetchCourses()
      const courses = coursesResponse.data || []
      const offeringResponses = await Promise.all(
        courses.map(course => fetchCourseOfferings(course.course_id))
      )
      const ownedOfferings = offeringResponses.flatMap((response, index) => {
        const course = courses[index]
        return (response.data || []).map(offering => ({
          ...offering,
          course_code: course.course_code,
          course_name: course.course_name,
        }))
      })
      setOfferingOptions(ownedOfferings)
      if (ownedOfferings[0]) setSelectedOfferingId(String(ownedOfferings[0].offering_id))
    } catch (requestError) {
      setOfferingsError(getErrorMessage(requestError, 'Unable to load course offerings.'))
    } finally {
      setOfferingsLoading(false)
    }
  }

  function handleStartNewExam () {
    if (!selectedOfferingId) return
    const offering = offeringOptions.find(option => String(option.offering_id) === selectedOfferingId)
    setCreateMenuOpen(false)
    navigate('/exams/new', {
      state: {
        offeringId: Number(selectedOfferingId),
        offeringLabel: offering ? formatOfferingLabel(offering) : '',
      },
    })
  }

  async function handleDuplicate (examId, keepVariants = false) {
    if (saving) return

    setSaving(true)
    setError('')
    setSuccess('')

    try {
      const response = await duplicateExam(examId, { keep_variants: keepVariants })
      navigate(`/exams/${response.data.exam_id}`, { state: { freshlyCreated: true } })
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

  function handleDuplicateClick (exam) {
    if (exam.status === 'completed' || exam.status === 'analytics_available') {
      setDuplicateDialogExam(exam)
      return
    }
    handleDuplicate(exam.exam_id)
  }

  function confirmDuplicateWithVariants (keepVariants) {
    const exam = duplicateDialogExam
    setDuplicateDialogExam(null)
    if (!exam) return
    handleDuplicate(exam.exam_id, keepVariants)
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

  async function handleExamComplete (exam) {
    if (saving) return
    if (exam.variant_count === 0) {
      setCompletionBlockedExam(exam)
      return
    }
    if (!window.confirm('Mark this exam as complete?')) return

    setSaving(true)
    setError('')
    setSuccess('')

    try {
      await updateExam(exam.exam_id, { status: 'completed' })
      setSuccess('Exam marked complete.')
      await loadExams()
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Unable to mark this exam complete. Please try again.'))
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

  async function handleDeletePermanently (examId) {
    if (saving) return
    if (!window.confirm('Permanently delete this exam? This cannot be undone.')) return

    setSaving(true)
    setError('')
    setSuccess('')

    try {
      await deleteExam(examId)
      setSuccess('Exam permanently deleted.')
      await loadExams()
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Unable to delete this exam. Please try again.'))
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
            ref={createButtonRef}
            type="button"
            className={styles.primary}
            onClick={openCreateMenu}
            disabled={saving}
          >
            + Create New Exam
          </button>
          <PopoverCard
            open={createMenuOpen}
            onClose={() => setCreateMenuOpen(false)}
            anchorEl={createButtonRef.current}
          >
            <div className={styles.createExamPopover}>
              <h3>Create a New Exam</h3>
              <p className={styles.muted}>
                Choose a course offering, then fill in the exam details on the next page. Nothing is saved until you save those details.
              </p>
              {offeringsError && (
                <p className={styles.error} role="alert">{offeringsError}</p>
              )}
              {offeringsLoading ? (
                <p className={styles.muted}>Loading course offerings...</p>
              ) : offeringOptions.length === 0 ? (
                <p className={styles.muted}>No course offerings found. Create a course first.</p>
              ) : (
                <select
                  className={styles.filter}
                  aria-label="Course offering"
                  value={selectedOfferingId}
                  onChange={event => setSelectedOfferingId(event.target.value)}
                >
                  {offeringOptions.map(offering => (
                    <option key={offering.offering_id} value={String(offering.offering_id)}>
                      {formatOfferingLabel(offering)}
                    </option>
                  ))}
                </select>
              )}
              <div className={styles.formActions}>
                <button type="button" className={styles.secondary} onClick={() => setCreateMenuOpen(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className={styles.primary}
                  disabled={!selectedOfferingId}
                  onClick={handleStartNewExam}
                >
                  Create Draft
                </button>
              </div>
            </div>
          </PopoverCard>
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
                <button
                  type="button"
                  className={`${styles.stat} ${!pinnedStatus && statusFilter === 'all' ? styles.statActive : ''}`}
                  onClick={() => { setPinnedStatus(null); setStatusFilter('all') }}
                >
                  {counts.total} total
                </button>
                {[
                  ['draft', 'draft'],
                  ['finalized', 'finalized'],
                  ['completed', 'completed'],
                  ['analytics_available', 'analytics available'],
                ].map(([statusKey, label]) => (
                  <button
                    key={statusKey}
                    type="button"
                    className={`${styles.stat} ${pinnedStatus === statusKey ? styles.statActive : ''}`}
                    onClick={() => {
                      setStatusFilter('all')
                      setPinnedStatus(current => (current === statusKey ? null : statusKey))
                    }}
                  >
                    {counts[statusKey] || 0} {label}
                  </button>
                ))}
                <button
                  type="button"
                  className={`${styles.stat} ${statusFilter === 'archived' ? styles.statActive : ''}`}
                  onClick={() => { setStatusFilter('archived'); setPinnedStatus(null) }}
                >
                  {counts.archived} archived
                </button>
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
                  <option value="all">All</option>
                  <option value="draft">Draft</option>
                  <option value="finalized">Finalized</option>
                  <option value="completed">Completed</option>
                  <option value="analytics_available">Analytics Available</option>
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

            {selectedIds.size > 0 && (
              <div className={styles.selectionToolbar} role="toolbar" aria-label="Bulk exam actions">
                <span className={styles.selectionCount}>{selectedIds.size} selected</span>
                {archivableSelected.length > 0 && (
                  <button
                    type="button"
                    className={styles.smallButton}
                    disabled={saving}
                    onClick={handleBulkArchive}
                  >
                    Archive
                  </button>
                )}
                {unarchivableSelected.length > 0 && (
                  <button
                    type="button"
                    className={styles.smallButton}
                    disabled={saving}
                    onClick={handleBulkUnarchive}
                  >
                    Unarchive
                  </button>
                )}
                {deletableSelected.length > 0 && (
                  <button
                    type="button"
                    className={styles.danger}
                    disabled={saving}
                    onClick={handleBulkDeletePermanently}
                  >
                    Delete Permanently
                  </button>
                )}
                <button type="button" className={styles.secondary} disabled={saving} onClick={clearSelection}>
                  Clear Selection
                </button>
              </div>
            )}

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
                    {sortedExams.map((exam, index) => (
                      <tr
                        key={exam.exam_id}
                        className={
                          selectedIds.has(exam.exam_id)
                            ? `${styles.clickableRow} ${styles.selectedRow}`
                            : styles.clickableRow
                        }
                        tabIndex={0}
                        onMouseDown={(event) => handleRowMouseDown(event, index)}
                        onMouseEnter={() => handleRowMouseEnter(index)}
                        onClick={(event) => handleRowClick(event, exam, index)}
                        onContextMenu={(event) => handleRowContextMenu(event, exam, index)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') navigate(`/exams/${exam.exam_id}`)
                        }}
                      >
                        <td className={styles.serialCell}>{index + 1}</td>
                        <td>
                          <Tooltip content={exam.exam_title}>
                            <span className={styles.examTitle}>{exam.exam_title}</span>
                          </Tooltip>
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
                        <td
                          className={styles.fixedCell}
                          data-row-selection-ignore
                          onClick={(event) => event.stopPropagation()}
                        >
                          <StatusBadge status={exam.status} />
                        </td>
                        <td
                          className={`${styles.actionsCell} ${styles.fixedCell}`}
                          data-row-selection-ignore
                          onClick={(event) => event.stopPropagation()}
                        >
                          <div className={styles.actionsRow}>
                            {exam.status === 'archived' && (
                              <>
                                <IconButton
                                  icon="unarchive"
                                  label={
                                    exam.course_status === 'archived'
                                      ? 'Course is archived — unarchive the course first'
                                      : exam.offering_status === 'archived'
                                        ? 'Course offering is archived — unarchive the offering first'
                                        : 'Unarchive'
                                  }
                                  disabled={saving || exam.course_status === 'archived' || exam.offering_status === 'archived'}
                                  onClick={() => handleUnarchive(exam.exam_id)}
                                />
                                <IconButton
                                  icon="remove"
                                  label="Delete Permanently"
                                  danger
                                  disabled={saving}
                                  onClick={() => handleDeletePermanently(exam.exam_id)}
                                />
                              </>
                            )}
                            {exam.status === 'draft' && (
                              <>
                                <IconButton
                                  icon="finalize"
                                  label="Finalize"
                                  disabled={saving}
                                  onClick={() => handleFinalize(exam.exam_id)}
                                />
                                <IconButton
                                  icon="duplicate"
                                  label="Duplicate"
                                  disabled={saving}
                                  onClick={() => handleDuplicateClick(exam)}
                                />
                                <IconButton
                                  icon="archive"
                                  label="Archive"
                                  danger
                                  disabled={saving}
                                  onClick={() => handleArchive(exam.exam_id)}
                                />
                              </>
                            )}
                            {exam.status === 'finalized' && (
                              <>
                                <IconButton
                                  icon="export"
                                  label="Export Exam"
                                  disabled={saving}
                                  onClick={() => navigate(`/exports?examId=${exam.exam_id}`)}
                                />
                                <IconButton
                                  icon="finalize"
                                  label="Exam Complete"
                                  disabled={saving}
                                  onClick={() => handleExamComplete(exam)}
                                />
                                <IconButton
                                  icon="duplicate"
                                  label="Duplicate"
                                  disabled={saving}
                                  onClick={() => handleDuplicateClick(exam)}
                                />
                                <IconButton
                                  icon="archive"
                                  label="Archive"
                                  danger
                                  disabled={saving}
                                  onClick={() => handleArchive(exam.exam_id)}
                                />
                              </>
                            )}
                            {exam.status === 'completed' && (
                              <>
                                <IconButton
                                  icon="export"
                                  label="Export Exam"
                                  disabled={saving}
                                  onClick={() => navigate(`/exports?examId=${exam.exam_id}`)}
                                />
                                <IconButton
                                  icon="duplicate"
                                  label="Duplicate"
                                  disabled={saving}
                                  onClick={() => handleDuplicateClick(exam)}
                                />
                                <IconButton
                                  icon="upload"
                                  label="Upload Results"
                                  disabled={saving}
                                  onClick={() => handleUploadResults(exam)}
                                />
                                <IconButton
                                  icon="archive"
                                  label="Archive"
                                  danger
                                  disabled={saving}
                                  onClick={() => handleArchive(exam.exam_id)}
                                />
                              </>
                            )}
                            {exam.status === 'analytics_available' && (
                            <>
                              <IconButton
                                icon="export"
                                label="Export Exam"
                                disabled={saving}
                                onClick={() => navigate(`/exports?examId=${exam.exam_id}`)}
                              />
                              <IconButton
                                icon="duplicate"
                                label="Duplicate"
                                disabled={saving}
                                onClick={() => handleDuplicateClick(exam)}
                              />
                              <IconButton
                                icon="analytics"
                                label="View Analysis"
                                disabled={saving}
                                onClick={() => navigate(`/exams/${exam.exam_id}/analysis`)}
                              />
                              <IconButton
                                icon="remove"
                                label="Remove Results"
                                danger
                                disabled={saving}
                                onClick={() => handleRemoveResults(exam)}
                              />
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

      <Modal
        open={Boolean(completionBlockedExam)}
        onClose={() => setCompletionBlockedExam(null)}
        title="Generate a variant first"
        footer={(
          <>
            <button type="button" className={styles.secondary} onClick={() => setCompletionBlockedExam(null)}>Close</button>
            <button type="button" className={styles.primary} onClick={() => {
              const examId = completionBlockedExam?.exam_id
              setCompletionBlockedExam(null)
              if (examId) navigate(`/exams/${examId}`)
            }}>Open Exam</button>
          </>
        )}
      >
        <p>At least one exam variant must be generated before this exam can be marked complete.</p>
      </Modal>
      <Modal
        open={Boolean(duplicateDialogExam)}
        onClose={() => setDuplicateDialogExam(null)}
        title="Duplicate Exam"
        footer={
          <>
            <button type="button" className={styles.secondary} onClick={() => setDuplicateDialogExam(null)}>
              Cancel
            </button>
            <button type="button" className={styles.secondary} onClick={() => confirmDuplicateWithVariants(false)}>
              Discard Variants
            </button>
            <button type="button" className={styles.primary} onClick={() => confirmDuplicateWithVariants(true)}>
              Keep Variants
            </button>
          </>
        }
      >
        <p>The duplicate is created as a new draft. Choose whether to carry over its generated exam variants.</p>
        {duplicateDialogExam?.status === 'analytics_available' && (
          <p className={styles.warning}>
            Analytics and imported results will not carry over to the duplicate.
          </p>
        )}
      </Modal>

      <ContextMenu
        open={Boolean(contextMenu)}
        x={contextMenu?.x ?? 0}
        y={contextMenu?.y ?? 0}
        onClose={() => setContextMenu(null)}
        header={`${selectedIds.size} selected`}
        items={[
          archivableSelected.length > 0 && {
            label: `Archive ${archivableSelected.length}`,
            onClick: handleBulkArchive,
            disabled: saving,
          },
          unarchivableSelected.length > 0 && {
            label: `Unarchive ${unarchivableSelected.length}`,
            onClick: handleBulkUnarchive,
            disabled: saving,
          },
          deletableSelected.length > 0 && {
            label: `Delete ${deletableSelected.length} Permanently`,
            onClick: handleBulkDeletePermanently,
            danger: true,
            disabled: saving,
          },
          { label: 'Clear Selection', onClick: clearSelection, disabled: saving },
        ].filter(Boolean)}
      />
    </div>
  )
}
