import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import client from '../api/client'
import styles from './AdminDashboard.module.css'
import React from 'react'

function StatCard({ label, value, sub, accent }) {
  return (
    <div className={styles.statCard} style={{ '--accent': accent }}>
      <div className={styles.statLabel}>{label}</div>
      <div className={styles.statValue}>{value}</div>
      <div className={styles.statSub}>{sub}</div>
    </div>
  )
}

function Accordion({ title, children }) {
  const [open, setOpen] = useState(false)
  return (
    <div className={styles.accordion}>
      <button
        className={styles.accordionHeader}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        <span>{title}</span>
        <svg
          className={`${styles.accordionChevron} ${open ? styles.open : ''}`}
          viewBox="0 0 16 16"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && <div className={styles.accordionBody}>{children}</div>}
    </div>
  )
}

function formatActivityTime(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function AdminDashboard() {
  const [stats, setStats] = useState(null)
  const [recentLogs, setRecentLogs] = useState([])
  const [error, setError] = useState(null)

  useEffect(() => {
    client
      .get('/admin/stats')
      .then((res) => setStats(res.data))
      .catch(() => setError('Failed to load stats'))

    client
      .get('/admin/audit-logs', { params: { limit: 5 } })
      .then((res) => setRecentLogs(res.data?.logs ?? []))
      .catch(() => setRecentLogs([]))
  }, [])

  const instructorCount = stats?.instructor_count ?? '—'
  const pendingCount = stats?.pending_count ?? 0
  const pendingSub = stats
    ? `${pendingCount} pending activation`
    : 'Loading...'

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>Administrator Overview</h1>
        <p className={styles.subtitle}>System health and account management</p>
      </div>

      {error && <p className={styles.error}>{error}</p>}

      <div className={styles.statGrid}>
        <StatCard
          label="INSTRUCTOR ACCOUNTS"
          value={instructorCount}
          sub={pendingSub}
          accent="var(--primary)"
        />
        <StatCard
          label="ACTIVE COURSES"
          value="—"
          sub="This term"
          accent="var(--green)"
        />
        <StatCard
          label="TOTAL EXAMS"
          value="—"
          sub="Across all instructors"
          accent="var(--amber)"
        />
        <StatCard
          label="DATA RECORDS"
          value="—"
          sub="Student result rows"
          accent="var(--primary-h)"
        />
      </div>

      <Accordion title="Recent Activity">
        {recentLogs.length === 0 ? (
          <p className={styles.placeholder}>No recent activity to display.</p>
        ) : (
          <ul className={styles.activityList}>
            {recentLogs.map((log) => (
              <li key={log.audit_id} className={styles.activityItem}>
                <span className={styles.activityAction}>{log.action}</span>
                <span className={styles.activityMeta}>
                  {log.actor_email || 'unknown'}
                  {log.created_at ? ` · ${formatActivityTime(log.created_at)}` : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
        <Link className={styles.activityLink} to="/admin/audit-logs">
          View all audit logs
        </Link>
      </Accordion>

      <Accordion title="System Permissions">
        <p className={styles.placeholder}>No permission overrides configured.</p>
      </Accordion>
    </div>
  )
}
