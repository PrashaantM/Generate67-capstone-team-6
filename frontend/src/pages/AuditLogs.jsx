import { useCallback, useEffect, useState } from 'react'
import client from '../api/client'
import styles from './AuditLogs.module.css'

const LIMIT_OPTIONS = [25, 50, 100, 200]

const ACTION_PRESETS = [
  { value: '', label: 'All actions' },
  { value: 'auth.login.success', label: 'Login success' },
  { value: 'auth.login.failure', label: 'Login failure' },
  { value: 'admin.instructor.create', label: 'Create instructor' },
  { value: 'admin.instructor.update', label: 'Update instructor' },
  { value: 'admin.instructor.deactivate', label: 'Deactivate instructor' },
  { value: 'admin.instructor.delete', label: 'Delete instructor' },
  { value: 'admin.admin.create', label: 'Create admin' },
  { value: 'course.archive', label: 'Archive course' },
  { value: 'course.member.add', label: 'Add course collaborator' },
  { value: 'course.member.remove', label: 'Remove course collaborator' },
  { value: 'results.upload', label: 'Results upload' },
]

function formatTimestamp(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function formatTarget(log) {
  const parts = []
  if (log.target_type) parts.push(log.target_type)
  if (log.target_label) parts.push(log.target_label)
  else if (log.target_id != null) parts.push(`#${log.target_id}`)
  return parts.length ? parts.join(' · ') : '—'
}

export default function AuditLogs() {
  const [logs, setLogs] = useState([])
  const [count, setCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [action, setAction] = useState('')
  const [customAction, setCustomAction] = useState('')
  const [limit, setLimit] = useState(50)

  const effectiveAction = action === '__custom__' ? customAction.trim() : action

  const loadLogs = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params = { limit }
      if (effectiveAction) params.action = effectiveAction
      const res = await client.get('/admin/audit-logs', { params })
      setLogs(res.data?.logs ?? [])
      setCount(res.data?.count ?? 0)
    } catch {
      setError('Failed to load audit logs.')
      setLogs([])
      setCount(0)
    } finally {
      setLoading(false)
    }
  }, [effectiveAction, limit])

  useEffect(() => {
    loadLogs()
  }, [loadLogs])

  return (
    <div className={styles.page}>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.title}>Audit Logs</h1>
          <p className={styles.subtitle}>
            Authentication events and privileged system actions
          </p>
        </div>
        <button
          type="button"
          className={styles.refreshBtn}
          onClick={loadLogs}
          disabled={loading}
        >
          Refresh
        </button>
      </div>

      <div className={styles.toolbar}>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>Action</span>
          <select
            className={styles.select}
            value={action}
            onChange={(e) => setAction(e.target.value)}
            aria-label="Filter by action"
          >
            {ACTION_PRESETS.map((opt) => (
              <option key={opt.value || 'all'} value={opt.value}>
                {opt.label}
              </option>
            ))}
            <option value="__custom__">Custom action…</option>
          </select>
        </label>

        {action === '__custom__' && (
          <label className={styles.field}>
            <span className={styles.fieldLabel}>Custom</span>
            <input
              className={styles.input}
              type="text"
              value={customAction}
              onChange={(e) => setCustomAction(e.target.value)}
              placeholder="e.g. exam.archive"
              aria-label="Custom action filter"
            />
          </label>
        )}

        <label className={styles.field}>
          <span className={styles.fieldLabel}>Limit</span>
          <select
            className={styles.select}
            value={limit}
            onChange={(e) => setLimit(Number(e.target.value))}
            aria-label="Result limit"
          >
            {LIMIT_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>

        <div className={styles.countBadge} aria-live="polite">
          {loading ? 'Loading…' : `${count} shown`}
        </div>
      </div>

      {error && <p className={styles.error}>{error}</p>}

      <div className={styles.tableWrapper}>
        {loading ? (
          <p className={styles.placeholder}>Loading audit logs…</p>
        ) : logs.length === 0 ? (
          <p className={styles.placeholder}>No audit logs match this filter.</p>
        ) : (
          <table className={styles.table}>
            <thead>
              <tr>
                <th>When</th>
                <th>Action</th>
                <th>Actor</th>
                <th>Target</th>
                <th>Result</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.audit_id}>
                  <td className={styles.mono}>{formatTimestamp(log.created_at)}</td>
                  <td>
                    <code className={styles.actionCode}>{log.action}</code>
                  </td>
                  <td>{log.actor_email || '—'}</td>
                  <td>{formatTarget(log)}</td>
                  <td>
                    <span
                      className={
                        log.success ? styles.badgeSuccess : styles.badgeFailure
                      }
                    >
                      {log.success ? 'Success' : 'Failure'}
                    </span>
                  </td>
                  <td className={styles.details}>{log.details || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
