import React, { useCallback, useEffect, useState } from 'react'
import Modal from '../common/Modal'
import EmptyState from '../common/EmptyState'
import { getBackendErrorMessage } from '../../api/client'
import { fetchBankHistory } from '../../api/question_bank'
import styles from './QuestionBankHistoryModal.module.css'

const PAGE_SIZE = 20

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'bank', label: 'Bank' },
  { value: 'question', label: 'Questions' },
  { value: 'share', label: 'Sharing' },
]

// Tag/label rows come from the older question_tag_history/question_label_history
// tables (merged in by the backend at read time) but read as question-level
// activity, so they fall under the "Questions" filter and dot color rather
// than getting their own chip.
const ENTITY_GROUP = {
  bank: 'bank',
  question: 'question',
  tag: 'question',
  label: 'question',
  share: 'share',
}

const FIELD_LABELS = {
  question_text: 'question text',
  difficulty: 'difficulty',
  topic: 'topic',
  learning_outcome: 'learning outcome',
  description: 'description',
  question_type: 'question type',
  answer_options: 'answer options',
  accepted_answers: 'accepted answers',
}

// Postgres TIMESTAMP (no tz) comes back without a Z/offset -- without this,
// `new Date(...)` treats it as local time instead of UTC and every entry's
// clock is off by the viewer's UTC offset.
function parseServerTimestamp (value) {
  if (!value) return null
  let normalized = String(value).trim()
  const hasTimezone = /[zZ]|[+-]\d{2}:?\d{2}$/.test(normalized)
  if (!hasTimezone && /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(normalized)) {
    normalized = `${normalized.replace(' ', 'T')}Z`
  }
  const date = new Date(normalized)
  return Number.isNaN(date.getTime()) ? null : date
}

function formatEntryTime (date) {
  if (!date) return ''
  return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}

function dateHeading (date) {
  if (!date) return 'Unknown date'
  const now = new Date()
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const diffDays = Math.round((startOfDay(now) - startOfDay(date)) / 86400000)
  if (diffDays === 0) return 'Today'
  if (diffDays === 1) return 'Yesterday'
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  })
}

function groupByDate (entries) {
  const groups = []
  let currentHeading = null
  let currentItems = null
  for (const entry of entries) {
    const heading = dateHeading(parseServerTimestamp(entry.changed_at))
    if (heading !== currentHeading) {
      currentHeading = heading
      currentItems = []
      groups.push({ heading, items: currentItems })
    }
    currentItems.push(entry)
  }
  return groups
}

function getInitialsFromEmail (email) {
  if (!email) return '?'
  const local = email.split('@')[0] || ''
  const parts = local.split(/[._-]+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
  return (local.slice(0, 2) || '?').toUpperCase()
}

// Name is looked up live via changed_by_user_id (not stored on the history
// row), so it's preferred when available; email is the write-time snapshot
// fallback for bank/question/share rows, or "Someone" once both are gone
// (the actor's account was deleted).
function actorLabel (entry) {
  const name = `${entry.changed_by_first_name ?? ''} ${entry.changed_by_last_name ?? ''}`.trim()
  return name || entry.changed_by_email_snapshot || 'Someone'
}

function actorInitials (entry) {
  const first = entry.changed_by_first_name?.[0]
  const last = entry.changed_by_last_name?.[0]
  if (first || last) return `${first ?? ''}${last ?? ''}`.toUpperCase()
  return getInitialsFromEmail(entry.changed_by_email_snapshot)
}

// Turns one field-level diff row into a plain-language sentence fragment
// (the actor is rendered separately, before this). Mirrors the action
// vocabulary written by app/services/question_bank_history.py on the backend.
function describeEntry (entry) {
  const { action, field_name: field, old_value: oldValue, new_value: newValue, entity_label_snapshot: label } = entry
  const fieldLabel = FIELD_LABELS[field] || field

  switch (action) {
    case 'bank.create':
      return <>created this bank</>
    case 'bank.duplicate':
      return <>created this bank by duplicating <strong>&ldquo;{label}&rdquo;</strong></>
    case 'bank.import':
      return <>imported {label?.match(/\d+/)?.[0] ? `${label.match(/\d+/)[0]} questions` : 'questions'} to create this bank</>
    case 'bank.archive':
      return <>archived this bank</>
    case 'bank.unarchive':
      return <>restored this bank from the archive</>
    case 'bank.update':
      if (field === 'bank_name') {
        return <>renamed the bank from <del>{oldValue}</del> to <strong>{newValue}</strong></>
      }
      if (field === 'description') {
        return <>updated the description</>
      }
      if (field === 'status') {
        return <>changed the bank status from <del>{oldValue}</del> to <strong>{newValue}</strong></>
      }
      return <>updated the {fieldLabel}</>
    case 'question.create':
      return <>added the question <strong>&ldquo;{label}&rdquo;</strong></>
    case 'question.import':
      return <>imported {label?.match(/\d+/)?.[0] ? `${label.match(/\d+/)[0]} questions` : 'questions'}</>
    case 'question.archive':
      return <>archived the question <strong>&ldquo;{label}&rdquo;</strong></>
    case 'question.update':
      if (field === 'question_text') {
        return <>edited the question text on <strong>&ldquo;{label}&rdquo;</strong></>
      }
      if (field === 'status' && newValue === 'active') {
        return <>restored <strong>&ldquo;{label}&rdquo;</strong> from the archive</>
      }
      return (
        <>
          changed the {fieldLabel} on <strong>&ldquo;{label}&rdquo;</strong> from{' '}
          <del>{oldValue || '—'}</del> to <strong>{newValue || '—'}</strong>
        </>
      )
    case 'share.add':
      return <>shared this bank with <strong>{label}</strong> ({newValue} access)</>
    case 'share.update':
      if (field === 'permission') {
        return <>changed <strong>{label}</strong>&rsquo;s permission from <del>{oldValue}</del> to <strong>{newValue}</strong></>
      }
      return <>{newValue === 'True' ? 'granted' : 'revoked'} <strong>{label}</strong> manage-sharing access</>
    case 'share.remove':
      return <>removed <strong>{label}</strong>&rsquo;s access</>
    case 'question.tag.add':
      return <>added the tag <strong>&ldquo;{newValue}&rdquo;</strong> to <strong>&ldquo;{label}&rdquo;</strong></>
    case 'question.tag.remove':
      return <>removed the tag <strong>&ldquo;{oldValue}&rdquo;</strong> from <strong>&ldquo;{label}&rdquo;</strong></>
    case 'question.label.add':
      return <>added the label <strong>&ldquo;{newValue}&rdquo;</strong> to <strong>&ldquo;{label}&rdquo;</strong></>
    case 'question.label.remove':
      return <>removed the label <strong>&ldquo;{oldValue}&rdquo;</strong> from <strong>&ldquo;{label}&rdquo;</strong></>
    default:
      return <>{action}</>
  }
}

// Reads GET /banks/{bank_id}/history (backend/app/routers/question_banks.py)
// as a date-grouped activity feed, filterable by entity_type, with
// limit/offset "Load earlier activity" pagination.
export default function QuestionBankHistoryModal ({ open, bankId, courseId, bankName, canSeeShares = true, onClose }) {
  const [entries, setEntries] = useState([])
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [offset, setOffset] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [filter, setFilter] = useState('all')

  const loadHistory = useCallback(async (nextOffset, { append = false } = {}) => {
    if (!bankId || !courseId) return
    if (append) setLoadingMore(true)
    else setLoading(true)
    setError('')
    try {
      const response = await fetchBankHistory(bankId, courseId, { limit: PAGE_SIZE, offset: nextOffset })
      const page = response.data || []
      setEntries((prev) => (append ? [...prev, ...page] : page))
      setOffset(nextOffset + page.length)
      setHasMore(page.length === PAGE_SIZE)
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Failed to load history.'))
      if (!append) setEntries([])
    } finally {
      if (append) setLoadingMore(false)
      else setLoading(false)
    }
  }, [bankId, courseId])

  useEffect(() => {
    if (open) {
      setFilter('all')
      loadHistory(0)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, bankId, courseId])

  const filteredEntries = filter === 'all'
    ? entries
    : entries.filter((entry) => (ENTITY_GROUP[entry.entity_type] || entry.entity_type) === filter)

  // The backend already withholds share rows from anyone who isn't a share
  // manager, but there's no point offering a filter chip that would always
  // come back empty for them.
  const visibleFilters = canSeeShares ? FILTERS : FILTERS.filter((option) => option.value !== 'share')

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="History"
      titleActions={bankName ? <span className={styles.bankNameTag}>{bankName}</span> : null}
      wide
      footer={hasMore && !loading && !error ? (
        <button
          type="button"
          className={styles.loadMoreButton}
          onClick={() => loadHistory(offset, { append: true })}
          disabled={loadingMore}
        >
          {loadingMore ? 'Loading…' : 'Load earlier activity'}
        </button>
      ) : null}
    >
      <div className={styles.filters}>
        {visibleFilters.map((option) => (
          <button
            key={option.value}
            type="button"
            className={`${styles.filterChip} ${filter === option.value ? styles.filterChipOn : ''}`}
            onClick={() => setFilter(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>

      {error && <p className={styles.error} role="alert">{error}</p>}

      {loading ? (
        <p className={styles.loading}>Loading history…</p>
      ) : filteredEntries.length === 0 ? (
        <EmptyState
          title="No activity yet"
          description="Changes to this bank, its questions, and its sharing will show up here."
        />
      ) : (
        <div className={styles.feed}>
          {groupByDate(filteredEntries).map((group) => (
            <div key={group.heading}>
              <div className={styles.dateHeading}>{group.heading}</div>
              {group.items.map((entry) => (
                <div key={entry.history_id} className={styles.entry}>
                  <span className={`${styles.dot} ${styles[ENTITY_GROUP[entry.entity_type] || entry.entity_type] || ''}`} aria-hidden="true" />
                  <span className={styles.avatar} aria-hidden="true">{actorInitials(entry)}</span>
                  <div className={styles.entryBody}>
                    <div className={styles.entryLine}>
                      <strong>{actorLabel(entry)}</strong> {describeEntry(entry)}
                    </div>
                    <div className={styles.timestamp}>{formatEntryTime(parseServerTimestamp(entry.changed_at))}</div>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </Modal>
  )
}
