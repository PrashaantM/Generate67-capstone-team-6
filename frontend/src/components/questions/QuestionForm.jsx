import { useState } from 'react'
import styles from './QuestionForm.module.css'

export default function QuestionForm ({ initial = null, onSave, onCancel }) {
  /* ------------------------------------------------ state */
  const [prompt, setPrompt]         = useState(initial?.prompt  ?? '')
  const [options, setOptions]       = useState(initial?.options ?? ['', ''])
  const [correct, setCorrect]       = useState(initial?.correct ?? [])
  const [difficulty, setDifficulty] = useState(initial?.difficulty ?? 'medium')
  const [topic, setTopic]           = useState(initial?.topic   ?? '')
  const [outcome, setOutcome]       = useState(initial?.outcome ?? '')

  /* ------------------------------------------------ helpers */
  function addOption () {
    setOptions([...options, ''])
  }

  /* ------------------------------------------------ render */
  return (
    <div className={styles.form}>
      <h2 className={styles.title}>{initial ? 'Edit Question' : 'New Question'}</h2>

      {/* ── Step 1 — prompt ─────────────────────────────────────── */}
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

      {/* ── Step 2 — options ────────────────────────────────────── */}
      <div className={styles.section}>
        <label className={styles.label}>ANSWER OPTIONS</label>
        {options.map((opt, i) => (
          <input
            key={i}
            className={styles.input}
            placeholder={`Option ${String.fromCharCode(65 + i)}`}
            value={opt}
            onChange={e => {
              const next = [...options]
              next[i] = e.target.value
              setOptions(next)
            }}
          />
        ))}
        <button type="button" className={styles.addBtn} onClick={addOption}>
          + Add option
        </button>
      </div>

      {/* ── footer ──────────────────────────────────────────────── */}
      <div className={styles.footer}>
        <button type="button" className={styles.cancel} onClick={onCancel}>Cancel</button>
        <button
          type="button"
          className={styles.save}
          onClick={() => onSave({ prompt, options, correct, difficulty, topic, outcome })}
        >
          Save
        </button>
      </div>
    </div>
  )
}