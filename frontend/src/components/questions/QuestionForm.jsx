import { useState, useRef } from 'react'
import styles from './QuestionForm.module.css'

export default function QuestionForm ({ initial = null, onSave, onCancel }) {
  /* ─────────────────────────────────── state ────────────────────────────────── */
  const [prompt,   setPrompt]   = useState(initial?.prompt  ?? '')
  const [options,  setOptions]  = useState(initial?.options ?? ['', ''])
  const [correct,  setCorrect]  = useState(initial?.correct ?? [])
  const [difficulty, setDifficulty] = useState(initial?.difficulty ?? 'medium')
  const [topics,   setTopics]   = useState(initial?.topics   ?? [])
  const [outcome,  setOutcome]  = useState(initial?.outcome ?? '')

  const topicInputRef = useRef(null)

  /* ──────────────────────── derived / validation ───────────────────────────── */
  const trimmedOptions = options.map(o => o.trim())
  const canSave =
    prompt.trim() &&
    trimmedOptions.filter(Boolean).length >= 2 &&
    correct.length > 0

  /* ───────────────────────────── handlers ──────────────────────────────────── */
  function addOption () {
    if (options.length >= 10) return
    setOptions([...options, ''])
  }

  function removeOption (idx) {
    const nextOpts = options.filter((_, i) => i !== idx)
    setOptions(nextOpts)
    setCorrect(
      correct
        .filter(c => c !== idx)         // drop if that index was correct
        .map(c => (c > idx ? c - 1 : c))// re-index after deletion
    )
  }

  function toggleCorrect (idx) {
    setCorrect(
      correct.includes(idx)
        ? correct.filter(c => c !== idx)
        : [...correct, idx]
    )
  }

  function handleTopicKey (e) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      const token = e.target.value.trim()
      if (token && !topics.includes(token)) {
        setTopics([...topics, token])
      }
      e.target.value = ''
    }
  }

  /* ─────────────────────────── render ──────────────────────────────────────── */
  return (
    <div className={styles.form}>
      <h2 className={styles.title}>{initial ? 'Edit Question' : 'New Question'}</h2>

      {/* ── Step 1 — Prompt ─────────────────────────────────────────────── */}
      <div className={styles.section}>
        <label className={styles.label} htmlFor="prompt">QUESTION TEXT</label>
        <textarea
          id="prompt"
          className={styles.textarea}
          rows={4}
          value={prompt}
          onChange={e => setPrompt(e.target.value)}
        />
      </div>

      {/* ── Step 2 — Options table ──────────────────────────────────────── */}
      <div className={styles.section}>
        <label className={styles.label}>ANSWER OPTIONS</label>

        {options.map((opt, i) => (
          <div key={i} className={styles.optionRow}>
            <span className={styles.optLabel}>{String.fromCharCode(65 + i)}.</span>

            <input
              className={styles.input}
              placeholder="Option text"
              value={opt}
              onChange={e => {
                const next = [...options]
                next[i] = e.target.value
                setOptions(next)
              }}
            />

            <input
              type="checkbox"
              aria-label="Correct"
              checked={correct.includes(i)}
              onChange={() => toggleCorrect(i)}
            />

            {options.length > 2 && (
              <button
                type="button"
                className={styles.trash}
                onClick={() => removeOption(i)}
                aria-label="Delete option"
              >
                🗑️
              </button>
            )}
          </div>
        ))}

        {options.length < 10 && (
          <button type="button" className={styles.addBtn} onClick={addOption}>
            + Add option
          </button>
        )}
      </div>

      {/* ── Step 3 — Metadata ───────────────────────────────────────────── */}
      <div className={styles.section}>
        <label className={styles.label}>DIFFICULTY</label>
        <div className={styles.chipRow}>
          {['very_low','low','medium','high'].map((id, idx) => {
            const ui = ['Very Low','Low','Medium','High'][idx]
            const map = id === 'high' ? 'hard'
                     : id === 'medium' ? 'medium'
                     : 'easy'
            return (
              <button
                key={id}
                type="button"
                className={`${styles.chip}${difficulty === map ? ' '+styles.chipActive : ''}`}
                onClick={() => setDifficulty(map)}
              >
                {ui}
              </button>
            )
          })}
        </div>
      </div>

      <div className={styles.section}>
        <label className={styles.label}>TOPICS</label>
        <input
          ref={topicInputRef}
          className={styles.input}
          placeholder="Type topic and press Enter"
          onKeyDown={handleTopicKey}
        />
        <div className={styles.chipRow}>
          {topics.map(t => (
            <span key={t} className={styles.topicChip}>
              {t}
              <button onClick={() => setTopics(topics.filter(x => x !== t))}>×</button>
            </span>
          ))}
        </div>
      </div>

      <div className={styles.section}>
        <label className={styles.label}>LEARNING OUTCOME (optional)</label>
        <textarea
          rows={2}
          className={styles.textarea}
          value={outcome}
          onChange={e => setOutcome(e.target.value)}
        />
      </div>

      {/* ── Preview ─────────────────────────────────────────────────────── */}
      <div className={styles.preview}>
        <h3 className={styles.previewTitle}>{prompt || 'Question preview…'}</h3>
        <ol className={styles.previewList}>
          {trimmedOptions.filter(Boolean).map((opt, i) => (
            <li key={i} className={correct.includes(i) ? styles.correct : ''}>
              {opt}
            </li>
          ))}
        </ol>
        <div className={styles.metaRow}>
          <span className={styles.diffTag}>{difficulty}</span>
          {topics.map(t => (
            <span key={t} className={styles.topicTag}>{t}</span>
          ))}
        </div>
      </div>

      {/* ── Footer ─────────────────────────────────────────────────────── */}
      <div className={styles.footer}>
        <button type="button" className={styles.cancel} onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className={styles.save}
          disabled={!canSave}
          onClick={() => onSave({
            prompt,
            options: trimmedOptions,
            correct,
            difficulty,
            topics,
            outcome,
          })}
        >
          Save
        </button>
      </div>
    </div>
  )
}