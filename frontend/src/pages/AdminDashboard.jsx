import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import client, { getBackendErrorMessage } from '../api/client'
import EmptyState from '../components/common/EmptyState'
import { useNotify } from '../context/NotificationContext'
import { formatAuditActivityTime, hoursAgoIso } from '../utils/datetime'
import styles from './AdminDashboard.module.css'

const RECENT_LOGINS_AUDIT_URL = '/admin/audit-logs?action=auth.login.success&success=true&time=7d'

function formatCount(value) {
  if (value == null) return '—'
  const num = Number(value)
  return Number.isFinite(num) ? num.toLocaleString() : '—'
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
  const navigate = useNavigate()
  const [stats, setStats] = useState(null)
  const [recentLogs, setRecentLogs] = useState([])
  const [recentLogins, setRecentLogins] = useState([])
  const [error, setError] = useState(null)
  const [activityError, setActivityError] = useState(null)
  const [loginsError, setLoginsError] = useState(null)
  const [activityLoading, setActivityLoading] = useState(true)
  const [loginsLoading, setLoginsLoading] = useState(true)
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

  const loadRecentLogins = useCallback(() => {
    setLoginsLoading(true)
    setLoginsError(null)
    const createdAfter = hoursAgoIso(7 * 24)
    client
      .get('/admin/audit-logs', {
        params: {
          limit: 8,
          action: 'auth.login.success',
          success: true,
          created_after: createdAfter,
        },
      })
      .then((res) => {
        setRecentLogins(res.data?.logs ?? [])
      })
      .catch((err) => {
        const message = getBackendErrorMessage(err, 'Could not load recent logins.')
        setRecentLogins([])
        setLoginsError(message)
        notify.error(message)
      })
      .finally(() => setLoginsLoading(false))
  }, [notify])

  useEffect(() => {
    loadStats('view')
    loadActivity()
    loadRecentLogins()
  }, [loadStats, loadActivity, loadRecentLogins])

  const pendingCount = stats?.pending_count ?? 0
  const pendingSub = statsLoading
    ? 'Loading…'
    : stats
      ? `${pendingCount} pending · ${formatCount(stats.active_count)} active`
      : 'Unavailable'

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>Administrator Overview</h1>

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
          />
          <StatTile
            label="Exams"
            value={formatCount(stats?.exam_count)}
          />
          <StatTile
            label="Imported results"
            value={formatCount(stats?.result_row_count)}
          />
        </div>
      </section>

      <section
        className={`${styles.panel} ${styles.clickablePanel}`}
        aria-label="Recent logins — view in Audit Logs"
        role="link"
        tabIndex={0}
        onClick={() => navigate(RECENT_LOGINS_AUDIT_URL)}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            navigate(RECENT_LOGINS_AUDIT_URL)
          }
        }}
      >
        <div className={styles.panelHeaderRow}>
          <h2 className={styles.sectionTitle}>Recent logins</h2>
          <div className={styles.headerActions}>
            <button
              type="button"
              className={styles.retryBtn}
              onClick={(event) => {
                event.stopPropagation()
                loadRecentLogins()
              }}
              disabled={loginsLoading}
            >
              Refresh
            </button>
          </div>
        </div>

        {loginsError && (
          <div className={styles.feedback} role="alert">
            <p className={styles.error}>{loginsError}</p>
            <button
              type="button"
              className={styles.retryBtn}
              onClick={(event) => {
                event.stopPropagation()
                loadRecentLogins()
              }}
            >
              Retry logins
            </button>
          </div>
        )}
        {loginsLoading ? (
          <p className={styles.placeholder}>Loading recent logins…</p>
        ) : recentLogins.length === 0 && !loginsError ? (
          <EmptyState
            title="No recent logins"
            description="Successful sign-ins from the last 7 days will appear here."
          />
        ) : (
          <ul className={styles.activityList}>
            {recentLogins.map((log) => (
              <li key={`login-${log.audit_id}`} className={styles.activityItem}>
                <div className={styles.activityTop}>
                  <span className={styles.activityEmail}>{log.actor_email || 'unknown actor'}</span>
                  <span className={styles.activityTime}>
                    {log.created_at ? formatAuditActivityTime(log.created_at) : ''}
                  </span>
                </div>
                <span className={styles.activityMeta}>
                  {log.details ? `${log.details} account` : 'Signed in'}
                </span>
              </li>
            ))}
          </ul>
        )}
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
