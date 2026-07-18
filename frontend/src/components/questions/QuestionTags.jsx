import React, { useState } from 'react'
import {
  addQuestionTag,
  fetchQuestionTagHistory,
  removeQuestionTag,
} from '../../api/client'
import styles from './QuestionTags.module.css'

function formatTimestamp (value) {
  return new Date(value).toLocaleString()
}

export default function QuestionTags ({ bankId, questionId, tags, onTagsChange, readOnly = false }) {
  const [tagInput, setTagInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [historyOpen, setHistoryOpen] = useState(false)
  const [history, setHistory] = useState([])
  const [historyLoading, setHistoryLoading] = useState(false)

  async function handleAddTag (event) {
    event.preventDefault()
    const tag = tagInput.trim()
    if (!tag) return

    setBusy(true)
    setError('')
    try {
      const updatedTags = await addQuestionTag(bankId, questionId, tag)
      onTagsChange(updatedTags)
      setTagInput('')
    } catch {
      setError('Failed to add tag.')
    } finally {
      setBusy(false)
    }
  }

  async function handleRemoveTag (tag) {
    setBusy(true)
    setError('')
    try {
      const updatedTags = await removeQuestionTag(bankId, questionId, tag)
      onTagsChange(updatedTags)
    } catch {
      setError('Failed to remove tag.')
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
      const entries = await fetchQuestionTagHistory(bankId, questionId)
      setHistory(entries)
    } catch {
      setError('Failed to load tag history.')
    } finally {
      setHistoryLoading(false)
    }
  }

  return (
    <div className={styles.tagsSection}>
      <div className={styles.chipRow}>
        {tags.map(tag => (
          <span key={tag} className={styles.chip}>
            {tag}
            {!readOnly && (
              <button
                type="button"
                className={styles.chipRemove}
                aria-label={`Remove tag ${tag}`}
                onClick={() => handleRemoveTag(tag)}
                disabled={busy}
              >
                ×
              </button>
            )}
          </span>
        ))}

        {!readOnly && (
          <form className={styles.addForm} onSubmit={handleAddTag}>
            <input
              type="text"
              className={styles.tagInput}
              placeholder="Add tag"
              aria-label="Add tag"
              value={tagInput}
              onChange={event => setTagInput(event.target.value)}
              disabled={busy}
            />
            <button type="submit" className={styles.addButton} disabled={busy || !tagInput.trim()}>
              Add
            </button>
          </form>
        )}

        {!readOnly && (
          <button
            type="button"
            className={styles.historyToggle}
            onClick={toggleHistory}
          >
            {historyOpen ? 'Hide history' : 'History'}
          </button>
        )}
      </div>

      {error && <p className={styles.tagError}>{error}</p>}

      {!readOnly && historyOpen && (
        <div className={styles.historyPanel}>
          {historyLoading ? (
            <p className={styles.historyEmpty}>Loading history...</p>
          ) : history.length === 0 ? (
            <p className={styles.historyEmpty}>No tag changes yet.</p>
          ) : (
            <ul className={styles.historyList}>
              {history.map((entry, index) => (
                <li key={index}>
                  <span className={styles.historyAction}>{entry.action}</span>
                  <span className={styles.historyTag}>{entry.tag}</span>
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
