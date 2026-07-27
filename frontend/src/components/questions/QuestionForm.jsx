import React, { useState } from 'react'
import { formatCorrectAnswerLabel } from './correctAnswerLabels'
import styles from './QuestionForm.module.css'

function TrashIcon () {
  return (
    <svg
      viewBox="0 0 24 24"
      width="17"
      height="17"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M19 6l-1 14H6L5 6" />
      <path d="M10 11v5M14 11v5" />
    </svg>
  )
}

export default function QuestionForm ({
  initial = null,
  onSave,
  onCancel,
}) {
  /* Wizard state */
  const [step, setStep] = useState(1)
  const [stepOneAttempted, setStepOneAttempted] = useState(false)
  const [stepTwoAttempted, setStepTwoAttempted] = useState(false)

  /* Form state */
  const [questionType, setQuestionType] = useState(
    initial?.questionType ?? 'mc'
  )
  const [prompt, setPrompt] = useState(initial?.prompt ?? '')
  const [options, setOptions] = useState(
    initial?.options ?? ['', '', '', '']
  )
  const [correct, setCorrect] = useState(initial?.correct ?? [])
  const [acceptedAnswers, setAcceptedAnswers] = useState(
    initial?.acceptedAnswers ?? [{ text: '', blankKey: '' }]
  )
  const [difficulty, setDifficulty] = useState(
    initial?.difficulty ?? ''
  )
  const [topic, setTopic] = useState(initial?.topic ?? '')
  const [outcome, setOutcome] = useState(initial?.outcome ?? '')
  const [status, setStatus] = useState(initial?.status ?? 'active')

  const isFillIn =
    questionType === 'short_answer' || questionType === 'cloze'

  /* Validation */
  const normalizedPrompt = prompt.trim()
  const trimmedOptions = options.map(option => option.trim())
  const normalizedOptions = trimmedOptions.map(option =>
    option.toLowerCase()
  )
  const trimmedAccepted = acceptedAnswers.map((entry) => ({
    text: (entry.text || '').trim(),
    blankKey: (entry.blankKey || '').trim(),
  }))

  const promptMissing = normalizedPrompt.length === 0
  const promptTooLong = prompt.length > 5000
  const promptOK = !promptMissing && !promptTooLong

  const optionCountOK = options.length >= 2 && options.length <= 26
  const allOptionsFilled = trimmedOptions.every(Boolean)
  const optionsUnique =
    new Set(normalizedOptions).size === normalizedOptions.length

  const optionsOK =
    optionCountOK &&
    allOptionsFilled &&
    optionsUnique

  const correctOK =
    correct.length > 0 &&
    correct.every(index =>
      index >= 0 &&
      index < trimmedOptions.length &&
      Boolean(trimmedOptions[index])
    )

  const acceptedOK =
    trimmedAccepted.some((entry) => entry.text) &&
    trimmedAccepted
      .filter((entry) => entry.text)
      .every((entry) =>
        questionType !== 'cloze' || Boolean(entry.blankKey) || trimmedAccepted.filter((e) => e.text).every((e) => !e.blankKey)
      )

  const difficultyOK = difficulty !== ''

  const canSave = isFillIn
    ? promptOK && acceptedOK && difficultyOK
    : promptOK && optionsOK && correctOK && difficultyOK

  /* Navigation */
  function continueToOptions () {
    setStepOneAttempted(true)

    if (!promptOK) return
    if (isFillIn) {
      setStep(3)
      return
    }
    setStep(2)
  }

  function continueToMetadata () {
    setStepTwoAttempted(true)

    if (isFillIn) {
      if (acceptedOK) setStep(3)
      return
    }

    if (optionsOK && correctOK) {
      setStep(3)
    }
  }

  /* Option helpers */
  function addOption () {
    if (options.length >= 26) return
    setOptions(current => [...current, ''])
  }

  function updateOption (index, value) {
    setOptions(current =>
      current.map((option, optionIndex) =>
        optionIndex === index ? value : option
      )
    )

    if (!value.trim()) {
      setCorrect(current =>
        current.filter(correctIndex => correctIndex !== index)
      )
    }
  }

  function removeOption (index) {
    if (options.length <= 2) return

    setOptions(current =>
      current.filter((_, optionIndex) => optionIndex !== index)
    )

    setCorrect(current =>
      current
        .filter(correctIndex => correctIndex !== index)
        .map(correctIndex =>
          correctIndex > index ? correctIndex - 1 : correctIndex
        )
    )
  }

  function toggleCorrect (index) {
    if (!trimmedOptions[index]) return

    setCorrect(current =>
      current.includes(index)
        ? current.filter(correctIndex => correctIndex !== index)
        : [...current, index].sort((a, b) => a - b)
    )
  }



  /* Save */
  function handleSave () {
    if (!canSave) {
      setStepOneAttempted(true)
      setStepTwoAttempted(true)
      return
    }

    onSave({
      prompt: normalizedPrompt,
      questionType,
      options: trimmedOptions,
      correct,
      acceptedAnswers: trimmedAccepted.filter((entry) => entry.text),
      difficulty,
      topic: topic.trim(),
      outcome: outcome.trim(),
      status,
    })
  }

  const previewOptions = trimmedOptions.map((text, index) => ({
    text,
    index,
  }))

  const correctAnswerLabel = formatCorrectAnswerLabel(correct)
  const hasCorrectSelection = correct.length > 0

  return (
    <div
      className={`${styles.form}${step === 3 ? ` ${styles.formWide}` : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="question-form-title"
    >
      <h2 id="question-form-title" className={styles.title}>
        {initial
          ? `Edit Question${initial.questionId ? ` ${initial.questionId}` : ''}`
          : 'Create Question'}
      </h2>

      {/* Step 1: question text */}
      {step === 1 && (
        <>
          <div className={styles.section}>
            <label className={styles.label} htmlFor="question-type">
              QUESTION TYPE
            </label>
            <select
              id="question-type"
              className={styles.select}
              value={questionType}
              onChange={(event) => setQuestionType(event.target.value)}
            >
              <option value="mc">Multiple choice / multi-select</option>
              <option value="short_answer">Short answer</option>
              <option value="cloze">Cloze / fill-in-the-blank</option>
            </select>
            {(questionType === 'short_answer' || questionType === 'cloze') && (
              <p className={styles.hint}>
                Stored in the question bank now. Paper/OMR exam construction
                stays MC-only until typed grading ships.
              </p>
            )}
          </div>

          <div className={styles.section}>
            <label className={styles.label} htmlFor="prompt">
              QUESTION TEXT
            </label>

            <textarea
              id="prompt"
              rows={5}
              className={styles.textarea}
              maxLength={5000}
              value={prompt}
              onChange={event => setPrompt(event.target.value)}
              aria-invalid={stepOneAttempted && !promptOK}
              autoFocus
            />

            {stepOneAttempted && promptMissing && (
              <p className={styles.error} role="alert">
                Question text is required.
              </p>
            )}

            {stepOneAttempted && promptTooLong && (
              <p className={styles.error} role="alert">
                Question text cannot exceed 5,000 characters.
              </p>
            )}

            <div className={styles.counter}>
              {prompt.length} / 5000 characters
            </div>
          </div>

          <div className={styles.footer}>
            <button
              type="button"
              className={styles.secondary}
              onClick={onCancel}
            >
              Cancel
            </button>

            <button
              type="button"
              className={styles.primary}
              onClick={continueToOptions}
            >
              Done
            </button>
          </div>
        </>
      )}

      {/* Step 2: answer options */}
      {step === 2 && (
        <>
          <div className={styles.collapsedQuestion}>
            <div>
              <span className={styles.collapsedTitle}>
                Question Text
              </span>
              <span className={styles.collapsedText}>
                {normalizedPrompt.replace(/\s+/g, ' ')}
              </span>
            </div>

            <button
              type="button"
              className={styles.editButton}
              onClick={() => setStep(1)}
              aria-label="Edit question text"
            >
              Edit
            </button>
          </div>

          <div className={styles.section}>
            <label className={styles.label}>
              ANSWER OPTIONS
            </label>

            <div className={styles.optionsHeader}>
              <span />
              <span />
              <span className={styles.correctColumnLabel}>Correct</span>
              <span />
            </div>

            {options.map((option, index) => {
              const label = String.fromCharCode(65 + index)
              const cannotDelete = options.length <= 2

              return (
                <div
                  key={index}
                  className={`${styles.optionRow}${
                    correct.includes(index)
                      ? ` ${styles.selectedOption}`
                      : ''
                  }`}
                >
                  <span className={styles.optionLabel}>
                    {label}
                  </span>

                  <input
                    className={styles.input}
                    placeholder="Option text"
                    value={option}
                    aria-label={`Option ${label}`}
                    aria-invalid={
                      stepTwoAttempted && !trimmedOptions[index]
                    }
                    onChange={event =>
                      updateOption(index, event.target.value)
                    }
                  />

                  <div className={styles.correctControls}>
                    <input
                      type="checkbox"
                      checked={correct.includes(index)}
                      disabled={!trimmedOptions[index]}
                      onChange={() => toggleCorrect(index)}
                      aria-label={`Mark option ${label} as correct`}
                    />
                  </div>

                  <button
                    type="button"
                    className={styles.trashButton}
                    disabled={cannotDelete}
                    title={
                      cannotDelete
                        ? 'A question must have at least two options'
                        : `Delete option ${label}`
                    }
                    onClick={() => removeOption(index)}
                    aria-label={`Delete option ${label}`}
                  >
                    <TrashIcon />
                  </button>
                </div>
              )
            })}

            {options.length < 26 && (
              <button
                type="button"
                className={styles.addButton}
                onClick={addOption}
              >
                + Add option
              </button>
            )}

            {options.length === 26 && (
              <p className={styles.helpText}>
                Maximum of 26 answer options reached.
              </p>
            )}

            <p
              className={`${styles.correctAnswerLabel}${
                hasCorrectSelection ? ` ${styles.correctAnswerLabelActive}` : ''
              }`}
              role="status"
              aria-live="polite"
            >
              {correctAnswerLabel}
            </p>

            {stepTwoAttempted && !allOptionsFilled && (
              <p className={styles.error} role="alert">
                Every answer option must contain text.
              </p>
            )}

            {stepTwoAttempted && !optionsUnique && (
              <p className={styles.error} role="alert">
                Answer options must be unique.
              </p>
            )}

            {stepTwoAttempted && !correctOK && (
              <p className={styles.error} role="alert">
                Select at least one non-empty correct answer.
              </p>
            )}
          </div>

          <div className={styles.footer}>
            <button
              type="button"
              className={styles.secondary}
              onClick={() => setStep(1)}
            >
              Back
            </button>

            <button
              type="button"
              className={styles.primary}
              onClick={continueToMetadata}
            >
              Next
            </button>
          </div>
        </>
      )}

      {/* Step 3: metadata and preview */}
      {step === 3 && (
        <>
          {isFillIn && (
            <div className={styles.section}>
              <label className={styles.label}>
                ACCEPTED ANSWERS
              </label>
              {acceptedAnswers.map((entry, index) => (
                <div key={index} className={styles.acceptedRow}>
                  {questionType === 'cloze' && (
                    <input
                      className={styles.input}
                      placeholder="Blank key (e.g. a)"
                      value={entry.blankKey}
                      onChange={(event) => {
                        const value = event.target.value
                        setAcceptedAnswers((current) =>
                          current.map((row, i) =>
                            i === index ? { ...row, blankKey: value } : row
                          )
                        )
                      }}
                      aria-label={`Blank key ${index + 1}`}
                    />
                  )}
                  <input
                    className={styles.input}
                    placeholder="Accepted answer text"
                    value={entry.text}
                    onChange={(event) => {
                      const value = event.target.value
                      setAcceptedAnswers((current) =>
                        current.map((row, i) =>
                          i === index ? { ...row, text: value } : row
                        )
                      )
                    }}
                    aria-label={`Accepted answer ${index + 1}`}
                  />
                  <button
                    type="button"
                    className={styles.iconButton}
                    onClick={() =>
                      setAcceptedAnswers((current) =>
                        current.length <= 1
                          ? current
                          : current.filter((_, i) => i !== index)
                      )
                    }
                    aria-label={`Remove accepted answer ${index + 1}`}
                  >
                    <TrashIcon />
                  </button>
                </div>
              ))}
              <button
                type="button"
                className={styles.secondary}
                onClick={() =>
                  setAcceptedAnswers((current) => [
                    ...current,
                    { text: '', blankKey: '' },
                  ])
                }
              >
                Add accepted answer
              </button>
              {!acceptedOK && (
                <p className={styles.error} role="alert">
                  Add at least one accepted answer
                  {questionType === 'cloze'
                    ? ' (use blank keys for multi-blank cloze)'
                    : ''}
                  .
                </p>
              )}
            </div>
          )}

          <div className={styles.stepThreeGrid}>
            <div className={styles.stepThreeLeft}>
              <div className={styles.card}>
                <label className={styles.label}>
                  DIFFICULTY
                </label>

                <div className={styles.difficultySegments}>
                  {['easy', 'medium', 'hard'].map(value => (
                    <button
                      key={value}
                      type="button"
                      className={`${styles.difficultySegment}${
                        difficulty === value
                          ? ` ${styles.difficultySegmentActive}`
                          : ''
                      }`}
                      onClick={() =>
                        setDifficulty(current =>
                          current === value ? '' : value
                        )
                      }
                    >
                      {value[0].toUpperCase() + value.slice(1)}
                    </button>
                  ))}
                </div>

                <div className={styles.errorSlot}>
                  {!difficultyOK && (
                    <p className={styles.error} role="alert">
                      Select a difficulty.
                    </p>
                  )}
                </div>
              </div>

              <div className={styles.cardRow}>
                <div className={styles.card}>
                  <label className={styles.label} htmlFor="topic">
                    TOPIC (OPTIONAL)
                  </label>

                  <input
                    id="topic"
                    className={styles.input}
                    value={topic}
                    maxLength={100}
                    onChange={event => setTopic(event.target.value)}
                  />

                  <div className={styles.errorSlot} />
                </div>

                <div className={styles.card}>
                  <label className={styles.label} htmlFor="status">
                    STATUS
                  </label>

                  <select
                    id="status"
                    className={styles.select}
                    value={status}
                    onChange={event => setStatus(event.target.value)}
                  >
                    <option value="active">Active</option>
                    <option value="draft">Draft</option>
                  </select>

                  <div className={styles.errorSlot} />
                </div>
              </div>

              <div className={styles.card}>
                <label className={styles.label} htmlFor="outcome">
                  LEARNING OUTCOME (OPTIONAL)
                </label>

                <textarea
                  id="outcome"
                  rows={5}
                  maxLength={255}
                  className={styles.textarea}
                  value={outcome}
                  onChange={event =>
                    setOutcome(event.target.value)
                  }
                />

                <div className={styles.errorSlot} />
              </div>
            </div>

            <div className={styles.stepThreeRight}>
              <div className={`${styles.card} ${styles.previewCard}`}>
                <h3 className={styles.previewCardTitle}>
                  PREVIEW
                </h3>

                <div className={styles.previewRecap}>
                  <span>
                    Difficulty: <strong>{difficulty ? difficulty.toUpperCase() : 'NONE'}</strong>
                  </span>
                  <span>
                    Status: <strong>{status.toUpperCase()}</strong>
                  </span>
                </div>

                <div className={styles.previewRecap}>
                  <span>
                    Topic: <strong>{topic.trim() || 'NONE'}</strong>
                  </span>
                </div>

                <div className={styles.previewBody}>
                  <p className={styles.previewQuestion}>
                    {normalizedPrompt}
                  </p>

                  <p
                    className={`${styles.correctAnswerLabel} ${styles.previewCorrectAnswerLabel}${
                      hasCorrectSelection ? ` ${styles.correctAnswerLabelActive}` : ''
                    }`}
                    role="status"
                  >
                    {correctAnswerLabel}
                  </p>

                  <div className={styles.previewOptions}>
                    {previewOptions.map(({ text, index }) => (
                      <div
                        key={index}
                        className={`${styles.previewOption}${
                          correct.includes(index)
                            ? ` ${styles.correctOption}`
                            : ''
                        }`}
                      >
                        <span className={styles.previewLetter}>
                          {String.fromCharCode(65 + index)}.
                        </span>

                        <span>{text}</span>

                        {correct.includes(index) && (
                          <span className={styles.correctMark}>
                            ✓
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className={styles.footer}>
            <button
              type="button"
              className={styles.secondary}
              onClick={() => setStep(2)}
            >
              Back
            </button>

            <button
              type="button"
              className={styles.primary}
              disabled={!canSave}
              onClick={handleSave}
            >
              Save to Bank
            </button>
          </div>
        </>
      )}
    </div>
  )
}