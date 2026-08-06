import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import client, { getBackendErrorMessage } from '../api/client'
import EmptyState from '../components/common/EmptyState'
import { useNotify } from '../context/NotificationContext'
import { formatAuditActivityTime } from '../utils/datetime'
import styles from './AdminDashboard.module.css'

function formatCount(value) {
  if (value == null) return '—'
  return Number(value).toLocaleString()
}

function StatTile({ label, value, sub, to }) {
  const body = (
    <>
      <div className={styles.statLabel}>{label}</div>
      <div className={styles.statValue}>{value}</div>
      {sub ? <div className={styles.statSub}>{sub}</div> : null}
    </>
  )
  if (to) {
    return (
      <Link to={to} className={`${styles.statTile} ${styles.statTileLink}`}>
        {body}
      </Link>
    )
  }
  return <div className={styles.statTile}>{body}</div>
}

const QUICK_LINKS = [
  {
    to: '/admin/instructors',
    title: 'Instructor Accounts',
    description: 'Invite instructors and manage account access.',
  },
  {
    to: '/admin/audit-logs',
    title: 'Audit Logs',
    description: 'Review who did what by email, action, and result.',
  },
]

export default function AdminDashboard() {
  const notify = useNotify()
  const [stats, setStats] = useState(null)
  const [recentLogs, setRecentLogs] = useState([])
  const [error, setError] = useState(null)
  const [activityError, setActivityError] = useState(null)
  const [activityLoading, setActivityLoading] = useState(true)
  const [statsLoading, setStatsLoading] = useState(true)

  const loadStats = useCallback(() => {
    setStatsLoading(true)
    setError(null)
    client
      .get('/admin/stats')
      .then((res) => setStats(res.data))
      .catch((err) => {
        const message = getBackendErrorMessage(err, 'Could not load system usage stats.')
        setError(message)
        notify.error(message)
        setStats(null)
      })
      .finally(() => setStatsLoading(false))
  }, [notify])

  const loadActivity = useCallback(() => {
    setActivityLoading(true)
    setActivityError(null)
    client
      .get('/admin/audit-logs', { params: { limit: 8 } })
      .then((res) => {
        setRecentLogs(res.data?.logs ?? [])
      })
      .catch((err) => {
        const message = getBackendErrorMessage(err, 'Could not load recent activity.')
        setRecentLogs([])
        setActivityError(message)
        notify.error(message)
      })
      .finally(() => setActivityLoading(false))
  }, [notify])

  useEffect(() => {
    loadStats()
    loadActivity()
  }, [loadStats, loadActivity])

  const pendingCount = stats?.pending_count ?? 0
  const pendingSub = statsLoading
    ? 'Loading…'
    : stats
      ? `${pendingCount} pending · ${formatCount(stats.active_count)} active`
      : 'Unavailable'

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.titleBlock}>
          <h1>Administrator Overview</h1>
          <p className={styles.description}>
            Platform usage and recent activity across instructor accounts.
          </p>
        </div>
      </header>

      {error && (
        <div className={styles.feedback} role="alert">
          <p className={styles.error}>{error}</p>
          <button type="button" className={styles.retryBtn} onClick={loadStats}>
            Retry stats
          </button>
        </div>
      )}

      <section className={styles.panel} aria-label="System usage">
        <h2 className={styles.sectionTitle}>System usage</h2>
        <div className={styles.statGrid}>
          <StatTile
            label="Instructor accounts"
            value={formatCount(stats?.instructor_count)}
            sub={pendingSub}
            to="/admin/instructors"
          />
          <StatTile
            label="Audit events"
            value={formatCount(stats?.audit_event_count)}
            sub="Logged platform actions"
            to="/admin/audit-logs"
          />
          <StatTile
            label="Active courses"
            value={formatCount(stats?.active_course_count)}
            sub="Not archived"
          />
          <StatTile
            label="Exams & results"
            value={
              stats
                ? `${formatCount(stats.exam_count)} / ${formatCount(stats.result_row_count)}`
                : '—'
            }
            sub="Exams · result rows"
          />
        </div>
      </section>

      <section className={styles.panel} aria-label="Admin shortcuts">
        <h2 className={styles.sectionTitle}>Admin tools</h2>
        <div className={styles.quickGrid}>
          {QUICK_LINKS.map((link) => (
            <Link key={link.to} to={link.to} className={styles.quickLink}>
              <span className={styles.quickTitle}>{link.title}</span>
              <span className={styles.quickDescription}>{link.description}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className={styles.panel} aria-label="Recent activity">
        <div className={styles.panelHeaderRow}>
          <h2 className={styles.sectionTitle}>Recent activity</h2>
          <div className={styles.headerActions}>
            <button
              type="button"
              className={styles.retryBtn}
              onClick={loadActivity}
              disabled={activityLoading}
            >
              Refresh
            </button>
            <Link className={styles.textLink} to="/admin/audit-logs">
              View all
            </Link>
          </div>
        </div>

        {activityError && (
          <div className={styles.feedback} role="alert">
            <p className={styles.error}>{activityError}</p>
            <button type="button" className={styles.retryBtn} onClick={loadActivity}>
              Retry activity
            </button>
          </div>
        )}
        {activityLoading ? (
          <p className={styles.placeholder}>Loading recent activity…</p>
        ) : recentLogs.length === 0 && !activityError ? (
          <EmptyState
            title="No recent activity"
            description="New actions will appear here as people use the system."
          />
        ) : (
          <ul className={styles.activityList}>
            {recentLogs.map((log) => (
              <li key={log.audit_id} className={styles.activityItem}>
                <div className={styles.activityTop}>
                  <span className={styles.activityEmail}>{log.actor_email || 'unknown actor'}</span>
                  <span className={styles.activityTime}>
                    {log.created_at ? formatAuditActivityTime(log.created_at) : ''}
                  </span>
                </div>
                <span className={styles.activityAction}>{log.action}</span>
                <span className={styles.activityMeta}>
                  {log.target_label || log.target_type || 'No target'}
                  {log.success === false ? ' · failed' : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
