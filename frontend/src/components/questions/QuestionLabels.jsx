import React, { useState } from 'react'
import {
  assignQuestionLabel,
  fetchQuestionLabelHistory,
  removeQuestionLabel,
} from '../../api/client'
import QuestionLabelPicker from './QuestionLabelPicker'
import styles from './QuestionLabels.module.css'

function formatTimestamp (value) {
  return new Date(value).toLocaleString()
}

// Reusable-label equivalent of the old free-text QuestionTags: labels are
// selected from the course's reusable label set (via QuestionLabelPicker)
// instead of typed as arbitrary text, and every add/remove is applied
// immediately against the backend (unlike QuestionForm, which batches
// selection into its save payload).
export default function QuestionLabels ({ courseId, bankId, questionId, labels, onLabelsChange, disabled = false }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [historyOpen, setHistoryOpen] = useState(false)
  const [history, setHistory] = useState([])
  const [historyLoading, setHistoryLoading] = useState(false)

  async function handlePickerChange (nextLabels) {
    const currentIds = new Set(labels.map(label => label.label_id))
    const nextIds = new Set(nextLabels.map(label => label.label_id))

    const added = nextLabels.find(label => !currentIds.has(label.label_id))
    const removedId = labels.find(label => !nextIds.has(label.label_id))?.label_id

    setBusy(true)
    setError('')
    try {
      if (added) {
        const updated = await assignQuestionLabel(bankId, questionId, added.label_id)
        onLabelsChange(updated)
      } else if (removedId != null) {
        const updated = await removeQuestionLabel(bankId, questionId, removedId)
        onLabelsChange(updated)
      }
    } catch {
      setError('Failed to update labels.')
    } finally {
      setBusy(false)
    }
  }

  async function toggleHistory () {
    if (historyOpen) {
      setHistoryOpen(false)
      return
    }

    setHistoryOpen(true)
    setHistoryLoading(true)
    try {
      const entries = await fetchQuestionLabelHistory(bankId, questionId)
      setHistory(entries)
    } catch {
      setError('Failed to load label history.')
    } finally {
      setHistoryLoading(false)
    }
  }

  return (
    <div className={styles.labelsSection}>
      <QuestionLabelPicker
        courseId={courseId}
        value={labels}
        onChange={handlePickerChange}
        disabled={disabled || busy}
      />

      <button
        type="button"
        className={styles.historyToggle}
        onClick={toggleHistory}
      >
        {historyOpen ? 'Hide history' : 'History'}
      </button>

      {error && <p className={styles.labelError}>{error}</p>}

      {historyOpen && (
        <div className={styles.historyPanel}>
          {historyLoading ? (
            <p className={styles.historyEmpty}>Loading history...</p>
          ) : history.length === 0 ? (
            <p className={styles.historyEmpty}>No label changes yet.</p>
          ) : (
            <ul className={styles.historyList}>
              {history.map((entry, index) => (
                <li key={index}>
                  <span className={styles.historyAction}>{entry.action}</span>
                  <span className={styles.historyLabel}>{entry.label_name_snapshot}</span>
                  <span className={styles.historyTime}>
                    {formatTimestamp(entry.changed_at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
