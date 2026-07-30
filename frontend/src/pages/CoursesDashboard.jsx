import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  addCourseMember,
  createCourse,
  fetchCourse,
  fetchCourseMembers,
  fetchCourseOfferings,
  fetchCourses,
  removeCourseMember,
} from '../api/courses'
import { fetchExams, getBackendErrorMessage } from '../api/client'
import { getCoursePerformance } from '../api/analysis'
import { useAuth } from '../context/AuthContext'
import InfoTooltip from '../components/common/InfoTooltip'
import EmptyState from '../components/common/EmptyState'
import CourseExamCards from '../components/dashboard/CourseExamCards'
import OfferingRoster from './OfferingRoster'
import StudentReportsPage from './StudentReportsPage'
import { MAX_NAME_LENGTH, validateDisplayName } from '../utils/nameValidation'
import styles from './CoursesDashboard.module.css'

const VISIBLE_COLLABORATOR_COUNT = 5
const EXAM_OVERRIDES_STORAGE_KEY = 'courseDashboard.examStatusOverrides'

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
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  const [courses, setCourses] = useState([])
  const [coursesLoading, setCoursesLoading] = useState(true)
  const [coursesError, setCoursesError] = useState('')
  const [offeringLabels, setOfferingLabels] = useState({})

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('active')

  const selectedCourseId = searchParams.get('course')

  const [course, setCourse] = useState(null)
  const [courseLoading, setCourseLoading] = useState(false)

  const [activeView, setActiveView] = useState('exams')

  const [members, setMembers] = useState([])
  const [membersLoading, setMembersLoading] = useState(false)
  const [membersError, setMembersError] = useState('')
  const [collaboratorsExpanded, setCollaboratorsExpanded] = useState(false)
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

  const [currentOffering, setCurrentOffering] = useState(null)
  const [offeringsLoading, setOfferingsLoading] = useState(false)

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
  // same "current" offering already used for the sidebar's offering label.
  useEffect(() => {
    if (!selectedCourseId) {
      setCurrentOffering(null)
      return
    }
    let active = true
    setOfferingsLoading(true)
    fetchCourseOfferings(selectedCourseId)
      .then((response) => {
        if (active) setCurrentOffering(pickCurrentOffering(response.data))
      })
      .catch(() => {
        if (active) setCurrentOffering(null)
      })
      .finally(() => {
        if (active) setOfferingsLoading(false)
      })
    return () => {
      active = false
    }
  }, [selectedCourseId])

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

  useEffect(() => {
    loadMembers()
    setCollaboratorsExpanded(false)
    setShowAddForm(false)
    setActiveView('exams')
  }, [loadMembers])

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

  function handleToggleExamOverride(examId, key) {
    setExamOverrides((current) => {
      const existing = current[examId] || {}
      const next = { ...current, [examId]: { ...existing, [key]: !existing[key] } }
      saveExamOverrides(next)
      return next
    })
  }

  function handleOpenExam(exam) {
    navigate(`/exams/${exam.exam_id}`)
  }

  const analyticsExams = useMemo(
    () => courseExams.filter((exam) => exam.status === 'analytics_available'),
    [courseExams]
  )

  return (
    <div className={styles.page}>
      <aside className={styles.sidebar} aria-label="Courses">
        <div className={styles.sidebarHeader}>
          <h1>Courses</h1>
          <button
            type="button"
            className={styles.createLink}
            onClick={() => {
              setCreateForm(emptyForm)
              setCreateError('')
              setShowCreateModal(true)
            }}
          >
            + Create Course
          </button>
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

      <section className={styles.workspace}>
        <div className={styles.detailsPanel}>
          <div className={styles.detailsHeaderRow}>
            <div className={styles.detailsTitleGroup}>
              <h2 className={styles.detailsTitle}>
                Course Details
                <InfoTooltip text="Select a course to view details" />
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
            </div>

            <div className={styles.viewTabs}>
              <button
                type="button"
                className={`${styles.viewTabBtn}${activeView === 'roster' ? ' ' + styles.active : ''}`}
                disabled={!selectedCourseId}
                aria-pressed={activeView === 'roster'}
                onClick={() => setActiveView('roster')}
              >
                Student Roster
              </button>
              <button
                type="button"
                className={`${styles.viewTabBtn}${activeView === 'reports' ? ' ' + styles.active : ''}`}
                disabled={!selectedCourseId}
                aria-pressed={activeView === 'reports'}
                onClick={() => setActiveView('reports')}
              >
                Student Reports
              </button>
              <button
                type="button"
                className={`${styles.viewTabBtn}${activeView === 'analytics' ? ' ' + styles.active : ''}`}
                disabled={!selectedCourseId}
                aria-pressed={activeView === 'analytics'}
                onClick={() => setActiveView('analytics')}
              >
                Analytics
              </button>
            </div>
          </div>

          <div className={styles.collaboratorsRow}>
            <div className={styles.collaboratorsTopLine}>
              <span className={styles.collaboratorsLabel}>Collaborators</span>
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
              </>
            )}
          </div>
        </div>

        <div className={styles.workspaceContent} aria-label="Course workspace">
          {!selectedCourseId ? (
            <div className={styles.workspaceEmptyState}>
              <div className={styles.workspaceEmptyIcon} aria-hidden="true">📁</div>
              <h3>Select a course to get started</h3>
              <p>Choose a course from the list on the left to view details, manage exams, students, and more.</p>
            </div>
          ) : activeView === 'roster' ? (
            currentOffering ? (
              <OfferingRoster
                embedded
                offeringId={currentOffering.offering_id}
                courseId={selectedCourseId}
              />
            ) : (
              <EmptyState
                title={offeringsLoading ? 'Loading offerings…' : 'No offerings yet'}
                description={offeringsLoading ? undefined : 'Create a course offering to manage its student roster.'}
              />
            )
          ) : activeView === 'reports' ? (
            currentOffering ? (
              <StudentReportsPage
                embedded
                offeringId={currentOffering.offering_id}
                courseId={selectedCourseId}
              />
            ) : (
              <EmptyState
                title={offeringsLoading ? 'Loading offerings…' : 'No offerings yet'}
                description={offeringsLoading ? undefined : 'Create a course offering before viewing student reports.'}
              />
            )
          ) : activeView === 'analytics' ? (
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
          ) : (
            <div className={styles.examsView}>
              <CourseExamCards
                exams={courseExams}
                loading={examsLoading}
                error={examsError}
                performanceMap={performanceMap}
                overrides={examOverrides}
                onToggleOverride={handleToggleExamOverride}
                onOpenExam={handleOpenExam}
              />
              {!examsLoading && !examsError && courseExams.length > 0 && (
                <button type="button" className={styles.viewAllExamsLink} onClick={() => navigate('/exams')}>
                  View all exams →
                </button>
              )}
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
    </div>
  )
}
