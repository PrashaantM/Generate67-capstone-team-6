import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import client, { getBackendErrorMessage } from '../api/client'
import StatusBadge from '../components/common/StatusBadge'
import { useNotify } from '../context/NotificationContext'
import { formatAuditTimestamp } from '../utils/datetime'
import styles from './AuditLogs.module.css'

const LIMIT_OPTIONS = [25, 50, 100, 200]
const CUSTOM_ACTION_DEBOUNCE_MS = 300
const ACTOR_DEBOUNCE_MS = 300
const TIME_PRESET_VALUES = new Set(['', '24h', '7d', '30d', 'custom'])
const SUCCESS_FILTER_VALUES = new Set(['', 'true', 'false'])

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

const RESULT_OPTIONS = [
  { value: '', label: 'All results' },
  { value: 'true', label: 'Success only' },
  { value: 'false', label: 'Failures only' },
]

const TIME_PRESETS = [
  { value: '', label: 'Any time' },
  { value: '24h', label: 'Last 24 hours' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: 'custom', label: 'Custom range…' },
]

function hoursAgoIso(hours) {
  return new Date(Date.now() - hours * 3600_000).toISOString()
}

function localInputToIso(localValue) {
  if (!localValue) return null
  const parsed = new Date(localValue)
  if (Number.isNaN(parsed.getTime())) return null
  return parsed.toISOString()
}

function formatTarget(log) {
  const parts = []
  if (log.target_type) parts.push(log.target_type)
  if (log.target_label) parts.push(log.target_label)
  else if (log.target_id != null) parts.push(`#${log.target_id}`)
  return parts.length ? parts.join(' · ') : '—'
}

function filtersFromSearchParams(searchParams) {
  const actionRaw = (searchParams.get('action') || '').trim()
  const knownActions = new Set(ACTION_PRESETS.map((opt) => opt.value).filter(Boolean))
  const successRaw = (searchParams.get('success') || '').trim().toLowerCase()
  const timeRaw = (searchParams.get('time') || '').trim()

  let action = ''
  let customAction = ''
  if (actionRaw && knownActions.has(actionRaw)) {
    action = actionRaw
  } else if (actionRaw) {
    action = '__custom__'
    customAction = actionRaw
  }

  return {
    action,
    customAction,
    debouncedCustomAction: customAction,
    successFilter: SUCCESS_FILTER_VALUES.has(successRaw) ? successRaw : '',
    timePreset: TIME_PRESET_VALUES.has(timeRaw) ? timeRaw : '',
  }
}

export default function AuditLogs() {
  const notify = useNotify()
  const [searchParams] = useSearchParams()
  const initialFiltersRef = useRef(null)
  if (initialFiltersRef.current == null) {
    initialFiltersRef.current = filtersFromSearchParams(searchParams)
  }
  const initialFilters = initialFiltersRef.current

  const [logs, setLogs] = useState([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [action, setAction] = useState(initialFilters.action)
  const [customAction, setCustomAction] = useState(initialFilters.customAction)
  const [debouncedCustomAction, setDebouncedCustomAction] = useState(
    initialFilters.debouncedCustomAction,
  )
  const [actorEmail, setActorEmail] = useState('')
  const [debouncedActorEmail, setDebouncedActorEmail] = useState('')
  const [successFilter, setSuccessFilter] = useState(initialFilters.successFilter)
  const [timePreset, setTimePreset] = useState(initialFilters.timePreset)
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')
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

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedActorEmail(actorEmail.trim())
    }, ACTOR_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [actorEmail])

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
      if (debouncedActorEmail) params.actor_email = debouncedActorEmail
      if (successFilter === 'true') params.success = true
      if (successFilter === 'false') params.success = false

      if (timePreset === '24h') params.created_after = hoursAgoIso(24)
      else if (timePreset === '7d') params.created_after = hoursAgoIso(24 * 7)
      else if (timePreset === '30d') params.created_after = hoursAgoIso(24 * 30)
      else if (timePreset === 'custom') {
        const created_after = localInputToIso(customFrom)
        const created_before = localInputToIso(customTo)
        if (
          created_after &&
          created_before &&
          new Date(created_after).getTime() > new Date(created_before).getTime()
        ) {
          setError('From must be earlier than or equal to To.')
          setLogs([])
          setTotal(0)
          setLoading(false)
          return
        }
        if (created_after) params.created_after = created_after
        if (created_before) params.created_before = created_before
      }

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
      const message = getBackendErrorMessage(err, 'Could not load audit logs. Please try again.')
      setError(message)
      notify.error(message)
      setLogs([])
      setTotal(0)
    } finally {
      if (requestId === requestIdRef.current) setLoading(false)
    }
  }, [
    effectiveAction,
    debouncedActorEmail,
    successFilter,
    timePreset,
    customFrom,
    customTo,
    limit,
    offset,
    readyToFetch,
    notify,
  ])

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

  function showRecentLogins() {
    setAction('auth.login.success')
    setCustomAction('')
    setDebouncedCustomAction('')
    setSuccessFilter('true')
    setTimePreset('24h')
    setCustomFrom('')
    setCustomTo('')
    setOffset(0)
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
        </div>
        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.secondaryBtn}
            onClick={showRecentLogins}
            disabled={loading}
          >
            Recent logins
          </button>
          <button
            type="button"
            className={styles.refreshBtn}
            onClick={loadLogs}
            disabled={loading || !readyToFetch}
          >
            Refresh
          </button>
        </div>
      </div>

      <div className={styles.toolbar}>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>Actor email</span>
          <input
            className={styles.input}
            type="search"
            value={actorEmail}
            onChange={(e) => {
              setActorEmail(e.target.value)
              setOffset(0)
            }}
            placeholder="e.g. instructor@example.com"
            aria-label="Filter by actor email"
          />
        </label>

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
          <span className={styles.fieldLabel}>Result</span>
          <select
            className={styles.select}
            value={successFilter}
            onChange={(e) => {
              setSuccessFilter(e.target.value)
              setOffset(0)
            }}
            aria-label="Filter by result"
          >
            {RESULT_OPTIONS.map((opt) => (
              <option key={opt.value || 'all-results'} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label className={styles.field}>
          <span className={styles.fieldLabel}>Time</span>
          <select
            className={styles.select}
            value={timePreset}
            onChange={(e) => {
              setTimePreset(e.target.value)
              setOffset(0)
            }}
            aria-label="Filter by time"
          >
            {TIME_PRESETS.map((opt) => (
              <option key={opt.value || 'any-time'} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        {timePreset === 'custom' && (
          <>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>From</span>
              <input
                className={styles.input}
                type="datetime-local"
                value={customFrom}
                onChange={(e) => {
                  setCustomFrom(e.target.value)
                  setOffset(0)
                }}
                aria-label="Filter from time"
              />
            </label>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>To</span>
              <input
                className={styles.input}
                type="datetime-local"
                value={customTo}
                onChange={(e) => {
                  setCustomTo(e.target.value)
                  setOffset(0)
                }}
                aria-label="Filter to time"
              />
            </label>
          </>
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

      {error && (
        <div className={styles.feedback} role="alert">
          <p className={styles.error}>{error}</p>
          <button
            type="button"
            className={styles.refreshBtn}
            onClick={loadLogs}
            disabled={loading || !readyToFetch}
          >
            Retry
          </button>
        </div>
      )}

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
                <th>Who (email)</th>
                <th>What (action)</th>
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
                    <div className={styles.actorCell}>
                      <span className={styles.actorEmail}>{log.actor_email || '—'}</span>
                      {log.actor_user_id != null && (
                        <span className={styles.actorId}>user #{log.actor_user_id}</span>
                      )}
                    </div>
                  </td>
                  <td>
                    <code className={styles.actionCode}>{log.action}</code>
                  </td>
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
