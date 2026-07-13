import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  bulkAttachExamQuestions,
  deleteExamQuestion,
  fetchAvailableExamQuestions,
  fetchExamById,
  fetchExamQuestions,
  reorderExamQuestions,
  updateExam,
  updateExamQuestion,
} from '../api/client'
import { fetchCourseOfferings, fetchCourses } from '../api/courses'
import ExamAutoGenerationPanel from '../components/exams/ExamAutoGenerationPanel'
import ExamParametersPanel from '../components/exams/ExamParametersPanel'
import ExamVariantPanel from '../components/exams/ExamVariantPanel'
import ExamWizardSteps from '../components/exams/ExamWizardSteps'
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

  return error.message || 'Unable to complete the request. Please try again.'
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

  const [activeStep, setActiveStep] = useState('select')
  const [selectionMode, setSelectionMode] = useState('manual')
  const [courseId, setCourseId] = useState(null)
  const [examStatus, setExamStatus] = useState(null)
  const [showParameters, setShowParameters] = useState(false)
  const [availableQuestions, setAvailableQuestions] = useState([])
  const [attachedQuestions, setAttachedQuestions] = useState([])
  const [selectedQuestionIds, setSelectedQuestionIds] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [draftDirty, setDraftDirty] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const totalMarks = useMemo(
    () =>
      attachedQuestions.reduce(
        (total, question) => total + Number(question.marks || 0),
        0
      ),
    [attachedQuestions]
  )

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
      const [availableResponse, attachedResponse, examResponse] = await Promise.all([
        fetchAvailableExamQuestions(examId),
        fetchExamQuestions(examId),
        fetchExamById(examId),
      ])

      const offeringId = examResponse.data.offering_id
      setExamStatus(examResponse.data.status || 'draft')
      const coursesResponse = await fetchCourses()
      const coursesWithOfferings = await Promise.all(
        coursesResponse.data.map(async course => ({
          course,
          offerings: (await fetchCourseOfferings(course.course_id)).data,
        }))
      )
      const matchingCourse = coursesWithOfferings.find(({ offerings }) =>
        offerings.some(
          offering => Number(offering.offering_id) === Number(offeringId)
        )
      )

      setCourseId(matchingCourse?.course.course_id ?? null)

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

  function updateLocalMandatory (examQuestionId, isMandatory) {
    setAttachedQuestions(current =>
      current.map(question =>
        question.exam_question_id === examQuestionId
          ? { ...question, is_mandatory: isMandatory }
          : question
      )
    )

    setDraftDirty(true)
    setSuccess('')
  }

  async function handleAttachSelected (options = {}) {
    if (saving || selectedQuestions.length === 0) return

    setSaving(true)
    setError('')
    setSuccess('')

    const payload = {
      questions: selectedQuestions.map((question, index) => ({
        question_id: question.question_id,
        question_number: getNextQuestionNumber(attachedQuestions, index),
        marks: 1,
        is_mandatory: false,
      })),
    }

    try {
      const response = await bulkAttachExamQuestions(examId, payload)
      const savedQuestions = sortByQuestionNumber([
        ...attachedQuestions,
        ...response.data,
      ])
      const savedTotalMarks = savedQuestions.reduce(
        (sum, question) => sum + Number(question.marks || 0),
        0
      )

      await updateExam(examId, {
        total_marks: savedTotalMarks,
      })

      setAttachedQuestions(savedQuestions)
      const attachedIds = new Set(response.data.map(question => question.question_id))
      setAvailableQuestions(current =>
        current.filter(question => !attachedIds.has(question.question_id))
      )
      setSelectedQuestionIds([])
      setDraftDirty(false)
      setSuccess('Selected questions added to the exam draft.')

      if (options.navigateAfter) {
        navigate(options.navigateAfter)
      } else {
        setActiveStep(options.nextStep || 'select')
      }

      return true
    } catch (requestError) {
      setError(getErrorMessage(requestError))
      return false
    } finally {
      setSaving(false)
    }
  }

  async function handleRemoveQuestion (examQuestionId) {
    if (saving) return

    const confirmMessage = draftDirty
      ? 'Remove this question from the exam draft? This will discard unsaved order, marks, and mandatory changes.'
      : 'Remove this question from the exam draft?'

    if (!window.confirm(confirmMessage)) return

    setSaving(true)
    setError('')
    setSuccess('')

    try {
      await deleteExamQuestion(examId, examQuestionId)
      await loadBuilderData()
      setSuccess('Question removed from the exam draft.')
      setActiveStep('review')
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSaving(false)
    }
  }

  async function handleSaveDraft (options = {}) {
    if (saving) return false

    if (attachedQuestions.length === 0) {
      if (options.navigateAfter) navigate(options.navigateAfter)
      if (options.nextStep) setActiveStep(options.nextStep)
      return true
    }

    if (!draftDirty) {
      if (options.navigateAfter) navigate(options.navigateAfter)
      if (options.nextStep) setActiveStep(options.nextStep)
      return true
    }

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
            is_mandatory: Boolean(question.is_mandatory),
          })
        )
      )

      const savedQuestions = sortByQuestionNumber(
        updatedRows.map(response => response.data)
      )
      const savedTotalMarks = savedQuestions.reduce(
        (sum, question) => sum + Number(question.marks || 0),
        0
      )

      await updateExam(examId, {
        total_marks: savedTotalMarks,
      })

      setAttachedQuestions(savedQuestions)
      setDraftDirty(false)
      setSuccess('Exam draft saved.')

      if (options.navigateAfter) {
        navigate(options.navigateAfter)
      }

      if (options.nextStep) {
        setActiveStep(options.nextStep)
      }

      return true
    } catch (requestError) {
      setError(getErrorMessage(requestError))
      return false
    } finally {
      setSaving(false)
    }
  }

  async function handleBackToExams () {
    if (saving) return

    if (activeStep === 'select' && selectedQuestions.length > 0) {
      await handleAttachSelected({ navigateAfter: '/exams' })
      return
    }

    await handleSaveDraft({ navigateAfter: '/exams' })
  }

  async function handleSelectStep () {
    if (saving) return

    if (activeStep === 'review') {
      await handleSaveDraft({ nextStep: 'select' })
      return
    }

    setActiveStep('select')
  }

  async function handleReviewStep () {
    if (saving || activeStep === 'review') return

    if (selectedQuestions.length > 0) {
      await handleAttachSelected({ nextStep: 'review' })
      return
    }

    if (attachedQuestions.length > 0) {
      setActiveStep('review')
    }
  }

  async function handleAutoGenerated () {
    await loadBuilderData()
    setSuccess('Exam draft generated from linked question pools.')
    setActiveStep('review')
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Exam Builder</p>
          <h1>Build Exam {examId}</h1>
          <p className={styles.description}>
            Choose manual selection or auto-generate from linked question pools,
            then review order, marks, and mandatory settings.
          </p>
        </div>

        <div className={styles.headerActions}>
          {examStatus !== 'finalized' && (
            <button
              type="button"
              className={styles.secondary}
              onClick={() => setShowParameters(current => !current)}
              disabled={saving}
            >
              {showParameters ? 'Hide Exam Parameters' : 'Edit Exam Parameters'}
            </button>
          )}
          <button
            type="button"
            className={styles.secondary}
            onClick={handleBackToExams}
            disabled={saving}
          >
            {saving ? 'Saving...' : 'Back to Exams'}
          </button>
          {activeStep === 'select' && selectionMode === 'manual' && (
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
          )}
        </div>
      </div>

      {showParameters && (
        <ExamParametersPanel
          examId={examId}
          examStatus={examStatus || 'draft'}
        />
      )}

      <ExamWizardSteps
        activeStep={activeStep}
        steps={[
          {
            key: 'details',
            label: 'Exam Details',
            onClick: () => navigate(`/exams/${examId}/edit`),
            disabled: saving,
          },
          {
            key: 'select',
            label: 'Select Questions',
            onClick: handleSelectStep,
            disabled: saving,
          },
          {
            key: 'review',
            label: 'Order & Marks',
            onClick: handleReviewStep,
            disabled:
              saving ||
              (activeStep === 'select' &&
                selectedQuestions.length === 0 &&
                attachedQuestions.length === 0),
          },
        ]}
      />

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

      {!loading && activeStep === 'select' && (
        <>
          <div className={styles.modeToggle} role="tablist" aria-label="Question selection mode">
            <button
              type="button"
              role="tab"
              aria-selected={selectionMode === 'manual'}
              className={selectionMode === 'manual' ? styles.modeActive : styles.modeButton}
              onClick={() => setSelectionMode('manual')}
              disabled={saving}
            >
              Manual Selection
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={selectionMode === 'auto'}
              className={selectionMode === 'auto' ? styles.modeActive : styles.modeButton}
              onClick={() => setSelectionMode('auto')}
              disabled={saving}
            >
              Auto-Generate
            </button>
          </div>

          {selectionMode === 'manual' ? (
        <section className={styles.panel} aria-labelledby="available-heading">
          <div className={styles.panelHeader}>
            <div>
              <h2 id="available-heading">Available Questions</h2>
              <p>Select questions to add to this exam draft.</p>
            </div>
            <span>
              {availableQuestions.length} available · {selectedQuestions.length} selected
            </span>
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
          ) : (
            <ExamAutoGenerationPanel
              examId={examId}
              courseId={courseId}
              availableQuestions={availableQuestions}
              attachedQuestions={attachedQuestions}
              onGenerated={handleAutoGenerated}
              onError={setError}
              disabled={saving}
            />
          )}
        </>
      )}

      {!loading && activeStep === 'review' && (
        <section className={styles.panel} aria-labelledby="attached-heading">
          <div className={styles.panelHeader}>
            <div>
              <h2 id="attached-heading">Exam Draft Questions</h2>
              <p>Review order, marks, mandatory questions, and removals.</p>
            </div>
            <span>
              {attachedQuestions.length} attached · {totalMarks} marks ·{' '}
              {draftDirty ? 'Unsaved changes' : 'Saved'}
            </span>
          </div>

          {attachedQuestions.length === 0 ? (
            <div className={styles.empty}>
              <h3>No questions attached</h3>
              <p>Go back to selection and add questions to start the draft.</p>
            </div>
          ) : (
            <ol className={styles.attachedList}>
              {attachedQuestions.map((question, index) => (
                <li key={question.exam_question_id}>
                  <div className={styles.attachedQuestion}>
                    <div className={styles.questionNumber}>
                      {question.question_number}
                    </div>

                    <div className={styles.attachedBody}>
                      <strong>{question.question_text}</strong>
                      <span className={styles.metadata}>
                        {question.bank_name}
                        {question.difficulty ? ` · ${question.difficulty}` : ''}
                        {question.topic ? ` · ${question.topic}` : ''}
                      </span>
                    </div>

                    <div className={styles.controls}>
                      <label className={styles.checkboxField}>
                        <input
                          type="checkbox"
                          checked={Boolean(question.is_mandatory)}
                          aria-label={`Mandatory for ${question.question_text}`}
                          onChange={event =>
                            updateLocalMandatory(
                              question.exam_question_id,
                              event.target.checked
                            )
                          }
                        />
                        Mandatory
                      </label>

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

                      <button
                        type="button"
                        className={styles.dangerButton}
                        onClick={() =>
                          handleRemoveQuestion(question.exam_question_id)
                        }
                        disabled={saving}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}

          <div className={styles.footerActions}>
            {examStatus !== 'finalized' && (
              <button
                type="button"
                className={styles.secondary}
                onClick={() => navigate(`/exams/${examId}/edit`)}
                disabled={saving}
              >
                Open Exam Details to Finalize
              </button>
            )}
            <button
              type="button"
              className={styles.primary}
              onClick={() => handleSaveDraft()}
              disabled={!validExamId || saving || attachedQuestions.length === 0 || !draftDirty}
            >
              {saving ? 'Saving...' : 'Save Draft'}
            </button>
          </div>
        </section>
      )}

      {!loading && activeStep === 'review' && (
        examStatus === 'finalized' ? (
          <ExamVariantPanel examId={examId} examStatus={examStatus} />
        ) : (
          <section className={styles.panel} aria-labelledby="variant-controls-heading">
            <div className={styles.panelHeader}>
              <div>
                <h2 id="variant-controls-heading">Exam Variants</h2>
                <p>Finalize this exam before generating variants.</p>
              </div>
              <button
                type="button"
                className={styles.secondary}
                onClick={() => navigate(`/exams/${examId}/edit`)}
                disabled={saving}
              >
                Open Exam Details to Finalize
              </button>
            </div>
          </section>
        )
      )}
    </div>
  )
}
