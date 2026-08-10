import React, { useCallback, useEffect, useMemo, useState } from 'react'
import Modal from '../common/Modal'
import GradeChangesModal from './GradeChangesModal'
import { storedTokenRole, storedTokenUserId } from '../../utils/jwt'
import { getBackendErrorMessage } from '../../api/client'
import {
  getGradingQueue,
  getQuestionResponses,
  getResponseGradeHistory,
  recordRemainingAsZero,
  regradeResponse,
  saveResponseMarks,
  searchGradingResponses
} from '../../api/grading'
import { questionTypeLabel } from '../../utils/questionTypes'
// The error banner and empty-state text belong to the analysis page this panel
// sits inside; everything this panel adds of its own lives in its own
// stylesheet.
import styles from '../../pages/ExamAnalysisPage.module.css'
import panel from './ManualGradingPanel.module.css'

// Opens the grade changes dialog across every question rather than one.
const WHOLE_EXAM = 'exam'

// How often an open question re-reads the responses. Without a lock, seeing
// each other's work is the only thing that stops two graders repeating it, and
// the read is one query against one question.
const REFRESH_MS = 20000

// Every user-facing string in this panel, in one place: the wording is reviewed
// separately from the code, so a revision should be a single edit here rather
// than a hunt through the markup below.
const COPY = {
  sectionEmpty: 'No questions on this exam need manual grading.',
  loading: 'Loading exam analysis...',
  columnQuestion: 'Question',
  columnType: 'Type',
  columnAwaiting: 'Awaiting',
  columnGraded: 'Graded',
  columnStatus: 'Status',
  columnProgress: 'Progress',
  columnStudent: 'Student',
  columnMarks: 'Marks',
  columnFeedback: 'Feedback',
  columnGrade: 'Grade',
  columnAnswerKey: 'Accepted answer',
  columnStudentId: 'Student ID',
  columnFirstName: 'First name',
  columnLastName: 'Last name',
  compareWithPaper: 'Compare each answer with the exam paper.',
  sortBy: label => `Sort by ${label}`,
  judgementCorrect: 'Correct',
  judgementPartial: 'Partial',
  judgementIncorrect: 'Incorrect',
  blankPlace: key => `(${key})`,
  noValue: '—',
  gradingTitle: (number, text) => `Q${number} ${text}`,
  gradingTitleFallback: 'Grading',
  gradeQuestion: 'Grade',
  recordRemaining: 'Record remaining as 0',
  gradeChanges: 'Show history',
  // The row's button carries the same visible label as the panel's, so its
  // accessible name says which question it opens.
  gradeChangesForQuestion: number => `Show history for Q${number}`,
  close: 'Close',
  // The shared Modal's header "x" is already named Close, so the footer button
  // says which Close this is. Kept as an accessible name rather than visible
  // text: beside a grid of one question's answers the word alone is not
  // ambiguous to look at, only to hear. Starts with the visible label so the
  // two still match for anyone reading and listening at once.
  closeQuestion: 'Close question',
  savedAutomatically: 'Each answer is saved once every blank on its row is graded.',
  saving: 'Saving',
  saved: 'Saved',
  gradedBy: name => `Graded by ${name}`,
  changeOtherTitle: 'Change this grade?',
  changeOtherBody: name => `This answer was graded by ${name}. Change it?`,
  change: 'Change',
  changedFrom: (from, to) => `Changed from ${from} to ${to}`,
  graderCount: (name, count) => `${name} ${count}`,
  responsesLeft: count => `${count} left`,
  blankLabel: key => `Blank (${key})`,
  outOf: total => `of ${total}`,
  feedbackForStudent: 'Feedback for student',
  recordRemainingTitle: 'Record remaining responses as 0?',
  recordRemainingBody: count =>
    `${count} responses have not been graded. Recording them as 0 completes ` +
    'this question and adds it to the statistics.',
  regrade: 'Regrade',
  studentSearchPlaceholder: 'Student number or name',
  reasonForChange: 'Reason for change',
  historyChangedBy: 'Changed by',
  historyChangedAt: 'Changed at',
  historyFrom: 'From',
  historyTo: 'To',
  historyReason: 'Reason',
  noHistory: 'This response has not been changed since it was graded.',
  noSearchMatch: 'No responses matched that student.',
  saveFailed: 'Unable to save the marks. Please try again.',
  openFailed: 'Unable to open this question. Please try again.',
  queueFailed: 'Unable to load the grading queue.'
}

/**
 * What the grader records for one answer.
 *
 * Correct and Incorrect settle the marks by themselves, which is the whole
 * point: on a paper exam the grader has already read the answer and made the
 * call, and asking them to also write down a number repeats a decision they
 * have made. Partial is the only one that needs a figure, so it is the only one
 * that opens a box.
 */
const CHECK_PATH = 'M4 10.5 L8 14.5 L16 5'
const CROSS_PATH = 'M5.5 5.5 L14.5 14.5 M14.5 5.5 L5.5 14.5'
// Drawn shorter so it sits inside the ring rather than crossing it.
const RINGED_CROSS_PATH = 'M6.9 6.9 L13.1 13.1 M13.1 6.9 L6.9 13.1'

const JUDGEMENTS = [
  {
    value: 'correct',
    label: COPY.judgementCorrect,
    path: CHECK_PATH,
    tone: panel.toneCorrect
  },
  // A cross inside a ring. Partial and Incorrect are both crosses, so the ring
  // is what separates them: colour alone would leave the two indistinguishable
  // to anyone it does not reach.
  {
    value: 'partial',
    label: COPY.judgementPartial,
    path: RINGED_CROSS_PATH,
    ring: true,
    tone: panel.tonePartial
  },
  {
    value: 'incorrect',
    label: COPY.judgementIncorrect,
    path: CROSS_PATH,
    tone: panel.toneIncorrect
  }
]

/**
 * What a Partial starts at: half of what the slot is worth.
 *
 * Partial used to open an empty box, which asked the grader to invent a figure
 * for the commonest case of "some of it". Half is the answer often enough to
 * be worth offering, and it is overtypable when it is not.
 */
function halfMarks (total) {
  return Math.round(total * 50) / 100
}

function studentName (response) {
  return [response.first_name, response.last_name].filter(Boolean).join(' ')
}

// The columns a grader can order the grid by. Which one is wanted depends on
// how the papers in front of them are stacked: alphabetical by surname from a
// handed-in pile, by student number from a printed roster.
const SORTABLE_COLUMNS = [
  { key: 'student_number', label: COPY.columnStudentId },
  { key: 'first_name', label: COPY.columnFirstName },
  { key: 'last_name', label: COPY.columnLastName }
]

/**
 * Order responses by the columns the grader has picked, in the order picked.
 *
 * Several keys stack rather than replacing one another: sorting by last name
 * and then first name is one request, not two, and a surname shared by two
 * students has to break somewhere predictable. `numeric` so a student number
 * ending 10 sorts after the one ending 9 rather than between 1 and 2.
 */
function sortResponses (responses, sortKeys) {
  if (sortKeys.length === 0) return responses

  return [...responses].sort((left, right) => {
    for (const { key, direction } of sortKeys) {
      const compared = String(left[key] ?? '').localeCompare(
        String(right[key] ?? ''),
        undefined,
        { numeric: true, sensitivity: 'base' }
      )
      if (compared !== 0) return direction === 'desc' ? -compared : compared
    }
    return 0
  })
}

/**
 * Add a column to the sort, flip it, or drop it.
 *
 * Clicking cycles ascending, descending, off, so a column added by mistake is
 * removed the same way it was added rather than needing a separate control.
 */
function nextSortKeys (sortKeys, key) {
  const current = sortKeys.find(entry => entry.key === key)
  if (!current) return [...sortKeys, { key, direction: 'asc' }]
  if (current.direction === 'asc') {
    return sortKeys.map(entry =>
      entry.key === key ? { key, direction: 'desc' } : entry
    )
  }
  return sortKeys.filter(entry => entry.key !== key)
}

function statusClass (status) {
  if (status === 'Complete') return panel.badgeGood
  if (status === 'In progress') return panel.badgeInfo
  return panel.badgeAttention
}

/**
 * The answers the instructor said to accept for one blank, or for a short
 * answer question's single slot. Shown on the blank's own row, which is the
 * standard the grader applies to the answer beside it.
 */
function acceptedFor (question, slot) {
  const blankKey = slot === SHORT_ANSWER_SLOT ? null : slot
  const group = (question.accepted_answers ?? []).find(
    entry => (entry.blank_key ?? null) === blankKey
  )
  return group?.answers ?? []
}

/**
 * One response as the grader has filled it in.
 *
 * `judgements` holds the Correct/Partial/Incorrect choice per blank (key '' for
 * short answer); `marks` holds what those choices come to. Marks are strings so
 * an untouched box stays distinguishable from a deliberate zero.
 */
function emptyDraft () {
  return { judgements: {}, marks: {}, comment: '' }
}

const SHORT_ANSWER_SLOT = ''

function draftSlots (question) {
  return question.blank_keys?.length > 0
    ? question.blank_keys
    : [SHORT_ANSWER_SLOT]
}

/**
 * Whether every blank of a response has been graded.
 *
 * This is what triggers the save. Saving per row instead would write a cloze
 * response the moment its first blank was graded, with the rest counted as
 * zero: the response would go out of the awaiting count, count towards the
 * statistics, and belong to whoever left it half done.
 */
function isSettled (draft, question) {
  return draftSlots(question).every(slot => Boolean(draft.judgements?.[slot]))
}

/**
 * What one settled response sends.
 *
 * Keyed off whether the question has blanks at all, not off how many slots the
 * grid drew. A cloze with a single blank draws one slot like a short answer
 * does, but its marks sit under that blank's key, so counting slots sent it
 * down the short answer path to read a key nothing had written: every response
 * the grader had just marked went out as zero.
 */
function draftToPayload (draft, question) {
  const blankKeys = question.blank_keys ?? []

  if (blankKeys.length > 0) {
    return {
      blanks: blankKeys.map(slot => ({
        blank_key: slot,
        marks: Number(draft.marks?.[slot] || 0)
      })),
      graderComment: draft.comment || null
    }
  }

  return {
    marks: Number(draft.marks?.[SHORT_ANSWER_SLOT] || 0),
    graderComment: draft.comment || null
  }
}

/**
 * The choice that a recorded mark came from, for a response graded earlier.
 *
 * Only the marks are stored, so reopening a question has to read the judgement
 * back out of them. Full marks was a Correct, nothing was an Incorrect, and
 * anything between was a Partial.
 */
function judgementFromMarks (marks, slotWorth) {
  if (marks >= slotWorth) return 'correct'
  if (marks <= 0) return 'incorrect'
  return 'partial'
}

/**
 * Hold a marks box to what its slot is worth.
 *
 * A number input's `max` only constrains its stepper and a form submit, and
 * this grid confirms from a click rather than a submit, so 99 typed into a
 * 2-mark blank went to the backend as 99. It is rejected there, but only when
 * the batch is confirmed, and the failure names no student: fifty rows of work
 * came back as one error. Clamping while it is typed keeps the batch always
 * confirmable.
 */
function clampMarks (value, maximum) {
  if (value === '') return ''
  const numeric = Number(value)
  if (Number.isNaN(numeric)) return ''
  if (numeric > maximum) return String(maximum)
  if (numeric < 0) return '0'
  // Returned as typed rather than as `numeric`, so a half mark can still be
  // reached one keystroke at a time -- String(Number('0.')) is '0'.
  return value
}

export default function ManualGradingPanel ({ examId, onGraded }) {
  // Closing out other people's outstanding work is instructor-only. The
  // backend rejects it for a TA regardless; this only keeps the button from
  // being offered to someone who cannot use it.
  // Read from storage rather than the auth context so the panel renders
  // standalone, from the same source the request interceptor uses.
  const canRecordRemaining = storedTokenRole() === 'instructor'
  // Whose entries count as this grader's own, for the confirmation below.
  const currentUserId = storedTokenUserId()

  const [queue, setQueue] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [notice, setNotice] = useState('')

  // The question whose grid is open, with every response to it. Nothing is
  // reserved by opening one, so another grader may have this same question
  // open at the same moment.
  const [openQuestion, setOpenQuestion] = useState(null)
  const [sortKeys, setSortKeys] = useState([])
  const [drafts, setDrafts] = useState({})
  // Per response: whether a save is in flight, whether the row has been
  // touched since its last successful save, and the reason the last save was
  // refused. Kept beside the drafts rather than inside them so a refresh can
  // ask which rows are in somebody's hands.
  const [rowState, setRowState] = useState({})
  // The judgement waiting on "this was graded by someone else, change it?".
  const [changeTarget, setChangeTarget] = useState(null)
  const [remainingTarget, setRemainingTarget] = useState(null)

  const [searchTerm, setSearchTerm] = useState('')
  const [searchResults, setSearchResults] = useState(null)
  const [regradeTarget, setRegradeTarget] = useState(null)
  const [regradeDraft, setRegradeDraft] = useState({ marks: '', reason: '' })
  const [history, setHistory] = useState(null)
  // null closes the grade changes dialog, WHOLE_EXAM opens it unfiltered, and
  // a question opens it narrowed to that question.
  const [changesTarget, setChangesTarget] = useState(null)

  const loadQueue = useCallback(async () => {
    try {
      const data = await getGradingQueue(examId)
      setQueue(data.questions ?? [])
      setErrorMessage('')
    } catch (error) {
      setErrorMessage(getBackendErrorMessage(error, COPY.queueFailed))
    } finally {
      setIsLoading(false)
    }
  }, [examId])

  useEffect(() => {
    setIsLoading(true)
    loadQueue()
  }, [loadQueue])

  /**
   * Fill the grid in from what is already recorded.
   *
   * A response graded earlier comes back with its marks, so its choice is read
   * back out of them and shown selected. Without this, reopening a question
   * would present settled rows as untouched and invite them to be graded twice.
   */
  const draftsFromResponses = (question, responses) => {
    const blankKeys = question.blank_keys ?? []
    const isPerBlank = blankKeys.length > 0
    const slots = draftSlots(question)
    const worth = isPerBlank
      ? Math.floor((question.marks / blankKeys.length) * 100) / 100
      : question.marks

    return Object.fromEntries(
      responses.map(response => {
        if (response.grading_status !== 'graded') {
          return [response.student_question_response_id, emptyDraft()]
        }

        const byKey = Object.fromEntries(
          (response.blanks ?? []).map(blank => [blank.blank_key, blank.marks_awarded])
        )

        /**
         * A regrade entered as a single figure deletes the breakdown and keeps
         * the total, so a cloze response can come back graded with no blanks
         * recorded. That total cannot be split back over the blanks, and
         * filling them in as zeros showed a settled response as every blank
         * incorrect, then wrote those zeros over the student's real mark as
         * soon as the row was touched at all. Left unfilled, the row still
         * names the grader who settled it, and it settles again only once
         * every blank has been graded afresh.
         */
        if (isPerBlank && blankKeys.some(slot => byKey[slot] === undefined)) {
          return [
            response.student_question_response_id,
            { ...emptyDraft(), comment: response.grader_comment ?? '' }
          ]
        }

        const draft = { judgements: {}, marks: {}, comment: response.grader_comment ?? '' }
        for (const slot of slots) {
          const marks = isPerBlank ? byKey[slot] : response.marks_awarded
          draft.judgements[slot] = judgementFromMarks(marks, worth)
          draft.marks[slot] = String(marks)
        }
        return [response.student_question_response_id, draft]
      })
    )
  }

  const openForGrading = async question => {
    setNotice('')
    try {
      const loaded = await getQuestionResponses(examId, question.exam_question_id)
      setOpenQuestion(loaded)
      // A sort belongs to the question on screen, not to the panel.
      setSortKeys([])
      setRowState({})
      setDrafts(draftsFromResponses(loaded, loaded.responses))
    } catch (error) {
      setErrorMessage(getBackendErrorMessage(error, COPY.openFailed))
    }
  }

  const closeQuestion = async () => {
    setOpenQuestion(null)
    setDrafts({})
    setRowState({})
    await loadQueue()
    onGraded?.()
  }

  /**
   * Re-read the open question, keeping whatever is part way through.
   *
   * A row somebody is in the middle of grading is left as it stands: replacing
   * it with the stored version would throw away a judgement that has not been
   * saved yet, which is the same class of loss this whole change exists to
   * stop. Everything else takes the newer values, which is how a grader sees
   * what somebody else has settled since they opened the question.
   */
  const refreshResponses = useCallback(async () => {
    if (!openQuestion) return
    try {
      const loaded = await getQuestionResponses(
        examId,
        openQuestion.exam_question_id
      )
      setOpenQuestion(loaded)
      setDrafts(current => {
        const fresh = draftsFromResponses(loaded, loaded.responses)
        const merged = {}
        for (const [id, draft] of Object.entries(fresh)) {
          merged[id] = rowState[id]?.dirty ? (current[id] ?? draft) : draft
        }
        return merged
      })
    } catch {
      // A failed refresh leaves the grader with what they already have, which
      // is better than an error banner over a grid they are working in.
    }
  }, [examId, openQuestion, rowState])

  useEffect(() => {
    if (!openQuestion) return undefined
    const onFocus = () => refreshResponses()
    window.addEventListener('focus', onFocus)
    const timer = setInterval(refreshResponses, REFRESH_MS)
    return () => {
      window.removeEventListener('focus', onFocus)
      clearInterval(timer)
    }
  }, [openQuestion, refreshResponses])

  const markRow = (responseId, changes) => {
    setRowState(current => ({
      ...current,
      [responseId]: { ...(current[responseId] ?? {}), ...changes }
    }))
  }

  /**
   * Write one response, now that every blank on it has been graded.
   *
   * A refusal is shown on the row rather than over the whole grid: it names
   * the grader who got there first, and it concerns that one student.
   */
  const saveResponse = async (responseId, draft) => {
    if (!openQuestion) return
    // Read before the write, so the row can say what it moved from. Only a
    // mark that was already recorded has moved: a first grade is not a change
    // to anything, which is the same line the history draws.
    const before = openQuestion.responses.find(
      entry => entry.student_question_response_id === responseId
    )
    const previousMarks =
      before?.grading_status === 'graded' ? before.marks_awarded : null

    markRow(responseId, { saving: true, error: '' })
    try {
      const saved = await saveResponseMarks(
        responseId,
        draftToPayload(draft, openQuestion)
      )
      markRow(responseId, {
        saving: false,
        dirty: false,
        error: '',
        saved: true,
        changedFrom:
          previousMarks !== null && previousMarks !== saved.marks_awarded
            ? previousMarks
            : null,
        changedTo: saved.marks_awarded
      })
      setOpenQuestion(current => ({
        ...current,
        responses: current.responses.map(response =>
          response.student_question_response_id === responseId
            ? {
                ...response,
                grading_status: saved.grading_status,
                marks_awarded: saved.marks_awarded,
                graded_by_name: saved.graded_by_name
              }
            : response
        )
      }))
      // The queue only: the progress on this screen has to keep up with every
      // mark, but the analysis behind it does not, and refreshing that per
      // response cost a full statistics rebuild each time -- the write clears
      // the cache, so nothing was reused -- put the whole page into its busy
      // state on every circle pressed, and reset the variant an instructor had
      // filtered the analysis down to. It is refreshed on the way out of the
      // question instead, in closeQuestion.
      await loadQueue()
    } catch (error) {
      markRow(responseId, {
        saving: false,
        error: getBackendErrorMessage(error, COPY.saveFailed)
      })
    }
  }

  const settleIfComplete = (responseId, draft) => {
    if (isSettled(draft, openQuestion)) saveResponse(responseId, draft)
  }

  const recordRemaining = async () => {
    if (!remainingTarget) return
    try {
      await recordRemainingAsZero(examId, remainingTarget.exam_question_id)
      setRemainingTarget(null)
      await loadQueue()
      onGraded?.()
    } catch (error) {
      setErrorMessage(getBackendErrorMessage(error, COPY.saveFailed))
      setRemainingTarget(null)
    }
  }

  const runSearch = async event => {
    event.preventDefault()
    if (!searchTerm.trim()) return
    try {
      setSearchResults(await searchGradingResponses(examId, searchTerm.trim()))
    } catch (error) {
      setErrorMessage(getBackendErrorMessage(error, COPY.queueFailed))
    }
  }

  const openRegrade = async response => {
    setRegradeTarget(response)
    setRegradeDraft({ marks: String(response.marks_awarded ?? ''), reason: '' })
    try {
      setHistory(await getResponseGradeHistory(response.student_question_response_id))
    } catch {
      setHistory(null)
    }
  }

  const submitRegrade = async () => {
    if (!regradeTarget || !regradeDraft.reason.trim()) return
    try {
      await regradeResponse(regradeTarget.student_question_response_id, {
        marks: regradeDraft.marks === '' ? 0 : Number(regradeDraft.marks),
        reason: regradeDraft.reason.trim()
      })
      setRegradeTarget(null)
      // Only when there is still something to search for. The results stay on
      // screen after the box is cleared, so a regrade could be started with an
      // empty term, and searching on it answers 422: a regrade that had
      // already been written reported itself as a failure to save.
      const term = searchTerm.trim()
      if (term) setSearchResults(await searchGradingResponses(examId, term))
      await loadQueue()
      onGraded?.()
    } catch (error) {
      setErrorMessage(getBackendErrorMessage(error, COPY.saveFailed))
    }
  }

  const setComment = (responseId, comment) => {
    const draft = { ...(drafts[responseId] ?? emptyDraft()), comment }
    setDrafts(current => ({ ...current, [responseId]: draft }))
    markRow(responseId, { dirty: true })
  }

  const setSlotMarks = (responseId, slot, value) => {
    const base = drafts[responseId] ?? emptyDraft()
    const draft = {
      ...base,
      marks: { ...base.marks, [slot]: clampMarks(value, slotMarks(slot)) }
    }
    setDrafts(current => ({ ...current, [responseId]: draft }))
    markRow(responseId, { dirty: true })
  }

  // Typing does not save on every keystroke: partial marks and feedback are
  // written when the grader leaves the field, so a figure is not saved half
  // entered.
  const saveOnBlur = responseId => {
    if (!rowState[responseId]?.dirty) return
    guardRow(responseId, () =>
      settleIfComplete(responseId, drafts[responseId] ?? emptyDraft())
    )
  }

  /**
   * Record the grader's call on one answer and settle its marks.
   *
   * Correct is worth the slot in full and Incorrect is worth nothing, so
   * neither needs a figure typed after it. Partial opens at half, which is a
   * starting point rather than a decision: it is overtyped when it is wrong,
   * and it is never carried over from whatever a previous choice put there.
   */
  const applyJudgement = (responseId, slot, judgement) => {
    const settled = {
      correct: String(slotMarks(slot)),
      incorrect: '0',
      partial: String(halfMarks(slotMarks(slot)))
    }[judgement]

    const base = drafts[responseId] ?? emptyDraft()
    const draft = {
      ...base,
      judgements: { ...base.judgements, [slot]: judgement },
      marks: { ...base.marks, [slot]: settled }
    }
    setDrafts(current => ({ ...current, [responseId]: draft }))
    markRow(responseId, { dirty: true })
    // The last blank on a row completes the response, which is when it is
    // written. Nothing else has to be pressed.
    settleIfComplete(responseId, draft)
  }

  /**
   * Ask once before a grade somebody else recorded is overwritten.
   *
   * Anyone who may grade the exam may change any mark on it, and the change is
   * kept in the history either way, so this is not a permission check: it is
   * there because a row is saved the instant a circle is pressed, and the
   * circle for the row above is a few pixels away. Once per row, since a
   * grader who meant the first change means the ones after it too.
   *
   * Every write to a row goes through here rather than the judgements alone.
   * A row that was graded earlier reopens with its choice already selected, so
   * the partial marks box and the feedback box are both reachable without
   * pressing a circle first, and leaving either one saved the row over
   * somebody else's mark without ever asking.
   */
  const guardRow = (responseId, write) => {
    const response = openQuestion?.responses.find(
      entry => entry.student_question_response_id === responseId
    )
    const gradedByAnother =
      response?.grading_status === 'graded' &&
      response.graded_by_user_id != null &&
      response.graded_by_user_id !== currentUserId

    if (gradedByAnother && !rowState[responseId]?.confirmed) {
      setChangeTarget({ responseId, response, write })
      return
    }

    write()
  }

  const setJudgement = (responseId, slot, judgement) => {
    guardRow(responseId, () => applyJudgement(responseId, slot, judgement))
  }

  const confirmChange = () => {
    if (!changeTarget) return
    const { responseId, write } = changeTarget
    markRow(responseId, { confirmed: true })
    setChangeTarget(null)
    write()
  }

  const slots = openQuestion ? draftSlots(openQuestion) : []
  const isFillInTheBlank = (openQuestion?.blank_keys?.length ?? 0) > 0

  // What a blank is worth: the marks a Correct on it earns, and the ceiling on
  // the partial credit a grader may type into it.
  //
  // Split evenly rather than stored: a per-blank allocation would have to be
  // kept in step with the question's marks and with bank-side blank edits.
  // Rounded down, not to nearest: the backend rejects a response whose blanks
  // add up to more than the question is worth, and rounding 5 marks over 3
  // blanks to 1.67 each adds up to 5.01, so every all-correct response on such
  // a question failed at Confirm. Down, a marks-worth of a cent or two is out
  // of reach on a question that does not divide evenly, which is the side to
  // err on.
  function slotMarks (slot) {
    if (!openQuestion) return 0
    if (!isFillInTheBlank) return openQuestion.marks
    return (
      Math.floor((openQuestion.marks / openQuestion.blank_keys.length) * 100) / 100
    )
  }

  const sortedResponses = useMemo(
    () => sortResponses(openQuestion?.responses ?? [], sortKeys),
    [openQuestion, sortKeys]
  )

  if (isLoading) {
    return <p className={styles.sectionEmpty}>{COPY.loading}</p>
  }

  return (
    <div className={panel.panel}>
      {errorMessage && <div className={styles.error} role="alert">{errorMessage}</div>}
      {notice && <p className={styles.sectionEmpty}>{notice}</p>}

      {/* Exam-wide, because the question a change was made on is usually not
          known in advance. The same dialog opens narrowed from a question's
          own row below. */}
      <div className={panel.panelActions}>
        <button
          type="button"
          className={`${panel.btn} ${panel.btnSecondary}`}
          onClick={() => setChangesTarget(WHOLE_EXAM)}
        >
          {COPY.gradeChanges}
        </button>
      </div>

      {queue.length === 0
        ? <p className={styles.sectionEmpty}>{COPY.sectionEmpty}</p>
        : (
          <div className={panel.tableWrap}>
            <table className={panel.table}>
              <thead>
                <tr>
                  <th>{COPY.columnQuestion}</th>
                  <th>{COPY.columnType}</th>
                  <th>{COPY.columnAwaiting}</th>
                  <th>{COPY.columnGraded}</th>
                  <th>{COPY.columnStatus}</th>
                  <th>{COPY.columnProgress}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {queue.map(question => (
                  <tr key={question.exam_question_id}>
                    <td>Q{question.question_number}</td>
                    <td>{questionTypeLabel(question.question_type)}</td>
                    <td>{question.awaiting_count}</td>
                    <td>{question.graded_count}</td>
                    <td>
                      <span className={`${panel.badge} ${statusClass(question.status)}`}>
                        <span className={panel.dot} />
                        {question.status}
                      </span>
                    </td>
                    {/* Who has done how much, in place of who has it reserved.
                        Nothing here blocks anyone; it is what two graders on
                        the same question use to divide the rest. */}
                    <td className={panel.graders}>
                      {[
                        ...question.grader_progress.map(grader =>
                          COPY.graderCount(grader.name, grader.graded_count)
                        ),
                        question.awaiting_count > 0
                          ? COPY.responsesLeft(question.awaiting_count)
                          : null
                      ]
                        .filter(Boolean)
                        .join(' · ') || COPY.noValue}
                    </td>
                    <td>
                      <div className={panel.rowActions}>
                        {/* Offered whatever is left to do: nothing is reserved
                            by opening a question, and a question with no
                            pending responses is still worth looking at. */}
                        <button
                          type="button"
                          className={`${panel.btn} ${panel.btnPrimary}`}
                          onClick={() => openForGrading(question)}
                        >
                          {COPY.gradeQuestion}
                        </button>
                        {question.awaiting_count > 0 && canRecordRemaining && (
                          <button
                            type="button"
                            className={`${panel.btn} ${panel.btnQuiet}`}
                            onClick={() => setRemainingTarget(question)}
                          >
                            {COPY.recordRemaining}
                          </button>
                        )}
                        {/* Offered whatever the question's state, since a
                            question with nothing left to grade is exactly the
                            one whose changes get queried. */}
                        <button
                          type="button"
                          className={`${panel.btn} ${panel.btnQuiet}`}
                          aria-label={COPY.gradeChangesForQuestion(question.question_number)}
                          onClick={() => setChangesTarget(question)}
                        >
                          {COPY.gradeChanges}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}

      {/* ---- Regrade: the path for one student rather than a batch ---- */}
      <form className={panel.searchForm} onSubmit={runSearch}>
        <label className={panel.searchLabel}>
          {COPY.regrade}
          <input
            type="search"
            className={`${panel.input} ${panel.searchInput}`}
            value={searchTerm}
            placeholder={COPY.studentSearchPlaceholder}
            onChange={event => setSearchTerm(event.target.value)}
          />
        </label>
      </form>

      {searchResults?.length === 0 && (
        <p className={styles.sectionEmpty}>{COPY.noSearchMatch}</p>
      )}

      {searchResults?.length > 0 && (
        <div className={panel.tableWrap}>
          <table className={panel.table}>
            <thead>
              <tr>
                <th>{COPY.columnStudent}</th>
                <th>{COPY.columnQuestion}</th>
                <th>{COPY.columnMarks}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {searchResults.map(response => (
                <tr key={response.student_question_response_id}>
                  <td>{response.student_number} {studentName(response)}</td>
                  <td>Q{response.question_number}</td>
                  <td>{response.marks_awarded} {COPY.outOf(response.marks)}</td>
                  <td>
                    <button
                      type="button"
                      className={`${panel.btn} ${panel.btnSecondary}`}
                      onClick={() => openRegrade(response)}
                    >
                      {COPY.regrade}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ---- Grading grid: keyboard-driven, since the paper is the source ---- */}
      {/* xxwide: the grid is a student, a box per blank, marks and feedback on
          one row. At the default width a cloze question's columns are squeezed
          until the names break over three lines and marks and feedback fall off
          the right-hand edge; at xwide the feedback box still needs the table
          scrolled sideways to be reached. */}
      <Modal
        open={Boolean(openQuestion)}
        onClose={closeQuestion}
        xxwide
        title={
          openQuestion
            ? COPY.gradingTitle(
                openQuestion.question_number,
                openQuestion.question_text
              )
            : COPY.gradingTitleFallback
        }
      >
        {openQuestion && (
          <div className={panel.dialogBody}>
            {/* The paper is the source and the screen is only the record of
                it, so this is set apart from the two standing notes below
                rather than being a third one of them. */}
            <p className={panel.paperNotice}>{COPY.compareWithPaper}</p>

            <div className={panel.hints}>
              <p className={panel.hint}>{COPY.savedAutomatically}</p>
            </div>

            {/* One row per blank rather than a column per blank: the answer
                the instructor accepts sits on the same line as the choice the
                grader makes about it, instead of in a key above the table that
                has to be held in the head while working down the column.
                Student, question and feedback belong to the response rather
                than to the blank, so they span its rows. */}
            <div className={panel.tableWrap}>
              <table className={`${panel.table} ${panel.gridTable}`}>
                <thead>
                  <tr>
                    {SORTABLE_COLUMNS.map(({ key, label }) => {
                      const active = sortKeys.find(entry => entry.key === key)
                      const position = sortKeys.findIndex(entry => entry.key === key)
                      return (
                        <th
                          key={key}
                          aria-sort={
                            active
                              ? active.direction === 'asc'
                                ? 'ascending'
                                : 'descending'
                              : 'none'
                          }
                        >
                          <button
                            type="button"
                            className={panel.sortButton}
                            aria-label={COPY.sortBy(label)}
                            onClick={() =>
                              setSortKeys(current => nextSortKeys(current, key))}
                          >
                            {label}
                            {active && (
                              <span className={panel.sortMark} aria-hidden="true">
                                {active.direction === 'asc' ? '▲' : '▼'}
                                {/* Only worth showing once a second column is
                                    in play, when which one breaks the tie is
                                    the question being asked. */}
                                {sortKeys.length > 1 && position + 1}
                              </span>
                            )}
                          </button>
                        </th>
                      )
                    })}
                    <th>{COPY.columnQuestion}</th>
                    {/* The blank's own column carries "(x)", which says what it
                        is without a heading over it. */}
                    <th />
                    <th>{COPY.columnAnswerKey}</th>
                    <th>{COPY.columnGrade}</th>
                    <th>{COPY.columnMarks}</th>
                    <th>{COPY.columnFeedback}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {sortedResponses.map(response => {
                    const responseId = response.student_question_response_id
                    const draft = drafts[responseId] ?? emptyDraft()
                    const row = rowState[responseId] ?? {}

                    return slots.map((slot, slotIndex) => {
                      const chosen = draft.judgements?.[slot] ?? ''
                      const slotName = slot === SHORT_ANSWER_SLOT
                        ? COPY.columnGrade
                        : COPY.blankLabel(slot)
                      const accepted = acceptedFor(openQuestion, slot)
                      const isFirstRow = slotIndex === 0

                      return (
                        <tr
                          key={`${responseId}-${slot || 'answer'}`}
                          className={isFirstRow ? panel.responseStart : undefined}
                        >
                          {isFirstRow && (
                            <td className={panel.studentCell} rowSpan={slots.length}>
                              {response.student_number}
                            </td>
                          )}
                          {isFirstRow && (
                            <td className={panel.studentCell} rowSpan={slots.length}>
                              {response.first_name || COPY.noValue}
                            </td>
                          )}
                          {isFirstRow && (
                            <td className={panel.studentCell} rowSpan={slots.length}>
                              {response.last_name || COPY.noValue}
                            </td>
                          )}
                          {isFirstRow && (
                            <td className={panel.questionCell} rowSpan={slots.length}>
                              {openQuestion.question_text}
                            </td>
                          )}

                          <td className={panel.blankCell}>
                            {slot === SHORT_ANSWER_SLOT
                              ? COPY.noValue
                              : COPY.blankPlace(slot)}
                          </td>

                          <td className={panel.answerKeyCell}>
                            {accepted.length === 0
                              ? COPY.noValue
                              : accepted.join(', ')}
                          </td>

                          <td className={panel.judgementCell}>
                            {/* Native radios, so one group is arrow-keyed and
                                left by tabbing once. */}
                            <div
                              className={panel.judgement}
                              role="radiogroup"
                              aria-label={`${slotName} for ${response.student_number}`}
                            >
                              {JUDGEMENTS.map(({ value, label, path, ring, tone }) => (
                                <label
                                  key={value}
                                  className={[
                                    panel.judgementOption,
                                    tone,
                                    chosen === value ? panel.judgementChosen : ''
                                  ].join(' ')}
                                  title={label}
                                >
                                  {/* The radio itself is what the keyboard and
                                      the accessibility tree see; the circle is
                                      the label drawn over it. */}
                                  <input
                                    type="radio"
                                    className={panel.judgementInput}
                                    name={`judgement-${responseId}-${slot || 'answer'}`}
                                    value={value}
                                    aria-label={label}
                                    checked={chosen === value}
                                    onChange={() => setJudgement(responseId, slot, value)}
                                  />
                                  <svg
                                    viewBox="0 0 20 20"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2.4"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    aria-hidden="true"
                                  >
                                    {ring && <circle cx="10" cy="10" r="7.4" />}
                                    <path d={path} />
                                  </svg>
                                </label>
                              ))}
                            </div>
                          </td>

                          <td>
                            <span className={panel.marksRow}>
                              {chosen === 'partial'
                                ? (
                                  <input
                                    type="number"
                                    className={`${panel.input} ${panel.marksInput}`}
                                    min="0"
                                    max={slotMarks(slot)}
                                    step="0.5"
                                    value={draft.marks?.[slot] ?? ''}
                                    aria-label={
                                      slot === SHORT_ANSWER_SLOT
                                        ? `Marks for ${response.student_number}`
                                        : `${COPY.blankLabel(slot)} marks for ${response.student_number}`
                                    }
                                    onChange={event =>
                                      setSlotMarks(responseId, slot, event.target.value)}
                                    onBlur={() => saveOnBlur(responseId)}
                                  />
                                  )
                                : (
                                  // Correct and Incorrect settle the marks
                                  // themselves, so the figure is shown rather
                                  // than asked for.
                                  <strong className={panel.settledMarks}>
                                    {chosen === '' ? COPY.noValue : draft.marks[slot]}
                                  </strong>
                                  )}
                              <span className={panel.marksOutOf}>
                                {COPY.outOf(slotMarks(slot))}
                              </span>
                            </span>
                          </td>

                          {isFirstRow && (
                            <td rowSpan={slots.length}>
                              {/* A textarea rather than a one-line box:
                                  feedback is a sentence or two about what the
                                  student wrote, and a single line hid all but
                                  its last few words while it was being typed. */}
                              <textarea
                                rows={3}
                                className={`${panel.input} ${panel.commentInput}`}
                                value={draft.comment}
                                aria-label={`${COPY.feedbackForStudent} ${response.student_number}`}
                                placeholder={COPY.feedbackForStudent}
                                onChange={event => setComment(responseId, event.target.value)}
                                onBlur={() => saveOnBlur(responseId)}
                              />
                            </td>
                          )}

                          {/* What happened to this row, on the row itself. A
                              refusal names the grader who got there first and
                              concerns this one student, so it does not belong
                              over the whole grid. */}
                          {isFirstRow && (
                            <td className={panel.saveCell} rowSpan={slots.length}>
                              {row.error
                                ? <span className={panel.saveError}>{row.error}</span>
                                : row.saving
                                  ? <span className={panel.saveNote}>{COPY.saving}</span>
                                  : row.changedFrom != null
                                    ? (
                                      // What this grader just moved, in place
                                      // of who holds the row: they are the one
                                      // holding it now, and the figure they
                                      // replaced is the thing worth seeing.
                                      <span className={panel.saveNote}>
                                        {COPY.changedFrom(row.changedFrom, row.changedTo)}
                                      </span>
                                      )
                                    : response.grading_status === 'graded'
                                      ? (
                                        <span className={panel.saveNote}>
                                          {response.graded_by_name
                                            ? COPY.gradedBy(response.graded_by_name)
                                            : COPY.saved}
                                        </span>
                                        )
                                      : null}
                            </td>
                          )}
                        </tr>
                      )
                    })
                  })}
                </tbody>
              </table>
            </div>

            <div className={panel.dialogActions}>
              <button
                type="button"
                className={`${panel.btn} ${panel.btnSecondary}`}
                onClick={closeQuestion}
                aria-label={COPY.closeQuestion}
              >
                {COPY.close}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Asked once per row, over the grid it interrupts. The change goes
          through either way once it is confirmed; the history is what keeps
          it answerable afterwards. */}
      <Modal
        open={Boolean(changeTarget)}
        onClose={() => setChangeTarget(null)}
        title={COPY.changeOtherTitle}
      >
        {changeTarget && (
          <div className={panel.dialogBody}>
            <p className={panel.hint}>
              {COPY.changeOtherBody(changeTarget.response.graded_by_name)}
            </p>
            <div className={panel.dialogActions}>
              <button
                type="button"
                className={`${panel.btn} ${panel.btnPrimary}`}
                onClick={confirmChange}
              >
                {COPY.change}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(remainingTarget)}
        onClose={() => setRemainingTarget(null)}
        title={COPY.recordRemainingTitle}
      >
        <div className={panel.dialogBody}>
          <p className={panel.hint}>{COPY.recordRemainingBody(remainingTarget?.awaiting_count ?? 0)}</p>
          <div className={panel.dialogActions}>
            <button
              type="button"
              className={`${panel.btn} ${panel.btnPrimary}`}
              onClick={recordRemaining}
            >
              {COPY.recordRemaining}
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(regradeTarget)}
        onClose={() => setRegradeTarget(null)}
        title={COPY.regrade}
      >
        {regradeTarget && (
          <div className={panel.dialogBody}>
            <label className={panel.field}>
              {COPY.columnMarks}
              <input
                type="number"
                className={`${panel.input} ${panel.marksInput}`}
                min="0"
                max={regradeTarget.marks}
                step="0.5"
                value={regradeDraft.marks}
                onChange={event => setRegradeDraft(draft => ({
                  ...draft,
                  marks: clampMarks(event.target.value, regradeTarget.marks)
                }))}
              />
            </label>
            <label className={panel.field}>
              {COPY.reasonForChange}
              <input
                type="text"
                className={panel.input}
                value={regradeDraft.reason}
                onChange={event => setRegradeDraft(draft => ({ ...draft, reason: event.target.value }))}
              />
            </label>
            <div className={panel.dialogActions}>
              <button
                type="button"
                className={`${panel.btn} ${panel.btnPrimary}`}
                onClick={submitRegrade}
                disabled={!regradeDraft.reason.trim()}
              >
                {COPY.regrade}
              </button>
            </div>

            {history?.entries?.length > 0
              ? (
                <table className={panel.table}>
                  <thead>
                    <tr>
                      <th>{COPY.historyChangedBy}</th>
                      <th>{COPY.historyChangedAt}</th>
                      <th>{COPY.historyFrom}</th>
                      <th>{COPY.historyTo}</th>
                      <th>{COPY.historyReason}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.entries.map(entry => (
                      <tr key={entry.grade_history_id}>
                        <td>{entry.changed_by_name || entry.changed_by_email || '—'}</td>
                        <td>{new Date(entry.changed_at).toLocaleString()}</td>
                        <td>{entry.previous_marks ?? '—'}</td>
                        <td>{entry.new_marks}</td>
                        <td>{entry.reason || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                )
              : (
                <p className={styles.sectionEmpty}>{COPY.noHistory}</p>
                )}
          </div>
        )}
      </Modal>

      <GradeChangesModal
        open={changesTarget !== null}
        examId={examId}
        question={changesTarget === WHOLE_EXAM ? null : changesTarget}
        onClose={() => setChangesTarget(null)}
      />
    </div>
  )
}
