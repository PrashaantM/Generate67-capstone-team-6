import React, { useCallback, useEffect, useMemo, useState } from 'react'
import Modal from '../common/Modal'
import { storedTokenRole } from '../../utils/jwt'
import { getBackendErrorMessage } from '../../api/client'
import {
  claimGradingBatch,
  confirmGradingBatch,
  getGradingQueue,
  getResponseGradeHistory,
  recordRemainingAsZero,
  regradeResponse,
  releaseGradingBatch,
  searchGradingResponses
} from '../../api/grading'
import { questionTypeLabel } from '../../utils/questionTypes'
// The quadrant shell (tables, status badges, empty states) belongs to the
// analysis page this panel sits inside; everything this panel adds of its own
// lives in its own stylesheet.
import styles from '../../pages/ExamAnalysisPage.module.css'
import panel from './ManualGradingPanel.module.css'

// Matches DEFAULT_BATCH_SIZE in the backend's services/manual_grading.py. Only
// used when several graders split one question; taking a whole question at once
// is the common case.
const BATCH_SIZE = 50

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
  columnGrader: 'Grader',
  columnStudent: 'Student',
  columnMarks: 'Marks',
  columnFeedback: 'Feedback',
  reservedBy: name => `Reserved by ${name}`,
  gradeAll: 'Grade all responses',
  gradeNext: count => `Grade next ${count}`,
  recordRemaining: 'Record remaining as 0',
  confirmBatch: 'Confirm batch',
  confirm: 'Confirm',
  releaseBatch: 'Release batch',
  blankRecordedAsZero: 'Responses left blank are recorded as 0.',
  batchReserved: minutes => `Batch reserved for ${minutes} more minutes`,
  studentAnswer: "Student's answer",
  answerMatched: 'Accepted',
  answerUnmatched: 'No match',
  autoFillHint:
    'Marks fill in automatically when the answer matches an accepted answer.',
  acceptedAnswers: 'Accepted answers',
  blankLabel: key => `Blank (${key})`,
  outOf: total => `of ${total}`,
  feedbackForStudent: 'Feedback for student',
  confirmBatchTitle: 'Confirm this batch?',
  confirmBatchBody: count =>
    `${count} responses will be saved. Any left blank are recorded as 0.`,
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
  claimFailed: 'Unable to request a grading batch. Please try again.',
  queueFailed: 'Unable to load the grading queue.'
}

function studentName (response) {
  return [response.first_name, response.last_name].filter(Boolean).join(' ')
}

function minutesUntil (isoTimestamp) {
  const remainingMs = new Date(isoTimestamp).getTime() - Date.now()
  return Math.max(0, Math.round(remainingMs / 60000))
}

function statusClass (status) {
  if (status === 'Complete') return styles.statusPositive
  if (status === 'In progress') return styles.statusNeutral
  return styles.statusWarning
}

function normalizeAnswer (text) {
  return (text ?? '').trim().toLowerCase()
}

/**
 * Accepted answers for one blank, or for a short answer question's single slot.
 */
function acceptedFor (session, blankKey) {
  const group = (session.accepted_answers ?? []).find(
    entry => (entry.blank_key ?? null) === (blankKey ?? null)
  )
  return group?.answers ?? []
}

/**
 * Whether a transcribed answer is one the instructor said to accept.
 *
 * Compared case-insensitively and trimmed, which is the only leniency applied:
 * anything beyond that (a misspelling, a synonym nobody listed) is a judgement
 * the grader makes, with the accepted list shown alongside.
 */
function matchesAccepted (session, blankKey, typed) {
  const normalized = normalizeAnswer(typed)
  if (!normalized) return false
  return acceptedFor(session, blankKey).some(
    answer => normalizeAnswer(answer) === normalized
  )
}

/**
 * One response as the grader has filled it in.
 *
 * `answers` holds the transcribed text per blank (key '' for short answer);
 * `marks` holds whatever the marks boxes currently show. Marks are strings so
 * an untouched box stays distinguishable from a typed zero, and so auto-filling
 * one never has to guess whether the grader had already overridden it.
 */
function emptyDraft () {
  return { answers: {}, marks: {}, comment: '' }
}

const SHORT_ANSWER_SLOT = ''

function draftSlots (session) {
  return session.blank_keys?.length > 0 ? session.blank_keys : [SHORT_ANSWER_SLOT]
}

function draftToEntry (responseId, draft, session) {
  const entry = { student_question_response_id: responseId }
  const slots = draftSlots(session)

  if (slots.length > 1) {
    const blanks = slots
      .filter(slot => (draft.marks?.[slot] ?? '') !== '')
      .map(slot => ({ blank_key: slot, marks: Number(draft.marks[slot]) }))
    if (blanks.length > 0) entry.blanks = blanks
  } else if ((draft.marks?.[SHORT_ANSWER_SLOT] ?? '') !== '') {
    entry.marks = Number(draft.marks[SHORT_ANSWER_SLOT])
  }

  // The transcription is stored per response, so a later appeal can see what
  // was actually written. Blanks are joined in slot order for the same reason.
  const transcribed = slots
    .map(slot => draft.answers?.[slot] ?? '')
    .filter(value => value !== '')
  if (transcribed.length > 0) entry.response_text = transcribed.join(' | ')

  if (draft.comment) entry.grader_comment = draft.comment

  return entry
}

function hasAnyInput (draft) {
  return (
    draft.comment !== '' ||
    Object.values(draft.answers ?? {}).some(value => value !== '') ||
    Object.values(draft.marks ?? {}).some(value => value !== '')
  )
}

export default function ManualGradingPanel ({ examId, onGraded }) {
  // Closing out other people's outstanding work is instructor-only. The
  // backend rejects it for a TA regardless; this only keeps the button from
  // being offered to someone who cannot use it.
  // Read from storage rather than the auth context so the panel renders
  // standalone, from the same source the request interceptor uses.
  const canRecordRemaining = storedTokenRole() === 'instructor'

  const [queue, setQueue] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [notice, setNotice] = useState('')

  const [session, setSession] = useState(null)
  const [drafts, setDrafts] = useState({})
  const [isSaving, setIsSaving] = useState(false)
  const [confirmBatchOpen, setConfirmBatchOpen] = useState(false)
  const [remainingTarget, setRemainingTarget] = useState(null)

  const [searchTerm, setSearchTerm] = useState('')
  const [searchResults, setSearchResults] = useState(null)
  const [regradeTarget, setRegradeTarget] = useState(null)
  const [regradeDraft, setRegradeDraft] = useState({ marks: '', reason: '' })
  const [history, setHistory] = useState(null)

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

  const claim = async (question, scope) => {
    setNotice('')
    try {
      const claimed = await claimGradingBatch(examId, question.exam_question_id, {
        scope,
        batchSize: scope === 'batch' ? BATCH_SIZE : null
      })
      setSession(claimed)
      setDrafts(
        Object.fromEntries(
          claimed.responses.map(response => [
            response.student_question_response_id,
            emptyDraft()
          ])
        )
      )
    } catch (error) {
      setErrorMessage(
        getBackendErrorMessage(error, COPY.claimFailed)
      )
    }
  }

  const closeSession = async () => {
    setSession(null)
    setDrafts({})
    setConfirmBatchOpen(false)
    await loadQueue()
    onGraded?.()
  }

  const release = async () => {
    if (!session) return
    try {
      await releaseGradingBatch(session.grading_session_id)
    } catch (error) {
      setErrorMessage(getBackendErrorMessage(error, COPY.saveFailed))
    }
    await closeSession()
  }

  const confirmBatch = async () => {
    if (!session) return
    setIsSaving(true)
    try {
      const entries = session.responses
        .map(response => {
          const draft = drafts[response.student_question_response_id] ?? emptyDraft()
          if (!hasAnyInput(draft)) return null
          return draftToEntry(response.student_question_response_id, draft, session)
        })
        .filter(Boolean)

      await confirmGradingBatch(session.grading_session_id, entries)
      await closeSession()
    } catch (error) {
      // A lapsed reservation is the interesting failure: the batch may have
      // been handed to someone else while this grader was working.
      setErrorMessage(
        getBackendErrorMessage(error, COPY.saveFailed)
      )
      setConfirmBatchOpen(false)
    } finally {
      setIsSaving(false)
    }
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
      setSearchResults(await searchGradingResponses(examId, searchTerm.trim()))
      await loadQueue()
      onGraded?.()
    } catch (error) {
      setErrorMessage(getBackendErrorMessage(error, COPY.saveFailed))
    }
  }

  const setComment = (responseId, comment) => {
    setDrafts(current => ({
      ...current,
      [responseId]: { ...(current[responseId] ?? emptyDraft()), comment }
    }))
  }

  const setSlotMarks = (responseId, slot, value) => {
    setDrafts(current => {
      const draft = current[responseId] ?? emptyDraft()
      return {
        ...current,
        [responseId]: { ...draft, marks: { ...draft.marks, [slot]: value } }
      }
    })
  }

  /**
   * Record a transcribed answer and, when it is one the instructor listed,
   * fill in its marks.
   *
   * This is the point of transcribing at all: an exact match is settled from
   * the accepted list rather than by the grader making the same call for every
   * student, which is what kept marks consistent between graders. A non-match
   * clears the auto-filled marks rather than leaving a stale value behind, so
   * correcting a typo cannot silently keep the marks it briefly earned.
   */
  const setSlotAnswer = (responseId, slot, value) => {
    setDrafts(current => {
      const draft = current[responseId] ?? emptyDraft()
      const perSlotMarks = slotMarks(slot)
      const nextMarks = matchesAccepted(session, slotBlankKey(slot), value)
        ? String(perSlotMarks)
        : ''

      return {
        ...current,
        [responseId]: {
          ...draft,
          answers: { ...draft.answers, [slot]: value },
          marks: { ...draft.marks, [slot]: nextMarks }
        }
      }
    })
  }

  const slots = session ? draftSlots(session) : []
  const isFillInTheBlank = (session?.blank_keys?.length ?? 0) > 0

  // A blank's share of the question when its marks are filled in from a match.
  // Split evenly rather than stored: a per-blank allocation would have to be
  // kept in step with the question's marks and with bank-side blank edits.
  function slotMarks (slot) {
    if (!session) return 0
    if (!isFillInTheBlank) return session.marks
    return Math.round((session.marks / session.blank_keys.length) * 100) / 100
  }

  function slotBlankKey (slot) {
    return slot === SHORT_ANSWER_SLOT ? null : slot
  }
  const reservedMinutes = useMemo(
    () => (session ? minutesUntil(session.expires_at) : 0),
    [session]
  )

  if (isLoading) {
    return <p className={styles.sectionEmpty}>{COPY.loading}</p>
  }

  return (
    <div className={panel.panel}>
      {errorMessage && <div className={styles.error} role="alert">{errorMessage}</div>}
      {notice && <p className={styles.sectionEmpty}>{notice}</p>}

      {queue.length === 0
        ? <p className={styles.sectionEmpty}>{COPY.sectionEmpty}</p>
        : (
          <div className={styles.quadrantFixed}>
            <table className={styles.quadrantTable}>
              <thead>
                <tr>
                  <th>{COPY.columnQuestion}</th>
                  <th>{COPY.columnType}</th>
                  <th>{COPY.columnAwaiting}</th>
                  <th>{COPY.columnGraded}</th>
                  <th>{COPY.columnStatus}</th>
                  <th>{COPY.columnGrader}</th>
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
                      <span className={`${styles.statusBadge} ${statusClass(question.status)}`}>
                        {question.status}
                      </span>
                    </td>
                    <td>
                      {question.graders.length === 0
                        ? '—'
                        : question.graders.map(name => (
                          <span key={name} className={styles.statusBadge}>
                            {COPY.reservedBy(name)}
                          </span>
                        ))}
                    </td>
                    <td>
                      {question.awaiting_count > 0 && (
                        <div className={panel.rowActions}>
                          <button
                            type="button"
                            className={`${panel.btn} ${panel.btnPrimary}`}
                            onClick={() => claim(question, 'question')}
                          >
                            {COPY.gradeAll}
                          </button>
                          <button
                            type="button"
                            className={`${panel.btn} ${panel.btnSecondary}`}
                            onClick={() => claim(question, 'batch')}
                          >
                            {COPY.gradeNext(BATCH_SIZE)}
                          </button>
                          {canRecordRemaining && (
                            <button
                              type="button"
                              className={`${panel.btn} ${panel.btnQuiet}`}
                              onClick={() => setRemainingTarget(question)}
                            >
                              {COPY.recordRemaining}
                            </button>
                          )}
                        </div>
                      )}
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
        <div className={styles.quadrantFixed}>
          <table className={styles.quadrantTable}>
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
      <Modal
        open={Boolean(session)}
        onClose={release}
        title={session ? `Q${session.question_number} — ${session.question_text}` : 'Grading'}
      >
        {session && (
          <div className={panel.dialogBody}>
            <p className={panel.hint}>{COPY.batchReserved(reservedMinutes)}</p>
            <p className={panel.hint}>{COPY.autoFillHint}</p>
            <p className={panel.hint}>{COPY.blankRecordedAsZero}</p>

            {/* The standard the grader is applying, kept on screen rather than
                on the separate answer key page. */}
            {(session.accepted_answers ?? []).length > 0 && (
              <div className={panel.acceptedAnswers}>
                <strong>{COPY.acceptedAnswers}</strong>
                {session.accepted_answers.map(group => (
                  <div
                    key={group.blank_key ?? SHORT_ANSWER_SLOT}
                    className={panel.acceptedRow}
                  >
                    {group.blank_key && (
                      <span className={panel.acceptedBlank}>
                        {COPY.blankLabel(group.blank_key)}
                      </span>
                    )}
                    <span>{group.answers.join(', ')}</span>
                  </div>
                ))}
              </div>
            )}

            <div className={styles.quadrantFixed}>
              <table className={styles.quadrantTable}>
                <thead>
                  <tr>
                    <th>{COPY.columnStudent}</th>
                    {slots.map(slot => (
                      <th key={slot || 'answer'}>
                        {slot === SHORT_ANSWER_SLOT
                          ? COPY.studentAnswer
                          : COPY.blankLabel(slot)}
                      </th>
                    ))}
                    <th>{COPY.columnMarks}</th>
                    <th>{COPY.columnFeedback}</th>
                  </tr>
                </thead>
                <tbody>
                  {session.responses.map(response => {
                    const responseId = response.student_question_response_id
                    const draft = drafts[responseId] ?? emptyDraft()
                    return (
                      <tr key={responseId}>
                        <td>{response.student_number} {studentName(response)}</td>

                        {slots.map(slot => {
                          const typed = draft.answers?.[slot] ?? ''
                          const matched = matchesAccepted(session, slotBlankKey(slot), typed)
                          const slotName = slot === SHORT_ANSWER_SLOT
                            ? COPY.studentAnswer
                            : COPY.blankLabel(slot)
                          return (
                            <td key={slot || 'answer'}>
                              <input
                                type="text"
                                className={`${panel.input} ${panel.answerInput}`}
                                value={typed}
                                aria-label={`${slotName} for ${response.student_number}`}
                                onChange={event =>
                                  setSlotAnswer(responseId, slot, event.target.value)}
                              />
                              {typed !== '' && (
                                <span
                                  className={`${styles.statusBadge} ${
                                    matched ? styles.statusPositive : styles.statusWarning
                                  }`}
                                >
                                  {matched ? COPY.answerMatched : COPY.answerUnmatched}
                                </span>
                              )}
                            </td>
                          )
                        })}

                        <td className={panel.marksCell}>
                          {slots.map(slot => (
                            <span key={slot || 'answer'} className={panel.marksRow}>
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
                              />
                              <span className={panel.marksOutOf}>
                                {COPY.outOf(slotMarks(slot))}
                              </span>
                            </span>
                          ))}
                        </td>

                        <td>
                          <input
                            type="text"
                            className={`${panel.input} ${panel.commentInput}`}
                            value={draft.comment}
                            aria-label={`${COPY.feedbackForStudent} ${response.student_number}`}
                            placeholder={COPY.feedbackForStudent}
                            onChange={event => setComment(responseId, event.target.value)}
                          />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <div className={panel.dialogActions}>
              <button
                type="button"
                className={`${panel.btn} ${panel.btnSecondary}`}
                onClick={release}
                disabled={isSaving}
              >
                {COPY.releaseBatch}
              </button>
              <button
                type="button"
                className={`${panel.btn} ${panel.btnPrimary}`}
                onClick={() => setConfirmBatchOpen(true)}
                disabled={isSaving}
              >
                {COPY.confirmBatch}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={confirmBatchOpen}
        onClose={() => setConfirmBatchOpen(false)}
        title={COPY.confirmBatchTitle}
      >
        <div className={panel.dialogBody}>
          <p className={panel.hint}>{COPY.confirmBatchBody(session?.responses.length ?? 0)}</p>
          <div className={panel.dialogActions}>
            <button
              type="button"
              className={`${panel.btn} ${panel.btnPrimary}`}
              onClick={confirmBatch}
              disabled={isSaving}
            >
              {COPY.confirm}
            </button>
          </div>
        </div>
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
                onChange={event => setRegradeDraft(draft => ({ ...draft, marks: event.target.value }))}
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
                <table className={styles.quadrantTable}>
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
    </div>
  )
}
