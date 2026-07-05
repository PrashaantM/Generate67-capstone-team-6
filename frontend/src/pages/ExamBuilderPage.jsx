import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  bulkAttachExamQuestions,
  fetchAvailableExamQuestions,
  fetchExamQuestions,
  reorderExamQuestions,
  updateExamQuestion,
} from '../api/client'
import styles from './ExamBuilderPage.module.css'

function getErrorMessage (error) {
  const detail = error.response?.data?.detail

  if (typeof detail === 'string') {
    return detail
  }

  if (Array.isArray(detail)) {
    return detail
      .map(item => item.msg || item.message)
      .filter(Boolean)
      .join(' ')
  }

  return 'Unable to complete the request. Please try again.'
}

function getNextQuestionNumber (attachedQuestions, offset) {
  const maxQuestionNumber = attachedQuestions.reduce(
    (max, question) => Math.max(max, Number(question.question_number || 0)),
    0
  )

  return maxQuestionNumber + offset + 1
}

function sortByQuestionNumber (questions) {
  return [...questions].sort(
    (left, right) => Number(left.question_number) - Number(right.question_number)
  )
}

function renumberQuestions (questions) {
  return questions.map((question, index) => ({
    ...question,
    question_number: index + 1,
  }))
}

export default function ExamBuilderPage () {
  const navigate = useNavigate()
  const { examId } = useParams()
  const validExamId = /^\d+$/.test(examId || '')

  const [availableQuestions, setAvailableQuestions] = useState([])
  const [attachedQuestions, setAttachedQuestions] = useState([])
  const [selectedQuestionIds, setSelectedQuestionIds] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [draftDirty, setDraftDirty] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const selectedQuestions = useMemo(
    () =>
      availableQuestions.filter(question =>
        selectedQuestionIds.includes(question.question_id)
      ),
    [availableQuestions, selectedQuestionIds]
  )

  const loadBuilderData = useCallback(async () => {
    if (!validExamId) {
      setError('Invalid exam ID.')
      setLoading(false)
      return
    }

    setLoading(true)
    setError('')

    try {
      const [availableResponse, attachedResponse] = await Promise.all([
        fetchAvailableExamQuestions(examId),
        fetchExamQuestions(examId),
      ])

      const attachedQuestionIds = new Set(
        attachedResponse.data.map(question => question.question_id)
      )

      setAvailableQuestions(
        availableResponse.data.filter(
          question => !attachedQuestionIds.has(question.question_id)
        )
      )
      setAttachedQuestions(sortByQuestionNumber(attachedResponse.data))
      setSelectedQuestionIds([])
      setDraftDirty(false)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }, [examId, validExamId])

  useEffect(() => {
    loadBuilderData()
  }, [loadBuilderData])

  function toggleQuestion (questionId) {
    setSelectedQuestionIds(current =>
      current.includes(questionId)
        ? current.filter(id => id !== questionId)
        : [...current, questionId]
    )
    setSuccess('')
  }

  function moveAttachedQuestion (examQuestionId, direction) {
    setAttachedQuestions(current => {
      const index = current.findIndex(
        question => question.exam_question_id === examQuestionId
      )

      const targetIndex = index + direction
      if (index < 0 || targetIndex < 0 || targetIndex >= current.length) {
        return current
      }

      const reordered = [...current]
      const [movedQuestion] = reordered.splice(index, 1)
      reordered.splice(targetIndex, 0, movedQuestion)
      return renumberQuestions(reordered)
    })

    setDraftDirty(true)
    setSuccess('')
  }

  function updateLocalMarks (examQuestionId, marks) {
    setAttachedQuestions(current =>
      current.map(question =>
        question.exam_question_id === examQuestionId
          ? { ...question, marks }
          : question
      )
    )

    setDraftDirty(true)
    setSuccess('')
  }

  async function handleAttachSelected () {
    if (saving || selectedQuestions.length === 0) return

    setSaving(true)
    setError('')
    setSuccess('')

    const payload = {
      questions: selectedQuestions.map((question, index) => ({
        question_id: question.question_id,
        question_number: getNextQuestionNumber(attachedQuestions, index),
        marks: 1,
      })),
    }

    try {
      const response = await bulkAttachExamQuestions(examId, payload)
      setAttachedQuestions(current =>
        sortByQuestionNumber([...current, ...response.data])
      )
      const attachedIds = new Set(response.data.map(question => question.question_id))
      setAvailableQuestions(current =>
        current.filter(question => !attachedIds.has(question.question_id))
      )
      setSelectedQuestionIds([])
      setDraftDirty(false)
      setSuccess('Selected questions added to the exam draft.')
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSaving(false)
    }
  }

  async function handleSaveDraft () {
    if (saving || attachedQuestions.length === 0) return

    setSaving(true)
    setError('')
    setSuccess('')

    const normalizedQuestions = renumberQuestions(attachedQuestions)
    const invalidMarks = normalizedQuestions.some(
      question => Number(question.marks) <= 0 || Number.isNaN(Number(question.marks))
    )

    if (invalidMarks) {
      setError('Marks must be greater than zero.')
      setSaving(false)
      return
    }

    try {
      await reorderExamQuestions(examId, {
        questions: normalizedQuestions.map(question => ({
          exam_question_id: question.exam_question_id,
          question_number: question.question_number,
        })),
      })

      const updatedRows = await Promise.all(
        normalizedQuestions.map(question =>
          updateExamQuestion(examId, question.exam_question_id, {
            marks: Number(question.marks),
          })
        )
      )

      setAttachedQuestions(sortByQuestionNumber(
        updatedRows.map(response => response.data)
      ))
      setDraftDirty(false)
      setSuccess('Exam draft saved.')
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Exam Builder</p>
          <h1>Build Exam {examId}</h1>
          <p className={styles.description}>
            Select, order, assign marks, and save questions for this draft exam.
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.secondary}
            onClick={() => navigate('/exams')}
          >
            Back to Exams
          </button>

          <button
            type="button"
            className={styles.secondary}
            onClick={handleSaveDraft}
            disabled={!validExamId || saving || attachedQuestions.length === 0 || !draftDirty}
          >
            {saving ? 'Saving...' : 'Save Draft'}
          </button>

          <button
            type="button"
            className={styles.primary}
            onClick={handleAttachSelected}
            disabled={!validExamId || saving || selectedQuestions.length === 0}
          >
            {saving
              ? 'Adding...'
              : `Add selected (${selectedQuestions.length})`}
          </button>
        </div>
      </div>

      {success && (
        <p className={styles.success} role="status">
          {success}
        </p>
      )}

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      {loading && (
        <p className={styles.message}>Loading exam builder...</p>
      )}

      {!loading && !error && (
        <div className={styles.grid}>
          <section className={styles.panel} aria-labelledby="available-heading">
            <div className={styles.panelHeader}>
              <h2 id="available-heading">Available Questions</h2>
              <span>{availableQuestions.length} available</span>
            </div>

            {availableQuestions.length === 0 ? (
              <div className={styles.empty}>
                <h3>No available questions</h3>
                <p>All eligible questions may already be attached.</p>
              </div>
            ) : (
              <div className={styles.questionList}>
                {availableQuestions.map(question => (
                  <label
                    key={question.question_id}
                    className={styles.questionCard}
                  >
                    <input
                      type="checkbox"
                      checked={selectedQuestionIds.includes(question.question_id)}
                      onChange={() => toggleQuestion(question.question_id)}
                    />
                    <span>
                      <strong>{question.question_text}</strong>
                      <span className={styles.metadata}>
                        {question.bank_name}
                        {question.difficulty ? ` · ${question.difficulty}` : ''}
                        {question.topic ? ` · ${question.topic}` : ''}
                      </span>
                      <span className={styles.metadata}>
                        {question.option_count} options
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            )}
          </section>

          <section className={styles.panel} aria-labelledby="attached-heading">
            <div className={styles.panelHeader}>
              <h2 id="attached-heading">Exam Draft Questions</h2>
              <span>{attachedQuestions.length} attached</span>
            </div>

            {attachedQuestions.length === 0 ? (
              <div className={styles.empty}>
                <h3>No questions attached</h3>
                <p>Select questions from the available list to start the draft.</p>
              </div>
            ) : (
              <ol className={styles.attachedList}>
                {attachedQuestions.map((question, index) => (
                  <li key={question.exam_question_id}>
                    <div className={styles.attachedQuestion}>
                      <div>
                        <strong>
                          {question.question_number}. {question.question_text}
                        </strong>
                        <span className={styles.metadata}>
                          {question.bank_name}
                          {question.difficulty ? ` · ${question.difficulty}` : ''}
                          {question.topic ? ` · ${question.topic}` : ''}
                        </span>
                      </div>

                      <div className={styles.controls}>
                        <label className={styles.marksField}>
                          Marks
                          <input
                            type="number"
                            min="0.5"
                            step="0.5"
                            value={question.marks}
                            aria-label={`Marks for ${question.question_text}`}
                            onChange={event =>
                              updateLocalMarks(
                                question.exam_question_id,
                                event.target.value
                              )
                            }
                          />
                        </label>

                        <button
                          type="button"
                          className={styles.smallButton}
                          onClick={() =>
                            moveAttachedQuestion(question.exam_question_id, -1)
                          }
                          disabled={saving || index === 0}
                        >
                          Move up
                        </button>

                        <button
                          type="button"
                          className={styles.smallButton}
                          onClick={() =>
                            moveAttachedQuestion(question.exam_question_id, 1)
                          }
                          disabled={saving || index === attachedQuestions.length - 1}
                        >
                          Move down
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
