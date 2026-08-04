import { useCallback, useEffect, useRef, useState } from 'react'
import client from '../api/client'
import StatusBadge from '../components/common/StatusBadge'
import { formatAuditTimestamp } from '../utils/datetime'
import styles from './AuditLogs.module.css'

const LIMIT_OPTIONS = [25, 50, 100, 200]
const CUSTOM_ACTION_DEBOUNCE_MS = 300

const ACTION_PRESETS = [
  { value: '', label: 'All actions' },
  { value: 'auth.login.success', label: 'Login success' },
  { value: 'auth.login.failure', label: 'Login failure' },
  { value: 'auth.password_reset.request', label: 'Password reset request' },
  { value: 'auth.password_reset.confirm', label: 'Password reset confirm' },
  { value: 'auth.account_activation.confirm', label: 'Account activation' },
  { value: 'admin.instructor.create', label: 'Create instructor' },
  { value: 'admin.instructor.update', label: 'Update instructor' },
  { value: 'admin.instructor.deactivate', label: 'Deactivate instructor' },
  { value: 'admin.instructor.delete', label: 'Delete instructor' },
  { value: 'admin.admin.create', label: 'Create admin' },
  { value: 'course.create', label: 'Create course' },
  { value: 'course.update', label: 'Update course' },
  { value: 'course.archive', label: 'Archive course' },
  { value: 'course.unarchive', label: 'Unarchive course' },
  { value: 'course.member.add', label: 'Add course collaborator' },
  { value: 'course.member.remove', label: 'Remove course collaborator' },
  { value: 'course.ta.invite', label: 'Invite teaching assistant' },
  { value: 'course_offering.create', label: 'Create offering' },
  { value: 'course_offering.archive', label: 'Archive offering' },
  { value: 'roster.student.add', label: 'Add roster student' },
  { value: 'roster.import', label: 'Import roster' },
  { value: 'question_bank.create', label: 'Create question bank' },
  { value: 'question_bank.archive', label: 'Archive question bank' },
  { value: 'question_bank.import', label: 'Import question bank' },
  { value: 'question.create', label: 'Create question' },
  { value: 'question.archive', label: 'Archive question' },
  { value: 'exam.create', label: 'Create exam' },
  { value: 'exam.delete', label: 'Delete exam' },
  { value: 'exam.duplicate', label: 'Duplicate exam' },
  { value: 'exam.unarchive', label: 'Unarchive exam' },
  { value: 'exam.variants.generate', label: 'Generate variants' },
  { value: 'exam.question.remove', label: 'Remove exam question' },
  { value: 'results.upload', label: 'Results upload' },
  { value: 'preset.create', label: 'Create preset' },
]

function formatTarget(log) {
  const parts = []
  if (log.target_type) parts.push(log.target_type)
  if (log.target_label) parts.push(log.target_label)
  else if (log.target_id != null) parts.push(`#${log.target_id}`)
  return parts.length ? parts.join(' · ') : '—'
}

export default function AuditLogs() {
  const [logs, setLogs] = useState([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [action, setAction] = useState('')
  const [customAction, setCustomAction] = useState('')
  const [debouncedCustomAction, setDebouncedCustomAction] = useState('')
  const [limit, setLimit] = useState(50)
  const [offset, setOffset] = useState(0)
  const requestIdRef = useRef(0)
  const abortRef = useRef(null)

  useEffect(() => {
    if (action !== '__custom__') return undefined
    const timer = setTimeout(() => {
      setDebouncedCustomAction(customAction.trim())
    }, CUSTOM_ACTION_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [action, customAction])

  const isCustom = action === '__custom__'
  const effectiveAction = isCustom ? debouncedCustomAction : action
  const readyToFetch = !isCustom || debouncedCustomAction.length > 0

  const loadLogs = useCallback(async () => {
    if (!readyToFetch) {
      setLoading(false)
      return
    }

    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    const requestId = ++requestIdRef.current

    setLoading(true)
    setError(null)
    try {
      const params = { limit, offset }
      if (effectiveAction) params.action = effectiveAction
      const res = await client.get('/admin/audit-logs', {
        params,
        signal: controller.signal,
      })
      if (requestId !== requestIdRef.current) return
      setLogs(res.data?.logs ?? [])
      setTotal(Number(res.data?.total ?? 0))
    } catch (err) {
      if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return
      if (requestId !== requestIdRef.current) return
      setError('Failed to load audit logs.')
      setLogs([])
      setTotal(0)
    } finally {
      if (requestId === requestIdRef.current) setLoading(false)
    }
  }, [effectiveAction, limit, offset, readyToFetch])

  useEffect(() => {
    loadLogs()
    return () => {
      abortRef.current?.abort()
    }
  }, [loadLogs])

  function handleActionChange(nextAction) {
    setAction(nextAction)
    setOffset(0)
    if (nextAction !== '__custom__') {
      setCustomAction('')
      setDebouncedCustomAction('')
    }
  }

  const pageStart = total === 0 ? 0 : offset + 1
  const pageEnd = offset + logs.length
  const canGoPrev = offset > 0
  const canGoNext = offset + limit < total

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
          disabled={loading || !readyToFetch}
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
            onChange={(e) => handleActionChange(e.target.value)}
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

        {isCustom && (
          <label className={styles.field}>
            <span className={styles.fieldLabel}>Custom</span>
            <input
              className={styles.input}
              type="text"
              value={customAction}
              onChange={(e) => {
                setCustomAction(e.target.value)
                setOffset(0)
              }}
              placeholder="e.g. exam.delete"
              aria-label="Custom action filter"
            />
          </label>
        )}

        <label className={styles.field}>
          <span className={styles.fieldLabel}>Limit</span>
          <select
            className={styles.select}
            value={limit}
            onChange={(e) => {
              setLimit(Number(e.target.value))
              setOffset(0)
            }}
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
          {!readyToFetch
            ? 'Enter a custom action'
            : loading
              ? 'Loading…'
              : total === 0
                ? '0 of 0'
                : `${pageStart}–${pageEnd} of ${total}`}
        </div>

        <div className={styles.pager}>
          <button
            type="button"
            className={styles.refreshBtn}
            onClick={() => setOffset((current) => Math.max(0, current - limit))}
            disabled={loading || !readyToFetch || !canGoPrev}
          >
            Previous
          </button>
          <button
            type="button"
            className={styles.refreshBtn}
            onClick={() => setOffset((current) => current + limit)}
            disabled={loading || !readyToFetch || !canGoNext}
          >
            Next
          </button>
        </div>
      </div>

      {error && <p className={styles.error}>{error}</p>}

      <div className={styles.tableWrapper}>
        {!readyToFetch ? (
          <p className={styles.placeholder}>
            Type a custom action name to filter audit logs.
          </p>
        ) : loading ? (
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
                  <td className={styles.mono}>{formatAuditTimestamp(log.created_at)}</td>
                  <td>
                    <code className={styles.actionCode}>{log.action}</code>
                  </td>
                  <td>{log.actor_email || '—'}</td>
                  <td>{formatTarget(log)}</td>
                  <td>
                    <StatusBadge
                      status={log.success ? 'completed' : 'failed'}
                      label={log.success ? 'Success' : 'Failure'}
                    />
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
