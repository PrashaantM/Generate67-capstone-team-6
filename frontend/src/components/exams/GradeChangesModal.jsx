import React, { useCallback, useEffect, useState } from 'react'
import Modal from '../common/Modal'
import { getBackendErrorMessage } from '../../api/client'
import { getExamGradeHistory } from '../../api/grading'
import panel from './ManualGradingPanel.module.css'

// One page of changes. Only regrades are recorded, so an exam produces few of
// them; this is a guard against an unbounded query rather than a size a normal
// exam is expected to exceed.
const PAGE_SIZE = 50

// Every user-facing string in this dialog, in one place: the wording is
// reviewed separately from the code, so a revision should be a single edit
// here rather than a hunt through the markup below.
const COPY = {
  title: 'Grade history',
  columnChangedAt: 'Changed at',
  columnStudent: 'Student',
  columnQuestion: 'Question',
  columnChangedBy: 'Changed by',
  columnFrom: 'From',
  columnTo: 'To',
  columnReason: 'Reason',
  empty: 'No grades have been changed on this exam.',
  emptyForQuestion: 'No grades have been changed on this question.',
  filteredToQuestion: number => `Showing Q${number} only`,
  loadFailed: 'Unable to load the grade changes.',
  loading: 'Loading grade changes...',
  older: 'Older',
  newer: 'Newer',
  noValue: '—'
}

function studentName (entry) {
  return [entry.first_name, entry.last_name].filter(Boolean).join(' ')
}

/**
 * Every mark change on an exam, newest first.
 *
 * Opened either from the panel, for the whole exam, or from a question's row,
 * in which case it opens narrowed to that question. The narrowed view is the
 * same list with a filter rather than a second screen, because a per-question
 * view cannot answer "what has been changed on this exam" and the exam-wide
 * one answers both.
 */
export default function GradeChangesModal ({ open, examId, question, onClose }) {
  const examQuestionId = question?.exam_question_id ?? null

  const [entries, setEntries] = useState([])
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const [isLoading, setIsLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    if (open) setOffset(0)
  }, [open, examQuestionId])

  // What the dialog was opened on, and nothing else. Widening a question's
  // history to the whole exam from inside it was a way back to a list that is
  // one press away on the tab behind, and it left the dialog's title and its
  // contents saying different things.
  const filterQuestionId = examQuestionId

  const load = useCallback(async () => {
    if (!open) return
    setIsLoading(true)
    try {
      const data = await getExamGradeHistory(examId, {
        examQuestionId: filterQuestionId,
        limit: PAGE_SIZE,
        offset
      })
      setEntries(data.entries ?? [])
      setTotal(data.total ?? 0)
      setErrorMessage('')
    } catch (error) {
      setErrorMessage(getBackendErrorMessage(error, COPY.loadFailed))
    } finally {
      setIsLoading(false)
    }
  }, [open, examId, filterQuestionId, offset])

  useEffect(() => {
    load()
  }, [load])

  const hasOlder = offset + entries.length < total
  const hasNewer = offset > 0

  return (
    <Modal open={open} onClose={onClose} xwide title={COPY.title}>
      <div className={panel.dialogBody}>
        {filterQuestionId !== null && (
          <p className={panel.hint}>
            {COPY.filteredToQuestion(question.question_number)}
          </p>
        )}

        {errorMessage && <div className={panel.error} role="alert">{errorMessage}</div>}

        {isLoading
          ? <p className={panel.emptyState}>{COPY.loading}</p>
          : entries.length === 0
            ? (
              <p className={panel.emptyState}>
                {filterQuestionId === null ? COPY.empty : COPY.emptyForQuestion}
              </p>
              )
            : (
              <div className={panel.tableWrap}>
                <table className={panel.table}>
                  <thead>
                    <tr>
                      <th>{COPY.columnChangedAt}</th>
                      <th>{COPY.columnStudent}</th>
                      <th>{COPY.columnQuestion}</th>
                      <th>{COPY.columnChangedBy}</th>
                      <th>{COPY.columnFrom}</th>
                      <th>{COPY.columnTo}</th>
                      <th>{COPY.columnReason}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {entries.map(entry => (
                      <tr key={entry.grade_history_id}>
                        <td>{new Date(entry.changed_at).toLocaleString()}</td>
                        <td>{entry.student_number} {studentName(entry)}</td>
                        <td>Q{entry.question_number}</td>
                        <td>
                          {entry.changed_by_name || entry.changed_by_email || COPY.noValue}
                        </td>
                        <td>{entry.previous_marks ?? COPY.noValue}</td>
                        <td>{entry.new_marks}</td>
                        <td>{entry.reason || COPY.noValue}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              )}

        {(hasOlder || hasNewer) && (
          <div className={panel.dialogActions}>
            <button
              type="button"
              className={`${panel.btn} ${panel.btnSecondary}`}
              onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
              disabled={!hasNewer}
            >
              {COPY.newer}
            </button>
            <button
              type="button"
              className={`${panel.btn} ${panel.btnSecondary}`}
              onClick={() => setOffset(offset + PAGE_SIZE)}
              disabled={!hasOlder}
            >
              {COPY.older}
            </button>
          </div>
        )}
      </div>
    </Modal>
  )
}
