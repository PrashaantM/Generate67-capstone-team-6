import React, { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import client from '../api/client'
import UpcomingExams from '../components/dashboard/UpcomingExams'
import styles from './InstructorDashboard.module.css'
import {
  CourseSummaryCard,
  QuestionBanksSummaryCard,
  UpcomingExamsSummaryCard,
} from './SummaryCards'


// token helpers


function decodePayload(token) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(atob(part))
  } catch {
    return {}
  }
}

function getDisplayName(token) {
  if (!token) return 'Instructor'
  const payload = decodePayload(token)
  if (payload.first_name) return payload.first_name
  const emailLike = payload.email || payload.sub || ''
  if (!emailLike.includes('@')) return 'Instructor'
  const local = emailLike.split('@')[0]
  const namePart = local.split('.')[0].split('_')[0]
  return namePart
    ? namePart.charAt(0).toUpperCase() + namePart.slice(1)
    : 'Instructor'
}

function getGreeting() {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}






// StatCard


function StatCard({ label, value, sub, accentColor, iconBg, icon, subGreen }) {
  return (
    <div className={styles.statCard} style={{ '--accent-color': accentColor }}>
      <div className={styles.statHeader}>
        <div className={styles.statLabel}>{label}</div>
        <div className={styles.statIcon} style={{ background: iconBg }}>
          {icon}
        </div>
      </div>
      <div className={styles.statValue}>{value}</div>
      <div
        className={styles.statSub}
        style={{ color: subGreen ? 'var(--green)' : 'var(--text-3)' }}
      >
        {sub}
      </div>
    </div>
  )
}





// InstructorDashboard 


export default function InstructorDashboard() {
  const { token } = useAuth()
  const navigate = useNavigate()
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [fetchedAt, setFetchedAt] = useState(null)

  const displayName = getDisplayName(token)
  const greeting = getGreeting()

  const load = useCallback(() => {
    setLoading(true)
    setError(null)
    client
      .get('/instructor/dashboard')
      .then((res) => {
        setStats(res.data)
        setFetchedAt(res.data.timestamp ? new Date(res.data.timestamp) : new Date())
        setLoading(false)
      })
      .catch(() => {
        setError('Failed to load dashboard data. Please try again.')
        setLoading(false)
      })
  }, [])

  useEffect(() => {
    load()
  }, [load])


  
  const courseCount    = loading ? '—' : (stats?.course_count         ?? '—')
  const questionCount  = loading ? '—' : (stats?.total_question_count ?? '—')
  const examCount      = loading ? '—' : (stats?.upcoming_exam_count  ?? '—')
  const bankCount      = loading ? '—' : (stats?.question_bank_count  ?? '—')

  const courseSub   = loading ? '...' : (stats?.course_count         > 0 ? '↑ Active this term'     : 'No courses created yet')
  const questionSub = loading ? '...' : (stats?.total_question_count > 0 ? '↑ Across all banks'     : 'No questions added yet')
  const examSub     = loading ? '...' : (stats?.upcoming_exam_count  > 0 ? '↑ Scheduled ahead'      : 'Nothing scheduled')
  const bankSub     = loading ? '...' : (stats?.question_bank_count  > 0 ? '↑ Banks available'      : 'No question banks yet')

  const isFirstTime =
    !loading && !error && stats !== null &&
    stats.course_count === 0 &&
    stats.question_bank_count === 0 &&
    stats.upcoming_exam_count === 0

  return (
    <div className={styles.page}>

      {/* ── header row ── */}
      <div className={styles.headerRow}>
        <div className={styles.header}>
          <h1 className={styles.title}>{greeting}, {displayName} 👋</h1>
          <p className={styles.subtitle}>Here's what's happening across your courses</p>
          {loading && (
            <div className={styles.loadingRow}>
              <span
                className={styles.spinner}
                role="status"
                aria-label="Loading dashboard"
              />
              <span className={styles.loadingText}>Updating…</span>
            </div>
          )}
          {!loading && fetchedAt && (
            <p className={styles.freshness} aria-label="Data freshness">
              Last updated{' '}
              {fetchedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </p>
          )}
        </div>
        <button
          className={styles.actionButton}
          onClick={() => navigate('/exams/new')}
        >
          + New Exam
        </button>
      </div>

      {/* ── error banner ── */}
      {error && (
        <div className={styles.errorBanner}>
          <span>{error}</span>
          <button className={styles.retryBtn} onClick={load}>Retry</button>
        </div>
      )}

      {/* ── stat cards ── */}
      <div className={styles.statGrid}>
        <StatCard
          label="ACTIVE COURSES"
          value={courseCount}
          sub={courseSub}
          accentColor="var(--primary)"
          iconBg="var(--primary-light)"
          icon="📚"
          subGreen={stats?.course_count > 0}
        />
        <StatCard
          label="TOTAL QUESTIONS"
          value={questionCount}
          sub={questionSub}
          accentColor="var(--green)"
          iconBg="var(--green-light)"
          icon="✏️"
          subGreen={stats?.total_question_count > 0}
        />
        <StatCard
          label="UPCOMING EXAMS"
          value={examCount}
          sub={examSub}
          accentColor="var(--amber)"
          iconBg="var(--amber-light)"
          icon="📋"
          subGreen={stats?.upcoming_exam_count > 0}
        />
        <StatCard
          label="QUESTION BANKS"
          value={bankCount}
          sub={bankSub}
          accentColor="#6366f1"
          iconBg="#ede9fe"
          icon="🗂️"
          subGreen={stats?.question_bank_count > 0}
        />
      </div>

<<<<<<< HEAD
      {/* ── upcoming exams detail list ── */}
      <UpcomingExams />
=======
      {/* ── summary cards ── */}
      {!loading && !error && (
        <div className={styles.detailsGrid}>
          <CourseSummaryCard courses={stats?.courses ?? []} />
          <QuestionBanksSummaryCard banks={stats?.question_banks ?? []} />
          <UpcomingExamsSummaryCard exams={stats?.upcoming_exams ?? []} />
        </div>
      )}
>>>>>>> origin/sidebar-nav

      {/* ── getting started (first-time instructors only) ── */}
      {isFirstTime && (
        <div className={styles.gettingStarted}>
          <h2 className={styles.gsTitle}>Getting Started</h2>
          <p className={styles.gsDesc}>
            Follow these three steps to run your first exam with ExamForge.
          </p>
          <div className={styles.gsSteps}>
            <div className={styles.gsStep}>
              <div className={styles.gsStepNum}>1</div>
              <div>
                <div className={styles.gsStepTitle}>Create a Course</div>
                <div className={styles.gsStepDesc}>
                  Set up your course with a term, section, and student roster.
                </div>
              </div>
            </div>
            <div className={styles.gsDivider} />
            <div className={styles.gsStep}>
              <div className={styles.gsStepNum}>2</div>
              <div>
                <div className={styles.gsStepTitle}>Build a Question Bank</div>
                <div className={styles.gsStepDesc}>
                  Add MCQ questions that can be reused across multiple exams.
                </div>
              </div>
            </div>
            <div className={styles.gsDivider} />
            <div className={styles.gsStep}>
              <div className={styles.gsStepNum}>3</div>
              <div>
                <div className={styles.gsStepTitle}>Schedule an Exam</div>
                <div className={styles.gsStepDesc}>
                  Assign a question bank to a course offering and set an exam date.
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
