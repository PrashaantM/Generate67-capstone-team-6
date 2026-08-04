import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import {
  addCourseMember,
  archiveCourse,
  archiveCourseOffering,
  createCourse,
  createCourseOffering,
  fetchCourse,
  fetchCourseMemberHistory,
  fetchCourseMembers,
  fetchCourseOfferings,
  fetchCourses,
  removeCourseMember,
  unarchiveCourse,
  unarchiveCourseOffering,
  updateCourseOffering,
} from '../api/courses'
import { fetchExams, getBackendErrorMessage } from '../api/client'
import { getCoursePerformance } from '../api/analysis'
import { useAuth } from '../context/AuthContext'
import { useNotify } from '../context/NotificationContext'
import InfoTooltip from '../components/common/InfoTooltip'
import EmptyState from '../components/common/EmptyState'
import OverflowMenu from '../components/common/OverflowMenu'
import Breadcrumbs from '../components/common/Breadcrumbs'
import CourseOfferingModal from '../components/courseOffering/CourseOfferingModal'
import CourseExamCards from '../components/dashboard/CourseExamCards'
import CourseQuestionBanksPanel from '../components/dashboard/CourseQuestionBanksPanel'
import ExamCompletionBlockedModal from '../components/exams/ExamCompletionBlockedModal'
import useExamCompletion from '../hooks/useExamCompletion'
import OfferingRoster from './OfferingRoster'
import StudentReportsPage from './StudentReportsPage'
import { MAX_NAME_LENGTH, validateDisplayName } from '../utils/nameValidation'
import styles from './CoursesDashboard.module.css'

const VISIBLE_COLLABORATOR_COUNT = 5
const EXAM_OVERRIDES_STORAGE_KEY = 'courseDashboard.examStatusOverrides'
const EXAM_ORDER_STORAGE_KEY = 'courseDashboard.examOrder'
const SIDEBAR_WIDTH_STORAGE_KEY = 'courseDashboard.sidebarWidth'
const MIN_SIDEBAR_WIDTH = 240
const MAX_SIDEBAR_WIDTH = 560

// The default split (28%/72%, via CSS) is represented by a null width —
// only a user drag switches the sidebar to an explicit pixel width, and
// resetting clears it back to null so the CSS default takes over again.
function loadSidebarWidth() {
  try {
    const raw = window.localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY)
    return raw ? Number(raw) : null
  } catch {
    return null
  }
}

function saveSidebarWidth(width) {
  try {
    if (width == null) {
      window.localStorage.removeItem(SIDEBAR_WIDTH_STORAGE_KEY)
    } else {
      window.localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(width))
    }
  } catch {
    // Ignore storage failures — the resize just won't persist across reloads.
  }
}

// UI-level "Ongoing"/"Graded" toggles are purely cosmetic (sort/badge only)
// and never sent to the backend, so a small localStorage cache is enough —
// no API contract to keep in sync with.
function loadExamOverrides() {
  try {
    const raw = window.localStorage.getItem(EXAM_OVERRIDES_STORAGE_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function saveExamOverrides(overrides) {
  try {
    window.localStorage.setItem(EXAM_OVERRIDES_STORAGE_KEY, JSON.stringify(overrides))
  } catch {
    // Ignore storage failures (private browsing, quota, etc.) — overrides
    // simply won't persist across reloads.
  }
}

// Manual drag order per course, keyed by course_id -> ordered exam_id list.
// Same cosmetic, localStorage-only treatment as examOverrides above.
function loadExamOrder() {
  try {
    const raw = window.localStorage.getItem(EXAM_ORDER_STORAGE_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function saveExamOrder(order) {
  try {
    window.localStorage.setItem(EXAM_ORDER_STORAGE_KEY, JSON.stringify(order))
  } catch {
    // Ignore storage failures — the custom order just won't persist across reloads.
  }
}

function pickCurrentOffering(offerings) {
  if (!offerings || offerings.length === 0) return null
  const active = offerings.filter((offering) => offering.status === 'active')
  const pool = active.length > 0 ? active : offerings
  return [...pool].sort((a, b) => b.year - a.year)[0]
}

function pickOfferingLabel(offerings) {
  const best = pickCurrentOffering(offerings)
  return best ? `${best.term} ${best.year}` : null
}

function getInitials(member) {
  const first = member.first_name?.[0] ?? ''
  const last = member.last_name?.[0] ?? ''
  return (first + last).toUpperCase() || '?'
}

const emptyForm = { course_code: '', course_name: '' }

export default function CoursesDashboard() {
  const { user } = useAuth()
  const notify = useNotify()
  const { completeExam, completionBlockedExam, closeCompletionBlocked } = useExamCompletion()
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()

  const [courses, setCourses] = useState([])
  const [coursesLoading, setCoursesLoading] = useState(true)
  const [coursesError, setCoursesError] = useState('')
  const [offeringLabels, setOfferingLabels] = useState({})

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('active')

  const selectedCourseId = searchParams.get('course')

  const pageRef = useRef(null)
  const [sidebarWidth, setSidebarWidth] = useState(() => loadSidebarWidth())
  const [isResizing, setIsResizing] = useState(false)

  function handleResizerMouseDown(event) {
    event.preventDefault()
    setIsResizing(true)
  }

  function handleResetLayout() {
    setSidebarWidth(null)
    saveSidebarWidth(null)
  }

  useEffect(() => {
    if (!isResizing) return

    function handleMouseMove(event) {
      const pageEl = pageRef.current
      if (!pageEl) return
      const rect = pageEl.getBoundingClientRect()
      const next = Math.min(
        MAX_SIDEBAR_WIDTH,
        Math.max(MIN_SIDEBAR_WIDTH, event.clientX - rect.left)
      )
      setSidebarWidth(next)
    }

    function handleMouseUp() {
      setIsResizing(false)
      setSidebarWidth((current) => {
        saveSidebarWidth(current)
        return current
      })
    }

    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)
    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
    }
  }, [isResizing])

  const [course, setCourse] = useState(null)
  const [courseLoading, setCourseLoading] = useState(false)

  const [activeView, setActiveView] = useState('exams')

  const [members, setMembers] = useState([])
  const [membersLoading, setMembersLoading] = useState(false)
  const [membersError, setMembersError] = useState('')
  const [collaboratorsExpanded, setCollaboratorsExpanded] = useState(false)
  const [showMemberHistory, setShowMemberHistory] = useState(false)
  const [memberHistory, setMemberHistory] = useState([])
  const [memberHistoryLoading, setMemberHistoryLoading] = useState(false)
  const [memberHistoryError, setMemberHistoryError] = useState('')
  const [showAddForm, setShowAddForm] = useState(false)
  const [memberEmail, setMemberEmail] = useState('')
  const [addingMember, setAddingMember] = useState(false)
  const [removingMemberId, setRemovingMemberId] = useState(null)

  const [showCreateModal, setShowCreateModal] = useState(false)
  const [createForm, setCreateForm] = useState(emptyForm)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')

  const [courseExams, setCourseExams] = useState([])
  const [examsLoading, setExamsLoading] = useState(false)
  const [examsError, setExamsError] = useState('')
  const [performanceMap, setPerformanceMap] = useState({})
  const [examOverrides, setExamOverrides] = useState(() => loadExamOverrides())
  const [examOrder, setExamOrder] = useState(() => loadExamOrder())

  const [offerings, setOfferings] = useState([])
  const [offeringsLoading, setOfferingsLoading] = useState(false)
  const [selectedOfferingId, setSelectedOfferingId] = useState(null)
  const [showOfferingModal, setShowOfferingModal] = useState(false)
  const [editingOffering, setEditingOffering] = useState(null)
  const [savingOffering, setSavingOffering] = useState(false)
  const [offeringModalError, setOfferingModalError] = useState('')
  const [offeringActionError, setOfferingActionError] = useState('')

  const [archivingCourse, setArchivingCourse] = useState(false)
  const [courseActionError, setCourseActionError] = useState('')

  const loadCourses = useCallback(async () => {
    setCoursesLoading(true)
    setCoursesError('')
    try {
      const response = await fetchCourses()
      setCourses(response.data)

      const entries = await Promise.all(
        response.data.map(async (item) => {
          try {
            const offeringsResponse = await fetchCourseOfferings(item.course_id)
            return [item.course_id, pickOfferingLabel(offeringsResponse.data)]
          } catch {
            return [item.course_id, null]
          }
        })
      )
      setOfferingLabels(Object.fromEntries(entries))
    } catch {
      setCoursesError('Failed to load courses.')
    } finally {
      setCoursesLoading(false)
    }
  }, [])

  useEffect(() => {
    loadCourses()
  }, [loadCourses])

  // Pages that link here to prompt course creation (e.g. "Copy to My
  // Course" when the instructor owns no courses) pass this via nav state
  // rather than a query param, since it's a one-time intent, not shareable
  // URL state. Clear it after consuming so back/refresh doesn't reopen it.
  useEffect(() => {
    if (!location.state?.openCreate) return
    setCreateForm(emptyForm)
    setCreateError('')
    setShowCreateModal(true)
    navigate(location.pathname + location.search, { replace: true, state: {} })
  }, [location, navigate])

  useEffect(() => {
    if (!selectedCourseId) {
      setCourse(null)
      return
    }
    let active = true
    setCourseLoading(true)
    fetchCourse(selectedCourseId)
      .then((response) => {
        if (active) setCourse(response.data)
      })
      .catch(() => {
        if (active) setCourse(null)
      })
      .finally(() => {
        if (active) setCourseLoading(false)
      })
    return () => {
      active = false
    }
  }, [selectedCourseId])

  // Section 2's Default and Analytics views are scoped to the selected
  // course but the exams API (and the exam objects it returns) is
  // course-agnostic, so exams are fetched once and filtered client-side —
  // matching how ExamListView/CourseDetail already scope exams to a course.
  useEffect(() => {
    if (!selectedCourseId) {
      setCourseExams([])
      setPerformanceMap({})
      return
    }
    let active = true
    setExamsLoading(true)
    setExamsError('')
    fetchExams()
      .then((response) => {
        if (!active) return
        const all = response.data || []
        setCourseExams(
          all.filter((exam) => String(exam.course_id) === String(selectedCourseId))
        )
      })
      .catch(() => {
        if (active) setExamsError('Failed to load exams for this course.')
      })
      .finally(() => {
        if (active) setExamsLoading(false)
      })

    // Best-effort average-score lookup for the exam cards — falls back to
    // "—" per card if this call fails, so it fails silently.
    getCoursePerformance(selectedCourseId)
      .then((data) => {
        if (!active) return
        const map = {}
        ;(data.exams || []).forEach((entry) => {
          map[entry.exam_id] = entry.average_percentage
        })
        setPerformanceMap(map)
      })
      .catch(() => {
        if (active) setPerformanceMap({})
      })

    return () => {
      active = false
    }
  }, [selectedCourseId])

  // Student Roster / Student Reports are scoped to a course *offering*
  // (term/section), not a course, so Section 2 embeds them against the
  // selected offering below (defaulted to the same "current" offering used
  // for the sidebar's offering label).
  const loadOfferings = useCallback(async () => {
    if (!selectedCourseId) {
      setOfferings([])
      return
    }
    setOfferingsLoading(true)
    try {
      const response = await fetchCourseOfferings(selectedCourseId)
      setOfferings(response.data || [])
    } catch {
      setOfferings([])
    } finally {
      setOfferingsLoading(false)
    }
  }, [selectedCourseId])

  useEffect(() => {
    loadOfferings()
  }, [loadOfferings])

  // Keep the selected offering pointed at a real offering for the current
  // course: re-pick the "current" one whenever the course changes or the
  // previously-selected offering disappears (e.g. archived elsewhere), but
  // otherwise leave the user's manual selection alone.
  useEffect(() => {
    setSelectedOfferingId((current) => {
      const stillExists = offerings.some(
        (offering) => String(offering.offering_id) === String(current)
      )
      if (stillExists) return current
      const best = pickCurrentOffering(offerings)
      return best ? best.offering_id : null
    })
  }, [offerings])

  const currentOffering = useMemo(
    () =>
      offerings.find((offering) => String(offering.offering_id) === String(selectedOfferingId)) ||
      null,
    [offerings, selectedOfferingId]
  )

  const loadMembers = useCallback(() => {
    if (!selectedCourseId) {
      setMembers([])
      return
    }
    setMembersLoading(true)
    setMembersError('')
    fetchCourseMembers(selectedCourseId)
      .then((response) => setMembers(response.data || []))
      .catch((err) => {
        setMembersError(getBackendErrorMessage(err, 'Failed to load collaborators.'))
        setMembers([])
      })
      .finally(() => setMembersLoading(false))
  }, [selectedCourseId])

  const loadMemberHistory = useCallback(() => {
    if (!selectedCourseId) {
      setMemberHistory([])
      return
    }
    setMemberHistoryLoading(true)
    setMemberHistoryError('')
    fetchCourseMemberHistory(selectedCourseId, { limit: 25 })
      .then((response) => setMemberHistory(response.data || []))
      .catch((err) => {
        setMemberHistoryError(
          getBackendErrorMessage(err, 'Failed to load collaborator history.')
        )
        setMemberHistory([])
      })
      .finally(() => setMemberHistoryLoading(false))
  }, [selectedCourseId])

  useEffect(() => {
    loadMembers()
    setCollaboratorsExpanded(false)
    setShowMemberHistory(false)
    setMemberHistory([])
    setShowAddForm(false)
    setActiveView('exams')
    setCourseActionError('')
    setOfferingActionError('')
  }, [loadMembers])

  useEffect(() => {
    if (!showMemberHistory) return
    loadMemberHistory()
  }, [showMemberHistory, loadMemberHistory])

  const isCourseOwner = Boolean(
    course && user?.user_id != null && Number(course.created_by_user_id) === Number(user.user_id)
  )

  function selectCourse(courseId) {
    const next = new URLSearchParams(searchParams)
    next.set('course', courseId)
    setSearchParams(next, { replace: true })
  }

  const filteredCourses = useMemo(() => {
    const query = search.trim().toLowerCase()
    return courses
      .filter((item) => item.status === statusFilter)
      .filter((item) => {
        if (!query) return true
        return (
          item.course_code.toLowerCase().includes(query) ||
          item.course_name.toLowerCase().includes(query)
        )
      })
      .sort((a, b) => a.course_code.localeCompare(b.course_code))
  }, [courses, search, statusFilter])

  async function handleCreateCourse(event) {
    event.preventDefault()
    const nameError = validateDisplayName(createForm.course_name, 'Course name')
    if (nameError) {
      setCreateError(nameError)
      return
    }
    setCreating(true)
    setCreateError('')
    try {
      const response = await createCourse({
        course_code: createForm.course_code.trim(),
        course_name: createForm.course_name.trim(),
      })
      setShowCreateModal(false)
      setCreateForm(emptyForm)
      await loadCourses()
      if (response?.data?.course_id) {
        selectCourse(response.data.course_id)
      }
    } catch (err) {
      setCreateError(getBackendErrorMessage(err, 'Failed to create course.'))
    } finally {
      setCreating(false)
    }
  }

  async function handleAddMember(event) {
    event.preventDefault()
    if (!memberEmail.trim() || !selectedCourseId) return
    setAddingMember(true)
    setMembersError('')
    try {
      await addCourseMember(selectedCourseId, memberEmail.trim())
      setMemberEmail('')
      setShowAddForm(false)
      await loadMembers()
      if (showMemberHistory) await loadMemberHistory()
    } catch (err) {
      setMembersError(getBackendErrorMessage(err, 'Failed to add collaborator.'))
    } finally {
      setAddingMember(false)
    }
  }

  async function handleRemoveMember(userId) {
    if (!selectedCourseId) return
    setRemovingMemberId(userId)
    setMembersError('')
    try {
      await removeCourseMember(selectedCourseId, userId)
      await loadMembers()
      if (showMemberHistory) await loadMemberHistory()
    } catch (err) {
      setMembersError(getBackendErrorMessage(err, 'Failed to remove collaborator.'))
    } finally {
      setRemovingMemberId(null)
    }
  }

  const visibleMembers = collaboratorsExpanded
    ? members
    : members.slice(0, VISIBLE_COLLABORATOR_COUNT)
  const hiddenMemberCount = members.length - VISIBLE_COLLABORATOR_COUNT

  function openCreateOfferingModal() {
    setEditingOffering(null)
    setOfferingModalError('')
    setShowOfferingModal(true)
  }

  function openEditOfferingModal(offering) {
    setEditingOffering(offering)
    setOfferingModalError('')
    setShowOfferingModal(true)
  }

  function closeOfferingModal() {
    setShowOfferingModal(false)
    setEditingOffering(null)
    setOfferingModalError('')
  }

  async function handleSaveOffering(payload) {
    setSavingOffering(true)
    setOfferingModalError('')
    try {
      if (editingOffering) {
        await updateCourseOffering(selectedCourseId, editingOffering.offering_id, payload)
      } else {
        const response = await createCourseOffering(selectedCourseId, payload)
        if (response?.data?.offering_id) {
          setSelectedOfferingId(response.data.offering_id)
        }
      }
      closeOfferingModal()
      await loadOfferings()
    } catch (err) {
      setOfferingModalError(
        getBackendErrorMessage(
          err,
          editingOffering ? 'Failed to update course offering.' : 'Failed to create course offering.'
        )
      )
    } finally {
      setSavingOffering(false)
    }
  }

  async function handleArchiveOffering(offeringId) {
    setSavingOffering(true)
    setOfferingActionError('')
    try {
      await archiveCourseOffering(selectedCourseId, offeringId)
      await loadOfferings()
    } catch (err) {
      setOfferingActionError(getBackendErrorMessage(err, 'Failed to archive course offering.'))
    } finally {
      setSavingOffering(false)
    }
  }

  async function handleUnarchiveOffering(offeringId) {
    setSavingOffering(true)
    setOfferingActionError('')
    try {
      await unarchiveCourseOffering(selectedCourseId, offeringId)
      await loadOfferings()
    } catch (err) {
      setOfferingActionError(getBackendErrorMessage(err, 'Failed to unarchive course offering.'))
    } finally {
      setSavingOffering(false)
    }
  }

  const isCourseArchived = course?.status === 'archived'

  const offeringMenuItems = currentOffering
    ? currentOffering.status === 'archived'
      ? [
          {
            label: 'Unarchive Offering',
            onClick: () => handleUnarchiveOffering(currentOffering.offering_id),
            disabled: savingOffering || isCourseArchived,
          },
        ]
      : [
          {
            label: 'Edit Offering',
            onClick: () => openEditOfferingModal(currentOffering),
            disabled: savingOffering || isCourseArchived,
          },
          {
            label: 'Archive Offering',
            onClick: () => handleArchiveOffering(currentOffering.offering_id),
            disabled: savingOffering || isCourseArchived,
            danger: true,
          },
        ]
    : []

  async function handleArchiveCourse() {
    if (!selectedCourseId) return
    setArchivingCourse(true)
    setCourseActionError('')
    try {
      await archiveCourse(selectedCourseId)
      await loadCourses()
      const next = new URLSearchParams(searchParams)
      next.delete('course')
      setSearchParams(next, { replace: true })
    } catch (err) {
      setCourseActionError(getBackendErrorMessage(err, 'Failed to archive course.'))
    } finally {
      setArchivingCourse(false)
    }
  }

  async function handleUnarchiveCourse() {
    if (!selectedCourseId) return
    setArchivingCourse(true)
    setCourseActionError('')
    try {
      await unarchiveCourse(selectedCourseId)
      await loadCourses()
      setStatusFilter('active')
    } catch (err) {
      setCourseActionError(getBackendErrorMessage(err, 'Failed to unarchive course.'))
    } finally {
      setArchivingCourse(false)
    }
  }

  function handleCreateExam() {
    if (!currentOffering) return
    navigate('/exams/new', {
      state: {
        offeringId: currentOffering.offering_id,
        courseId: selectedCourseId,
        offeringLabel: course
          ? `${course.course_code} · ${currentOffering.term} ${currentOffering.year} · Section ${currentOffering.section}`
          : '',
      },
    })
  }

  function handleAssignQuestionBank() {
    navigate(`/courses/${selectedCourseId}/banks`)
  }

  // Ongoing and Graded are mutually exclusive (an exam is one or the other,
  // never both), so setting either one clears the other.
  function handleToggleExamOverride(exam, key) {
    if (exam.status === 'draft') {
      notify.error('Finalize this exam before marking it Ongoing or Graded.')
      return
    }
    setExamOverrides((current) => {
      const existing = current[exam.exam_id] || {}
      const nextEntry = key === 'ongoing'
        ? (existing.ongoing ? { ongoing: false, graded: false } : { ongoing: true, graded: false })
        : (existing.graded ? { ongoing: false, graded: false } : { ongoing: false, graded: true })
      const next = { ...current, [exam.exam_id]: nextEntry }
      saveExamOverrides(next)
      return next
    })
  }

  // "Mark Complete" is the same backend action as "Exam Complete" on Manage
  // Exams (PATCH status: 'completed', gated on having a generated variant) —
  // shared via useExamCompletion so the two entry points can't drift.
  async function handleMarkExamComplete(exam) {
    try {
      const updated = await completeExam(exam)
      if (!updated) return
      setCourseExams((current) =>
        current.map((item) => (item.exam_id === exam.exam_id ? { ...item, ...updated } : item))
      )
      // The cosmetic Ongoing/Graded override no longer applies once the exam
      // is really completed -- the status badge now reflects that directly.
      setExamOverrides((current) => {
        if (!current[exam.exam_id]) return current
        const next = { ...current }
        delete next[exam.exam_id]
        saveExamOverrides(next)
        return next
      })
      notify.success('Exam marked complete.')
    } catch (err) {
      notify.error(getBackendErrorMessage(err, 'Unable to mark this exam complete. Please try again.'))
    }
  }

  function handleOpenExam(exam) {
    navigate(`/exams/${exam.exam_id}`)
  }

  function handleReorderExams(nextExamIds) {
    if (!selectedCourseId) return
    setExamOrder((current) => {
      const next = { ...current, [selectedCourseId]: nextExamIds }
      saveExamOrder(next)
      return next
    })
  }

  const analyticsExams = useMemo(
    () => courseExams.filter((exam) => exam.status === 'analytics_available'),
    [courseExams]
  )

  // Roster/Reports/Analytics are embedded panels within this page (local
  // state, not routes), so their back-nav reuses the shared Breadcrumbs
  // component with onClick items instead of `to` links.
  const backToCourseCrumb = { label: 'Back to Course', onClick: () => setActiveView('exams') }
  const workspaceBreadcrumbItems =
    activeView === 'roster'
      ? [backToCourseCrumb, { label: 'Student Roster' }]
      : activeView === 'reports'
        ? [
            backToCourseCrumb,
            { label: 'Back to Roster', onClick: () => setActiveView('roster') },
            { label: 'Student Reports' },
          ]
        : activeView === 'analytics'
          ? [backToCourseCrumb, { label: 'Analytics' }]
          : []

  return (
    <div className={styles.page} ref={pageRef}>
      <aside
        className={styles.sidebar}
        style={sidebarWidth != null ? { flexBasis: sidebarWidth, maxWidth: sidebarWidth } : undefined}
        aria-label="Courses"
      >
        <div className={styles.sidebarHeader}>
          <h1>Courses</h1>
        </div>

        <input
          type="search"
          className={styles.searchInput}
          placeholder="Search Courses"
          aria-label="Search Courses"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />

        <div className={styles.statusToggle} role="tablist" aria-label="Course status">
          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === 'active'}
            className={`${styles.statusToggleBtn}${statusFilter === 'active' ? ' ' + styles.active : ''}`}
            onClick={() => setStatusFilter('active')}
          >
            Active
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === 'archived'}
            className={`${styles.statusToggleBtn}${statusFilter === 'archived' ? ' ' + styles.active : ''}`}
            onClick={() => setStatusFilter('archived')}
          >
            Archived
          </button>
        </div>

        <button
          type="button"
          className={styles.createCourseCard}
          onClick={() => {
            setCreateForm(emptyForm)
            setCreateError('')
            setShowCreateModal(true)
          }}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          Create Course
        </button>

        {coursesError && <p role="alert">{coursesError}</p>}

        <div className={styles.courseList}>
          {coursesLoading ? (
            <p className={styles.emptyList}>Loading courses...</p>
          ) : filteredCourses.length === 0 ? (
            <p className={styles.emptyList}>No {statusFilter} courses found.</p>
          ) : (
            filteredCourses.map((item) => {
              const selected = String(item.course_id) === String(selectedCourseId)
              const offeringLabel = offeringLabels[item.course_id]
              return (
                <button
                  key={item.course_id}
                  type="button"
                  className={`${styles.courseCard}${selected ? ' ' + styles.selected : ''}`}
                  onClick={() => selectCourse(item.course_id)}
                  aria-current={selected ? 'true' : undefined}
                >
                  <div className={styles.courseCardId}>{item.course_code}</div>
                  <div className={styles.courseCardSub}>
                    {item.course_name}
                    {offeringLabel ? ` - ${offeringLabel}` : ''}
                  </div>
                </button>
              )
            })
          )}
        </div>
      </aside>

      <div
        className={`${styles.resizer}${isResizing ? ' ' + styles.resizerActive : ''}`}
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize courses and workspace columns"
        onMouseDown={handleResizerMouseDown}
        onDoubleClick={handleResetLayout}
        title="Drag to resize. Double-click to reset."
      >
        <span className={styles.resizerGrip} aria-hidden="true" />
        {sidebarWidth != null && (
          <button
            type="button"
            className={styles.resetLayoutBtn}
            onClick={handleResetLayout}
            title="Reset layout to default"
            aria-label="Reset layout to default"
          >
            ⟲
          </button>
        )}
      </div>

      <section className={styles.workspace}>
        <div className={styles.detailsPanel}>
          <div className={styles.detailsHeaderRow}>
            <div className={styles.detailsTitleGroup}>
              <h2 className={styles.detailsTitle}>
                Course Details
                <InfoTooltip text="Select a course to view details" />
                {course && (
                  <OverflowMenu
                    label="Course actions"
                    items={[
                      course.status === 'archived'
                        ? {
                            label: 'Unarchive Course',
                            onClick: handleUnarchiveCourse,
                            disabled: archivingCourse,
                          }
                        : {
                            label: 'Archive Course',
                            onClick: handleArchiveCourse,
                            disabled: archivingCourse,
                            danger: true,
                          },
                    ]}
                  />
                )}
              </h2>
              {course && (
                <span className={styles.detailsSubtitle}>
                  {course.course_code} &ndash; {course.course_name}
                  {offeringLabels[course.course_id] ? ` · ${offeringLabels[course.course_id]}` : ''}
                </span>
              )}
              {!course && courseLoading && (
                <span className={styles.detailsSubtitle}>Loading course...</span>
              )}
              {courseActionError && (
                <p className={styles.collaboratorsHint} role="alert">{courseActionError}</p>
              )}
            </div>
          </div>

          {selectedCourseId && (
            <div className={styles.offeringRow}>
              <div className={styles.offeringRowTopLine}>
                <span className={styles.collaboratorsLabel}>Offering</span>
                {currentOffering && (
                  <OverflowMenu label="Offering actions" items={offeringMenuItems} />
                )}
              </div>
              {offeringsLoading ? (
                <span className={styles.collaboratorsHint}>Loading offerings...</span>
              ) : (
                <div className={styles.offeringCards}>
                  {offerings.length === 0 && (
                    <span className={styles.collaboratorsHint}>No offerings yet.</span>
                  )}
                  {offerings.map((offering) => {
                    const isSelected = String(offering.offering_id) === String(selectedOfferingId)
                    return (
                      <button
                        key={offering.offering_id}
                        type="button"
                        className={`${styles.offeringCard}${isSelected ? ' ' + styles.selected : ''}`}
                        aria-pressed={isSelected}
                        onClick={() => setSelectedOfferingId(offering.offering_id)}
                      >
                        <div className={styles.offeringCardTerm}>
                          {offering.term} {offering.year}
                        </div>
                        <div className={styles.offeringCardSection}>
                          Section {offering.section}
                          {offering.status === 'archived' ? ' · Archived' : ''}
                        </div>
                      </button>
                    )
                  })}
                  <button
                    type="button"
                    className={`${styles.offeringCard} ${styles.offeringCardNew}`}
                    onClick={openCreateOfferingModal}
                    disabled={isCourseArchived}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                      <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
                    </svg>
                    New Offering
                  </button>
                </div>
              )}
              {offeringActionError && (
                <p className={styles.collaboratorsHint} role="alert">{offeringActionError}</p>
              )}
            </div>
          )}

          {selectedCourseId && (
            <div className={styles.featureCards}>
              <button
                type="button"
                className={styles.featureCard}
                aria-label="Analytics"
                onClick={() => setActiveView('analytics')}
              >
                <div className={styles.featureIcon} aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" /><polyline points="17 6 23 6 23 12" />
                  </svg>
                </div>
                <div className={styles.featureTitle}>Analytics</div>
                <div className={styles.featureDesc}>Trends across quizzes, midterms and finals</div>
                <span className={styles.featureArrow} aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <line x1="5" y1="12" x2="19" y2="12" /><polyline points="12 5 19 12 12 19" />
                  </svg>
                </span>
              </button>
              <button
                type="button"
                className={styles.featureCard}
                aria-label="Student Roster"
                onClick={() => setActiveView('roster')}
              >
                <div className={styles.featureIcon} aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" />
                    <path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />
                  </svg>
                </div>
                <div className={styles.featureTitle}>Student Roster</div>
                <div className={styles.featureDesc}>Manage the students enrolled in this offering</div>
                <span className={styles.featureArrow} aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <line x1="5" y1="12" x2="19" y2="12" /><polyline points="12 5 19 12 12 19" />
                  </svg>
                </span>
              </button>
            </div>
          )}

          <div className={styles.collaboratorsRow}>
            <div className={styles.collaboratorsTopLine}>
              <span className={styles.collaboratorsLabel}>Collaborators</span>
              <div className={styles.collaboratorActions}>
                {selectedCourseId && (
                  <button
                    type="button"
                    className={styles.addCollaboratorBtn}
                    onClick={() => setShowMemberHistory((current) => !current)}
                  >
                    {showMemberHistory ? 'Hide History' : 'History'}
                  </button>
                )}
                {selectedCourseId && isCourseOwner && (
                  <button
                    type="button"
                    className={styles.addCollaboratorBtn}
                    onClick={() => setShowAddForm((current) => !current)}
                  >
                    + Add Collaborator
                  </button>
                )}
              </div>
            </div>

            {!selectedCourseId ? (
              <p className={styles.collaboratorsHint}>Select a course to manage collaborators.</p>
            ) : (
              <>
                {membersError && <p role="alert">{membersError}</p>}

                {showAddForm && (
                  <form className={styles.addCollaboratorForm} onSubmit={handleAddMember}>
                    <input
                      type="email"
                      placeholder="instructor2@example.com"
                      aria-label="Collaborator email"
                      value={memberEmail}
                      onChange={(event) => setMemberEmail(event.target.value)}
                      required
                    />
                    <button
                      type="submit"
                      className={styles.addCollaboratorBtn}
                      disabled={addingMember || !memberEmail.trim()}
                    >
                      {addingMember ? 'Adding...' : 'Add'}
                    </button>
                  </form>
                )}

                {membersLoading ? (
                  <p className={styles.collaboratorsHint}>Loading collaborators...</p>
                ) : members.length === 0 ? (
                  <p className={styles.collaboratorsHint}>No collaborators yet.</p>
                ) : (
                  <div className={styles.chipRow}>
                    {visibleMembers.map((member) => (
                      <span key={`${member.role}-${member.user_id}`} className={styles.chip}>
                        <span className={styles.chipAvatar}>{getInitials(member)}</span>
                        {member.first_name} {member.last_name}
                        {isCourseOwner && member.role === 'co_instructor' && (
                          <button
                            type="button"
                            className={styles.chipRemove}
                            aria-label={`Remove ${member.first_name} ${member.last_name}`}
                            disabled={removingMemberId === member.user_id}
                            onClick={() => handleRemoveMember(member.user_id)}
                          >
                            ×
                          </button>
                        )}
                      </span>
                    ))}
                    {!collaboratorsExpanded && hiddenMemberCount > 0 && (
                      <button
                        type="button"
                        className={styles.expandToggle}
                        onClick={() => setCollaboratorsExpanded(true)}
                      >
                        read more...
                      </button>
                    )}
                    {collaboratorsExpanded && hiddenMemberCount > 0 && (
                      <button
                        type="button"
                        className={styles.expandToggle}
                        onClick={() => setCollaboratorsExpanded(false)}
                      >
                        show less
                      </button>
                    )}
                  </div>
                )}

                {showMemberHistory && (
                  <div className={styles.memberHistoryPanel} aria-label="Collaborator history">
                    {memberHistoryError && <p role="alert">{memberHistoryError}</p>}
                    {memberHistoryLoading ? (
                      <p className={styles.collaboratorsHint}>Loading history...</p>
                    ) : memberHistory.length === 0 ? (
                      <p className={styles.collaboratorsHint}>
                        No collaborator changes recorded yet.
                      </p>
                    ) : (
                      <ul className={styles.memberHistoryList}>
                        {memberHistory.map((entry) => (
                          <li key={entry.audit_id} className={styles.memberHistoryItem}>
                            <span className={styles.memberHistoryAction}>
                              {entry.action === 'course.member.add' ? 'Added' : 'Removed'}
                            </span>
                            <span className={styles.memberHistoryDetails}>
                              {entry.details || 'collaborator'}
                              {entry.actor_email ? ` by ${entry.actor_email}` : ''}
                            </span>
                            <span className={styles.memberHistoryTime}>
                              {entry.created_at
                                ? new Date(entry.created_at).toLocaleString()
                                : ''}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        <div className={styles.workspaceContent} aria-label="Course workspace">
          {selectedCourseId && activeView !== 'exams' && (
            <Breadcrumbs items={workspaceBreadcrumbItems} />
          )}
          {!selectedCourseId ? (
            <div className={`${styles.embeddedCard} ${styles.workspaceEmptyState}`}>
              <div className={styles.workspaceEmptyIcon} aria-hidden="true">📁</div>
              <h3>Select a course to get started</h3>
              <p>Choose a course from the list on the left to view details, manage exams, students, and more.</p>
            </div>
          ) : activeView === 'roster' ? (
            <div className={styles.embeddedCard}>
              {currentOffering ? (
                <OfferingRoster
                  embedded
                  offeringId={currentOffering.offering_id}
                  courseId={selectedCourseId}
                  onOpenReports={() => setActiveView('reports')}
                />
              ) : (
                <EmptyState
                  title={offeringsLoading ? 'Loading offerings…' : 'No offerings yet'}
                  description={offeringsLoading ? undefined : 'Create a course offering to manage its student roster.'}
                  actionLabel={offeringsLoading ? undefined : '+ New Offering'}
                  onAction={offeringsLoading ? undefined : openCreateOfferingModal}
                />
              )}
            </div>
          ) : activeView === 'reports' ? (
            <div className={styles.embeddedCard}>
              {currentOffering ? (
                <StudentReportsPage
                  embedded
                  offeringId={currentOffering.offering_id}
                  courseId={selectedCourseId}
                />
              ) : (
                <EmptyState
                  title={offeringsLoading ? 'Loading offerings…' : 'No offerings yet'}
                  description={offeringsLoading ? undefined : 'Create a course offering before viewing student reports.'}
                  actionLabel={offeringsLoading ? undefined : '+ New Offering'}
                  onAction={offeringsLoading ? undefined : openCreateOfferingModal}
                />
              )}
            </div>
          ) : activeView === 'analytics' ? (
            <div className={styles.embeddedCard}>
              <div className={styles.analyticsView}>
                <p className={styles.analyticsBanner} role="status">
                  Not Implemented Feature. Will show collective analytics of exams in the course i.e. the
                  trends on all quizzes, midterms, and final.
                </p>
                <CourseExamCards
                  exams={analyticsExams}
                  loading={examsLoading}
                  error={examsError}
                  performanceMap={performanceMap}
                  overrides={examOverrides}
                  onToggleOverride={handleToggleExamOverride}
                  onOpenExam={handleOpenExam}
                  showOverrideControls={false}
                  emptyTitle="No analytics available yet"
                  emptyDescription="Exams with processed results and analytics will appear here."
                />
              </div>
            </div>
          ) : (
            <div className={styles.bottomSplit}>
              <div className={styles.splitCard}>
                <div className={styles.splitCardHeader}>
                  <span className={styles.collaboratorsLabel}>Exams</span>
                  {currentOffering ? (
                    <button type="button" className={styles.createExamBtn} onClick={handleCreateExam}>
                      + Create Exam
                    </button>
                  ) : (
                    <p className={styles.collaboratorsHint}>
                      {offeringsLoading
                        ? 'Loading offerings…'
                        : 'Create a course offering first to add exams.'}
                    </p>
                  )}
                </div>
                <CourseExamCards
                  exams={courseExams}
                  loading={examsLoading}
                  error={examsError}
                  performanceMap={performanceMap}
                  overrides={examOverrides}
                  onToggleOverride={handleToggleExamOverride}
                  onMarkComplete={handleMarkExamComplete}
                  onOpenExam={handleOpenExam}
                  order={examOrder[selectedCourseId] || []}
                  onReorder={handleReorderExams}
                />
                {!examsLoading && !examsError && courseExams.length > 0 && (
                  <button type="button" className={styles.viewAllExamsLink} onClick={() => navigate(`/exams?courseId=${selectedCourseId}`)}>
                    View all exams →
                  </button>
                )}
              </div>

              <div className={styles.splitCard}>
                <div className={styles.splitCardHeader}>
                  <span className={styles.collaboratorsLabel}>Question Banks</span>
                  <button type="button" className={styles.assignBankBtn} onClick={handleAssignQuestionBank}>
                    Manage Question Banks
                  </button>
                </div>
                <CourseQuestionBanksPanel courseId={selectedCourseId} />
              </div>
            </div>
          )}
        </div>
      </section>

      {showCreateModal && (
        <div className={styles.overlay} role="dialog" aria-modal="true">
          <div className={styles.modal}>
            <h2>Create Course</h2>
            <form onSubmit={handleCreateCourse}>
              <label htmlFor="dashboard-course-code">Course code</label>
              <input
                id="dashboard-course-code"
                value={createForm.course_code}
                onChange={(event) =>
                  setCreateForm((current) => ({ ...current, course_code: event.target.value }))
                }
                required
              />

              <label htmlFor="dashboard-course-name">Course name</label>
              <input
                id="dashboard-course-name"
                value={createForm.course_name}
                maxLength={MAX_NAME_LENGTH}
                onChange={(event) =>
                  setCreateForm((current) => ({ ...current, course_name: event.target.value }))
                }
                required
              />

              {createError && <p role="alert">{createError}</p>}

              <div>
                <button type="button" onClick={() => setShowCreateModal(false)} disabled={creating}>
                  Cancel
                </button>
                <button type="submit" disabled={creating}>
                  {creating ? 'Creating...' : 'Create Course'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showOfferingModal && (
        <CourseOfferingModal
          courseId={selectedCourseId}
          offering={editingOffering}
          saving={savingOffering}
          error={offeringModalError}
          onClose={closeOfferingModal}
          onSubmit={handleSaveOffering}
        />
      )}

      <ExamCompletionBlockedModal
        exam={completionBlockedExam}
        onClose={closeCompletionBlocked}
        onOpenExam={(examId) => navigate(`/exams/${examId}`)}
      />
    </div>
  )
}
