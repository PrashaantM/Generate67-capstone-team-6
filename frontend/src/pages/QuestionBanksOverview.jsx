import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { fetchCourses, fetchCourseOfferings } from '../api/courses'
import { fetchQuestionBanks, updateBankStatus } from '../api/question_bank'
import { getBackendErrorMessage } from '../api/client'
import StatusBadge from '../components/common/StatusBadge'
import QuestionBankImportPanel from '../components/questions/QuestionBankImportPanel'
import useDragReorder from '../hooks/useDragReorder'
import { loadOrder, saveOrder, applyOrder } from '../utils/dragOrder'
import styles from './QuestionBanks.module.css'

const COLLAPSED_VISIBLE_COUNT = 4

function CourseBankRow({
  course,
  banks,
  sectionRef,
  navigate,
  expanded,
  onToggleExpand,
  dragEnabled,
  busyBankId,
  onToggleStatus,
}) {
  const orderKey = `course-${course.course_id}`
  const [order, setOrder] = useState(() => loadOrder(orderKey))
  const orderedBanks = applyOrder(banks, order)
  const visibleBanks = expanded ? orderedBanks : orderedBanks.slice(0, COLLAPSED_VISIBLE_COUNT)
  const hiddenCount = orderedBanks.length - visibleBanks.length

  const { handleProps, dropProps, draggedId } = useDragReorder(orderedBanks, 'bank_id', (nextIds) => {
    setOrder(nextIds)
    saveOrder(orderKey, nextIds)
  })

  return (
    <div ref={sectionRef} className={styles.courseSection}>
      <h2 className={styles.courseSectionHeader}>
        {course.course_name} <span>({course.course_code})</span>
      </h2>

      <div className={styles.bankGrid}>
        {visibleBanks.map(bank => (
          <div
            key={bank.bank_id}
            id={`bank-card-${bank.bank_id}`}
            className={`${styles.bankCard} ${draggedId === bank.bank_id ? styles.dragging : ''}`}
            onClick={() =>
              navigate(`/banks/${bank.bank_id}?courseId=${course.course_id}`, {
                state: { bankName: bank.bank_name },
              })
            }
            {...(dragEnabled ? dropProps(bank) : {})}
          >
            {dragEnabled && (
              <span
                className={styles.dragHandle}
                title="Drag to reorder"
                aria-label="Drag to reorder"
                onClick={e => e.stopPropagation()}
                {...handleProps(bank)}
              >
                <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                  <circle cx="7" cy="5" r="1.4" /><circle cx="13" cy="5" r="1.4" />
                  <circle cx="7" cy="10" r="1.4" /><circle cx="13" cy="10" r="1.4" />
                  <circle cx="7" cy="15" r="1.4" /><circle cx="13" cy="15" r="1.4" />
                </svg>
              </span>
            )}
            <div className={styles.cardTitle}>{bank.bank_name}</div>
            {bank.description && <div className={styles.cardDesc}>{bank.description}</div>}
            {bank.difficulty && <div className={styles.cardMeta}>Difficulty: {bank.difficulty}</div>}
            <div className={styles.cardMeta}>
              {bank.question_count ?? 0} question{bank.question_count === 1 ? '' : 's'}
            </div>
            <div className={styles.cardFooter}>
              <StatusBadge status={bank.status} />
              <button
                type="button"
                className={styles.secondary}
                disabled={busyBankId === bank.bank_id}
                onClick={e => {
                  e.stopPropagation()
                  onToggleStatus(course.course_id, bank)
                }}
              >
                {busyBankId === bank.bank_id
                  ? 'Updating...'
                  : bank.status === 'active' ? 'Archive' : 'Activate'}
              </button>
            </div>
          </div>
        ))}
      </div>

      {orderedBanks.length > COLLAPSED_VISIBLE_COUNT && (
        <button type="button" className={styles.showMoreBtn} onClick={onToggleExpand}>
          {expanded ? 'Show fewer banks ^' : `Show ${hiddenCount} more bank${hiddenCount === 1 ? '' : 's'} v`}
        </button>
      )}
    </div>
  )
}

export default function QuestionBanksOverview() {
  const navigate = useNavigate()
  const [courseGroups, setCourseGroups] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [indexOpen, setIndexOpen] = useState(true)
  const [filter, setFilter] = useState('all')
  const [difficultyFilter, setDifficultyFilter] = useState('all')
  const [topicFilter, setTopicFilter] = useState('all')
  const [outcomeFilter, setOutcomeFilter] = useState('all')
  const [expandedCourses, setExpandedCourses] = useState({})
  const [pendingScrollBankId, setPendingScrollBankId] = useState(null)
  const [busyBankId, setBusyBankId] = useState(null)
  const [statusError, setStatusError] = useState('')
  const sectionRefs = useRef({})

  const [importCourseOptions, setImportCourseOptions] = useState([])
  const [importCourseId, setImportCourseId] = useState('')
  const [importOfferingOptions, setImportOfferingOptions] = useState([])
  const [importOfferingId, setImportOfferingId] = useState('')
  const [importOfferingsError, setImportOfferingsError] = useState('')

  const loadBankGroups = useCallback(async () => {
    try {
      const coursesRes = await fetchCourses()
      const activeCourses = coursesRes.data.filter(c => c.status === 'active')
      setImportCourseOptions(activeCourses)
      const groups = await Promise.all(
        activeCourses.map(async course => {
          try {
            const banksRes = await fetchQuestionBanks(course.course_id)
            return { course, banks: banksRes.data }
          } catch {
            return { course, banks: [] }
          }
        })
      )
      setCourseGroups(groups.filter(g => g.banks.length > 0))
    } catch {
      setError('Failed to load question banks.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadBankGroups()
  }, [loadBankGroups])

  useEffect(() => {
    if (!importCourseId) {
      setImportOfferingOptions([])
      setImportOfferingId('')
      return
    }
    setImportOfferingId('')
    setImportOfferingsError('')
    fetchCourseOfferings(importCourseId)
      .then((res) => setImportOfferingOptions(res.data.filter(o => o.status === 'active')))
      .catch((err) => setImportOfferingsError(getBackendErrorMessage(err, 'Failed to load course offerings.')))
  }, [importCourseId])

  function handleBankImported () {
    setImportCourseId('')
    setImportOfferingId('')
    loadBankGroups()
  }

  function handleToggleStatus(courseId, bank) {
    const newStatus = bank.status === 'active' ? 'archived' : 'active'
    setBusyBankId(bank.bank_id)
    setStatusError('')
    updateBankStatus(bank.bank_id, courseId, newStatus)
      .then(() => {
        setCourseGroups(prev =>
          prev.map(group =>
            group.course.course_id === courseId
              ? {
                  ...group,
                  banks: group.banks.map(b =>
                    b.bank_id === bank.bank_id ? { ...b, status: newStatus } : b
                  ),
                }
              : group
          )
        )
      })
      .catch(err => setStatusError(getBackendErrorMessage(err, 'Failed to update status.')))
      .finally(() => setBusyBankId(null))
  }

  function scrollToCourse(courseId) {
    sectionRefs.current[courseId]?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function scrollToBank(courseId, bankId) {
    setExpandedCourses(prev => ({ ...prev, [courseId]: true }))
    setPendingScrollBankId(bankId)
  }

  useEffect(() => {
    if (pendingScrollBankId == null) return
    const el = document.getElementById(`bank-card-${pendingScrollBankId}`)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      setPendingScrollBankId(null)
    }
  }, [pendingScrollBankId, expandedCourses])

  const allBanks = courseGroups.flatMap(g => g.banks)
  const topicOptions = Array.from(new Set(allBanks.flatMap(b => b.topics || []))).sort()
  const outcomeOptions = Array.from(new Set(allBanks.flatMap(b => b.learning_outcomes || []))).sort()

  function matchesFilters(bank) {
    if (filter !== 'all' && bank.status !== filter) return false
    if (difficultyFilter !== 'all' && bank.difficulty !== difficultyFilter) return false
    if (topicFilter !== 'all' && !(bank.topics || []).includes(topicFilter)) return false
    if (outcomeFilter !== 'all' && !(bank.learning_outcomes || []).includes(outcomeFilter)) return false
    return true
  }

  const filteredGroups = courseGroups
    .map(({ course, banks }) => ({ course, banks: banks.filter(matchesFilters) }))
    .filter(g => g.banks.length > 0)

  const dragEnabled = filter === 'all' && difficultyFilter === 'all' && topicFilter === 'all' && outcomeFilter === 'all'

  if (loading) return <p style={{ padding: '2rem' }}>Loading question banks...</p>
  if (error) return <p style={{ padding: '2rem', color: 'var(--red)' }}>{error}</p>

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div className={styles.titleBlock}>
          <h1>Question Banks</h1>
          <p>
            Browse every question bank across your active courses. Filter to find what you
            need, drag a card's handle to reorder it, and click a bank to manage its questions.
          </p>
        </div>
      </div>

      {statusError && (
        <p className={styles.error} role="alert">
          {statusError}
        </p>
      )}

      <QuestionBankImportPanel
        courseId={importCourseId ? Number(importCourseId) : null}
        offeringId={importOfferingId ? Number(importOfferingId) : null}
        defaultCollapsed
        onImported={handleBankImported}
        selectorsSlot={
          <div className={styles.filters}>
            <select
              aria-label="Course"
              className={styles.filterBtn}
              value={importCourseId}
              onChange={e => setImportCourseId(e.target.value)}
              required
            >
              <option value="">Choose a course…</option>
              {importCourseOptions.map(course => (
                <option key={course.course_id} value={course.course_id}>
                  {course.course_name} ({course.course_code})
                </option>
              ))}
            </select>

            <select
              aria-label="Course offering (optional)"
              className={styles.filterBtn}
              value={importOfferingId}
              onChange={e => setImportOfferingId(e.target.value)}
              disabled={!importCourseId || importOfferingOptions.length === 0}
            >
              <option value="">No offering (course only)</option>
              {importOfferingOptions.map(offering => (
                <option key={offering.offering_id} value={offering.offering_id}>
                  {offering.term} {offering.year} · Section {offering.section}
                </option>
              ))}
            </select>

            {importOfferingsError && (
              <p className={styles.error} role="alert">{importOfferingsError}</p>
            )}
          </div>
        }
      />

      {courseGroups.length === 0 && (
        <p className={styles.empty}>No question banks found. Create one from the Courses page.</p>
      )}

      {courseGroups.length > 0 && (
        <>
          <div className={styles.filters}>
            {['all', 'active', 'archived'].map(f => (
              <button
                key={f}
                className={`${styles.filterBtn} ${filter === f ? styles.active : ''}`}
                onClick={() => setFilter(f)}
              >
                {f.charAt(0).toUpperCase() + f.slice(1)}
              </button>
            ))}
          </div>

          <div className={styles.filters}>
            <select
              aria-label="Difficulty"
              className={styles.filterBtn}
              value={difficultyFilter}
              onChange={e => setDifficultyFilter(e.target.value)}
            >
              <option value="all">All difficulties</option>
              {['easy', 'medium', 'hard'].map(d => (
                <option key={d} value={d}>{d.charAt(0).toUpperCase() + d.slice(1)}</option>
              ))}
            </select>

            {topicOptions.length > 0 && (
              <select
                aria-label="Topic"
                className={styles.filterBtn}
                value={topicFilter}
                onChange={e => setTopicFilter(e.target.value)}
              >
                <option value="all">All topics</option>
                {topicOptions.map(topic => (
                  <option key={topic} value={topic}>{topic}</option>
                ))}
              </select>
            )}

            {outcomeOptions.length > 0 && (
              <select
                aria-label="Learning outcome"
                className={styles.filterBtn}
                value={outcomeFilter}
                onChange={e => setOutcomeFilter(e.target.value)}
              >
                <option value="all">All learning outcomes</option>
                {outcomeOptions.map(outcome => (
                  <option key={outcome} value={outcome}>{outcome}</option>
                ))}
              </select>
            )}
          </div>

          {filteredGroups.length === 0 && (
            <div className={styles.empty}>
              <p>No question banks match these filters.</p>
            </div>
          )}

          <div className={styles.overviewLayout}>
            <div className={styles.overviewMain}>
              {filteredGroups.map(({ course, banks }) => (
                <CourseBankRow
                  key={course.course_id}
                  course={course}
                  banks={banks}
                  navigate={navigate}
                  sectionRef={(el) => { sectionRefs.current[course.course_id] = el }}
                  expanded={Boolean(expandedCourses[course.course_id])}
                  onToggleExpand={() =>
                    setExpandedCourses(prev => ({ ...prev, [course.course_id]: !prev[course.course_id] }))
                  }
                  dragEnabled={dragEnabled}
                  busyBankId={busyBankId}
                  onToggleStatus={handleToggleStatus}
                />
              ))}
            </div>

            <aside className={`${styles.indexPanel} ${indexOpen ? '' : styles.indexPanelCollapsed}`}>
              <button
                type="button"
                className={styles.indexToggle}
                onClick={() => setIndexOpen((open) => !open)}
                aria-expanded={indexOpen}
              >
                {indexOpen ? 'Hide index ›' : '‹ Courses'}
              </button>

              {indexOpen && (
                <nav className={styles.indexBody} aria-label="Courses and question banks index">
                  {filteredGroups.map(({ course, banks }) => (
                    <div key={course.course_id} className={styles.indexCourse}>
                      <button
                        type="button"
                        className={styles.indexCourseName}
                        onClick={() => scrollToCourse(course.course_id)}
                      >
                        {course.course_name}
                      </button>
                      <ul className={styles.indexBankList}>
                        {banks.map((bank) => (
                          <li key={bank.bank_id}>
                            <button
                              type="button"
                              className={styles.indexBankLink}
                              onClick={() => scrollToBank(course.course_id, bank.bank_id)}
                            >
                              {bank.bank_name}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </nav>
              )}
            </aside>
          </div>
        </>
      )}
    </div>
  )
}
