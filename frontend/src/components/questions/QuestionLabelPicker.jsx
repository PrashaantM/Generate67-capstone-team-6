import React, { useEffect, useRef, useState } from 'react'
import { createQuestionLabel, fetchCourseLabels, getBackendErrorMessage } from '../../api/client'
import QuestionLabelBadge from './QuestionLabelBadge'
import styles from './QuestionLabelPicker.module.css'

// Distinct, WCAG-AA-checked hues already used for status tags elsewhere in
// the app (see index.css) -- reused here so a quick-created label isn't left
// colorless. --primary is deliberately excluded: it's reserved for primary
// actions/selection, not spent on incidental label colors.
const QUICK_CREATE_PALETTE = [
  '#3e5590',
  '#1c6b3b',
  '#92620e',
  '#b3261e',
  '#0e6e71',
  '#5b3a94',
]

function randomPaletteColor () {
  return QUICK_CREATE_PALETTE[Math.floor(Math.random() * QUICK_CREATE_PALETTE.length)]
}

// Reusable multi-select label picker: loads a course's reusable labels,
// lets the user search/select existing ones or create a missing one on the
// fly, and reports the full selected-label list back to the parent.
//
// Fully controlled: `value` is the array of currently-selected label objects
// ({label_id, name, color}) and `onChange(nextLabels)` is called on every
// add/remove. This component never assigns/removes labels on a question
// itself -- callers decide when selection changes take effect (e.g.
// QuestionForm batches it into the save payload; QuestionLabels applies it
// immediately).
export default function QuestionLabelPicker ({ courseId, value, onChange, disabled = false }) {
  const [availableLabels, setAvailableLabels] = useState([])
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')
  const containerRef = useRef(null)

  useEffect(() => {
    if (!courseId) return
    let cancelled = false
    fetchCourseLabels(courseId)
      .then((labels) => { if (!cancelled) setAvailableLabels(labels) })
      .catch(() => { if (!cancelled) setAvailableLabels([]) })
    return () => { cancelled = true }
  }, [courseId])

  useEffect(() => {
    function handleClickOutside (event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const selectedIds = new Set(value.map((label) => label.label_id))
  const trimmedQuery = query.trim()
  const matches = trimmedQuery
    ? availableLabels.filter(
        (label) =>
          !selectedIds.has(label.label_id) &&
          label.name.toLowerCase().includes(trimmedQuery.toLowerCase())
      )
    : availableLabels.filter((label) => !selectedIds.has(label.label_id))

  const exactMatchExists = availableLabels.some(
    (label) => label.name.toLowerCase() === trimmedQuery.toLowerCase()
  )
  const canOfferCreate = trimmedQuery.length > 0 && !exactMatchExists

  function selectLabel (label) {
    onChange([...value, label])
    setQuery('')
    setOpen(false)
  }

  function removeLabel (labelId) {
    onChange(value.filter((label) => label.label_id !== labelId))
  }

  async function handleCreate () {
    if (!canOfferCreate || creating) return
    setCreating(true)
    setError('')
    try {
      const label = await createQuestionLabel(courseId, { name: trimmedQuery, color: randomPaletteColor() })
      setAvailableLabels((current) => [...current, label])
      selectLabel(label)
    } catch (requestError) {
      setError(getBackendErrorMessage(requestError, 'Failed to create label.'))
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className={styles.picker} ref={containerRef}>
      {value.length > 0 && (
        <div className={styles.selectedRow}>
          {value.map((label) => (
            <QuestionLabelBadge
              key={label.label_id}
              label={label}
              onRemove={disabled ? undefined : () => removeLabel(label.label_id)}
            />
          ))}
        </div>
      )}

      <div className={styles.searchWrap}>
        <input
          type="text"
          className={styles.searchInput}
          placeholder="+ Add label"
          aria-label="Add label"
          value={query}
          disabled={disabled}
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value)
            setOpen(true)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              if (matches.length > 0) {
                selectLabel(matches[0])
              } else if (canOfferCreate) {
                handleCreate()
              }
            }
          }}
        />

        {open && !disabled && (matches.length > 0 || canOfferCreate) && (
          <div className={styles.dropdown}>
            {matches.map((label) => (
              <button
                key={label.label_id}
                type="button"
                className={styles.option}
                onClick={() => selectLabel(label)}
              >
                {label.name}
              </button>
            ))}

            {matches.length === 0 && !canOfferCreate && (
              <p className={styles.empty}>No labels found.</p>
            )}

            {canOfferCreate && (
              <button
                type="button"
                className={`${styles.option} ${styles.createOption}`}
                onClick={handleCreate}
                disabled={creating}
              >
                {creating ? 'Creating…' : `Create "${trimmedQuery}"`}
              </button>
            )}
          </div>
        )}
      </div>

      {error && <p className={styles.error} role="alert">{error}</p>}
    </div>
  )
}
