import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { NavLink, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  archiveCourseOffering,
  createCourseOffering,
  fetchCourse,
  fetchCourseMembers,
  fetchCourseOfferings,
  addCourseMember,
  removeCourseMember,
  unarchiveCourseOffering,
  updateCourseOffering,
} from '../api/courses'
import { fetchRoster, removeRosterStudent, updateRosterStudent } from '../api/roster'
import { fetchOfferingBanks, updateBankStatus } from '../api/question_bank'
import { fetchExams, getBackendErrorMessage } from '../api/client'
import { getOfferingReportAvailability } from '../api/reports'
import CourseOfferingModal from '../components/courseOffering/CourseOfferingModal'
import QuestionBankExportModal from '../components/questions/QuestionBankExportModal'
import StatusBadge from '../components/common/StatusBadge'
import OverflowMenu from '../components/common/OverflowMenu'
import EmptyState from '../components/common/EmptyState'
import PlusIconButton from '../components/common/PlusIconButton'
import ReportIconButton from '../components/common/ReportIconButton'
import FormField from '../components/common/FormField'
import PopoverCard from '../components/common/PopoverCard'
import EditableText from '../components/common/EditableText'
import { useSetPageMeta } from '../components/Layout'
import { useAuth } from '../context/AuthContext'
import styles from './CourseDetail.module.css'
import { getExamSummary } from '../api/analysis'

function formatEnrolledDate(value) {
  if (!value) return 'Unknown'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Unknown'
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function offeringLabel(offering) {
  return `${offering.term} ${offering.year} · Section ${offering.section}`
}

export default function CourseDetail() {
  const { courseId } = useParams()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { user } = useAuth() || {}

  const [course, setCourse] = useState(null)
  const [offerings, setOfferings] = useState([])
  const [selectedOfferingId, setSelectedOfferingId] = useState(searchParams.get('offering'))
  const [editingOffering, setEditingOffering] = useState(null)
  const [showOfferingModal, setShowOfferingModal] = useState(false)

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const [error, setError] = useState('')
  const [offeringError, setOfferingError] = useState('')

  const [banks, setBanks] = useState([])
  const [banksLoading, setBanksLoading] = useState(true)
  const [banksError, setBanksError] = useState('')
  const [exportAllModalOpen, setExportAllModalOpen] = useState(false)
  const [archivingBankId, setArchivingBankId] = useState(null)

  const [roster, setRoster] = useState([])
  const [rosterLoading, setRosterLoading] = useState(false)
  const [rosterError, setRosterError] = useState('')
  const [removingStudentId, setRemovingStudentId] = useState(null)
  const [popoverStudent, setPopoverStudent] = useState(null)
  const [popoverAnchor, setPopoverAnchor] = useState(null)

  const [exams, setExams] = useState([])
  const [examsLoading, setExamsLoading] = useState(false)

  const [reportAvailability, setReportAvailability] = useState(null)
  const [reportsLoading, setReportsLoading] = useState(false)
  const [reportsError, setReportsError] = useState('')
  const [analysisAvailability, setAnalysisAvailability] = useState({})
  const [analysisAvailabilityLoading, setAnalysisAvailabilityLoading] = useState(false)
  const [analysisAvailabilityError, setAnalysisAvailabilityError] = useState('')
  const [analysisMessage, setAnalysisMessage] = useState('')

  const [members, setMembers] = useState([])
  const [membersLoading, setMembersLoading] = useState(false)
  const [membersError, setMembersError] = useState('')
  const [memberEmail, setMemberEmail] = useState('')
  const [addingMember, setAddingMember] = useState(false)
  const [removingMemberId, setRemovingMemberId] = useState(null)

  const isCourseOwner = Boolean(
    course && user?.user_id != null && Number(course.created_by_user_id) === Number(user.user_id)
  )

  useSetPageMeta({ hideSidebar: true })

  const loadCourseWorkspace = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const [courseResponse, offeringsResponse] = await Promise.all([
        fetchCourse(courseId),
        fetchCourseOfferings(courseId),
      ])

      setCourse(courseResponse.data)
      setOfferings(offeringsResponse.data)
    } catch {
      setError('Failed to load course workspace.')
    } finally {
      setLoading(false)
    }
  }, [courseId])

  const loadMembers = useCallback(async () => {
    setMembersLoading(true)
    setMembersError('')
    try {
      const response = await fetchCourseMembers(courseId)
      setMembers(response.data || [])
    } catch (err) {
      setMembersError(getBackendErrorMessage(err, 'Failed to load collaborators.'))
      setMembers([])
    } finally {
      setMembersLoading(false)
    }
  }, [courseId])

  useEffect(() => {
    loadCourseWorkspace()
  }, [loadCourseWorkspace])

  useEffect(() => {
    if (!course) return
    loadMembers()
  }, [course, loadMembers])

  useEffect(() => {
    setExamsLoading(true)
    fetchExams()
      .then((res) => setExams(res.data || []))
      .catch(() => setExams([]))
      .finally(() => setExamsLoading(false))
  }, [courseId])

  useEffect(() => {
    if (!analysisMessage) return undefined

    const timeoutId = window.setTimeout(() => {
      setAnalysisMessage('')
    }, 15000)

    return () => {
      window.clearTimeout(timeoutId)
    }
  }, [analysisMessage])

  const activeOfferings = useMemo(
    () => offerings.filter((offering) => offering.status === 'active'),
    [offerings]
  )
  const archivedOfferings = useMemo(
    () => offerings.filter((offering) => offering.status === 'archived'),
    [offerings]
  )
  const sortedOfferings = useMemo(
    () => [...activeOfferings, ...archivedOfferings],
    [activeOfferings, archivedOfferings]
  )

  useEffect(() => {
    if (sortedOfferings.length === 0) return
    const stillExists = sortedOfferings.some(
      (offering) => String(offering.offering_id) === String(selectedOfferingId)
    )
    if (!stillExists) {
      const fallbackId = String(sortedOfferings[0].offering_id)
      setRosterLoading(true)
      setSelectedOfferingId(fallbackId)
      const next = new URLSearchParams(searchParams)
      next.set('offering', fallbackId)
      setSearchParams(next, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sortedOfferings])

  const selectedOffering =
    sortedOfferings.find(
      (offering) => String(offering.offering_id) === String(selectedOfferingId)
    ) || null

  const rosterRequestRef = useRef(0)

  const loadRoster = useCallback(() => {
    rosterRequestRef.current += 1
    const requestId = rosterRequestRef.current

    if (!selectedOffering) {
      setRoster([])
      setRosterError('')
      setRosterLoading(false)
      return
    }
    setRosterLoading(true)
    setRosterError('')
    fetchRoster(selectedOffering.offering_id)
      .then((data) => {
        if (requestId !== rosterRequestRef.current) return
        setRoster(data)
      })
      .catch((err) => {
        if (requestId !== rosterRequestRef.current) return
        setRosterError(getBackendErrorMessage(err, 'Failed to load roster.'))
      })
      .finally(() => {
        if (requestId !== rosterRequestRef.current) return
        setRosterLoading(false)
      })
  }, [selectedOffering])

  useEffect(() => {
    loadRoster()
    setPopoverStudent(null)
    setPopoverAnchor(null)
  }, [loadRoster])

  const banksRequestRef = useRef(0)
  const analysisAvailabilityRequestRef = useRef(0)

  const loadBanks = useCallback(() => {
    banksRequestRef.current += 1
    const requestId = banksRequestRef.current

    if (!selectedOffering) {
      setBanks([])
      setBanksError('')
      setBanksLoading(false)
      return
    }
    setBanksLoading(true)
    setBanksError('')
    fetchOfferingBanks(selectedOffering.offering_id, { status: 'active' })
      .then((data) => {
        if (requestId !== banksRequestRef.current) return
        setBanks(data)
      })
      .catch((err) => {
        if (requestId !== banksRequestRef.current) return
        setBanksError(getBackendErrorMessage(err, 'Failed to load question banks.'))
        setBanks([])
      })
      .finally(() => {
        if (requestId !== banksRequestRef.current) return
        setBanksLoading(false)
      })
  }, [selectedOffering])

  useEffect(() => {
    loadBanks()
  }, [loadBanks])

  async function handleRemoveStudent(studentId) {
    if (!selectedOffering) return
    setRemovingStudentId(studentId)
    setRosterError('')
    try {
      await removeRosterStudent(selectedOffering.offering_id, studentId)
      loadRoster()
    } catch (err) {
      setRosterError(getBackendErrorMessage(err, 'Failed to remove student.'))
    } finally {
      setRemovingStudentId(null)
    }
  }

  async function handleStudentFieldSave(field, value) {
    if (!selectedOffering || !popoverStudent) return
    setRosterError('')
    try {
      const updated = await updateRosterStudent(
        selectedOffering.offering_id,
        popoverStudent.student_id,
        { [field]: value }
      )
      setRoster((prev) =>
        prev.map((s) => (s.offering_roster_id === updated.offering_roster_id ? updated : s))
      )
      setPopoverStudent(updated)
    } catch (err) {
      setRosterError(getBackendErrorMessage(err, 'Failed to update student.'))
      throw err
    }
  }

  function openStudentPopover(student, anchorEl) {
    setPopoverStudent(student)
    setPopoverAnchor(anchorEl)
  }

  function closeStudentPopover() {
    setPopoverStudent(null)
    setPopoverAnchor(null)
  }

  async function handleArchiveBank(bank) {
    setArchivingBankId(bank.bank_id)
    setBanksError('')
    try {
      await updateBankStatus(bank.bank_id, courseId, 'archived')
      loadBanks()
    } catch (err) {
      setBanksError(getBackendErrorMessage(err, 'Failed to archive question bank.'))
    } finally {
      setArchivingBankId(null)
    }
  }

  function handleCreateExam() {
    if (!selectedOfferingId) return
    navigate('/exams/new', {
      state: {
        offeringId: Number(selectedOfferingId),
        offeringLabel: `${course?.course_code || course?.course_name || ''} · ${selectedOffering ? offeringLabel(selectedOffering) : ''}`,
      },
    })
  }

  async function handleAddMember(event) {
    event.preventDefault()
    if (!memberEmail.trim()) return
    setAddingMember(true)
    setMembersError('')
    try {
      await addCourseMember(courseId, memberEmail.trim())
      setMemberEmail('')
      await loadMembers()
    } catch (err) {
      setMembersError(getBackendErrorMessage(err, 'Failed to add collaborator.'))
    } finally {
      setAddingMember(false)
    }
  }

  async function handleRemoveMember(userId) {
    setRemovingMemberId(userId)
    setMembersError('')
    try {
      await removeCourseMember(courseId, userId)
      await loadMembers()
    } catch (err) {
      setMembersError(getBackendErrorMessage(err, 'Failed to remove collaborator.'))
    } finally {
      setRemovingMemberId(null)
    }
  }

  const offeringExams = useMemo(() => {
    if (!selectedOffering) return []
    return exams.filter(
      (exam) => String(exam.offering_id) === String(selectedOffering.offering_id)
    )
  }, [exams, selectedOffering])

  useEffect(() => {
    let active = true

    if (!selectedOffering) {
      setReportAvailability(null)
      setReportsError('')
      setReportsLoading(false)
      return () => {
        active = false
      }
    }

    setReportsLoading(true)
    setReportsError('')

    getOfferingReportAvailability(selectedOffering.offering_id)
      .then((data) => {
        if (active) setReportAvailability(data)
      })
      .catch((err) => {
        if (!active) return
        setReportAvailability(null)
        setReportsError(
          getBackendErrorMessage(
            err,
            'Unable to check whether student reports are available.'
          )
        )
      })
      .finally(() => {
        if (active) setReportsLoading(false)
      })

    return () => {
      active = false
    }
  }, [selectedOffering])

  const reportReadyExams = reportAvailability?.exams ?? []
  const hasStudentReports = reportReadyExams.length > 0
  const reportableStudentIds = useMemo(
    () =>
      new Set(
        (reportAvailability?.student_results ?? []).map((item) =>
          String(item.student_id)
        )
      ),
    [reportAvailability]
  )

  function openStudentReports(studentId = null) {
    if (!selectedOffering) return
    const basePath = `/offerings/${selectedOffering.offering_id}/reports`
    const studentPath = studentId ? `/students/${studentId}` : ''
    navigate(`${basePath}${studentPath}?courseId=${courseId}`)
  }
  const loadAnalysisAvailability = useCallback(async () => {
    analysisAvailabilityRequestRef.current += 1
    const requestId = analysisAvailabilityRequestRef.current

    setAnalysisMessage('')
    setAnalysisAvailabilityError('')

    if (offeringExams.length === 0) {
      setAnalysisAvailability({})
      setAnalysisAvailabilityLoading(false)
      return
    }

    setAnalysisAvailabilityLoading(true)

    const availabilityEntries = await Promise.all(
      offeringExams.map(async (exam) => {
        try {
          const summary = await getExamSummary(exam.exam_id)

          return [
            String(exam.exam_id),
            {
              available: Number(summary?.student_count ?? 0) > 0,
              failed: false,
            },
          ]
        } catch {
          return [
            String(exam.exam_id),
            {
              available: false,
              failed: true,
            },
          ]
        }
      })
    )

    if (requestId !== analysisAvailabilityRequestRef.current) {
      return
    }

    const nextAvailability = Object.fromEntries(availabilityEntries)
    const allRequestsFailed = availabilityEntries.every(
      ([, availability]) => availability.failed
    )

    setAnalysisAvailability(nextAvailability)

    if (allRequestsFailed) {
      setAnalysisAvailabilityError(
        'Unable to determine whether analysis is available. Try refreshing the page.'
      )
    }

    setAnalysisAvailabilityLoading(false)
  }, [offeringExams])

  useEffect(() => {
    loadAnalysisAvailability()
  }, [loadAnalysisAvailability])

  function handleSelectOffering(offeringId) {
    setRosterLoading(true)
    setAnalysisMessage('')
    setAnalysisAvailabilityError('')
    setSelectedOfferingId(offeringId)

    const next = new URLSearchParams(searchParams)
    next.set('offering', offeringId)
    setSearchParams(next, { replace: true })
  }

  function handleAnalysisClick(exam) {
    const availability =
      analysisAvailability[String(exam.exam_id)]

    setAnalysisMessage('')

    if (!availability?.available) {
      setAnalysisMessage(
        `No analysis is available for ${exam.exam_title}. Import and process this exam's results from the Exams page.`
      )
      return
    }

    navigate(`/exams/${exam.exam_id}/analysis`)
  }

  function openCreateOfferingModal() {
    setEditingOffering(null)
    setOfferingError('')
    setShowOfferingModal(true)
  }

  function openEditOfferingModal(offering) {
    setEditingOffering(offering)
    setOfferingError('')
    setShowOfferingModal(true)
  }

  function closeOfferingModal() {
    setEditingOffering(null)
    setOfferingError('')
    setShowOfferingModal(false)
  }

  async function handleSaveOffering(payload) {
    setSaving(true)
    setOfferingError('')

    try {
      if (editingOffering) {
        await updateCourseOffering(courseId, editingOffering.offering_id, payload)
      } else {
        await createCourseOffering(courseId, payload)
      }

      closeOfferingModal()
      await loadCourseWorkspace()
    } catch (err) {
      const fallback = editingOffering
        ? 'Failed to update course offering.'
        : 'Failed to create course offering.'

      setOfferingError(getBackendErrorMessage(err, fallback))
    } finally {
      setSaving(false)
    }
  }

  async function handleArchiveOffering(offeringId) {
    setSaving(true)
    setError('')

    try {
      await archiveCourseOffering(courseId, offeringId)
      await loadCourseWorkspace()
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Failed to archive course offering.'))
    } finally {
      setSaving(false)
    }
  }

  async function handleUnarchiveOffering(offeringId) {
    setSaving(true)
    setError('')

    try {
      await unarchiveCourseOffering(courseId, offeringId)
      await loadCourseWorkspace()
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Failed to unarchive course offering.'))
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return <p>Loading course...</p>
  }

  if (error && !course) {
    return <p role="alert">{error}</p>
  }

  const isCourseArchived = course.status === 'archived'

  const offeringMenuItems = selectedOffering
    ? selectedOffering.status === 'archived'
      ? [
          {
            label: 'Unarchive Offering',
            onClick: () => handleUnarchiveOffering(selectedOffering.offering_id),
            disabled: saving || isCourseArchived,
          },
        ]
      : [
          {
            label: 'Edit Offering',
            onClick: () => openEditOfferingModal(selectedOffering),
            disabled: saving || isCourseArchived,
          },
          {
            label: 'Archive Offering',
            onClick: () => handleArchiveOffering(selectedOffering.offering_id),
            disabled: saving || isCourseArchived,
            danger: true,
          },
        ]
    : []

  const canMutateOffering = Boolean(
    selectedOffering && !isCourseArchived && selectedOffering.status !== 'archived'
  )

  return (
    <div className={styles.page}>
      <nav className={styles.breadcrumb} aria-label="Breadcrumb">
        <NavLink to="/courses" className={styles.breadcrumbLink}>
          Courses
        </NavLink>
        <span className={styles.breadcrumbSeparator}>{'>'}</span>
        <span className={styles.breadcrumbCurrent}>
          {selectedOffering ? offeringLabel(selectedOffering) : course.course_name}
        </span>
      </nav>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <section className={styles.headerBar}>
        <div className={styles.titleGroup}>
          <span className={styles.code}>{course.course_code}</span>
          <h1>{course.course_name}</h1>
          <StatusBadge status={course.status} />
        </div>

        <div className={styles.offeringGroup}>
          <FormField label="Offering">
            <select
              className={styles.offeringSelect}
              value={selectedOfferingId || ''}
              onChange={(event) => handleSelectOffering(event.target.value)}
              disabled={offerings.length === 0}
            >
              {activeOfferings.length > 0 && (
                <optgroup label="Active">
                  {activeOfferings.map((offering) => (
                    <option key={offering.offering_id} value={offering.offering_id}>
                      {offeringLabel(offering)}
                    </option>
                  ))}
                </optgroup>
              )}
              {archivedOfferings.length > 0 && (
                <optgroup label="Archived">
                  {archivedOfferings.map((offering) => (
                    <option key={offering.offering_id} value={offering.offering_id}>
                      {offeringLabel(offering)}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </FormField>

          {selectedOffering && (
            <div className={styles.offeringMeta}>
              <span className={styles.offeringDates}>
                {selectedOffering.start_date || 'No start date'} – {selectedOffering.end_date || 'No end date'}
              </span>
              <StatusBadge status={selectedOffering.status} />
              <OverflowMenu label="Offering actions" items={offeringMenuItems} />
            </div>
          )}

          {!isCourseArchived && isCourseOwner && (
            <PlusIconButton label="Add New Offering" onClick={openCreateOfferingModal} />
          )}
        </div>
      </section>

      {offerings.length === 0 ? (
        <EmptyState
          title="No offerings yet"
          description="Create a term/section offering to manage its roster, question banks, and exams."
        />
      ) : (
        selectedOffering && (
          <div className={styles.workspaceGrid}>
            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <h2>Student Roster</h2>
                <div className={styles.panelHeaderActions}>
                  {hasStudentReports && (
                    <ReportIconButton
                      label="View student reports"
                      onClick={() => openStudentReports()}
                      disabled={reportsLoading}
                    />
                  )}
                  {canMutateOffering && (
                    <PlusIconButton
                      label="Add/import students"
                      onClick={() => navigate(`/offerings/${selectedOffering.offering_id}/roster?courseId=${courseId}`)}
                    />
                  )}
                </div>
              </div>

              {rosterError && (
                <p className={styles.error} role="alert">
                  {rosterError}
                </p>
              )}

              {reportsError && (
                <p className={styles.error} role="alert">
                  {reportsError}
                </p>
              )}

              {rosterLoading ? (
                <p className={styles.panelLoading}>Loading roster…</p>
              ) : roster.length === 0 ? (
                <EmptyState
                  title="No students yet"
                  description="Add students individually or import a CSV roster."
                />
              ) : (
                <ul className={styles.rosterList}>
                  {roster.map((student) => (
                    <li key={student.offering_roster_id} className={styles.rosterRow}>
                      <button
                        type="button"
                        className={styles.rosterInfoButton}
                        onClick={(event) => openStudentPopover(student, event.currentTarget)}
                      >
                        <div className={styles.rosterName}>
                          {student.first_name} {student.last_name}
                        </div>
                        <div className={styles.rosterSub}>{student.student_number}</div>
                      </button>
                      <div className={styles.rowActionGroup}>
                        {reportableStudentIds.has(String(student.student_id)) && (
                          <button
                            type="button"
                            className={styles.rowActionBtn}
                            onClick={() => openStudentReports(student.student_id)}
                            aria-label={`View report for ${student.first_name} ${student.last_name}`}
                          >
                            View report
                          </button>
                        )}
                        {canMutateOffering && (
                          <button
                            type="button"
                            className={`${styles.rowActionBtn} ${styles.rowActionBtnDanger}`}
                            onClick={() => handleRemoveStudent(student.student_id)}
                            disabled={removingStudentId === student.student_id}
                            aria-label={`Remove ${student.first_name} ${student.last_name}`}
                          >
                            {removingStudentId === student.student_id ? 'Removing…' : 'Remove'}
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              <PopoverCard
                open={Boolean(popoverStudent)}
                onClose={closeStudentPopover}
                anchorEl={popoverAnchor}
              >
                {popoverStudent && (
                  <div className={styles.studentPopover}>
                    <div className={styles.studentPopoverHeader}>
                      <h3>
                        <EditableText
                          value={popoverStudent.first_name}
                          disabled={!canMutateOffering}
                          ariaLabel="First name"
                          onSave={(value) => handleStudentFieldSave('first_name', value)}
                        />{' '}
                        <EditableText
                          value={popoverStudent.last_name}
                          disabled={!canMutateOffering}
                          ariaLabel="Last name"
                          onSave={(value) => handleStudentFieldSave('last_name', value)}
                        />
                      </h3>
                      <button
                        type="button"
                        className={styles.studentPopoverClose}
                        aria-label="Close"
                        onClick={closeStudentPopover}
                      >
                        ×
                      </button>
                    </div>
                    <dl className={styles.studentPopoverList}>
                      <dt>Student number</dt>
                      <dd>
                        <EditableText
                          value={popoverStudent.student_number}
                          disabled={!canMutateOffering}
                          ariaLabel="Student number"
                          onSave={(value) => handleStudentFieldSave('student_number', value)}
                        />
                      </dd>
                      <dt>Email</dt>
                      <dd>
                        <EditableText
                          type="email"
                          value={popoverStudent.email}
                          disabled={!canMutateOffering}
                          ariaLabel="Email"
                          onSave={(value) => handleStudentFieldSave('email', value)}
                        />
                      </dd>
                      <dt>Enrolled</dt>
                      <dd>{formatEnrolledDate(popoverStudent.enrolled_at)}</dd>
                    </dl>
                  </div>
                )}
              </PopoverCard>
            </section>

            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <h2>Question Banks</h2>
                <div className={styles.panelHeaderActions}>
                  {isCourseOwner && (
                    <NavLink to={`/courses/${courseId}/labels`} className={styles.exportAllButton}>
                      Manage Labels
                    </NavLink>
                  )}
                  {banks.length > 0 && (
                    <button
                      type="button"
                      className={styles.exportAllButton}
                      onClick={() => setExportAllModalOpen(true)}
                    >
                      Export All Question Banks
                    </button>
                  )}
                  {canMutateOffering && (
                    <PlusIconButton
                      label="Add Question Bank"
                      onClick={() => navigate(`/courses/${courseId}/banks?offeringId=${selectedOfferingId}`)}
                    />
                  )}
                </div>
              </div>

              <QuestionBankExportModal
                open={exportAllModalOpen}
                onClose={() => setExportAllModalOpen(false)}
                bankIds={banks.map((bank) => bank.bank_id)}
                courseId={courseId}
              />

              {banksError && (
                <p className={styles.error} role="alert">
                  {banksError}
                </p>
              )}

              {banksLoading ? (
                <p className={styles.panelLoading}>Loading question banks…</p>
              ) : banks.length === 0 ? (
                <EmptyState
                  title="No question banks yet"
                  description="Create a question bank to start writing questions for this course."
                />
              ) : (
                <ul className={styles.linkList}>
                  {banks.map((bank) => (
                    <li key={bank.bank_id} className={styles.linkListItem}>
                      <button
                        type="button"
                        className={styles.linkRow}
                        onClick={() => navigate(
                          `/banks/${bank.bank_id}${selectedOfferingId ? `?offering=${selectedOfferingId}` : ''}`
                        )}
                      >
                        <span className={styles.linkRowTitle}>{bank.bank_name}</span>
                        <span className={styles.linkRowMeta}>{bank.question_count ?? 0} questions</span>
                      </button>
                      {canMutateOffering && (
                        <button
                          type="button"
                          className={styles.rowActionBtn}
                          onClick={() => handleArchiveBank(bank)}
                          disabled={archivingBankId === bank.bank_id}
                          aria-label={`Archive ${bank.bank_name}`}
                        >
                          {archivingBankId === bank.bank_id ? 'Archiving…' : 'Archive'}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <h2>Exams</h2>
                {canMutateOffering && (
                  <PlusIconButton
                    label="Add Exam"
                    onClick={handleCreateExam}
                  />
                )}
              </div>

              {examsLoading ? (
                <p className={styles.panelLoading}>Loading exams…</p>
              ) : offeringExams.length === 0 ? (
                <EmptyState
                  title="No exams for this offering"
                  description="Create an exam and assign it to this offering."
                />
              ) : (
                <ul className={styles.linkList}>
                  {offeringExams.map((exam) => (
                    <li key={exam.exam_id}>
                      <button
                        type="button"
                        className={styles.linkRow}
                        onClick={() => navigate(`/exams/${exam.exam_id}`)}
                      >
                        <span className={styles.linkRowTitle}>{exam.exam_title}</span>
                        <StatusBadge status={exam.status} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <h2>Analysis</h2>
              </div>

              {analysisMessage && (
                <p className={styles.analysisNotice} role="status">
                  {analysisMessage}
                </p>
              )}

              {analysisAvailabilityError && (
                <div className={styles.analysisError} role="alert">
                  <p>{analysisAvailabilityError}</p>

                  <button
                    type="button"
                    className={styles.analysisRetryButton}
                    onClick={loadAnalysisAvailability}
                    disabled={analysisAvailabilityLoading}
                  >
                    {analysisAvailabilityLoading
                      ? 'Checking…'
                      : 'Try Again'}
                  </button>
                </div>
              )}

              {examsLoading ? (
                <p className={styles.panelLoading}>Loading exams…</p>
              ) : offeringExams.length === 0 ? (
                <EmptyState
                  title="No exams available for analysis"
                  description="Create an exam before viewing exam analysis."
                />
              ) : (
                <>
                  {analysisAvailabilityLoading && (
                    <p
                      className={styles.panelLoading}
                      aria-live="polite"
                    >
                      Checking analysis availability…
                    </p>
                  )}

                  <ul className={styles.linkList}>
                    {offeringExams.map((exam) => {
                      const availability =
                        analysisAvailability[String(exam.exam_id)]

                      const isChecking =
                        analysisAvailabilityLoading &&
                        availability === undefined

                      const isAvailable =
                        availability?.available === true

                      return (
                        <li key={exam.exam_id}>
                          <button
                            type="button"
                            className={`${styles.linkRow} ${
                              isAvailable
                                ? styles.analysisAvailableRow
                                : styles.analysisUnavailableRow
                            }`}
                            onClick={() => handleAnalysisClick(exam)}
                            aria-label={
                              isChecking
                                ? `${exam.exam_title}: checking analysis availability`
                                : isAvailable
                                  ? `${exam.exam_title}: analysis available`
                                  : `${exam.exam_title}: analysis unavailable`
                            }
                          >
                            <span className={styles.linkRowTitle}>
                              {exam.exam_title}
                            </span>

                            <span
                              className={`${styles.analysisAvailabilityTag} ${
                                isChecking
                                  ? styles.analysisAvailabilityChecking
                                  : isAvailable
                                    ? styles.analysisAvailabilityAvailable
                                    : styles.analysisAvailabilityUnavailable
                              }`}
                            >
                              <span
                                className={styles.analysisAvailabilityDot}
                                aria-hidden="true"
                              />

                              {isChecking
                                ? 'Checking'
                                : isAvailable
                                  ? 'Available'
                                  : 'Unavailable'}
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </>
              )}
            </section>

            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <h2>Collaborators</h2>
              </div>
              <p className={styles.panelHint}>
                Co-instructors can open this course&apos;s offerings, roster, banks, and exams.
                Only the course owner can add or remove collaborators.
              </p>

              {membersError && (
                <p className={styles.error} role="alert">
                  {membersError}
                </p>
              )}

              {isCourseOwner && (
                <form className={styles.collaboratorForm} onSubmit={handleAddMember}>
                  <FormField label="Instructor email">
                    <input
                      type="email"
                      value={memberEmail}
                      onChange={(event) => setMemberEmail(event.target.value)}
                      placeholder="instructor2@example.com"
                      required
                    />
                  </FormField>
                  <button
                    type="submit"
                    className={styles.secondaryButton}
                    disabled={addingMember || !memberEmail.trim()}
                  >
                    {addingMember ? 'Adding…' : 'Add co-instructor'}
                  </button>
                </form>
              )}

              {membersLoading ? (
                <p className={styles.panelLoading}>Loading collaborators…</p>
              ) : members.length === 0 ? (
                <EmptyState
                  title="No collaborators yet"
                  description="Add an active instructor by email to share this course."
                />
              ) : (
                <ul className={styles.rosterList}>
                  {members.map((member) => (
                    <li key={`${member.role}-${member.user_id}`} className={styles.rosterRow}>
                      <div>
                        <div className={styles.rosterName}>
                          {member.first_name} {member.last_name}
                          <span className={styles.memberRole}> · {member.role === 'owner' ? 'Owner' : 'Co-instructor'}</span>
                        </div>
                        <div className={styles.rosterSub}>{member.email}</div>
                      </div>
                      {isCourseOwner && member.role === 'co_instructor' && (
                        <button
                          type="button"
                          className={styles.rowActionBtn}
                          onClick={() => handleRemoveMember(member.user_id)}
                          disabled={removingMemberId === member.user_id}
                        >
                          {removingMemberId === member.user_id ? 'Removing…' : 'Remove'}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )
      )}

      {showOfferingModal && (
        <CourseOfferingModal
          courseId={courseId}
          offering={editingOffering}
          saving={saving}
          error={offeringError}
          onClose={closeOfferingModal}
          onSubmit={handleSaveOffering}
        />
           )}

    </div>
  )
}