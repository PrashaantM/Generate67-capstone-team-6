import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import {
  archiveCourse,
  archiveCourseOffering,
  createCourse,
  createCourseOffering,
  fetchCourse,
  fetchCourseMemberHistory,
  fetchCourseMembers,
  fetchCourseOfferings,
  fetchCourses,
  fetchTaAssignments,
  removeCourseMember,
  replaceTaAssignments,
  unarchiveCourse,
  unarchiveCourseOffering,
  updateCourseOffering,
} from '../api/courses'
import { fetchExams, getBackendErrorMessage } from '../api/client'
import { getCoursePerformance } from '../api/analysis'
import { useAuth } from '../context/AuthContext'
import { useNotify } from '../context/NotificationContext'
import EmptyState from '../components/common/EmptyState'
import OverflowMenu from '../components/common/OverflowMenu'
import IconButton from '../components/common/IconButton'
import Dropdown from '../components/common/Dropdown'
import PopoverCard from '../components/common/PopoverCard'
import Breadcrumbs from '../components/common/Breadcrumbs'
import CourseOfferingModal from '../components/courseOffering/CourseOfferingModal'
import CourseExamCards from '../components/dashboard/CourseExamCards'
import CourseQuestionBanksPanel from '../components/dashboard/CourseQuestionBanksPanel'
import OtherOfferingsSection from '../components/dashboard/OtherOfferingsSection'
import AddCollaboratorForm from '../components/courses/AddCollaboratorForm'
import ColumnResizer from '../components/common/ColumnResizer'
import useResizableSplit from '../hooks/useResizableSplit'
import OfferingRoster from './OfferingRoster'
import StudentReportsPage from './StudentReportsPage'
import { MAX_NAME_LENGTH, validateDisplayName } from '../utils/nameValidation'
import { formatOfferingYearRange } from '../utils/offering'
import styles from './CoursesDashboard.module.css'

const VISIBLE_COLLABORATOR_COUNT = 5
const EXAM_PINNED_STORAGE_KEY = 'courseDashboard.examPinned'
const TA_PERMISSION_OPTIONS = [
  ['can_view_exams', 'Exams'],
  ['can_view_roster', 'Roster'],
  ['can_view_results', 'Results'],
  ['can_view_analytics', 'Analytics'],
  ['can_grade', 'Grading (in Analysis)'],
]

// Grading is the one permission that writes, and it is useless without sight of
// the results being graded, so turning it on turns Results on too. It turns
// Analytics on for a different reason: the grading queue is a tab inside the
// Analysis page, so without that permission a grader can hold the right to
// grade and still have no route to the screen that does it. Turning either back
// off is left alone: the backend checks can_grade on its own, so these are a
// convenience rather than an invariant to enforce here.
const TA_PERMISSION_IMPLICATIONS = {
  can_grade: ['can_view_results', 'can_view_analytics'],
}
const EXAM_ORDER_STORAGE_KEY = 'courseDashboard.examOrder'
const SIDEBAR_WIDTH_STORAGE_KEY = 'courseDashboard.sidebarWidth'
const MIN_SIDEBAR_WIDTH = 240

// Collaborator history popover: wide enough that a typical entry doesn't
// wrap, tall enough for ~4 entries (and no shorter than that even with
// fewer), then freely resizable by hand from there.
const HISTORY_DEFAULT_WIDTH = 420
const HISTORY_MIN_WIDTH = 260
const HISTORY_DEFAULT_HEIGHT = 220
const HISTORY_MIN_HEIGHT = 140
const HISTORY_MARGIN = 10
const HISTORY_RESIZE_CURSORS = {
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  nw: 'nwse-resize',
  se: 'nwse-resize',
}
const MAX_SIDEBAR_WIDTH = 560
const COURSE_CODE_LETTER_COUNT = 4
const COURSE_CODE_DIGIT_COUNT = 3
const COURSE_CODE_EXAMPLE = 'ENGL 101'

// Splits a raw, as-typed course code into its subject/number halves without
// dropping or reordering anything the user typed — validation (below) is the
// only place allowed to reject or rewrite the value, and only on submit.
function splitCourseCodeParts(trimmed) {
  const parts = trimmed.split(/\s+/)
  if (parts.length === 1) {
    const digitIndex = parts[0].search(/\d/)
    if (digitIndex === -1) return { subject: parts[0], number: '' }
    return { subject: parts[0].slice(0, digitIndex), number: parts[0].slice(digitIndex) }
  }
  return { subject: parts[0], number: parts.slice(1).join('') }
}

function validateCourseCode(value) {
  const trimmed = String(value ?? '').trim()
  if (trimmed === '') {
    return { error: 'Course code is required.' }
  }

  const { subject, number } = splitCourseCodeParts(trimmed)

  if (subject.length !== COURSE_CODE_LETTER_COUNT || !/^[A-Za-z]+$/.test(subject)) {
    return {
      error: `Course code must contain ${COURSE_CODE_LETTER_COUNT} letters followed by a course number (e.g., ${COURSE_CODE_EXAMPLE}).`,
    }
  }
  if (number === '') {
    return {
      error: `Enter a course number after the ${COURSE_CODE_LETTER_COUNT}-letter subject code (e.g., ${COURSE_CODE_EXAMPLE}).`,
    }
  }
  if (!/^\d+$/.test(number)) {
    return { error: `Enter a valid course number (e.g., ${COURSE_CODE_EXAMPLE}).` }
  }
  if (number.length !== COURSE_CODE_DIGIT_COUNT) {
    return { error: `Enter a complete course code (e.g., ${COURSE_CODE_EXAMPLE}).` }
  }

  return { normalized: `${subject.toUpperCase()}${number}` }
}

// Once a ready exam's date matches "today" it's flagged Ongoing and
// pinned to the top of the list (see CourseExamCards). The pin itself is
// purely cosmetic (sort order only, never sent to the backend) but needs to
// persist so the card stays pinned after the ongoing day passes or the exam
// reaches analytics_available — a small localStorage cache is enough for that.
function loadExamPinned() {
  try {
    const raw = window.localStorage.getItem(EXAM_PINNED_STORAGE_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function saveExamPinned(pinned) {
  try {
    window.localStorage.setItem(EXAM_PINNED_STORAGE_KEY, JSON.stringify(pinned))
  } catch {
    // Ignore storage failures (private browsing, quota, etc.) — the pin
    // simply won't persist across reloads.
  }
}

// Manual drag order per course, keyed by course_id -> ordered exam_id list.
// Same cosmetic, localStorage-only treatment as examPinned above.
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
  const { user, role } = useAuth()
  const notify = useNotify()
  const isTa = role === 'ta'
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
  const requestedView = searchParams.get('view')
  // Only consulted when the course-change reset effect below fires (i.e. on
  // mount or when selectedCourseId itself changes), never as a dependency —
  // otherwise every `view` param change would re-run the course reset.
  const requestedViewRef = useRef(requestedView)
  requestedViewRef.current = requestedView

  const sidebarRef = useRef(null)
  const {
    widths: sidebarWidths,
    resizingKey: resizingSidebar,
    startResizing: startSidebarResizing,
    resetWidth: resetSidebarWidth,
  } = useResizableSplit(SIDEBAR_WIDTH_STORAGE_KEY, {
    min: MIN_SIDEBAR_WIDTH,
    max: MAX_SIDEBAR_WIDTH,
  })
  const sidebarWidth = sidebarWidths.sidebar ?? null

  const [course, setCourse] = useState(null)
  const [courseLoading, setCourseLoading] = useState(false)

  // Lazy-initialized from the URL so the very first render already matches
  // a deep-linked ?view=analytics -- otherwise activeView starts at 'exams'
  // for one render before the course-reset effect below corrects it, and
  // the URL-sync effect (which reacts to activeView) can see that stale
  // 'exams' first and strip `view=analytics` before it's ever applied.
  const [activeView, setActiveView] = useState(() =>
    searchParams.get('view') === 'analytics' ? 'analytics' : 'exams'
  )
  const [selectedReportStudent, setSelectedReportStudent] = useState(null)

  const [members, setMembers] = useState([])
  const [membersLoading, setMembersLoading] = useState(false)
  const [membersError, setMembersError] = useState('')
  const [collaboratorsExpanded, setCollaboratorsExpanded] = useState(false)
  const [showMemberHistory, setShowMemberHistory] = useState(false)
  const [memberHistory, setMemberHistory] = useState([])
  const [memberHistoryLoading, setMemberHistoryLoading] = useState(false)
  const [memberHistoryError, setMemberHistoryError] = useState('')
  const [showAddForm, setShowAddForm] = useState(false)
  const [taAssignments, setTaAssignments] = useState({})
  const [savingTaId, setSavingTaId] = useState(null)
  const [removingMemberId, setRemovingMemberId] = useState(null)
  const [accessMemberId, setAccessMemberId] = useState(null)
  const [accessAnchor, setAccessAnchor] = useState(null)
  const [historyAnchor, setHistoryAnchor] = useState(null)
  const [addCollaboratorAnchor, setAddCollaboratorAnchor] = useState(null)
  const detailsPanelRef = useRef(null)
  // Width/height/offset (px) for the resizable history popover. Null until
  // the popover opens and its default size is computed from content/space
  // available, then reset to null on close so the next open recomputes it.
  const [historyBox, setHistoryBox] = useState(null)

  const [showCreateModal, setShowCreateModal] = useState(false)
  const [createForm, setCreateForm] = useState(emptyForm)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')

  const [courseExams, setCourseExams] = useState([])
  const [examsLoading, setExamsLoading] = useState(false)
  const [examsError, setExamsError] = useState('')
  const [performanceMap, setPerformanceMap] = useState({})
  const [examPinned, setExamPinned] = useState(() => loadExamPinned())
  const [examOrder, setExamOrder] = useState(() => loadExamOrder())

  const [offerings, setOfferings] = useState([])
  const [offeringsLoading, setOfferingsLoading] = useState(false)
  const [selectedOfferingId, setSelectedOfferingId] = useState(null)
  // The Student Reports tab carries its own course/year/offering filter.
  // Pointing that filter at another offering used to write straight to
  // selectedOfferingId, which silently moved the sidebar selector -- and
  // with it the Roster tab and Create Exam -- out from under the user. The
  // report view now tracks its offering separately and only falls back to
  // the main selection when it hasn't been steered anywhere.
  const [reportOfferingId, setReportOfferingId] = useState(null)
  const [pendingReportContext, setPendingReportContext] = useState(null)
  const [offeringsCourseId, setOfferingsCourseId] = useState(null)
  const offeringsRequestRef = useRef(0)
  const preserveReportsOnCourseChangeRef = useRef(false)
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
    if (!location.state?.openCreate || isTa) return
    setCreateForm(emptyForm)
    setCreateError('')
    setShowCreateModal(true)
    navigate(location.pathname + location.search, { replace: true, state: {} })
  }, [location, navigate, isTa])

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
    const requestId = ++offeringsRequestRef.current

    if (!selectedCourseId) {
      setOfferings([])
      setOfferingsCourseId(null)
      setOfferingsLoading(false)
      return
    }

    setOfferingsCourseId(null)
    setOfferingsLoading(true)
    try {
      const response = await fetchCourseOfferings(selectedCourseId)
      if (requestId === offeringsRequestRef.current) {
        setOfferings(response.data || [])
        setOfferingsCourseId(String(selectedCourseId))
      }
    } catch {
      if (requestId === offeringsRequestRef.current) {
        setOfferings([])
        setOfferingsCourseId(String(selectedCourseId))
      }
    } finally {
      if (requestId === offeringsRequestRef.current) {
        setOfferingsLoading(false)
      }
    }
  }, [selectedCourseId])

  useEffect(() => {
    loadOfferings()
  }, [loadOfferings])

  // Drop a selected offering that is no longer usable for the current
  // workspace. Normal course actions require an active offering, but Student
  // Reports must be allowed to stay on an archived historical offering.
  //
  // This only ever clears the selection — it never picks a replacement. Which
  // offering an instructor is working in has to be an explicit choice, even
  // when the course has exactly one, so that a duplicate or a new exam can't
  // land in a term nobody deliberately opened.
  useEffect(() => {
    if (pendingReportContext != null) return

    setSelectedOfferingId((current) => {
      if (current == null) return current
      const selected = offerings.find(
        (offering) => String(offering.offering_id) === String(current)
      )
      const stillSelectable =
        selected && (activeView === 'reports' || selected.status !== 'archived')
      return stillSelectable ? current : null
    })
  }, [activeView, offerings, pendingReportContext])

  useEffect(() => {
    if (pendingReportContext == null || offeringsLoading) return
    if (
      String(selectedCourseId) !== String(pendingReportContext.courseId) ||
      String(offeringsCourseId) !== String(pendingReportContext.courseId)
    ) {
      return
    }

    // Report filters are allowed to target archived offerings because
    // historical terms remain valid reporting cohorts. Do not silently
    // substitute an active offering when the report filter explicitly
    // requested an archived one.
    const requestedOffering = offerings.find(
      (offering) =>
        String(offering.offering_id) ===
        String(pendingReportContext.offeringId)
    )
    const fallback = pickCurrentOffering(
      offerings.filter((offering) => offering.status !== 'archived')
    )

    setSelectedOfferingId(
      requestedOffering?.offering_id ?? fallback?.offering_id ?? null
    )
    setPendingReportContext(null)
  }, [
    offerings,
    offeringsCourseId,
    offeringsLoading,
    pendingReportContext,
    selectedCourseId,
  ])

  const currentOffering = useMemo(
    () =>
      offerings.find((offering) => String(offering.offering_id) === String(selectedOfferingId)) ||
      null,
    [offerings, selectedOfferingId]
  )

  // Reports may target an archived offering the sidebar would never select,
  // so this resolves against the full offering list rather than the active
  // subset (see the "historical terms remain valid reporting cohorts" note
  // on the pendingReportContext effect above).
  const reportOffering = useMemo(
    () =>
      offerings.find((offering) => String(offering.offering_id) === String(reportOfferingId)) ||
      currentOffering,
    [offerings, reportOfferingId, currentOffering]
  )

  // The Exams tab shows the selected offering's own exams in the main grid
  // and everything else in the course (past terms, sibling sections) in the
  // "Other Offerings" section beneath it. With no offering selected there's
  // nothing to split against, so the grid keeps showing the full course list
  // and the secondary section stays empty rather than swallowing every exam.
  const currentOfferingExams = useMemo(
    () =>
      currentOffering
        ? courseExams.filter(
            (exam) => String(exam.offering_id) === String(currentOffering.offering_id)
          )
        : courseExams,
    [courseExams, currentOffering]
  )
  const otherOfferingExams = useMemo(
    () =>
      currentOffering
        ? courseExams.filter(
            (exam) => String(exam.offering_id) !== String(currentOffering.offering_id)
          )
        : [],
    [courseExams, currentOffering]
  )

  // Archived offerings live in a compact "Archived (N)" dropdown next to New
  // Offering rather than as full cards, since the only action available on
  // them is unarchiving.
  const activeOfferings = useMemo(
    () => offerings.filter((offering) => offering.status !== 'archived'),
    [offerings]
  )
  const archivedOfferings = useMemo(
    () => offerings.filter((offering) => offering.status === 'archived'),
    [offerings]
  )

  const canViewRoster = !isTa || Boolean(currentOffering?.can_view_roster)
  const canViewReports = !isTa || Boolean(currentOffering?.can_view_results)
  const canViewAnalytics = !isTa || Boolean(currentOffering?.can_view_analytics)

  useEffect(() => {
    if (!isTa) return
    const allowed = {
      exams: Boolean(currentOffering?.can_view_exams),
      roster: canViewRoster,
      reports: canViewReports,
      analytics: canViewAnalytics,
    }
    if (!allowed[activeView]) {
      setActiveView(Object.keys(allowed).find((view) => allowed[view]) || 'exams')
    }
  }, [isTa, currentOffering, activeView, canViewRoster, canViewReports, canViewAnalytics])

  const loadMembers = useCallback(async () => {
    if (!selectedCourseId || isTa) {
      setMembers([])
      setTaAssignments({})
      return
    }
    setMembersLoading(true)
    setMembersError('')
    try {
      const response = await fetchCourseMembers(selectedCourseId)
      const nextMembers = response.data || []
      setMembers(nextMembers)
      const taMembers = nextMembers.filter((member) => member.role === 'ta')
      const responses = await Promise.all(
        taMembers.map((member) => fetchTaAssignments(selectedCourseId, member.user_id))
      )
      setTaAssignments(Object.fromEntries(
        taMembers.map((member, index) => [
          member.user_id,
          Object.fromEntries((responses[index].data || []).map((assignment) => [
            String(assignment.offering_id),
            assignment,
          ])),
        ])
      ))
    } catch (err) {
      setMembersError(getBackendErrorMessage(err, 'Failed to load collaborators.'))
      setMembers([])
      setTaAssignments({})
    } finally {
      setMembersLoading(false)
    }
  }, [selectedCourseId, isTa])

  const loadMemberHistory = useCallback(() => {
    if (!selectedCourseId || isTa) {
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
  }, [selectedCourseId, isTa])

  useEffect(() => {
    loadMembers()
    setCollaboratorsExpanded(false)
    setShowMemberHistory(false)
    setMemberHistory([])
    setShowAddForm(false)
    setAccessMemberId(null)
    setAccessAnchor(null)
    setActiveView(
      preserveReportsOnCourseChangeRef.current
        ? 'reports'
        : requestedViewRef.current === 'analytics'
          ? 'analytics'
          : 'exams'
    )
    preserveReportsOnCourseChangeRef.current = false
    setCourseActionError('')
    setOfferingActionError('')
  }, [loadMembers])

  // Keeps ?view=analytics in sync with the workspace that's actually on
  // screen. Without this, switching to Roster/Reports/Exams by any path
  // other than leaveReportWorkspace leaves a stale `view=analytics` in the
  // URL, which then reasserts itself (e.g. on refresh, or whenever the
  // course-change effect above re-runs) and yanks the user back into
  // Analytics.
  useEffect(() => {
    if (activeView === 'analytics') return
    if (searchParams.get('view') !== 'analytics') return
    const next = new URLSearchParams(searchParams)
    next.delete('view')
    setSearchParams(next, { replace: true })
  }, [activeView, searchParams, setSearchParams])

  useEffect(() => {
    if (!showMemberHistory) return
    loadMemberHistory()
  }, [showMemberHistory, loadMemberHistory])

  // Reset so the next open recomputes a fresh default size/position instead
  // of reopening at wherever the user last resized/dragged it to.
  useEffect(() => {
    if (!showMemberHistory) setHistoryBox(null)
  }, [showMemberHistory])

  // Default size: wide enough that entries don't need to wrap, at least
  // HISTORY_MIN_WIDTH regardless of how close the anchor sits to the panel's
  // right edge; tall enough for ~4 entries regardless of how many are
  // actually loaded yet. When the anchor doesn't have HISTORY_MIN_WIDTH of
  // room to its right, the popover is shifted left (never past the panel's
  // own left border) instead of shrunk, so both edges stay inside the
  // Course Details panel.
  useLayoutEffect(() => {
    if (!showMemberHistory || historyBox || !historyAnchor || !detailsPanelRef.current) return
    const anchorRect = historyAnchor.getBoundingClientRect()
    const panelRect = detailsPanelRef.current.getBoundingClientRect()
    const panelInnerWidth = Math.max(0, panelRect.right - panelRect.left - 2 * HISTORY_MARGIN)
    const availableRight = panelRect.right - anchorRect.left - HISTORY_MARGIN
    const width = Math.min(
      HISTORY_DEFAULT_WIDTH,
      Math.max(HISTORY_MIN_WIDTH, availableRight),
      panelInnerWidth || HISTORY_MIN_WIDTH
    )
    const maxShiftLeft = Math.max(0, anchorRect.left - (panelRect.left + HISTORY_MARGIN))
    const overflow = anchorRect.left + width - (panelRect.right - HISTORY_MARGIN)
    const offsetX = overflow > 0 ? -Math.min(overflow, maxShiftLeft) : 0
    setHistoryBox({
      width,
      height: HISTORY_DEFAULT_HEIGHT,
      offsetX,
      offsetY: 0,
    })
  }, [showMemberHistory, historyAnchor, historyBox])

  // Drag-to-resize from any of the popover's 8 edges/corners. North/west
  // handles grow the box "in place" from the fixed anchor corner by pairing
  // a size change with an equal-and-opposite translate offset, so the edge
  // under the cursor actually moves instead of only the opposite edge.
  function beginHistoryResize(event, direction) {
    event.preventDefault()
    if (!historyBox || !historyAnchor || !detailsPanelRef.current) return
    const anchorRect = historyAnchor.getBoundingClientRect()
    const panelRect = detailsPanelRef.current.getBoundingClientRect()
    const startX = event.clientX
    const startY = event.clientY
    const { width: startWidth, height: startHeight, offsetX: startOffsetX, offsetY: startOffsetY } = historyBox
    const maxRight = panelRect.right - HISTORY_MARGIN
    const minLeft = panelRect.left + HISTORY_MARGIN
    const anchorLeft = anchorRect.left

    document.body.style.cursor = HISTORY_RESIZE_CURSORS[direction]
    document.body.style.userSelect = 'none'

    function handleMove(moveEvent) {
      const dx = moveEvent.clientX - startX
      const dy = moveEvent.clientY - startY
      let width = startWidth
      let height = startHeight
      let offsetX = startOffsetX
      let offsetY = startOffsetY
      let clampedRight = false

      if (direction.includes('e')) {
        const boxLeft = anchorLeft + startOffsetX
        // The box's left edge is fixed while resizing east, so the panel's
        // right border is a hard ceiling on width -- never relaxed past it,
        // even when that's below HISTORY_MIN_WIDTH on a narrow panel.
        const available = Math.max(0, maxRight - boxLeft)
        const effectiveMin = Math.min(HISTORY_MIN_WIDTH, available)
        const raw = startWidth + dx
        width = Math.min(Math.max(raw, effectiveMin), available)
        clampedRight = raw >= available
      } else if (direction.includes('w')) {
        const boxRight = anchorLeft + startOffsetX + startWidth
        // The box's right edge is fixed while resizing west, so the panel's
        // left border is the hard ceiling here.
        const available = Math.max(0, boxRight - minLeft)
        const effectiveMin = Math.min(HISTORY_MIN_WIDTH, available)
        const raw = startWidth - dx
        width = Math.min(Math.max(raw, effectiveMin), available)
        offsetX = startOffsetX - (width - startWidth)
      }

      if (direction.includes('s')) {
        height = Math.max(startHeight + dy, HISTORY_MIN_HEIGHT)
      } else if (direction.includes('n')) {
        const raw = startHeight - dy
        height = Math.max(raw, HISTORY_MIN_HEIGHT)
        offsetY = startOffsetY - (height - startHeight)
      }

      setHistoryBox({ width, height, offsetX, offsetY })
      // Once resizing east and the container's right border is reached,
      // fall back to the plain arrow cursor to signal there's no more room
      // to grow -- rather than continuing to show a resize cursor that
      // implies the drag would still do something.
      document.body.style.cursor = clampedRight ? 'default' : HISTORY_RESIZE_CURSORS[direction]
    }

    function handleUp() {
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
      window.removeEventListener('mousemove', handleMove)
      window.removeEventListener('mouseup', handleUp)
    }

    window.addEventListener('mousemove', handleMove)
    window.addEventListener('mouseup', handleUp)
  }

  const isCourseOwner = Boolean(
    course && user?.user_id != null && Number(course.created_by_user_id) === Number(user.user_id)
  )

  function selectCourse(courseId) {
    preserveReportsOnCourseChangeRef.current = false
    setSelectedReportStudent(null)
    setPendingReportContext(null)
    setReportOfferingId(null)
    // Drop the old course's offerings synchronously, the same way the
    // report-driven course switch below does. loadOfferings only clears
    // `offeringsCourseId` before it fetches, so without this the previous
    // course's offering stays resolvable for the whole request -- and
    // "Create Exam" is gated on `currentOffering`, not on offeringsLoading,
    // so it would happily create the exam in the course we just left.
    //
    // Guarded on the course actually changing: re-clicking the already
    // selected course card lands here too, and that leaves selectedCourseId
    // untouched, so nothing would ever refetch what we just cleared.
    if (String(courseId) !== String(selectedCourseId)) {
      setSelectedOfferingId(null)
      setOfferings([])
      setOfferingsCourseId(null)
    }
    const next = new URLSearchParams(searchParams)
    next.set('course', courseId)
    next.delete('view')
    setSearchParams(next, { replace: true })
  }

  function handleReportContextChange({ courseId, offeringId }) {
    if (courseId == null || offeringId == null) return

    setSelectedReportStudent(null)
    setActiveView('reports')

    if (String(courseId) === String(selectedCourseId)) {
      // Same course: this really is just a filter, so it moves the report
      // view alone and leaves the sidebar/Roster/Create Exam context put.
      setPendingReportContext(null)
      setReportOfferingId(offeringId)
      return
    }

    // Switching courses is a genuine context switch rather than a filter, so
    // the sidebar does follow along -- but the old course's report offering
    // must not leak into the new one.
    preserveReportsOnCourseChangeRef.current = true
    setPendingReportContext({ courseId, offeringId })
    setReportOfferingId(null)
    setSelectedOfferingId(null)
    setOfferings([])
    setOfferingsCourseId(null)
    setCourse(null)
    setCourseExams([])
    setPerformanceMap({})

    const next = new URLSearchParams(searchParams)
    next.set('course', String(courseId))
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
    const { normalized: normalizedCourseCode, error: courseCodeError } = validateCourseCode(
      createForm.course_code
    )
    if (courseCodeError) {
      setCreateError(courseCodeError)
      return
    }
    const nameError = validateDisplayName(createForm.course_name, 'Course name')
    if (nameError) {
      setCreateError(nameError)
      return
    }
    setCreating(true)
    setCreateError('')
    try {
      const response = await createCourse({
        course_code: normalizedCourseCode,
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

  async function handleCollaboratorsAdded (payload) {
    setShowAddForm(false)
    await loadMembers()
    if (showMemberHistory) await loadMemberHistory()

    const added = (payload?.results || []).filter((result) => result.status === 'added')
    const errorCount = Number(payload?.error_count || 0)
    if (added.length > 0) {
      const names = added.map((person) => (
        `${person.first_name || ''} ${person.last_name || ''}`.trim() || person.email || 'collaborator'
      ))
      const list = names.length <= 3
        ? names.join(', ')
        : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`
      const message = added.length === 1
        ? `Added collaborator: ${list}`
        : `Added collaborators: ${list}`
      if (errorCount > 0) notify.warning(`${message}. ${errorCount} could not be added.`)
      else notify.success(message)
    } else if (errorCount > 0) {
      notify.error('No collaborators were added.')
    }
  }

  const handleCollaboratorAddError = useCallback((message) => {
    setMembersError(message || '')
  }, [])

  function toggleTaPermission(taUserId, offeringId, permission) {
    setTaAssignments((current) => {
      const currentForTa = current[taUserId] || {}
      const offeringKey = String(offeringId)
      const assignment = currentForTa[offeringKey] || { offering_id: Number(offeringId) }
      const nextValue = !assignment[permission]
      const nextAssignment = { ...assignment, [permission]: nextValue }
      if (nextValue) {
        for (const implied of TA_PERMISSION_IMPLICATIONS[permission] ?? []) {
          nextAssignment[implied] = true
        }
      }
      return {
        ...current,
        [taUserId]: {
          ...currentForTa,
          [offeringKey]: nextAssignment,
        },
      }
    })
  }

  async function saveTaPermissions(taUserId) {
    setSavingTaId(taUserId)
    setMembersError('')
    try {
      const assignments = Object.values(taAssignments[taUserId] || {}).map((assignment) => ({
        offering_id: Number(assignment.offering_id),
        can_view_exams: Boolean(assignment.can_view_exams),
        can_view_roster: Boolean(assignment.can_view_roster),
        can_view_results: Boolean(assignment.can_view_results),
        can_view_analytics: Boolean(assignment.can_view_analytics),
        can_grade: Boolean(assignment.can_grade),
      }))
      await replaceTaAssignments(selectedCourseId, taUserId, assignments)
      await loadMembers()
    } catch (err) {
      setMembersError(getBackendErrorMessage(err, 'Failed to update TA access.'))
    } finally {
      setSavingTaId(null)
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
  const accessMember = members.find(
    (member) => String(member.user_id) === String(accessMemberId)
  ) || null

  function closeAccessPanel () {
    setAccessMemberId(null)
    setAccessAnchor(null)
  }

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

  function getOfferingMenuItems(offering) {
    return offering.status === 'archived'
      ? [
          {
            label: 'Unarchive Offering',
            onClick: () => handleUnarchiveOffering(offering.offering_id),
            disabled: savingOffering || isCourseArchived,
          },
        ]
      : [
          {
            label: 'Edit Offering',
            onClick: () => openEditOfferingModal(offering),
            disabled: savingOffering || isCourseArchived,
          },
          {
            label: 'Archive Offering',
            onClick: () => handleArchiveOffering(offering.offering_id),
            disabled: savingOffering || isCourseArchived,
            danger: true,
          },
        ]
  }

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
      // Unlike archive (which deselects the course), unarchive leaves the
      // same course selected -- so the course-detail and offerings state
      // fetched for it need an explicit refresh here, or the just-restored
      // offerings would keep showing as archived until the user navigates
      // away and back.
      const [courseResponse] = await Promise.all([
        fetchCourse(selectedCourseId),
        loadCourses(),
        loadOfferings(),
      ])
      setCourse(courseResponse.data)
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
    navigate('/question-banks', {
      state: {
        openCreateBank: true,
        courseId: selectedCourseId,
      },
    })
  }

  // Called by CourseExamCards the first time a ready exam's date
  // matches today, so it stays pinned to the top even after the ongoing day
  // passes or the exam later reaches analytics_available.
  function handlePinExam(examId) {
    setExamPinned((current) => {
      if (current[examId]) return current
      const next = { ...current, [examId]: true }
      saveExamPinned(next)
      return next
    })
  }

  function handleOpenExam(exam) {
    navigate(`/exams/${exam.exam_id}`)
  }

  function handleOpenExamAnalysis(exam) {
    navigate(`/exams/${exam.exam_id}/analysis`)
  }

  function handleReorderExams(nextExamIds) {
    if (!selectedCourseId) return
    setExamOrder((current) => {
      // The stored order is course-wide, but the grid only shows the selected
      // offering's exams, so nextExamIds covers just that subset. Ids the
      // stored order knows about that aren't on screen belong to the course's
      // other offerings -- keep them, or reordering here would drop the order
      // the user set in the offering they just switched away from. applyOrder
      // ignores ids with no matching exam, so carrying them is harmless.
      const reordered = new Set(nextExamIds.map(String))
      const offscreen = (current[selectedCourseId] || []).filter(
        (examId) => !reordered.has(String(examId))
      )
      const next = { ...current, [selectedCourseId]: [...nextExamIds, ...offscreen] }
      saveExamOrder(next)
      return next
    })
  }

  const analyticsExams = useMemo(
    () => courseExams.filter((exam) => exam.status === 'analytics_available'),
    [courseExams]
  )

  function openAnalyticsWorkspace() {
    setSelectedReportStudent(null)
    setActiveView('analytics')

    const next = new URLSearchParams(searchParams)
    next.set('view', 'analytics')
    setSearchParams(next, { replace: true })
  }

  // Roster/Reports/Analytics are embedded panels within this page (local
  // state, not routes), so their back-nav reuses the shared Breadcrumbs
  // component with onClick items instead of `to` links.
  function leaveReportWorkspace(nextView) {
    setSelectedReportStudent(null)
    setActiveView(nextView)
  }

  const backToCourseCrumb = {
    label: 'Back to Course Details',
    onClick: () => leaveReportWorkspace('exams'),
  }
  const backToRosterCrumb = {
    label: 'Back to Roster',
    onClick: () => leaveReportWorkspace('roster'),
  }
  const workspaceBreadcrumbItems =
    activeView === 'roster'
      ? [backToCourseCrumb, { label: 'Student Roster' }]
      : activeView === 'reports'
        ? selectedReportStudent
          ? [
              backToCourseCrumb,
              backToRosterCrumb,
              {
                label: 'Student Reports',
                onClick: () => setSelectedReportStudent(null),
              },
              { label: selectedReportStudent.name },
            ]
          : [
              backToCourseCrumb,
              backToRosterCrumb,
              { label: 'Student Reports' },
            ]
        : activeView === 'analytics'
          ? [backToCourseCrumb, { label: 'Analytics' }]
          : []

  return (
    <div className={styles.page}>
      <aside
        ref={sidebarRef}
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

        {statusFilter === 'active' && !isTa && (
          <button
            type="button"
            className={styles.createCourseCard}
            onClick={() => {
              setCreateForm(emptyForm)
              setCreateError('')
              setShowCreateModal(true)
            }}
          >
            Create Course
          </button>
        )}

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

      <ColumnResizer
        className={styles.sidebarResizer}
        active={resizingSidebar === 'sidebar'}
        resettable={sidebarWidth != null}
        onMouseDown={startSidebarResizing('sidebar', sidebarRef)}
        onDoubleClick={() => resetSidebarWidth('sidebar')}
        onReset={() => resetSidebarWidth('sidebar')}
        ariaLabel="Resize courses and workspace columns"
      />

      <section className={styles.workspace}>
        <div className={styles.detailsPanel} ref={detailsPanelRef}>
          <div className={styles.detailsHeaderRow}>
            <div className={styles.detailsTitleGroup}>
              <h2 className={styles.detailsTitle}>
                Course Details
                {course && isCourseOwner && !isTa && (
                  course.status === 'archived' ? (
                    <IconButton
                      icon="unarchive"
                      label="Unarchive Course"
                      onClick={handleUnarchiveCourse}
                      disabled={archivingCourse}
                      className={styles.courseArchiveIcon}
                    />
                  ) : (
                    <IconButton
                      icon="archive"
                      label="Archive Course"
                      onClick={handleArchiveCourse}
                      disabled={archivingCourse}
                      danger
                      className={styles.courseArchiveIcon}
                    />
                  )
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
                <p className={`${styles.collaboratorsHint} ${styles.collaboratorsError}`} role="alert">{courseActionError}</p>
              )}
            </div>

            {selectedCourseId && !isTa && (
              <div className={styles.collaboratorsInline}>
                <span className={styles.collaboratorsLabel}>Collaborators</span>

                {membersLoading ? (
                  <span className={styles.collaboratorsHint}>Loading...</span>
                ) : members.length === 0 ? (
                  <span className={styles.collaboratorsHint}>No collaborators yet.</span>
                ) : (
                  <div className={styles.chipRow}>
                    {visibleMembers.map((member) => {
                      const isAccessOpen = String(accessMemberId) === String(member.user_id)
                      return (
                      <div key={`${member.role}-${member.user_id}`} className={styles.memberAccessGroup}>
                        <span className={`${styles.chip}${isAccessOpen ? ` ${styles.chipSelected}` : ''}`}>
                          <button
                            type="button"
                            className={styles.chipSelect}
                            aria-pressed={isAccessOpen}
                            aria-expanded={isAccessOpen}
                            aria-label={`${member.first_name} ${member.last_name}`}
                            onClick={(event) => {
                              if (String(accessMemberId) === String(member.user_id)) {
                                closeAccessPanel()
                                return
                              }
                              setAccessMemberId(member.user_id)
                              setAccessAnchor(event.currentTarget)
                            }}
                          >
                            <span className={styles.chipAvatar}>{getInitials(member)}</span>
                            {member.first_name} {member.last_name}
                            {member.role === 'ta' && <span className={styles.memberRole}>TA</span>}
                            {member.role === 'co_instructor' && <span className={styles.memberRole}>Co-instructor</span>}
                          </button>
                        {isCourseOwner && member.role !== 'owner' && (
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
                      </div>
                      )
                    })}
                    {!collaboratorsExpanded && hiddenMemberCount > 0 && (
                      <button
                        type="button"
                        className={styles.expandToggle}
                        onClick={() => setCollaboratorsExpanded(true)}
                      >
                        +{hiddenMemberCount} more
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

                <button
                  type="button"
                  ref={setHistoryAnchor}
                  className={styles.addCollaboratorBtn}
                  onClick={() => setShowMemberHistory((current) => !current)}
                >
                  {showMemberHistory ? 'Hide History' : 'History'}
                </button>
                {isCourseOwner && (
                  <button
                    type="button"
                    ref={setAddCollaboratorAnchor}
                    className={styles.addCollaboratorAction}
                    onClick={() => setShowAddForm((current) => !current)}
                  >
                    Add Collaborator
                  </button>
                )}

                {membersError && (
                  <p className={`${styles.collaboratorsHint} ${styles.collaboratorsError}`} role="alert">{membersError}</p>
                )}
              </div>
            )}
          </div>

          <PopoverCard
            open={Boolean(accessMember && accessAnchor)}
            onClose={closeAccessPanel}
            anchorEl={accessAnchor}
            className={styles.taAccessPopover}
          >
            {accessMember && (
              <div
                className={styles.taAccessContent}
                aria-label={`${accessMember.first_name} ${accessMember.last_name} offering access`}
              >
                <div className={styles.taAccessHeader}>
                  <p className={styles.taAccessTitle}>
                    Resource access · {accessMember.first_name} {accessMember.last_name}
                    {accessMember.role === 'ta' ? ' (TA)' : ''}
                    {accessMember.role === 'co_instructor' ? ' (Co-instructor)' : ''}
                  </p>
                  <button
                    type="button"
                    className={styles.taAccessClose}
                    aria-label="Close resource access"
                    onClick={closeAccessPanel}
                  >
                    ×
                  </button>
                </div>
                {accessMember.role === 'co_instructor' || accessMember.role === 'owner' ? (
                  <p className={styles.collaboratorsHint}>
                    Full course access (all offerings and workflows).
                  </p>
                ) : (
                  <>
                    {offerings.length === 0 ? (
                      <p className={styles.collaboratorsHint}>No offerings yet.</p>
                    ) : offerings.map((offering) => (
                      <fieldset key={offering.offering_id} className={styles.taAccessOffering}>
                        <legend>{offering.term} {offering.year} · Section {offering.section}</legend>
                        {TA_PERMISSION_OPTIONS.map(([permission, label]) => {
                          const checked = Boolean(
                            taAssignments[accessMember.user_id]?.[String(offering.offering_id)]?.[permission]
                          )
                          return (
                            <label key={permission}>
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={!isCourseOwner}
                                onChange={() => {
                                  if (!isCourseOwner) return
                                  toggleTaPermission(
                                    accessMember.user_id,
                                    offering.offering_id,
                                    permission
                                  )
                                }}
                              />
                              {label}
                            </label>
                          )
                        })}
                        <p className={styles.taAccessHint}>
                          Turning on Grading also turns on Results and Analytics.
                        </p>
                      </fieldset>
                    ))}
                    {isCourseOwner && (
                      <button
                        type="button"
                        className={styles.addCollaboratorBtn}
                        disabled={savingTaId === accessMember.user_id}
                        onClick={() => saveTaPermissions(accessMember.user_id)}
                      >
                        {savingTaId === accessMember.user_id ? 'Saving...' : 'Save access'}
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </PopoverCard>

          <PopoverCard
            open={showAddForm}
            onClose={() => setShowAddForm(false)}
            anchorEl={addCollaboratorAnchor}
            className={styles.addCollaboratorPopover}
          >
            <AddCollaboratorForm
              courseId={selectedCourseId}
              offerings={offerings}
              onAdded={handleCollaboratorsAdded}
              onError={handleCollaboratorAddError}
            />
          </PopoverCard>

          <PopoverCard
            open={showMemberHistory}
            onClose={() => setShowMemberHistory(false)}
            anchorEl={historyAnchor}
            className={styles.historyPopoverCard}
            style={
              historyBox
                ? {
                    width: historyBox.width,
                    height: historyBox.height,
                    transform:
                      historyBox.offsetX || historyBox.offsetY
                        ? `translate(${historyBox.offsetX}px, ${historyBox.offsetY}px)`
                        : undefined,
                  }
                : undefined
            }
          >
            <div className={styles.memberHistoryPanel} aria-label="Collaborator history">
              {memberHistoryError && <p role="alert">{memberHistoryError}</p>}
              {memberHistoryLoading ? (
                <p className={styles.collaboratorsHint}>Loading history...</p>
              ) : memberHistory.length === 0 ? (
                <p className={styles.collaboratorsHint}>
                  No collaborator changes recorded yet.
                </p>
              ) : (
                <>
                  {(['course.member.add', 'course.member.remove']).map((action) => {
                    const entries = memberHistory.filter((entry) => entry.action === action)
                    if (entries.length === 0) return null
                    const title = action === 'course.member.add' ? 'Added' : 'Removed'
                    return (
                      <section key={action} className={styles.memberHistorySection} aria-label={title}>
                        <h4 className={styles.memberHistorySectionTitle}>{title}</h4>
                        <ul className={styles.memberHistoryList}>
                          {entries.map((entry) => (
                            <li key={entry.audit_id} className={styles.memberHistoryItem}>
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
                      </section>
                    )
                  })}
                </>
              )}
            </div>
            {historyBox && (
              <>
                <span
                  className={`${styles.historyResizeHandle} ${styles.historyResizeN}`}
                  onMouseDown={(event) => beginHistoryResize(event, 'n')}
                />
                <span
                  className={`${styles.historyResizeHandle} ${styles.historyResizeS}`}
                  onMouseDown={(event) => beginHistoryResize(event, 's')}
                />
                <span
                  className={`${styles.historyResizeHandle} ${styles.historyResizeE}`}
                  onMouseDown={(event) => beginHistoryResize(event, 'e')}
                />
                <span
                  className={`${styles.historyResizeHandle} ${styles.historyResizeW}`}
                  onMouseDown={(event) => beginHistoryResize(event, 'w')}
                />
                <span
                  className={`${styles.historyResizeHandle} ${styles.historyResizeNE}`}
                  onMouseDown={(event) => beginHistoryResize(event, 'ne')}
                />
                <span
                  className={`${styles.historyResizeHandle} ${styles.historyResizeNW}`}
                  onMouseDown={(event) => beginHistoryResize(event, 'nw')}
                />
                <span
                  className={`${styles.historyResizeHandle} ${styles.historyResizeSE}`}
                  onMouseDown={(event) => beginHistoryResize(event, 'se')}
                />
                <span
                  className={`${styles.historyResizeHandle} ${styles.historyResizeSW}`}
                  onMouseDown={(event) => beginHistoryResize(event, 'sw')}
                />
              </>
            )}
          </PopoverCard>

          {selectedCourseId && (
            <div className={styles.detailsBodyRow}>
              <div className={styles.offeringRow}>
                <div className={styles.offeringRowTopLine}>
                  <span className={styles.collaboratorsLabel}>Offering</span>
                </div>
                {offeringsLoading ? (
                  <span className={styles.collaboratorsHint}>Loading offerings...</span>
                ) : (
                  <div className={styles.offeringCards}>
                    <Dropdown
                      panelClassName={styles.offeringSelectPanel}
                      matchTriggerWidth
                      trigger={({ open, toggle }) => (
                        <div className={`${styles.offeringSelectTrigger}${currentOffering ? ' ' + styles.hasSelection : ''}`}>
                          <button
                            type="button"
                            className={styles.offeringSelectTriggerMain}
                            aria-haspopup="listbox"
                            aria-expanded={open}
                            aria-label="Course offering"
                            onClick={toggle}
                          >
                            <span className={styles.offeringSelectCaretBox} aria-hidden="true">
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                                <polyline points="6 9 12 15 18 9" />
                              </svg>
                            </span>
                            <span className={styles.offeringSelectMainBody}>
                              {currentOffering ? (
                                <span className={styles.offeringSelectInfo}>
                                  <span className={styles.offeringCardTerm}>
                                    {currentOffering.term} {currentOffering.year}
                                  </span>
                                  <span className={styles.offeringCardSection}>
                                    Section {currentOffering.section}
                                    {' · '}
                                    {formatOfferingYearRange(currentOffering)}
                                  </span>
                                </span>
                              ) : (
                                <span className={styles.offeringSelectPlaceholder}>
                                  {activeOfferings.length === 0 ? 'No offerings yet' : 'Select a Course Offering'}
                                </span>
                              )}
                            </span>
                          </button>
                          {!isTa && currentOffering && !open && (
                            <span className={styles.offeringSelectActions}>
                              <OverflowMenu
                                label={`${currentOffering.term} ${currentOffering.year} offering actions`}
                                items={getOfferingMenuItems(currentOffering)}
                              />
                            </span>
                          )}
                        </div>
                      )}
                    >
                      {() => (
                        <div className={styles.offeringSelectList} role="listbox">
                          {activeOfferings.length === 0 && (
                            <span className={styles.collaboratorsHint}>No offerings yet.</span>
                          )}
                          {activeOfferings.map((offering) => {
                            const isSelected = String(offering.offering_id) === String(selectedOfferingId)
                            return (
                              <div
                                key={offering.offering_id}
                                role="option"
                                aria-selected={isSelected}
                                className={`${styles.offeringSelectRow}${isSelected ? ' ' + styles.selected : ''}`}
                              >
                                <button
                                  type="button"
                                  className={styles.offeringSelectRowMain}
                                  onClick={() => {
                                    setSelectedOfferingId(isSelected ? null : offering.offering_id)
                                  }}
                                >
                                  <span className={styles.offeringCardTerm}>
                                    {offering.term} {offering.year}
                                  </span>
                                  <span className={styles.offeringCardSection}>
                                    Section {offering.section}
                                    {' · '}
                                    {formatOfferingYearRange(offering)}
                                  </span>
                                </button>
                                {!isTa && (
                                  <div className={styles.offeringSelectRowMenu}>
                                    <OverflowMenu
                                      label={`${offering.term} ${offering.year} offering actions`}
                                      items={getOfferingMenuItems(offering)}
                                    />
                                  </div>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </Dropdown>
                    {!isTa && archivedOfferings.length > 0 && (
                      <Dropdown
                        trigger={({ open, toggle }) => (
                          <button
                            type="button"
                            className={styles.archivedOfferingsTrigger}
                            aria-expanded={open}
                            onClick={toggle}
                          >
                            Archived ({archivedOfferings.length})
                          </button>
                        )}
                      >
                        {({ close }) => (
                          <div className={styles.archivedOfferingsPanel}>
                            {archivedOfferings.map((offering) => (
                              <div key={offering.offering_id} className={styles.archivedOfferingRow}>
                                <span className={styles.archivedOfferingLabel}>
                                  {offering.term} {offering.year} · Section {offering.section}
                                </span>
                                <button
                                  type="button"
                                  className={styles.archivedOfferingUnarchiveBtn}
                                  disabled={savingOffering || isCourseArchived}
                                  onClick={() => {
                                    close()
                                    handleUnarchiveOffering(offering.offering_id)
                                  }}
                                >
                                  Unarchive
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </Dropdown>
                    )}
                    {!isTa && (
                      <button
                        type="button"
                        className={styles.offeringCardNew}
                        onClick={openCreateOfferingModal}
                        disabled={isCourseArchived}
                      >
                        New Offering
                      </button>
                    )}
                  </div>
                )}
                {offeringActionError && (
                  <p className={`${styles.collaboratorsHint} ${styles.collaboratorsError}`} role="alert">{offeringActionError}</p>
                )}
              </div>

              <div className={styles.featureCards}>
                {canViewAnalytics && (
                <button
                  type="button"
                  className={`${styles.featureCard} ${styles.featureCardAnalytics}`}
                  aria-label="Analytics"
                  onClick={openAnalyticsWorkspace}
                >
                  <span className={`${styles.featureIcon} ${styles.featureIconAnalytics}`} aria-hidden="true">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" /><polyline points="17 6 23 6 23 12" />
                    </svg>
                  </span>
                  <span className={styles.featureTitle}>Analytics</span>
                </button>
                )}
                {canViewRoster && (
                <button
                  type="button"
                  className={`${styles.featureCard} ${styles.featureCardRoster}`}
                  aria-label="Student Roster"
                  onClick={() => setActiveView('roster')}
                >
                  <span className={`${styles.featureIcon} ${styles.featureIconRoster}`} aria-hidden="true">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" />
                      <path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />
                    </svg>
                  </span>
                  <span className={styles.featureTitle}>Student Roster</span>
                </button>
                )}
              </div>
            </div>
          )}
        </div>

        <div className={styles.workspaceContent} aria-label="Course workspace">
          {selectedCourseId && activeView !== 'exams' && (
            <Breadcrumbs items={workspaceBreadcrumbItems} />
          )}
          {!selectedCourseId ? (
            <div className={styles.workspaceEmptyState}>
              <div className={styles.workspaceEmptyIcon} aria-hidden="true">📁</div>
              <h3>Select a course to get started</h3>
              <p>Choose a course from the list on the left to view details, manage exams, students, and more.</p>
            </div>
          ) : activeView === 'roster' ? (
            <>
              <h2 className={styles.sectionTitle}>Student Roster</h2>
              {currentOffering ? (
                <OfferingRoster
                  embedded
                  offeringId={currentOffering.offering_id}
                  courseId={selectedCourseId}
                  onOpenReports={() => {
                    setSelectedReportStudent(null)
                    setActiveView('reports')
                  }}
                />
              ) : (
                <EmptyState
                  title={
                    offeringsLoading
                      ? 'Loading offerings…'
                      : activeOfferings.length === 0
                        ? 'No offerings yet'
                        : 'Select a course offering'
                  }
                  description={
                    offeringsLoading
                      ? undefined
                      : activeOfferings.length === 0
                        ? (isTa
                          ? 'No course offerings are available for this course yet.'
                          : 'Create a course offering to manage its student roster.')
                        : 'Choose a course offering above to manage its student roster.'
                  }
                  actionLabel={
                    offeringsLoading || isTa || activeOfferings.length > 0
                      ? undefined
                      : 'New Offering'
                  }
                  onAction={
                    offeringsLoading || isTa || activeOfferings.length > 0
                      ? undefined
                      : openCreateOfferingModal
                  }
                />
              )}
            </>
          ) : activeView === 'reports' ? (
            reportOffering ? (
              <StudentReportsPage
                embedded
                offeringId={reportOffering.offering_id}
                courseId={selectedCourseId}
                onContextChange={handleReportContextChange}
                selectedStudent={selectedReportStudent}
                onOpenStudent={setSelectedReportStudent}
                onCloseStudent={() => setSelectedReportStudent(null)}
              />
            ) : (
              <EmptyState
                title={
                  offeringsLoading
                    ? 'Loading offerings…'
                    : activeOfferings.length === 0
                      ? 'No offerings yet'
                      : 'Select a course offering'
                }
                description={
                  offeringsLoading
                    ? undefined
                    : activeOfferings.length === 0
                      ? (isTa
                        ? 'No course offerings are available for this course yet.'
                        : 'Create a course offering before viewing student reports.')
                      : 'Choose a course offering above before viewing student reports.'
                }
                actionLabel={
                  offeringsLoading || isTa || activeOfferings.length > 0
                    ? undefined
                    : 'New Offering'
                }
                onAction={
                  offeringsLoading || isTa || activeOfferings.length > 0
                    ? undefined
                    : openCreateOfferingModal
                }
              />
            )
          ) : activeView === 'analytics' ? (
            <div className={styles.analyticsView}>
              <h2 className={styles.sectionTitle}>Analytics</h2>
              <CourseExamCards
                exams={analyticsExams}
                loading={examsLoading}
                error={examsError}
                performanceMap={performanceMap}
                pinnedIds={examPinned}
                onPinExam={handlePinExam}
                onOpenExam={handleOpenExamAnalysis}
                showOverrideControls={false}
                emptyTitle="No analytics available yet"
                emptyDescription="Exams with processed results and analytics will appear here."
              />
            </div>
          ) : (
            <div className={styles.bottomSplit}>
              <div className={styles.bottomSplitPane}>
                <div className={styles.splitCardHeader}>
                  <h3 className={styles.sectionTitle}>Exams</h3>
                  {!isTa && currentOffering ? (
                    <button type="button" className={styles.createExamBtn} onClick={handleCreateExam}>
                      Create Exam
                    </button>
                  ) : !isTa ? (
                    <p className={styles.collaboratorsHint}>
                      {offeringsLoading
                        ? 'Loading offerings…'
                        : activeOfferings.length === 0
                          ? 'Create a course offering first to add exams.'
                          : 'Select a course offering above to add exams.'}
                    </p>
                  ) : null}
                </div>
                <CourseExamCards
                  exams={currentOfferingExams}
                  loading={examsLoading}
                  error={examsError}
                  performanceMap={performanceMap}
                  pinnedIds={examPinned}
                  onPinExam={isTa ? undefined : handlePinExam}
                  onOpenExam={handleOpenExam}
                  order={examOrder[selectedCourseId] || []}
                  onReorder={isTa ? undefined : handleReorderExams}
                />
                {!isTa && !examsLoading && !examsError && (
                  <OtherOfferingsSection
                    exams={otherOfferingExams}
                    currentOffering={currentOffering}
                    onOpenExam={handleOpenExam}
                  />
                )}
              </div>

              {!isTa && (
              <div className={`${styles.bottomSplitPane} ${styles.bottomSplitPaneDivider}`}>
                <div className={styles.splitCardHeader}>
                  <h3 className={styles.sectionTitle}>Question Banks</h3>
                  <button type="button" className={styles.assignBankBtn} onClick={handleAssignQuestionBank}>
                    Create Question Bank
                  </button>
                </div>
                <CourseQuestionBanksPanel courseId={selectedCourseId} />
              </div>
              )}
            </div>
          )}
        </div>
      </section>

      {showCreateModal && !isTa && (
        <div
          className={styles.overlay}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !creating) setShowCreateModal(false)
          }}
        >
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-course-title"
          >
            <div className={styles.modalHeader}>
              <div>
                <span className={styles.modalEyebrow}>New course</span>
                <h2 id="create-course-title">Create Course</h2>
              </div>
              <button
                type="button"
                className={styles.modalCloseButton}
                aria-label="Close Create Course"
                onClick={() => setShowCreateModal(false)}
                disabled={creating}
              >
                <svg aria-hidden="true" viewBox="0 0 20 20">
                  <path d="M5 5l10 10M15 5L5 15" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleCreateCourse} className={styles.modalForm}>
              <div className={styles.modalField}>
                <div className={styles.modalLabelRow}>
                  <label htmlFor="dashboard-course-code">Course code</label>
                </div>
                <div className={styles.courseCodeInputShell}>
                  <input
                    id="dashboard-course-code"
                    className={styles.courseCodeInput}
                    value={createForm.course_code}
                    placeholder="ENGL 101"
                    maxLength={8}
                    autoCapitalize="characters"
                    autoComplete="off"
                    spellCheck={false}
                    onChange={(event) => {
                      setCreateForm((current) => ({ ...current, course_code: event.target.value }))
                      if (createError) setCreateError('')
                    }}
                  />
                  <span className={styles.courseCodePattern} aria-hidden="true">AAAA 000</span>
                </div>
              </div>

              <div className={styles.modalField}>
                <label htmlFor="dashboard-course-name">Course name</label>
                <input
                  id="dashboard-course-name"
                  className={styles.modalTextInput}
                  value={createForm.course_name}
                  maxLength={MAX_NAME_LENGTH}
                  placeholder='e.g. "English I"'
                  onChange={(event) => {
                    setCreateForm((current) => ({ ...current, course_name: event.target.value }))
                    if (createError) setCreateError('')
                  }}
                  required
                />
              </div>

              {createError && <p className={styles.modalError} role="alert">{createError}</p>}

              <div className={styles.modalFooter}>
                <button
                  type="button"
                  className={styles.modalCancelButton}
                  onClick={() => setShowCreateModal(false)}
                  disabled={creating}
                >
                  Cancel
                </button>
                <button type="submit" className={styles.modalSubmitButton} disabled={creating}>
                  {creating ? 'Creating...' : 'Create Course'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showOfferingModal && !isTa && (
        <CourseOfferingModal
          courseId={selectedCourseId}
          offering={editingOffering}
          saving={savingOffering}
          error={offeringModalError}
          onClose={closeOfferingModal}
          onSubmit={handleSaveOffering}
        />
      )}
    </div>
  )
}
