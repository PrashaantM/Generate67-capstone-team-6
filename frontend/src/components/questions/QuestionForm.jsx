import { useState, useRef } from 'react'
import styles from './QuestionForm.module.css'

export default function QuestionForm ({ initial = null, onSave, onCancel }) {
  /* ────────── state ────────── */
  const [step, setStep]           = useState(1)                        // 1 ▸ 2 ▸ 3
  const [prompt, setPrompt]       = useState(initial?.prompt ?? '')
  const [options, setOptions]     = useState(initial?.options ?? ['', '', '', ''])
  const [correct, setCorrect]     = useState(initial?.correct ?? [])
  const [difficulty, setDifficulty] = useState(initial?.difficulty ?? '')
  const [topics, setTopics]       = useState(initial?.topics ?? [])
  const [outcome, setOutcome]     = useState(initial?.outcome ?? '')

  const topicInputRef = useRef(null)

  /* ────────── validation flags ────────── */
  const trimmedOptions = options.map(o => o.trim())
  const promptOK       = prompt.trim().length > 0
  const optionsOK      = trimmedOptions.filter(Boolean).length >= 2
  const correctOK      = correct.length > 0
  const metaOK         = difficulty !== ''

  const canStep2 = promptOK
  const canStep3 = optionsOK && correctOK
  const canSave  = promptOK && optionsOK && correctOK && metaOK

  /* ────────── helpers ────────── */
  function addOption () {
    if (options.length >= 26) return
    setOptions([...options, ''])
  }

  function removeOption (idx) {
    const nextOpts = options.filter((_, i) => i !== idx)
    setOptions(nextOpts)
    setCorrect(
      correct
        .filter(c => c !== idx)
        .map(c => (c > idx ? c - 1 : c))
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

  /* ────────── render ────────── */
  return (
    <div className={styles.form} role="dialog" aria-modal="true">
      <h2 className={styles.title}>
        {initial ? 'Edit Question' : 'New Question'}
      </h2>

      {/* ————————— STEP 1 — Question text ————————— */}
      {step === 1 && (
        <>
          <div className={styles.section}>
            <label htmlFor="prompt" className={styles.label}>QUESTION TEXT</label>
            <textarea
              id="prompt"
              className={styles.textarea}
              rows={4}
              value={prompt}
              onChange={e => setPrompt(e.target.value)}
            />
            <div className={styles.counter}>{prompt.length}/10000</div>
          </div>

          <div className={styles.footer}>
            <button className={styles.cancel} onClick={onCancel}>Cancel</button>
            <button
              className={styles.primary}
              disabled={!canStep2}
              onClick={() => setStep(2)}
            >
              Done
            </button>
          </div>
        </>
      )}

      {/* ————————— STEP 2 — Options table ————————— */}
      {step === 2 && (
        <>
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
                  aria-label="Correct answer"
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

            {options.length < 26 && (
              <button type="button" className={styles.addBtn} onClick={addOption}>
                + Add option
              </button>
            )}
          </div>

          <div className={styles.footer}>
            <button className={styles.back} onClick={() => setStep(1)}>Back</button>
            <button
              className={styles.primary}
              disabled={!canStep3}
              onClick={() => setStep(3)}
            >
              Next
            </button>
          </div>
        </>
      )}

      {/* ————————— STEP 3 — Metadata & preview ————————— */}
      {step === 3 && (
        <>
          {/* difficulty */}
          <div className={styles.section}>
            <label className={styles.label}>DIFFICULTY</label>
            <div className={styles.chipRow}>
              {['very_easy','easy','medium','hard','very_hard'].map(id => (
                <button
                  key={id}
                  type="button"
                  className={`${styles.chip}${difficulty === id ? ' '+styles.chipActive : ''}`}
                  onClick={() => setDifficulty(id)}
                  disabled={id === 'very_easy' || id === 'very_hard'}
                >
                  {id.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>

          {/* topics */}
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
                  <button
                    className={styles.topicRemove}
                    onClick={() => setTopics(topics.filter(x => x !== t))}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          </div>

          {/* learning outcome */}
          <div className={styles.section}>
            <label className={styles.label}>LEARNING OUTCOME (optional)</label>
            <textarea
              rows={2}
              className={styles.textarea}
              value={outcome}
              onChange={e => setOutcome(e.target.value)}
            />
          </div>

          {/* preview */}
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
              {difficulty && <span className={styles.diffTag}>{difficulty}</span>}
              {topics.map(t => (
                <span key={t} className={styles.topicTag}>{t}</span>
              ))}
            </div>
          </div>

          <div className={styles.footer}>
            <button className={styles.back} onClick={() => setStep(2)}>Back</button>
            <button
              className={styles.primary}
              disabled={!canSave}
              onClick={() =>
                onSave({
                  prompt,
                  options: trimmedOptions,
                  correct,
                  difficulty,
                  topics,
                  outcome,
                })
              }
            >
              Save to Bank
            </button>
          </div>
        </>
      )}
    </div>
  )
}