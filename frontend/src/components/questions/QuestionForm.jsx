import React, { useEffect, useRef, useState } from 'react'
import { formatCorrectAnswerLabel } from './correctAnswerLabels'
import QuestionLabelPicker from './QuestionLabelPicker'
import DifficultySelector from './DifficultySelector'
import DifficultyBadge from './DifficultyBadge'
import Tooltip from '../common/Tooltip'
import ColumnResizer from '../common/ColumnResizer'
import useResizableSplit from '../../hooks/useResizableSplit'
import styles from './QuestionForm.module.css'

// Answer options start at a fixed A-E bubble-sheet layout; unused slots
// (e.g. D/E) can stay blank and are dropped on save. Options A-E can never
// be removed, but more can be added (up to 26) for questions that need them.
const MIN_OPTION_SLOTS = 5

function padToMinOptions (options) {
  const next = options ? [...options] : []
  while (next.length < MIN_OPTION_SLOTS) next.push('')
  return next
}

// Mirrors padToMinOptions but for the per-option "is its feedback box
// expanded" flags, which need to grow/shrink in lockstep with options/
// optionFeedback whenever a slot is added or removed.
function padBooleans (values) {
  const next = values ? [...values] : []
  while (next.length < MIN_OPTION_SLOTS) next.push(false)
  return next
}

// Grows a feedback textarea to fit its content instead of scrolling --
// called both on mount (via ref, so an existing value is sized correctly
// right away) and on every keystroke (via onChange).
function autoResizeTextarea (element) {
  if (!element) return
  element.style.height = 'auto'
  element.style.height = `${element.scrollHeight}px`
}

const MIN_FILL_IN_OPTIONS = 2
const MAX_FILL_IN_OPTIONS = 12
const MAX_CLOZE_BLANKS = 8

// Points must be a plain non-negative number: strips +/- (a native number
// input otherwise accepts a leading sign even though negative/explicit-
// positive values are meaningless here) and truncates to at most 2 decimal
// places (matching the points NUMERIC(6,2) column, which would otherwise
// silently round anything more precise).
function sanitizePointsInput (raw) {
  const withoutSigns = raw.replace(/[+-]/g, '')
  const match = withoutSigns.match(/^\d*(\.\d{0,2})?/)
  return match ? match[0] : ''
}

// Blocks +/- at the keystroke itself. A controlled <input type="number">
// reports event.target.value as '' for a not-yet-valid sequence like "+-1"
// (two sign characters in a row), and since sanitizePointsInput's onChange
// result is also '', React sees no change in the "value" prop and skips
// re-rendering the DOM node -- leaving the browser's own display of the
// invalid text in place even though state never adopted it. Stopping the
// keystroke before it lands avoids that stuck-invalid-text case entirely.
function blockPointsSignKeys (event) {
  if (event.key === '+' || event.key === '-') {
    event.preventDefault()
  }
}

function letterLabel (index) {
  return String.fromCharCode(65 + index)
}

function blankLetter (index) {
  return String.fromCharCode(97 + index)
}

// Prefer the lowest unused a-z letter so removing a middle blank
// (a,b,c → remove b → add) does not recreate a duplicate "c".
function nextUnusedBlankLetter (blanks) {
  const used = new Set((blanks || []).map((blank) => blank.letter))
  for (let i = 0; i < 26; i++) {
    const letter = blankLetter(i)
    if (!used.has(letter)) return letter
  }
  return null
}

// Cloze blanks must be referenced in the prompt (e.g. "(a)") so students
// can tell which blank maps to which answer set.
function promptReferencesBlank (promptText, letter) {
  const escaped = String(letter || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  if (!escaped) return false
  return new RegExp(`\\(\\s*${escaped}\\s*\\)`, 'i').test(promptText || '')
}

// Derive blank letters from markers already typed in the prompt, in first
// appearance order. This keeps the blank cards tied to the question text.
function extractBlankLettersFromPrompt (promptText) {
  const letters = []
  const seen = new Set()
  const matches = String(promptText || '').matchAll(/\(\s*([a-zA-Z])\s*\)/g)
  for (const match of matches) {
    const letter = match[1].toLowerCase()
    if (seen.has(letter)) continue
    seen.add(letter)
    letters.push(letter)
    if (letters.length >= MAX_CLOZE_BLANKS) break
  }
  return letters
}

function syncClozeBlanksFromLetters (letters, currentBlanks) {
  const byLetter = new Map((currentBlanks || []).map((blank) => [blank.letter, blank]))
  return (letters || []).map((letter) => {
    const existing = byLetter.get(letter)
    return existing
      ? { letter, answers: [...existing.answers] }
      : { letter, answers: defaultShortAnswerOptions() }
  })
}

function stripBlankMarkerFromPrompt (promptText, letter) {
  const escaped = String(letter || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  if (!escaped) return promptText
  return String(promptText || '')
    .replace(new RegExp(`\\(\\s*${escaped}\\s*\\)`, 'gi'), '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .trim()
}

// Inserts `(letter)` at the given cursor position (replacing any active
// selection, the same way typing a character would) instead of always
// appending to the end -- lets an instructor place the caret wherever the
// blank belongs in the sentence before clicking + Add blank. Adds a space
// on either side only where the surrounding text needs one, mirroring the
// append-only spacer logic this generalizes.
function insertBlankMarkerAtPosition (promptText, selectionStart, selectionEnd, letter) {
  const text = promptText || ''
  const start = Math.max(0, Math.min(selectionStart ?? text.length, text.length))
  const end = Math.max(start, Math.min(selectionEnd ?? start, text.length))
  const before = text.slice(0, start)
  const after = text.slice(end)
  const needsLeadingSpace = before.length > 0 && !/\s$/.test(before)
  // No space needed before punctuation that should hug the blank (a
  // period, comma, etc.) -- "(a)." reads correctly; "(a) ." doesn't.
  const needsTrailingSpace = after.length > 0 && !/^[\s.,;:!?)\]]/.test(after)
  const insertion = `${needsLeadingSpace ? ' ' : ''}(${letter})${needsTrailingSpace ? ' ' : ''}`
  return { text: `${before}${insertion}${after}`, cursor: before.length + insertion.length }
}

// Splits the prompt into word- and blank-marker segments, in prompt order
// -- the model the Fill In The Blank preview renders from, and the same
// shape moveBlankSegment reorders to move a blank within the sentence (see
// below). Word-level (not whole-text-run-level) so a blank with a long run
// of plain text on either side can still move one word at a time instead
// of only ever jumping all the way to either end of that run.
function promptToSegments (promptText) {
  const segments = []
  const text = promptText || ''
  const markerRegex = /\(([a-zA-Z])\)/g
  let lastIndex = 0
  let match
  function pushWords (run) {
    run.split(/\s+/).filter(Boolean).forEach((word) => {
      segments.push({ type: 'text', value: word })
    })
  }
  while ((match = markerRegex.exec(text))) {
    if (match.index > lastIndex) pushWords(text.slice(lastIndex, match.index))
    segments.push({ type: 'blank', letter: match[1].toLowerCase() })
    lastIndex = match.index + match[0].length
  }
  if (lastIndex < text.length) pushWords(text.slice(lastIndex))
  return segments
}

// Reconstructs a plain prompt string from word/blank segments, single-space
// separated -- moving a blank (see moveBlank) re-normalizes spacing this
// way rather than trying to preserve exactly how many spaces separated the
// original words, the same simplification stripBlankMarkerFromPrompt above
// already makes when a blank is removed.
function segmentsToPrompt (segments) {
  return segments.map((segment) => (segment.type === 'blank' ? `(${segment.letter})` : segment.value)).join(' ')
}

// Moves the blank segment at `index` one step earlier/later (direction -1
// or 1) by swapping it with whatever segment -- text or another blank --
// currently sits next to it. A no-op past either end of the sentence.
function moveBlankSegment (segments, index, direction) {
  const targetIndex = index + direction
  if (targetIndex < 0 || targetIndex >= segments.length) return segments
  const next = [...segments]
  const [moved] = next.splice(index, 1)
  next.splice(targetIndex, 0, moved)
  return next
}

function defaultShortAnswerOptions () {
  return Array.from({ length: MIN_FILL_IN_OPTIONS }, () => '')
}

function defaultClozeBlanks () {
  return [{ letter: 'a', answers: defaultShortAnswerOptions() }]
}

function shortAnswersFromInitial (acceptedAnswers) {
  const texts = (acceptedAnswers || [])
    .map((entry) => (entry?.text || '').trim())
    .filter(Boolean)
  if (texts.length === 0) return defaultShortAnswerOptions()
  if (texts.length >= MIN_FILL_IN_OPTIONS) return texts
  return [...texts, ...Array(MIN_FILL_IN_OPTIONS - texts.length).fill('')]
}

function clozeBlanksFromInitial (acceptedAnswers) {
  const groups = new Map()
  for (const entry of acceptedAnswers || []) {
    const letter = ((entry?.blankKey || 'a').trim() || 'a').toLowerCase()
    if (!groups.has(letter)) groups.set(letter, [])
    groups.get(letter).push(entry?.text || '')
  }
  if (groups.size === 0) return defaultClozeBlanks()
  return [...groups.entries()].map(([letter, answers]) => {
    const cleaned = answers.length >= MIN_FILL_IN_OPTIONS
      ? answers
      : [...answers, ...Array(MIN_FILL_IN_OPTIONS - answers.length).fill('')]
    return { letter, answers: cleaned }
  })
}

function flattenClozeBlanks (blanks) {
  const accepted = []
  for (const blank of blanks) {
    for (const text of blank.answers) {
      const trimmed = (text || '').trim()
      if (!trimmed) continue
      accepted.push({ text: trimmed, blankKey: blank.letter })
    }
  }
  return accepted
}


const COLUMN_WIDTHS_STORAGE_KEY = 'questionForm.columnWidths'
const MIN_FORM_COLUMN_WIDTH = 260
const MAX_FORM_COLUMN_WIDTH = 900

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

  // Scoped so "scroll to the first error" (see handleSave) only ever
  // searches inside this form, never some unrelated alert elsewhere on
  // the page (e.g. a notification toast).
  const formRef = useRef(null)

  // Draggable dividers between the question/settings/preview columns, same
  // shared drag-to-resize + double-click-to-reset splitter as the Courses
  // page's sidebar. The preview column always fills whatever space is left,
  // so only the question and settings columns get an explicit width.
  const questionColumnRef = useRef(null)
  const metaColumnRef = useRef(null)
  const { widths: columnWidths, resizingKey: resizingColumn, startResizing, resetWidth } =
    useResizableSplit(COLUMN_WIDTHS_STORAGE_KEY, {
      min: MIN_FORM_COLUMN_WIDTH,
      max: MAX_FORM_COLUMN_WIDTH,
    })

  // Bumped on every failed save click -- the effect below reacts to the
  // change (not to a boolean, which could stay the same across two failed
  // clicks in a row and never re-fire) and scrolls to whichever error is
  // now first in the freshly-rendered form.
  const [scrollToErrorToken, setScrollToErrorToken] = useState(0)

  // Set once from `initial` and never changes for the life of this form
  // instance -- how many exams this question is already attached to, if
  // any. Mirrors update_question's changes_exam_content check on the
  // backend (question_text/question_type/answer_options are rejected once
  // a question is exam-attached; everything else stays editable).
  const examCoverageCount = initial?.examCoverageCount ?? 0

  /* Form state */
  const [questionType, setQuestionType] = useState(
    initial?.questionType ?? 'mc'
  )
  const [prompt, setPrompt] = useState(initial?.prompt ?? '')
  // Lets + Add blank insert at the caret instead of always at the end (see
  // insertBlankAtCursor below), and lets the Fill In The Blank preview's
  // move buttons restore focus/caret after reordering a blank.
  const promptTextareaRef = useRef(null)
  const pendingCursorRef = useRef(null)
  const [options, setOptions] = useState(() =>
    questionType === 'tf'
      ? (initial?.options ?? ['True', 'False'])
      : padToMinOptions(initial?.options)
  )
  const [optionFeedback, setOptionFeedback] = useState(() =>
    questionType === 'tf'
      ? (initial?.optionFeedback ?? ['', ''])
      : padToMinOptions(initial?.optionFeedback)
  )
  // Each option's feedback box starts expanded only if it already has
  // content (e.g. editing a question that has feedback set) -- otherwise
  // collapsed behind the "Feedback ▸" toggle. Kept in sync with
  // options/optionFeedback's length everywhere those change.
  const [feedbackOpen, setFeedbackOpen] = useState(() =>
    (questionType === 'tf'
      ? (initial?.optionFeedback ?? ['', ''])
      : padToMinOptions(initial?.optionFeedback)
    ).map((text) => Boolean((text || '').trim()))
  )
  const [correct, setCorrect] = useState(initial?.correct ?? [])
  const [shortAnswerOptions, setShortAnswerOptions] = useState(() =>
    shortAnswersFromInitial(initial?.acceptedAnswers)
  )
  const [clozeBlanks, setClozeBlanks] = useState(() =>
    clozeBlanksFromInitial(initial?.acceptedAnswers)
  )
  const [difficulty, setDifficulty] = useState(
    initial?.difficulty ?? ''
  )
  const [labels, setLabels] = useState(initial?.labels ?? [])
  const [outcome, setOutcome] = useState(initial?.outcome ?? '')
  const [status, setStatus] = useState(initial?.status ?? 'active')
  // General feedback has no UI here anymore -- per-option feedback (see
  // optionFeedback above) replaces it for questions edited through this
  // form. Not state (nothing edits it), just passed through unchanged so
  // resaving a Respondus-imported question that already has general
  // feedback set doesn't silently wipe it.
  const generalFeedbackCorrect = initial?.generalFeedbackCorrect ?? ''
  const generalFeedbackIncorrect = initial?.generalFeedbackIncorrect ?? ''
  const [points, setPoints] = useState(
    initial?.points != null ? String(initial.points) : ''
  )

  // Keep cloze blank cards in sync with (a)/(b)/… markers in the prompt so
  // instructors cannot define answers for blanks the question text never shows.
  useEffect(() => {
    if (questionType !== 'cloze') return undefined
    const letters = extractBlankLettersFromPrompt(prompt)
    setClozeBlanks((current) => {
      const next = syncClozeBlanksFromLetters(letters, current)
      if (
        next.length === current.length &&
        next.every((blank, index) => blank.letter === current[index].letter)
      ) {
        return current
      }
      return next
    })
    return undefined
  }, [prompt, questionType])

  // Restores focus + caret position after a prompt change that came from
  // insertBlankAtCursor or moveBlank (see below) rather than direct typing
  // -- runs post-render, once the textarea's value has actually updated, so
  // the caret lands in the right place instead of wherever it happened to
  // be before the DOM update.
  useEffect(() => {
    if (pendingCursorRef.current == null) return
    const textarea = promptTextareaRef.current
    const cursor = pendingCursorRef.current
    pendingCursorRef.current = null
    if (!textarea) return
    textarea.focus()
    textarea.setSelectionRange(cursor, cursor)
  }, [prompt])

  // Inserts the next blank marker at wherever the caret (or selection)
  // currently is in the question text, instead of always at the end --
  // lets an instructor click into the middle of a sentence and drop the
  // blank exactly there.
  function insertBlankAtCursor (letter) {
    const textarea = promptTextareaRef.current
    const selectionStart = typeof textarea?.selectionStart === 'number' ? textarea.selectionStart : prompt.length
    const selectionEnd = typeof textarea?.selectionEnd === 'number' ? textarea.selectionEnd : prompt.length
    const { text, cursor } = insertBlankMarkerAtPosition(prompt, selectionStart, selectionEnd, letter)
    pendingCursorRef.current = cursor
    setPrompt(text)
  }

  // Moves an existing blank one step earlier/later in the sentence (see
  // moveBlankSegment) -- the Fill In The Blank preview's ‹ › buttons call
  // this so an instructor can reposition a blank without retyping the
  // question text or hunting for the right spot to cut/paste "(a)" into.
  function moveBlank (segmentIndex, direction) {
    const segments = promptToSegments(prompt)
    const moved = moveBlankSegment(segments, segmentIndex, direction)
    if (moved === segments) return
    setPrompt(segmentsToPrompt(moved))
  }

  // Runs after a failed save click (see handleSave) re-renders the form
  // with error messages visible, and scrolls to whichever [role="alert"]
  // now appears first in the DOM -- the exam-locked banner is role="status"
  // instead specifically so it can't be mistaken for a validation error here.
  useEffect(() => {
    if (scrollToErrorToken === 0) return
    const firstError = formRef.current?.querySelector('[role="alert"]')
    firstError?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [scrollToErrorToken])

  const isFillIn =
    questionType === 'short_answer' || questionType === 'cloze'

  // Backs both the Fill In The Blank preview (render) and moveBlank (event
  // handler) -- recomputed from `prompt` each render rather than kept as
  // its own state, since `prompt` (the (a)/(b)-marker text) stays the
  // single source of truth for blank position and order.
  const promptSegments = questionType === 'cloze' ? promptToSegments(prompt) : []

  /* Validation */
  const normalizedPrompt = prompt.trim()
  const trimmedOptions = options.map(option => option.trim())
  const promptMissing = normalizedPrompt.length === 0
  const promptTooLong = prompt.length > 5000
  const promptOK = !promptMissing && !promptTooLong

  const filledOptions = trimmedOptions.filter(Boolean)
  const filledOptionsNormalized = filledOptions.map(option => option.toLowerCase())
  const hasEnoughFilledOptions = filledOptions.length >= 2
  const filledOptionsUnique =
    new Set(filledOptionsNormalized).size === filledOptionsNormalized.length

  const optionsOK = hasEnoughFilledOptions && filledOptionsUnique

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

  const trimmedShortAnswers = shortAnswerOptions.map((text) => (text || '').trim())
  const filledShortAnswers = trimmedShortAnswers.filter(Boolean)
  const shortAnswersUnique =
    new Set(filledShortAnswers).size === filledShortAnswers.length
  const shortAnswerOK =
    filledShortAnswers.length >= MIN_FILL_IN_OPTIONS && shortAnswersUnique

  const clozeBlankErrors = clozeBlanks.map((blank) => {
    const filled = blank.answers.map((text) => (text || '').trim()).filter(Boolean)
    if (filled.length < MIN_FILL_IN_OPTIONS) {
      return `Blank (${blank.letter}) needs at least ${MIN_FILL_IN_OPTIONS} possible answers.`
    }
    if (new Set(filled).size !== filled.length) {
      return `Blank (${blank.letter}) has duplicate answers.`
    }
    return null
  })
  const clozeLetters = clozeBlanks.map((blank) => blank.letter)
  const clozeLettersUnique = new Set(clozeLetters).size === clozeLetters.length
  const clozePromptGaps = clozeLetters.filter(
    (letter) => !promptReferencesBlank(normalizedPrompt, letter)
  )
  const clozeOK =
    clozeBlanks.length >= 1 &&
    clozeLettersUnique &&
    clozeBlankErrors.every((error) => error == null) &&
    clozePromptGaps.length === 0

  const filledAccepted =
    questionType === 'cloze'
      ? flattenClozeBlanks(clozeBlanks)
      : filledShortAnswers.map((text) => ({ text, blankKey: '' }))

  const acceptedOK = questionType === 'cloze' ? clozeOK : shortAnswerOK

  const difficultyOK = difficulty !== ''

  const trimmedPoints = points.trim()
  const pointsValue = trimmedPoints === '' ? null : Number(trimmedPoints)
  const pointsOK = trimmedPoints === '' || (Number.isFinite(pointsValue) && pointsValue >= 0)

  const canSave = isFillIn
    ? promptOK && acceptedOK && difficultyOK && pointsOK
    : promptOK && optionsOK && correctOK && difficultyOK && pointsOK

  const acceptedAnswersError = (() => {
    if (!saveAttempted || !isFillIn || acceptedOK) return null
    if (questionType === 'short_answer') {
      if (filledShortAnswers.length < MIN_FILL_IN_OPTIONS) {
        return `Add at least ${MIN_FILL_IN_OPTIONS} accepted answers (A, B, …).`
      }
      if (!shortAnswersUnique) return 'Accepted answers must be unique.'
    }
    if (questionType === 'cloze') {
      if (clozeBlanks.length === 0) {
        return 'Add at least one blank marker such as (a) in the question text.'
      }
      if (!clozeLettersUnique) return 'Each cloze blank must use a unique letter.'
      const firstBlankError = clozeBlankErrors.find(Boolean)
      if (firstBlankError) return firstBlankError
      if (clozePromptGaps.length > 0) {
        return `Blank (${clozePromptGaps[0]}) is defined but not referenced in the prompt`
      }
    }
    return 'Add lettered options for this question.'
  })()

  /* Option helpers */
  function addOption () {
    if (options.length >= 26) return
    setOptions(current => [...current, ''])
    setOptionFeedback(current => [...current, ''])
    setFeedbackOpen(current => [...current, false])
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

  function updateOptionFeedback (index, value) {
    setOptionFeedback(current =>
      current.map((feedback, feedbackIndex) =>
        feedbackIndex === index ? value : feedback
      )
    )
  }

  function toggleFeedbackOpen (index) {
    setFeedbackOpen(current =>
      current.map((open, openIndex) => (openIndex === index ? !open : open))
    )
  }

  function removeOption (index) {
    if (index < MIN_OPTION_SLOTS) return

    setOptions(current =>
      current.filter((_, optionIndex) => optionIndex !== index)
    )
    setOptionFeedback(current =>
      current.filter((_, feedbackIndex) => feedbackIndex !== index)
    )
    setFeedbackOpen(current =>
      current.filter((_, openIndex) => openIndex !== index)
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

    if (!canSave) {
      setScrollToErrorToken(token => token + 1)
      return
    }

    // Blank option slots (e.g. an unused D/E) are dropped before saving;
    // correct-answer indexes are remapped to match the filtered list so
    // they still point at the right saved option.
    const filledIndices = trimmedOptions
      .map((option, index) => (option ? index : -1))
      .filter(index => index !== -1)
    const savedOptions = isFillIn
      ? trimmedOptions
      : filledIndices.map(index => trimmedOptions[index])
    const savedCorrect = isFillIn
      ? correct
      : correct
        .map(index => filledIndices.indexOf(index))
        .filter(index => index !== -1)
    const savedOptionFeedback = isFillIn
      ? optionFeedback.map(feedback => feedback.trim())
      : filledIndices.map(index => optionFeedback[index].trim())

    onSave({
      prompt: normalizedPrompt,
      questionType,
      options: savedOptions,
      optionFeedback: savedOptionFeedback,
      correct: savedCorrect,
      acceptedAnswers: filledAccepted,
      difficulty,
      labels,
      outcome: outcome.trim(),
      status,
      generalFeedbackCorrect: generalFeedbackCorrect.trim(),
      generalFeedbackIncorrect: generalFeedbackIncorrect.trim(),
      points: pointsValue,
    })
  }

  const previewOptions = trimmedOptions
    .map((text, index) => ({ text, index }))
    .filter(({ text }) => text)

  const correctAnswerLabel = formatCorrectAnswerLabel(correct)
  const hasCorrectSelection = correct.length > 0

  return (
    <div
      ref={formRef}
      className={`${styles.form} ${styles.formWide}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="question-form-title"
    >
      <div className={styles.headerRow}>
        <h2 id="question-form-title" className={styles.title}>
          {initial
            ? `Edit Question${initial.questionId ? ` ${initial.questionId}` : ''}`
            : 'Create Question'}
        </h2>

        <div className={styles.headerActions}>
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

      {examCoverageCount > 0 && (
        // status, not alert -- this banner is persistent (not a
        // saveAttempted validation error), and must not be the element
        // handleSave's scroll-to-first-error effect latches onto.
        <p className={styles.examLockedBanner} role="status">
          Used in {examCoverageCount} exam{examCoverageCount === 1 ? '' : 's'}. Question content is locked; other settings remain editable.
        </p>
      )}

      <div className={styles.formGrid}>
          <div
            className={styles.questionColumn}
            ref={questionColumnRef}
            style={
              columnWidths.question != null
                ? { '--question-col-flex': `0 0 ${columnWidths.question}px` }
                : undefined
            }
          >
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
                    setShortAnswerOptions(defaultShortAnswerOptions())
                    setClozeBlanks(defaultClozeBlanks())
                    if (
                      nextType === 'cloze' &&
                      extractBlankLettersFromPrompt(prompt).length === 0
                    ) {
                      setPrompt((current) => {
                        const trimmed = current.trimEnd()
                        return trimmed ? `${trimmed} (a)` : '(a)'
                      })
                    }
                  } else if (nextType === 'short_answer' && questionType === 'cloze') {
                    const flattened = flattenClozeBlanks(clozeBlanks).map((entry) => entry.text)
                    setShortAnswerOptions(
                      flattened.length >= MIN_FILL_IN_OPTIONS
                        ? flattened
                        : defaultShortAnswerOptions()
                    )
                  } else if (nextType === 'cloze' && questionType === 'short_answer') {
                    setClozeBlanks([{
                      letter: 'a',
                      answers: shortAnswerOptions.length >= MIN_FILL_IN_OPTIONS
                        ? [...shortAnswerOptions]
                        : defaultShortAnswerOptions(),
                    }])
                    if (extractBlankLettersFromPrompt(prompt).length === 0) {
                      setPrompt((current) => {
                        const trimmed = current.trimEnd()
                        return trimmed ? `${trimmed} (a)` : '(a)'
                      })
                    }
                  }
                  if (nextType === 'tf') {
                    setOptions(['True', 'False'])
                    setOptionFeedback(current => [current[0] ?? '', current[1] ?? ''])
                    setFeedbackOpen(current => [current[0] ?? false, current[1] ?? false])
                    setCorrect([0])
                  } else if (questionType === 'tf') {
                    // Leaving the fixed True/False layout — start fresh with
                    // the standard 5-slot A-E layout instead of carrying
                    // over "True"/"False".
                    setOptions(padToMinOptions([]))
                    setOptionFeedback(padToMinOptions([]))
                    setFeedbackOpen(padBooleans([]))
                    setCorrect([])
                  }
                }}
              >
                <option value="mc">Multiple choice</option>
                <option value="ma">Multi-select</option>
                <option value="tf">True / False</option>
                <option value="short_answer">Short answer</option>
                <option value="cloze">Fill in the blank</option>
              </select>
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
                ref={promptTextareaRef}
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

              {/* A real fill-in-the-blank preview: each (a)/(b)/… marker
                  renders as an actual blank box instead of literal
                  parenthesized text, and its ‹ › buttons move it earlier/
                  later in the sentence -- no need to cut/paste the marker
                  text by hand to reposition a blank. */}
              {questionType === 'cloze' && (
                <div className={styles.clozePreview}>
                  <span className={styles.clozePreviewLabel}>Preview</span>
                  <div className={styles.clozePreviewText}>
                    {promptSegments.length === 0 ? (
                      <span className={styles.helpText}>Type your question above to see the preview.</span>
                    ) : (
                      promptSegments.map((segment, index) => (
                        <React.Fragment key={index}>
                          {index > 0 && ' '}
                          {segment.type === 'blank' ? (
                            <span className={styles.blankChip}>
                              <button
                                type="button"
                                className={styles.blankMoveButton}
                                onClick={() => moveBlank(index, -1)}
                                disabled={index === 0}
                                aria-label={`Move blank ${segment.letter} earlier in the question`}
                              >
                                ‹
                              </button>
                              <span className={styles.blankChipLabel}>Blank {segment.letter.toUpperCase()}</span>
                              <button
                                type="button"
                                className={styles.blankMoveButton}
                                onClick={() => moveBlank(index, 1)}
                                disabled={index === promptSegments.length - 1}
                                aria-label={`Move blank ${segment.letter} later in the question`}
                              >
                                ›
                              </button>
                            </span>
                          ) : (
                            <span>{segment.value}</span>
                          )}
                        </React.Fragment>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Answer options (MC) or accepted answers (short_answer / cloze) */}
            {isFillIn ? (
              <div className={`${styles.section} ${styles.fillInAnswers}`}>
                <label className={styles.label}>
                  ANSWER OPTIONS
                </label>

                {questionType === 'short_answer' && (
                  <>
                    {shortAnswerOptions.map((option, index) => (
                      <div key={index} className={styles.optionRow}>
                        <span className={styles.optionLabel}>
                          {letterLabel(index)}
                        </span>
                        <input
                          className={styles.input}
                          placeholder="Accepted answer text"
                          value={option}
                          onChange={(event) => {
                            const value = event.target.value
                            setShortAnswerOptions((current) =>
                              current.map((row, i) => (i === index ? value : row))
                            )
                          }}
                          aria-label={`Accepted answer ${letterLabel(index)}`}
                        />
                        <button
                          type="button"
                          className={styles.trashButton}
                          onClick={() =>
                            setShortAnswerOptions((current) =>
                              current.length <= MIN_FILL_IN_OPTIONS
                                ? current
                                : current.filter((_, i) => i !== index)
                            )
                          }
                          aria-label={`Remove accepted answer ${letterLabel(index)}`}
                          disabled={shortAnswerOptions.length <= MIN_FILL_IN_OPTIONS}
                        >
                          <TrashIcon />
                        </button>
                      </div>
                    ))}
                    {shortAnswerOptions.length < MAX_FILL_IN_OPTIONS && (
                      <button
                        type="button"
                        className={styles.addButton}
                        onClick={() =>
                          setShortAnswerOptions((current) => [...current, ''])
                        }
                      >
                        + Add option
                      </button>
                    )}
                  </>
                )}

                {questionType === 'cloze' && (
                  <>
                    {clozeBlanks.map((blank, blankIndex) => (
                      <div key={blank.letter} className={styles.clozeBlankCard}>
                        <div className={styles.clozeBlankHeader}>
                          <strong>Blank ({blank.letter})</strong>
                          <button
                            type="button"
                            className={styles.trashButton}
                            onClick={() =>
                              setPrompt((current) =>
                                stripBlankMarkerFromPrompt(current, blank.letter)
                              )
                            }
                            aria-label={`Remove blank ${blank.letter}`}
                            disabled={clozeBlanks.length <= 1}
                          >
                            <TrashIcon />
                          </button>
                        </div>
                        {blank.answers.map((answer, answerIndex) => (
                          <div key={answerIndex} className={styles.optionRow}>
                            <span className={styles.optionLabel}>
                              {letterLabel(answerIndex)}
                            </span>
                            <input
                              className={styles.input}
                              placeholder="Possible answer"
                              value={answer}
                              onChange={(event) => {
                                const value = event.target.value
                                setClozeBlanks((current) =>
                                  current.map((row, i) => {
                                    if (i !== blankIndex) return row
                                    const answers = row.answers.map((item, j) =>
                                      j === answerIndex ? value : item
                                    )
                                    return { ...row, answers }
                                  })
                                )
                              }}
                              aria-label={`Blank ${blank.letter} answer ${letterLabel(answerIndex)}`}
                            />
                            <button
                              type="button"
                              className={styles.trashButton}
                              onClick={() =>
                                setClozeBlanks((current) =>
                                  current.map((row, i) => {
                                    if (i !== blankIndex) return row
                                    if (row.answers.length <= MIN_FILL_IN_OPTIONS) {
                                      return row
                                    }
                                    return {
                                      ...row,
                                      answers: row.answers.filter((_, j) => j !== answerIndex),
                                    }
                                  })
                                )
                              }
                              aria-label={`Remove blank ${blank.letter} answer ${letterLabel(answerIndex)}`}
                              disabled={blank.answers.length <= MIN_FILL_IN_OPTIONS}
                            >
                              <TrashIcon />
                            </button>
                          </div>
                        ))}
                        {blank.answers.length < MAX_FILL_IN_OPTIONS && (
                          <button
                            type="button"
                            className={styles.addButton}
                            onClick={() =>
                              setClozeBlanks((current) =>
                                current.map((row, i) =>
                                  i === blankIndex
                                    ? { ...row, answers: [...row.answers, ''] }
                                    : row
                                )
                              )
                            }
                          >
                            + Add option
                          </button>
                        )}
                      </div>
                    ))}
                    {clozeBlanks.length === 0 && (
                      <p className={styles.helpText}>
                        Add (a), (b), … in the question text, or use + Add blank to insert the next marker.
                      </p>
                    )}
                    {clozeBlanks.length < MAX_CLOZE_BLANKS && (
                      <button
                        type="button"
                        className={styles.addButton}
                        onClick={() => {
                          const letter = nextUnusedBlankLetter(
                            extractBlankLettersFromPrompt(prompt).map((value) => ({
                              letter: value,
                            }))
                          )
                          if (!letter) return
                          insertBlankAtCursor(letter)
                        }}
                      >
                        + Add blank
                      </button>
                    )}
                  </>
                )}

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

              {questionType !== 'tf' && (
                <p className={styles.helpText}>
                  Unused options are ignored and marked incorrect if selected.
                </p>
              )}

              <div className={styles.optionsHeader}>
                <span />
                <span />
                <span className={styles.correctColumnLabel}>Correct</span>
                <span />
              </div>

              {options.map((option, index) => {
                const label = String.fromCharCode(65 + index)
                const cannotDelete = index < MIN_OPTION_SLOTS

                return (
                  <React.Fragment key={index}>
                  <div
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
                          ? 'Options A–E cannot be removed'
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
                  <div className={styles.optionFeedbackRow}>
                    <button
                      type="button"
                      className={styles.feedbackToggle}
                      onClick={() => toggleFeedbackOpen(index)}
                      aria-expanded={Boolean(feedbackOpen[index])}
                    >
                      <span
                        className={`${styles.feedbackToggleArrow}${
                          feedbackOpen[index] ? ` ${styles.feedbackToggleArrowOpen}` : ''
                        }`}
                        aria-hidden="true"
                      >
                        ▸
                      </span>
                      Feedback
                    </button>

                    {feedbackOpen[index] && (
                      <textarea
                        className={`${styles.textarea} ${styles.optionFeedbackInput}`}
                        placeholder="Explain Why"
                        rows={1}
                        value={optionFeedback[index] ?? ''}
                        aria-label={`Explain why for option ${label}`}
                        ref={autoResizeTextarea}
                        onChange={event => {
                          updateOptionFeedback(index, event.target.value)
                          autoResizeTextarea(event.target)
                        }}
                      />
                    )}
                  </div>
                  </React.Fragment>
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

              {saveAttempted && !hasEnoughFilledOptions && (
                <p className={styles.error} role="alert">
                  At least 2 answer options must contain text.
                </p>
              )}

              {saveAttempted && !filledOptionsUnique && (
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

          <ColumnResizer
            className={styles.formColumnResizer}
            active={resizingColumn === 'question'}
            resettable={columnWidths.question != null}
            onMouseDown={startResizing('question', questionColumnRef)}
            onDoubleClick={() => resetWidth('question')}
            onReset={() => resetWidth('question')}
            ariaLabel="Resize question and settings columns"
          />

          <div
            className={styles.metaColumn}
            ref={metaColumnRef}
            style={
              columnWidths.meta != null
                ? { '--meta-col-flex': `0 0 ${columnWidths.meta}px` }
                : undefined
            }
          >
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
              <label className={styles.label} htmlFor="points">
                POINTS (OPTIONAL)
              </label>

              <input
                id="points"
                type="number"
                min="0"
                step="0.01"
                className={styles.input}
                placeholder="e.g. 2"
                value={points}
                onChange={event => setPoints(sanitizePointsInput(event.target.value))}
                onKeyDown={blockPointsSignKeys}
                aria-invalid={saveAttempted && !pointsOK}
              />

              <div className={styles.errorSlot}>
                {saveAttempted && !pointsOK && (
                  <p className={styles.error} role="alert">
                    Points must be zero or greater, if set.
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

          <ColumnResizer
            className={styles.formColumnResizer}
            active={resizingColumn === 'meta'}
            resettable={columnWidths.meta != null}
            onMouseDown={startResizing('meta', metaColumnRef)}
            onDoubleClick={() => resetWidth('meta')}
            onReset={() => resetWidth('meta')}
            ariaLabel="Resize settings and preview columns"
          />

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
              <span>
                Points: <strong>{pointsValue != null ? pointsValue : 'NONE'}</strong>
              </span>
            </div>

            <div className={styles.previewRecap}>
              <span>
                Type:{' '}
                <strong>
                  {questionType === 'short_answer'
                    ? 'SHORT ANSWER'
                    : questionType === 'cloze'
                      ? 'FILL IN THE BLANK'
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
                  {questionType === 'cloze'
                    ? clozeBlanks.map((blank) => (
                      <div key={blank.letter} className={styles.previewOption}>
                        <span className={styles.previewLetter}>
                          ({blank.letter})
                        </span>
                        <span>
                          {blank.answers
                            .map((text) => text.trim())
                            .filter(Boolean)
                            .map((text, index) => `${letterLabel(index)}. ${text}`)
                            .join(' · ') || '—'}
                        </span>
                      </div>
                    ))
                    : filledShortAnswers.map((text, index) => (
                      <div key={index} className={styles.previewOption}>
                        <span className={styles.previewLetter}>
                          {letterLabel(index)}.
                        </span>
                        <span>{text}</span>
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
                {previewOptions.map(({ text, index }) => {
                  const feedback = (optionFeedback[index] || '').trim()
                  return (
                    <React.Fragment key={index}>
                      <div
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

                      {feedback && (
                        <div
                          className={`${styles.previewOption} ${styles.previewOptionFeedbackRow}`}
                        >
                          <span />
                          <span className={styles.previewOptionFeedback}>
                            {feedback}
                          </span>
                        </div>
                      )}
                    </React.Fragment>
                  )
                })}
              </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

    </div>
  )
}
