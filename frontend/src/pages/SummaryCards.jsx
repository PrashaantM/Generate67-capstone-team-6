import React from 'react'
import { useNavigate } from 'react-router-dom'
import styles from './SummaryCards.module.css'

function getStatusBadgeClass(status) {
  switch (status) {
    case 'draft':     return styles.badgeDraft
    case 'finalized': return styles.badgeFinalized
    case 'archived':  return styles.badgeArchived
    case 'active':    return styles.badgeActive
    default:          return ''
  }
}


// Course Summary Card


export function CourseSummaryCard({ courses = [] }) {
  const navigate = useNavigate()

  return (
    <div className={styles.card}>
      <h3 className={styles.cardTitle}>Active Courses</h3>
      {courses.length === 0 ? (
        <div className={styles.emptyState}>No active courses available</div>
      ) : (
        <ul className={styles.list}>
          {courses.map((course) => (
            <li
              key={course.course_id}
              className={styles.listItem}
              role="button"
              tabIndex={0}
              onClick={() => navigate(`/courses/${course.course_id}`)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') navigate(`/courses/${course.course_id}`)
              }}
            >
              <div>
                <div className={styles.itemName}>{course.course_name}</div>
                <div className={styles.itemSub}>{course.course_code}</div>
              </div>
              <span className={`${styles.badge} ${getStatusBadgeClass(course.status)}`}>
                {course.status}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}




// Questionbanks Summary Card

export function QuestionBanksSummaryCard({ banks = [] }) {
  const navigate = useNavigate()

  return (
    <div className={styles.card}>
      <h3 className={styles.cardTitle}>Question Banks</h3>
      {banks.length === 0 ? (
        <div className={styles.emptyState}>No question banks available</div>
      ) : (
        <ul className={styles.list}>
          {banks.map((bank) => (
            <li
              key={bank.bank_id}
              className={styles.listItem}
              role="button"
              tabIndex={0}
              onClick={() => navigate(`/banks/${bank.bank_id}`)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') navigate(`/banks/${bank.bank_id}`)
              }}
            >
              <div className={styles.itemName}>{bank.bank_name}</div>
              <span className={styles.itemMetric}>{bank.question_count} questions</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}




// Upcoming Exams Summary Card

function formatDate(dateStr) {
  if (!dateStr) return null
  return new Date(dateStr).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

export function UpcomingExamsSummaryCard({ exams = [] }) {
  return (
    <div className={styles.card}>
      <h3 className={styles.cardTitle}>Upcoming Exams</h3>
      {exams.length === 0 ? (
        <div className={styles.emptyState}>No upcoming exams scheduled</div>
      ) : (
        <ul className={styles.list}>
          {exams.map((exam) => (
            <li key={exam.exam_id} className={styles.listItem}>
              <div>
                <div className={styles.itemName}>{exam.exam_title}</div>
                {exam.exam_date && (
                  <div className={styles.itemSub}>{formatDate(exam.exam_date)}</div>
                )}
              </div>
              <span className={`${styles.badge} ${getStatusBadgeClass(exam.status)}`}>
                {exam.status}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
