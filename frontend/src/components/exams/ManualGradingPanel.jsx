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
import styles from '../../pages/ExamAnalysisPage.module.css'

// Matches DEFAULT_BATCH_SIZE in the backend's services/manual_grading.py. Only
// used when several graders split one question; taking a whole question at once
// is the common case.
const BATCH_SIZE = 50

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

/**
 * Marks entered for one response, as the grader typed them.
 *
 * Kept as strings rather than numbers so a half-typed value does not get
 * coerced, and so an untouched field stays distinguishable from a typed zero.
 */
function emptyDraft () {
  return { marks: '', blanks: {}, comment: '', note: '' }
}

function draftToEntry (responseId, draft, blankKeys) {
  const entry = { student_question_response_id: responseId }

  if (blankKeys.length > 0) {
    const blanks = blankKeys
      .filter(key => (draft.blanks?.[key] ?? '') !== '')
      .map(key => ({ blank_key: key, marks: Number(draft.blanks[key]) }))
    if (blanks.length > 0) entry.blanks = blanks
  } else if (draft.marks !== '') {
    entry.marks = Number(draft.marks)
  }

  if (draft.comment) entry.grader_comment = draft.comment
  if (draft.note) entry.response_text = draft.note

  return entry
}

function hasAnyInput (draft) {
  return (
    draft.marks !== '' ||
    draft.comment !== '' ||
    draft.note !== '' ||
    Object.values(draft.blanks ?? {}).some(value => value !== '')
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
      setErrorMessage(getBackendErrorMessage(error, 'Unable to load the grading queue.'))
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
        getBackendErrorMessage(error, 'Unable to request a grading batch. Please try again.')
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
      setErrorMessage(getBackendErrorMessage(error, 'Unable to save the marks. Please try again.'))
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
          return draftToEntry(
            response.student_question_response_id,
            draft,
            session.blank_keys ?? []
          )
        })
        .filter(Boolean)

      await confirmGradingBatch(session.grading_session_id, entries)
      await closeSession()
    } catch (error) {
      // A lapsed reservation is the interesting failure: the batch may have
      // been handed to someone else while this grader was working.
      setErrorMessage(
        getBackendErrorMessage(error, 'Unable to save the marks. Please try again.')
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
      setErrorMessage(getBackendErrorMessage(error, 'Unable to save the marks. Please try again.'))
      setRemainingTarget(null)
    }
  }

  const runSearch = async event => {
    event.preventDefault()
    if (!searchTerm.trim()) return
    try {
      setSearchResults(await searchGradingResponses(examId, searchTerm.trim()))
    } catch (error) {
      setErrorMessage(getBackendErrorMessage(error, 'Unable to load the grading queue.'))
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
      setErrorMessage(getBackendErrorMessage(error, 'Unable to save the marks. Please try again.'))
    }
  }

  const setDraft = (responseId, patch) => {
    setDrafts(current => ({
      ...current,
      [responseId]: { ...(current[responseId] ?? emptyDraft()), ...patch }
    }))
  }

  const setBlankDraft = (responseId, blankKey, value) => {
    setDrafts(current => {
      const draft = current[responseId] ?? emptyDraft()
      return {
        ...current,
        [responseId]: { ...draft, blanks: { ...draft.blanks, [blankKey]: value } }
      }
    })
  }

  const blankKeys = session?.blank_keys ?? []
  const reservedMinutes = useMemo(
    () => (session ? minutesUntil(session.expires_at) : 0),
    [session]
  )

  if (isLoading) {
    return <p className={styles.sectionEmpty}>Loading exam analysis...</p>
  }

  return (
    <div>
      {errorMessage && <div className={styles.error} role="alert">{errorMessage}</div>}
      {notice && <p className={styles.sectionEmpty}>{notice}</p>}

      {queue.length === 0
        ? <p className={styles.sectionEmpty}>No questions on this exam need manual grading.</p>
        : (
          <div className={styles.quadrantFixed}>
            <table className={styles.quadrantTable}>
              <thead>
                <tr>
                  <th>Question</th>
                  <th>Type</th>
                  <th>Awaiting</th>
                  <th>Graded</th>
                  <th>Status</th>
                  <th>Grader</th>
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
                            Reserved by {name}
                          </span>
                        ))}
                    </td>
                    <td>
                      {question.awaiting_count > 0 && (
                        <>
                          <button type="button" onClick={() => claim(question, 'question')}>
                            Grade all responses
                          </button>
                          <button type="button" onClick={() => claim(question, 'batch')}>
                            Grade next {BATCH_SIZE}
                          </button>
                          {canRecordRemaining && (
                            <button type="button" onClick={() => setRemainingTarget(question)}>
                              Record remaining as 0
                            </button>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}

      {/* ---- Regrade: the path for one student rather than a batch ---- */}
      <form onSubmit={runSearch}>
        <label>
          Regrade
          <input
            type="search"
            value={searchTerm}
            placeholder="Student number or name"
            onChange={event => setSearchTerm(event.target.value)}
          />
        </label>
      </form>

      {searchResults?.length === 0 && (
        <p className={styles.sectionEmpty}>No responses matched that student.</p>
      )}

      {searchResults?.length > 0 && (
        <div className={styles.quadrantFixed}>
          <table className={styles.quadrantTable}>
            <thead>
              <tr>
                <th>Student</th>
                <th>Question</th>
                <th>Marks</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {searchResults.map(response => (
                <tr key={response.student_question_response_id}>
                  <td>{response.student_number} {studentName(response)}</td>
                  <td>Q{response.question_number}</td>
                  <td>{response.marks_awarded} of {response.marks}</td>
                  <td>
                    <button type="button" onClick={() => openRegrade(response)}>
                      Regrade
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
          <div>
            <p>Batch reserved for {reservedMinutes} more minutes</p>
            <p>Responses left blank are recorded as 0.</p>

            <div className={styles.quadrantFixed}>
              <table className={styles.quadrantTable}>
                <thead>
                  <tr>
                    <th>Student</th>
                    {blankKeys.length > 0
                      ? blankKeys.map(key => <th key={key}>Blank ({key})</th>)
                      : <th>Marks</th>}
                    <th>Feedback</th>
                  </tr>
                </thead>
                <tbody>
                  {session.responses.map(response => {
                    const responseId = response.student_question_response_id
                    const draft = drafts[responseId] ?? emptyDraft()
                    return (
                      <tr key={responseId}>
                        <td>{response.student_number} {studentName(response)}</td>
                        {blankKeys.length > 0
                          ? blankKeys.map(key => (
                            <td key={key}>
                              <input
                                type="number"
                                min="0"
                                max={session.marks}
                                step="0.5"
                                value={draft.blanks?.[key] ?? ''}
                                aria-label={`Blank (${key}) marks for ${response.student_number}`}
                                onChange={event => setBlankDraft(responseId, key, event.target.value)}
                              />
                              <span> of {session.marks}</span>
                            </td>
                            ))
                          : (
                            <td>
                              <input
                                type="number"
                                min="0"
                                max={session.marks}
                                step="0.5"
                                value={draft.marks}
                                aria-label={`Marks for ${response.student_number}`}
                                onChange={event => setDraft(responseId, { marks: event.target.value })}
                              />
                              <span> of {session.marks}</span>
                            </td>
                            )}
                        <td>
                          <input
                            type="text"
                            value={draft.comment}
                            aria-label={`Feedback for student ${response.student_number}`}
                            placeholder="Feedback for student"
                            onChange={event => setDraft(responseId, { comment: event.target.value })}
                          />
                          <input
                            type="text"
                            value={draft.note}
                            aria-label={`Answer note for ${response.student_number}`}
                            placeholder="Answer note (optional)"
                            onChange={event => setDraft(responseId, { note: event.target.value })}
                          />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <button type="button" onClick={() => setConfirmBatchOpen(true)} disabled={isSaving}>
              Confirm batch
            </button>
            <button type="button" onClick={release} disabled={isSaving}>
              Release batch
            </button>
          </div>
        )}
      </Modal>

      <Modal
        open={confirmBatchOpen}
        onClose={() => setConfirmBatchOpen(false)}
        title="Confirm this batch?"
      >
        <p>
          {session?.responses.length ?? 0} responses will be saved. Any left blank are recorded as 0.
        </p>
        <button type="button" onClick={confirmBatch} disabled={isSaving}>
          Confirm
        </button>
      </Modal>

      <Modal
        open={Boolean(remainingTarget)}
        onClose={() => setRemainingTarget(null)}
        title="Record remaining responses as 0?"
      >
        <p>
          {remainingTarget?.awaiting_count ?? 0} responses have not been graded. Recording them as 0
          completes this question and adds it to the statistics.
        </p>
        <button type="button" onClick={recordRemaining}>
          Record remaining as 0
        </button>
      </Modal>

      <Modal
        open={Boolean(regradeTarget)}
        onClose={() => setRegradeTarget(null)}
        title="Regrade"
      >
        {regradeTarget && (
          <div>
            <label>
              Marks
              <input
                type="number"
                min="0"
                max={regradeTarget.marks}
                step="0.5"
                value={regradeDraft.marks}
                onChange={event => setRegradeDraft(draft => ({ ...draft, marks: event.target.value }))}
              />
            </label>
            <label>
              Reason for change
              <input
                type="text"
                value={regradeDraft.reason}
                onChange={event => setRegradeDraft(draft => ({ ...draft, reason: event.target.value }))}
              />
            </label>
            <button
              type="button"
              onClick={submitRegrade}
              disabled={!regradeDraft.reason.trim()}
            >
              Regrade
            </button>

            {history?.entries?.length > 0
              ? (
                <table className={styles.quadrantTable}>
                  <thead>
                    <tr>
                      <th>Changed by</th>
                      <th>Changed at</th>
                      <th>From</th>
                      <th>To</th>
                      <th>Reason</th>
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
                <p className={styles.sectionEmpty}>
                  This response has not been changed since it was graded.
                </p>
                )}
          </div>
        )}
      </Modal>
    </div>
  )
}
