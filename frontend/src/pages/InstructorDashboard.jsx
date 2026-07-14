import React, { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import client from '../api/client'
import { decodeJwtPayload } from '../utils/jwt'
import UpcomingExams from '../components/dashboard/UpcomingExams'
import RecentExams from '../components/dashboard/RecentExams'
import styles from './InstructorDashboard.module.css'
import { CourseSummaryCard } from './SummaryCards'

function getDisplayName (token) {
  if (!token) return 'Instructor'
  let payload = {}
  try {
    payload = decodeJwtPayload(token)
  } catch {
    payload = {}
  }
  if (payload.first_name) return payload.first_name
  const emailLike = payload.email || payload.sub || ''
  if (!emailLike.includes('@')) return 'Instructor'
  const local = emailLike.split('@')[0]
  const namePart = local.split('.')[0].split('_')[0]
  return namePart
    ? namePart.charAt(0).toUpperCase() + namePart.slice(1)
    : 'Instructor'
}

function getGreeting () {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

function StatCard ({ label, value, accentColor }) {
  return (
    <div className={styles.statCard} style={{ '--accent-color': accentColor }}>
      <div className={styles.statLabel}>{label}</div>
      <div className={styles.statValue}>{value}</div>
    </div>
  )
}

export default function InstructorDashboard () {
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

  const courseCount = loading ? '—' : (stats?.course_count ?? '—')
  const questionCount = loading ? '—' : (stats?.total_question_count ?? '—')
  const examCount = loading ? '—' : (stats?.upcoming_exam_count ?? '—')
  const bankCount = loading ? '—' : (stats?.question_bank_count ?? '—')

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
          <h1 className={styles.title}>{greeting}, {displayName}</h1>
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

        {/* ── primary + secondary CTAs ── */}
        <div className={styles.ctaRow}>
          <button type="button" className={styles.primaryCta} onClick={() => navigate('/exams/new')}>
            + Create New Exam
          </button>
          <button type="button" className={styles.secondaryCta} onClick={() => navigate('/question-banks')}>
            Question Bank
          </button>
          <button type="button" className={styles.secondaryCta} onClick={() => navigate('/results/upload')}>
            Import Results
          </button>
          <button type="button" className={styles.secondaryCta} onClick={() => navigate('/exams')}>
            Analytics
          </button>
        </div>
      </div>

      {/* ── error banner ── */}
      {error && (
        <div className={styles.errorBanner}>
          <span>{error}</span>
          <button className={styles.retryBtn} onClick={load}>Retry</button>
        </div>
      )}

      {/* ── stat strip ── */}
      <div className={styles.statGrid}>
        <StatCard label="Active Courses" value={courseCount} accentColor="var(--primary)" />
        <StatCard label="Total Questions" value={questionCount} accentColor="var(--green)" />
        <StatCard label="Upcoming Exams" value={examCount} accentColor="var(--amber)" />
        <StatCard label="Question Banks" value={bankCount} accentColor="var(--primary-h)" />
      </div>

      {/* ── recent/draft exams + course overview ── */}
      {!loading && !error && (
        <div className={styles.mainGrid}>
          <RecentExams />
          <div className={styles.sidebarColumn}>
            <CourseSummaryCard courses={stats?.courses ?? []} />
            <button
              type="button"
              className={styles.analyticsTeaser}
              onClick={() => navigate('/exams')}
            >
              <span className={styles.analyticsTeaserTitle}>View Analytics →</span>
              <span className={styles.analyticsTeaserDesc}>
                See score breakdowns and question performance for any finalized exam.
              </span>
            </button>
          </div>
        </div>
      )}

      {/* ── upcoming exams detail list ── */}
      <UpcomingExams />

      {/* ── getting started (first-time instructors only) ── */}
      {isFirstTime && (
        <div className={styles.gettingStarted}>
          <h2 className={styles.gsTitle}>Getting Started</h2>
          <p className={styles.gsDesc}>
            Follow these three steps to run your first exam with Exam Forge.
          </p>
          <div className={styles.gsSteps}>
            <button type="button" className={styles.gsStep} onClick={() => navigate('/courses')}>
              <div className={styles.gsStepNum}>1</div>
              <div>
                <div className={styles.gsStepTitle}>Create a Course</div>
                <div className={styles.gsStepDesc}>
                  Set up your course with a term, section, and student roster.
                </div>
              </div>
            </button>
            <div className={styles.gsDivider} />
            <button type="button" className={styles.gsStep} onClick={() => navigate('/question-banks')}>
              <div className={styles.gsStepNum}>2</div>
              <div>
                <div className={styles.gsStepTitle}>Build a Question Bank</div>
                <div className={styles.gsStepDesc}>
                  Add MCQ questions that can be reused across multiple exams.
                </div>
              </div>
            </button>
            <div className={styles.gsDivider} />
            <button type="button" className={styles.gsStep} onClick={() => navigate('/exams/new')}>
              <div className={styles.gsStepNum}>3</div>
              <div>
                <div className={styles.gsStepTitle}>Schedule an Exam</div>
                <div className={styles.gsStepDesc}>
                  Assign a question bank to a course offering and set an exam date.
                </div>
              </div>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
