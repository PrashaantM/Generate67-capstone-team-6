import React, { useState } from 'react'
import { formatCorrectAnswerLabel } from './correctAnswerLabels'
import QuestionLabelPicker from './QuestionLabelPicker'
import DifficultySelector from './DifficultySelector'
import DifficultyBadge from './DifficultyBadge'
import Tooltip from '../common/Tooltip'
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
  courseId,
  onSave,
  onCancel,
}) {
  /* Whether the user has attempted to save at least once — validation
     messages stay quiet until then, then update live as fields change. */
  const [saveAttempted, setSaveAttempted] = useState(false)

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
  const [labels, setLabels] = useState(initial?.labels ?? [])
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
    questionType === 'ma'
      ? correct.length >= 2 &&
        correct.every(index =>
          index >= 0 &&
          index < trimmedOptions.length &&
          Boolean(trimmedOptions[index])
        )
      : correct.length === 1 &&
        correct.every(index =>
          index >= 0 &&
          index < trimmedOptions.length &&
          Boolean(trimmedOptions[index])
        )

  const filledAccepted = trimmedAccepted.filter((entry) => entry.text)
  const clozeBlankKeysConsistent =
    questionType !== 'cloze' ||
    filledAccepted.every((entry) => entry.blankKey) ||
    filledAccepted.every((entry) => !entry.blankKey)
  const acceptedOK = filledAccepted.length > 0 && clozeBlankKeysConsistent

  const difficultyOK = difficulty !== ''

  const canSave = isFillIn
    ? promptOK && acceptedOK && difficultyOK
    : promptOK && optionsOK && correctOK && difficultyOK

  const acceptedAnswersError = (() => {
    if (!saveAttempted || !isFillIn || acceptedOK) return null
    if (filledAccepted.length < 1) {
      return questionType === 'cloze'
        ? 'Add at least one accepted answer in the Answer field.'
        : 'Add at least one accepted answer.'
    }
    if (!clozeBlankKeysConsistent) {
      return 'Cloze blank keys must be set on all accepted answers, or on none of them.'
    }
    return 'Add at least one accepted answer.'
  })()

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

    // MC and TF are single-correct; MA keeps multi-select checkboxes.
    if (questionType === 'mc' || questionType === 'tf') {
      setCorrect([index])
      return
    }

    setCorrect(current =>
      current.includes(index)
        ? current.filter(correctIndex => correctIndex !== index)
        : [...current, index].sort((a, b) => a - b)
    )
  }

  function toggleDifficulty (value) {
    setDifficulty(current => (current === value ? '' : value))
  }

  /* Save */
  function handleSave () {
    setSaveAttempted(true)

    if (!canSave) return

    onSave({
      prompt: normalizedPrompt,
      questionType,
      options: trimmedOptions,
      correct,
      acceptedAnswers: filledAccepted,
      difficulty,
      labels,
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
      className={`${styles.form} ${styles.formWide}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="question-form-title"
    >
      <h2 id="question-form-title" className={styles.title}>
        {initial
          ? `Edit Question${initial.questionId ? ` ${initial.questionId}` : ''}`
          : 'Create Question'}
      </h2>

      <div className={styles.formGrid}>
        <div className={styles.formMain}>
          <div className={styles.questionColumn}>
            <div className={styles.section}>
              <label className={styles.label} htmlFor="question-type">
                QUESTION TYPE
              </label>
              <select
                id="question-type"
                className={styles.select}
                value={
                  questionType === 'ma' || questionType === 'tf'
                    ? questionType
                    : questionType === 'short_answer' || questionType === 'cloze'
                      ? questionType
                      : 'mc'
                }
                onChange={(event) => {
                  const nextType = event.target.value
                  const wasFillIn =
                    questionType === 'short_answer' || questionType === 'cloze'
                  const nextIsFillIn =
                    nextType === 'short_answer' || nextType === 'cloze'
                  setQuestionType(nextType)
                  setSaveAttempted(false)
                  // Only reset accepted answers when entering fill-in from MC/MA/TF.
                  // Switching SA↔cloze (or staying in fill-in) keeps what the user typed.
                  if (nextIsFillIn && !wasFillIn) {
                    setAcceptedAnswers([{ text: '', blankKey: '' }])
                  }
                  if (nextType === 'tf') {
                    setOptions(['True', 'False'])
                    setCorrect([0])
                  }
                }}
              >
                <option value="mc">Multiple choice</option>
                <option value="ma">Multi-select</option>
                <option value="tf">True / False</option>
                <option value="short_answer">Short answer</option>
                <option value="cloze">Cloze / fill-in-the-blank</option>
              </select>
              {isFillIn && (
                <p className={styles.helpText}>
                  Stored in the question bank now. Paper/OMR exam construction
                  stays MC-only until typed grading ships.
                </p>
              )}
              {questionType === 'tf' && (
                <p className={styles.helpText}>
                  True/False options are fixed. Mark the correct statement below.
                </p>
              )}
              {questionType === 'ma' && (
                <p className={styles.helpText}>
                  Select every option that should be marked correct.
                </p>
              )}
            </div>

            {/* Question */}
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
                aria-invalid={saveAttempted && !promptOK}
                autoFocus
              />

              {saveAttempted && promptMissing && (
                <p className={styles.error} role="alert">
                  Question text is required.
                </p>
              )}

              {saveAttempted && promptTooLong && (
                <p className={styles.error} role="alert">
                  Question text cannot exceed 5,000 characters.
                </p>
              )}

              <div className={styles.counter}>
                {prompt.length} / 5000 characters
              </div>
            </div>

            {/* Answer options (MC) or accepted answers (short_answer / cloze) */}
            {isFillIn ? (
              <div className={`${styles.section} ${styles.fillInAnswers}`}>
                <label className={styles.label}>
                  ACCEPTED ANSWERS
                </label>
                <p className={styles.helpText}>
                  {questionType === 'cloze'
                    ? 'Type the answer text in the wide field. Leave Blank key empty for a single blank; use a, b, … only for multi-blank cloze.'
                    : 'Add each accepted synonym (e.g. Paris, paris).'}
                </p>
                {questionType === 'cloze' && (
                  <div className={styles.acceptedHeader} aria-hidden="true">
                    <span>Answer</span>
                    <span>Blank</span>
                    <span />
                  </div>
                )}
                {acceptedAnswers.map((entry, index) => (
                  <div
                    key={index}
                    className={
                      questionType === 'cloze'
                        ? `${styles.acceptedRow} ${styles.acceptedRowCloze}`
                        : styles.acceptedRow
                    }
                  >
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
                    {questionType === 'cloze' && (
                      <input
                        className={`${styles.input} ${styles.blankKeyInput}`}
                        placeholder="a"
                        maxLength={8}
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
                    <button
                      type="button"
                      className={styles.trashButton}
                      onClick={() =>
                        setAcceptedAnswers((current) =>
                          current.length <= 1
                            ? current
                            : current.filter((_, i) => i !== index)
                        )
                      }
                      aria-label={`Remove accepted answer ${index + 1}`}
                      disabled={acceptedAnswers.length <= 1}
                    >
                      <TrashIcon />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className={styles.addButton}
                  onClick={() =>
                    setAcceptedAnswers((current) => [
                      ...current,
                      { text: '', blankKey: '' },
                    ])
                  }
                >
                  + Add accepted answer
                </button>
                {acceptedAnswersError && (
                  <p className={styles.error} role="alert">
                    {acceptedAnswersError}
                  </p>
                )}
              </div>
            ) : (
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
                        saveAttempted && !trimmedOptions[index]
                      }
                      readOnly={questionType === 'tf'}
                      onChange={event =>
                        updateOption(index, event.target.value)
                      }
                    />

                    <div className={styles.correctControls}>
                      <input
                        type={questionType === 'ma' ? 'checkbox' : 'radio'}
                        name={
                          questionType === 'ma'
                            ? undefined
                            : 'question-correct-option'
                        }
                        checked={correct.includes(index)}
                        disabled={!trimmedOptions[index]}
                        onChange={() => toggleCorrect(index)}
                        aria-label={`Mark option ${label} as correct`}
                      />
                    </div>

                    {questionType !== 'tf' && (
                    <Tooltip
                      content={
                        cannotDelete
                          ? 'A question must have at least two options'
                          : `Delete option ${label}`
                      }
                    >
                      <button
                        type="button"
                        className={styles.trashButton}
                        disabled={cannotDelete}
                        onClick={() => removeOption(index)}
                        aria-label={`Delete option ${label}`}
                      >
                        <TrashIcon />
                      </button>
                    </Tooltip>
                    )}
                    {questionType === 'tf' && <span />}
                  </div>
                )
              })}

              {questionType !== 'tf' && options.length < 26 && (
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

              {saveAttempted && !allOptionsFilled && (
                <p className={styles.error} role="alert">
                  Every answer option must contain text.
                </p>
              )}

              {saveAttempted && !optionsUnique && (
                <p className={styles.error} role="alert">
                  Answer options must be unique.
                </p>
              )}

              {saveAttempted && !correctOK && (
                <p className={styles.error} role="alert">
                  {questionType === 'ma'
                    ? 'Select at least two non-empty correct answers.'
                    : 'Select exactly one non-empty correct answer.'}
                </p>
              )}
            </div>
            )}
          </div>

          <div className={styles.metaColumn}>
            {/* Metadata */}
            <div className={styles.card}>
              <label className={styles.label}>
                DIFFICULTY
              </label>

              <DifficultySelector
                value={difficulty}
                onChange={toggleDifficulty}
                ariaLabel="Difficulty"
              />

              <div className={styles.errorSlot}>
                {saveAttempted && !difficultyOK && (
                  <p className={styles.error} role="alert">
                    Select a difficulty.
                  </p>
                )}
              </div>
            </div>

            <div className={styles.card}>
              <label className={styles.label}>
                LABELS
              </label>

              <QuestionLabelPicker
                courseId={courseId}
                value={labels}
                onChange={setLabels}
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
        </div>

        <div className={styles.previewColumn}>
          <div className={`${styles.card} ${styles.previewCard}`}>
            <h3 className={styles.previewCardTitle}>
              PREVIEW
            </h3>

            <div className={styles.previewRecap}>
              <span>
                Difficulty:{' '}
                <DifficultyBadge difficulty={difficulty}>
                  {difficulty ? difficulty.toUpperCase() : 'NONE'}
                </DifficultyBadge>
              </span>
              <span>
                Status: <strong>{status.toUpperCase()}</strong>
              </span>
            </div>

            <div className={styles.previewRecap}>
              <span>
                Type:{' '}
                <strong>
                  {questionType === 'short_answer'
                    ? 'SHORT ANSWER'
                    : questionType === 'cloze'
                      ? 'CLOZE'
                      : questionType === 'tf'
                        ? 'TRUE / FALSE'
                        : questionType === 'ma'
                          ? 'MULTI-SELECT'
                          : 'MULTIPLE CHOICE'}
                </strong>
              </span>
              <span>
                Labels:{' '}
                <strong>
                  {labels.length > 0 ? labels.map(label => label.name).join(', ') : 'NONE'}
                </strong>
              </span>
            </div>

            <div className={styles.previewBody}>
              <p className={styles.previewQuestion}>
                {normalizedPrompt}
              </p>

              {isFillIn ? (
                <div className={styles.previewOptions}>
                  {filledAccepted.map((entry, index) => (
                    <div key={index} className={styles.previewOption}>
                      <span className={styles.previewLetter}>
                        {entry.blankKey ? `${entry.blankKey}:` : '•'}
                      </span>
                      <span>{entry.text}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <>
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
                </>
              )}
            </div>
          </div>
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
          onClick={handleSave}
        >
          Save to Bank
        </button>
      </div>
    </div>
  )
}
