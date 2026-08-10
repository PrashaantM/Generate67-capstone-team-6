/**
 * Format API timestamps for admin UI.
 * Naive Postgres timestamps (no Z / offset) are treated as UTC so browsers
 * do not shift them by the local timezone.
 */
export function formatAuditTimestamp(value, options = {}) {
  if (!value) return options.emptyLabel ?? '—'

  let normalized = String(value).trim()
  const hasTimezone = /[zZ]|[+-]\d{2}:?\d{2}$/.test(normalized)
  if (
    !hasTimezone
    && /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(normalized)
  ) {
    normalized = `${normalized.replace(' ', 'T')}Z`
  }

  const date = new Date(normalized)
  if (Number.isNaN(date.getTime())) return String(value)

  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    ...options,
  })
}

export function formatAuditActivityTime(value) {
  if (!value) return ''
  const formatted = formatAuditTimestamp(value, {
    emptyLabel: '',
    year: undefined,
    second: undefined,
  })
  return formatted === String(value) ? '' : formatted
}

const MS_PER_HOUR = 3_600_000

/** ISO timestamp for `hours` hours before now — used to build created_after windows. */
export function hoursAgoIso(hours) {
  return new Date(Date.now() - hours * MS_PER_HOUR).toISOString()
}
