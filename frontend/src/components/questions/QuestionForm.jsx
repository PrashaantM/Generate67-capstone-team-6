import { useState } from 'react'
import styles from './QuestionForm.module.css'

export default function QuestionForm ({ initial = null, onSave, onCancel }) {
  /* ------------------------------------------------ state */
  const [prompt,   setPrompt]   = useState(initial?.prompt  ?? '')
  const [options,  setOptions]  = useState(initial?.options ?? ['', ''])
  const [correct,  setCorrect]  = useState(initial?.correct ?? [])
  const [difficulty, setDifficulty] = useState(initial?.difficulty ?? 'medium')
  const [topic,    setTopic]    = useState(initial?.topic   ?? '')
  const [outcome,  setOutcome]  = useState(initial?.outcome ?? '')

  /* ------------------------------------------------ derived */
  const trimmedOptions = options.map(o => o.trim())
  const canSave =
    prompt.trim() &&
    trimmedOptions.filter(Boolean).length >= 2 &&
    correct.length > 0

  /* ------------------------------------------------ helpers */
  function addOption () {
    if (options.length >= 10) return
    setOptions([...options, ''])
  }

  function removeOption (idx) {
    const nextOpts = options.filter((_, i) => i !== idx)
    setOptions(nextOpts)
    setCorrect(
      correct
        .filter(c => c !== idx)            // drop if that one was correct
        .map(c => (c > idx ? c - 1 : c))   // shift indices after the gap
    )
  }

  function toggleCorrect (idx) {
    setCorrect(
      correct.includes(idx)
        ? correct.filter(c => c !== idx)
        : [...correct, idx]
    )
  }

  /* ------------------------------------------------ render */
  return (
    <div className={styles.form}>
      <h2 className={styles.title}>{initial ? 'Edit Question' : 'New Question'}</h2>

      {/* ── Step 1 — prompt ───────────────────────────────────── */}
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

      {/* ── Step 2 — options table ────────────────────────────── */}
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

      {/* ── footer ────────────────────────────────────────────── */}
      <div className={styles.footer}>
        <button type="button" className={styles.cancel} onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className={styles.save}
          disabled={!canSave}
          onClick={() =>
            onSave({ prompt, options: trimmedOptions, correct, difficulty, topic, outcome })
          }
        >
          Save
        </button>
      </div>
    </div>
  )
}