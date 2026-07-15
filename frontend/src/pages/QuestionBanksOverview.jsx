import React, { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { fetchCourses } from '../api/courses'
import { fetchQuestionBanks } from '../api/question_bank'
import StatusBadge from '../components/common/StatusBadge'
import styles from './QuestionBanks.module.css'

const SCROLL_STEP = 340

export default function QuestionBanksOverview() {
  const navigate = useNavigate()
  const [courseGroups, setCourseGroups] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [indexOpen, setIndexOpen] = useState(true)
  const rowRefs = useRef({})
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

  function scrollRow(courseId, direction) {
    const row = rowRefs.current[courseId]
    row?.scrollBy({ left: direction * SCROLL_STEP, behavior: 'smooth' })
  }

  function scrollToCourse(courseId) {
    sectionRefs.current[courseId]?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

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
        <div className={styles.overviewLayout}>
          <div className={styles.overviewMain}>
            {courseGroups.map(({ course, banks }) => (
              <div
                key={course.course_id}
                ref={(el) => { sectionRefs.current[course.course_id] = el }}
                className={styles.courseSection}
              >
                <h2 className={styles.courseSectionHeader}>
                  {course.course_name} <span>({course.course_code})</span>
                </h2>

                <div className={styles.scrollRowWrap}>
                  <button
                    type="button"
                    className={styles.scrollArrow}
                    aria-label={`Scroll ${course.course_name} banks left`}
                    onClick={() => scrollRow(course.course_id, -1)}
                  >
                    ‹
                  </button>

                  <div
                    className={styles.scrollRow}
                    ref={(el) => { rowRefs.current[course.course_id] = el }}
                  >
                    {banks.map(bank => (
                      <div
                        key={bank.bank_id}
                        className={styles.bankCard}
                        onClick={() => navigate(`/banks/${bank.bank_id}`, { state: { bankName: bank.bank_name } })}
                      >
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
                    onClick={() => scrollRow(course.course_id, 1)}
                  >
                    ›
                  </button>
                </div>
              </div>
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
                {courseGroups.map(({ course, banks }) => (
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
      )}
    </div>
  )
}
