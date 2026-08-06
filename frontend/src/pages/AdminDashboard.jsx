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

function StatTile({ label, value, sub }) {
  return (
    <div className={styles.statTile}>
      <div className={styles.statLabel}>{label}</div>
      <div className={styles.statValue}>{value}</div>
      {sub ? <div className={styles.statSub}>{sub}</div> : null}
    </div>
  )
}

export default function AdminDashboard() {
  const notify = useNotify()
  const [stats, setStats] = useState(null)
  const [recentLogs, setRecentLogs] = useState([])
  const [error, setError] = useState(null)
  const [activityError, setActivityError] = useState(null)
  const [activityLoading, setActivityLoading] = useState(true)
  const [statsLoading, setStatsLoading] = useState(true)

  const loadStats = useCallback((context = 'view') => {
    setStatsLoading(true)
    setError(null)
    client
      .get('/admin/stats', { params: { context } })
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
    loadStats('view')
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
        </div>
        <nav className={styles.headerNav} aria-label="Admin shortcuts">
          <Link className={styles.headerNavLink} to="/admin/instructors">
            Instructor Accounts
          </Link>
          <Link className={styles.headerNavLink} to="/admin/audit-logs">
            Audit Logs
          </Link>
        </nav>
      </header>

      {error && (
        <div className={styles.feedback} role="alert">
          <p className={styles.error}>{error}</p>
          <button type="button" className={styles.retryBtn} onClick={() => loadStats('retry')}>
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
          />
          <StatTile
            label="Audit events"
            value={formatCount(stats?.audit_event_count)}
            sub="Logged platform actions"
          />
          <StatTile
            label="Active courses"
            value={formatCount(stats?.active_course_count)}
            sub="Not archived"
          />
          <StatTile
            label="Exams"
            value={formatCount(stats?.exam_count)}
            sub="Not archived"
          />
          <StatTile
            label="Result rows"
            value={formatCount(stats?.result_row_count)}
            sub="Imported student results"
          />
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
