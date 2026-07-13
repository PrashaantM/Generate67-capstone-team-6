import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { fetchCourses } from '../api/courses'
import { fetchQuestionBanks } from '../api/question_bank'
import StatusBadge from '../components/common/StatusBadge'
import styles from './QuestionBanks.module.css'

export default function QuestionBanksOverview() {
  const navigate = useNavigate()
  const [courseGroups, setCourseGroups] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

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

      {courseGroups.map(({ course, banks }) => (
        <div key={course.course_id} style={{ marginBottom: '2rem' }}>
          <h2 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '0.75rem', color: 'var(--text)' }}>
            {course.course_name} <span style={{ color: 'var(--text-3)', fontWeight: 400 }}>({course.course_code})</span>
          </h2>
          <div className={styles.grid}>
            {banks.map(bank => (
              <div
                key={bank.bank_id}
                className={styles.card}
                onClick={() => navigate(`/banks/${bank.bank_id}`, { state: { bankName: bank.bank_name } })}
                style={{ cursor: 'pointer' }}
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
        </div>
      ))}
    </div>
  )
}
