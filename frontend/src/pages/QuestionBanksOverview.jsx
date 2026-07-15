import React, { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { fetchCourses } from '../api/courses'
import { fetchQuestionBanks } from '../api/question_bank'
import StatusBadge from '../components/common/StatusBadge'
import useDragReorder from '../hooks/useDragReorder'
import { loadOrder, saveOrder, applyOrder } from '../utils/dragOrder'
import styles from './QuestionBanks.module.css'

const SCROLL_STEP = 340

function CourseBankRow({ course, banks, sectionRef, navigate }) {
  const rowRef = useRef(null)
  const orderKey = `course-${course.course_id}`
  const [order, setOrder] = useState(() => loadOrder(orderKey))
  const orderedBanks = applyOrder(banks, order)

  const { handleProps, dropProps, draggedId } = useDragReorder(orderedBanks, 'bank_id', (nextIds) => {
    setOrder(nextIds)
    saveOrder(orderKey, nextIds)
  })

  function scrollRow(direction) {
    rowRef.current?.scrollBy({ left: direction * SCROLL_STEP, behavior: 'smooth' })
  }

  return (
    <div ref={sectionRef} className={styles.courseSection}>
      <h2 className={styles.courseSectionHeader}>
        {course.course_name} <span>({course.course_code})</span>
      </h2>

      <div className={styles.scrollRowWrap}>
        <button
          type="button"
          className={styles.scrollArrow}
          aria-label={`Scroll ${course.course_name} banks left`}
          onClick={() => scrollRow(-1)}
        >
          ‹
        </button>

        <div className={styles.scrollRow} ref={rowRef}>
          {orderedBanks.map(bank => (
            <div
              key={bank.bank_id}
              className={`${styles.bankCard} ${draggedId === bank.bank_id ? styles.dragging : ''}`}
              onClick={() => navigate(`/banks/${bank.bank_id}`, { state: { bankName: bank.bank_name } })}
              {...dropProps(bank)}
            >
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
              <div className={styles.cardTitle}>{bank.bank_name}</div>
              {bank.description && <div className={styles.cardDesc}>{bank.description}</div>}
              {bank.difficulty && <div className={styles.cardMeta}>Difficulty: {bank.difficulty}</div>}
              <div className={styles.cardMeta}>
                {bank.question_count ?? 0} question{bank.question_count === 1 ? '' : 's'}
              </div>
              <div className={styles.cardFooter}>
                <StatusBadge status={bank.status} />
              </div>
            </div>
          ))}
        </div>

        <button
          type="button"
          className={styles.scrollArrow}
          aria-label={`Scroll ${course.course_name} banks right`}
          onClick={() => scrollRow(1)}
        >
          ›
        </button>
      </div>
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
  const sectionRefs = useRef({})

  useEffect(() => {
    async function load() {
      try {
        const coursesRes = await fetchCourses()
        const activeCourses = coursesRes.data.filter(c => c.status === 'active')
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
    }
    load()
  }, [])

  function scrollToCourse(courseId) {
    sectionRefs.current[courseId]?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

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

  if (loading) return <p style={{ padding: '2rem' }}>Loading question banks...</p>
  if (error) return <p style={{ padding: '2rem', color: 'var(--red)' }}>{error}</p>

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div className={styles.titleBlock}>
          <h1>Question Banks</h1>
          <p>All question banks across your courses</p>
        </div>
      </div>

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
                              onClick={() => navigate(`/banks/${bank.bank_id}`, { state: { bankName: bank.bank_name } })}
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
