import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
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
import { useSetPageMeta } from '../components/Layout'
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

function getAutoGenerationErrorMessage (message) {
  if (
    typeof message === 'string' &&
    message.toLowerCase().includes('no construction config found')
  ) {
    return 'Please select the format of the exam you want to autogenerate in terms of difficulty.'
  }

  return message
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
  const [searchParams] = useSearchParams()
  const validExamId = /^\d+$/.test(examId || '')

  const [activeStep, setActiveStep] = useState(
    searchParams.get('step') === 'review' ? 'review' : 'select'
  )
  const [selectionMode, setSelectionMode] = useState('manual')
  const [draggedQuestionId, setDraggedQuestionId] = useState(null)
  const [courseId, setCourseId] = useState(null)
  const [examDetails, setExamDetails] = useState(null)
  const [examStatus, setExamStatus] = useState(null)
  const [showParameters, setShowParameters] = useState(false)
  const [showFinalizePreview, setShowFinalizePreview] = useState(false)
  const [finalizeAcknowledged, setFinalizeAcknowledged] = useState(false)
  const [finalizing, setFinalizing] = useState(false)
  const [availableQuestions, setAvailableQuestions] = useState([])
  const [attachedQuestions, setAttachedQuestions] = useState([])
  const [selectedQuestionIds, setSelectedQuestionIds] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [draftDirty, setDraftDirty] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useSetPageMeta({ hideSidebar: true })

  const totalMarks = useMemo(
    () =>
      attachedQuestions.reduce(
        (total, question) => total + Number(question.marks || 0),
        0
      ),
    [attachedQuestions]
  )

  const targetTotalMarks = Number(examDetails?.total_marks || 0)

  const finalizationRequirements = useMemo(() => {
    const hasQuestions = attachedQuestions.length > 0
    const hasValidQuestions = hasQuestions && attachedQuestions.every(
      question => question.status === 'active' && Number(question.marks) > 0
    )
    const hasCompleteOrder = hasQuestions && attachedQuestions.every(
      (question, index) => Number(question.question_number) === index + 1
    )
    const hasMatchingTotalMarks = hasQuestions && totalMarks === targetTotalMarks

    return [
      {
        key: 'questions',
        label: 'Select at least one question.',
        met: hasQuestions,
      },
      {
        key: 'marks',
        label: 'Use active questions with marks greater than zero.',
        met: hasValidQuestions,
      },
      {
        key: 'order',
        label: 'Keep a complete question order starting at 1.',
        met: hasCompleteOrder,
      },
      {
        key: 'total-marks',
        label: `Match assigned marks to the Exam Details target (${targetTotalMarks}).`,
        met: hasMatchingTotalMarks,
      },
    ]
  }, [attachedQuestions, targetTotalMarks, totalMarks])

  const canFinalize = finalizationRequirements.every(requirement => requirement.met)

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
      const loadedStatus = examResponse.data.status || 'draft'
      setExamDetails(examResponse.data)
      setExamStatus(loadedStatus)
      if (loadedStatus === 'finalized') {
        setActiveStep('review')
      }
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

  function reorderAttachedQuestions (targetQuestionId) {
    if (!draggedQuestionId || draggedQuestionId === targetQuestionId) return

    setAttachedQuestions(current => {
      const sourceIndex = current.findIndex(
        question => question.exam_question_id === draggedQuestionId
      )
      const targetIndex = current.findIndex(
        question => question.exam_question_id === targetQuestionId
      )
      if (sourceIndex < 0 || targetIndex < 0) {
        return current
      }

      const reordered = [...current]
      const [movedQuestion] = reordered.splice(sourceIndex, 1)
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

  async function saveAndNavigate (path) {
    if (saving) return

    if (activeStep === 'select' && selectedQuestions.length > 0) {
      await handleAttachSelected({ navigateAfter: path })
      return
    }

    await handleSaveDraft({ navigateAfter: path })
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

    setActiveStep('review')

    if (attachedQuestions.length === 0) {
      setSuccess('')
      setError('Select questions first before finalizing this exam.')
    }
  }

  async function handleAutoGenerated () {
    await loadBuilderData()
    setSuccess('Exam draft generated from linked question pools.')
    setActiveStep('review')
  }

  async function handleOpenFinalizePreview () {
    if (saving || finalizing || !canFinalize) return

    const saved = await handleSaveDraft()
    if (!saved) return

    setFinalizeAcknowledged(false)
    setShowFinalizePreview(true)
    setSuccess('')
  }

  function handleCloseFinalizePreview () {
    if (finalizing) return
    setFinalizeAcknowledged(false)
    setShowFinalizePreview(false)
  }

  async function handleFinalizeExam () {
    if (saving || finalizing || !finalizeAcknowledged) return

    setFinalizing(true)
    setError('')
    setSuccess('')

    try {
      const response = await updateExam(examId, { status: 'finalized' })
      setExamDetails(response.data)
      setExamStatus(response.data.status)
      setFinalizeAcknowledged(false)
      setShowFinalizePreview(false)
      setSuccess('Exam finalized. Variant generation is now available.')
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setFinalizing(false)
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          {examDetails && (
            <nav className={styles.breadcrumb} aria-label="Breadcrumb">
              <button
                type="button"
                className={styles.breadcrumbLink}
                disabled={saving}
                onClick={() => saveAndNavigate('/courses')}
              >
                Courses
              </button>
              <span className={styles.breadcrumbSeparator}>{'>'}</span>
              <button
                type="button"
                className={styles.breadcrumbLink}
                disabled={saving}
                onClick={() =>
                  saveAndNavigate(
                    `/courses/${examDetails.course_id}?offering=${examDetails.offering_id}`
                  )
                }
              >
                {examDetails.offering_term} {examDetails.offering_year} · Section{' '}
                {examDetails.offering_section}
              </button>
              <span className={styles.breadcrumbSeparator}>{'>'}</span>
              <button
                type="button"
                className={styles.breadcrumbLink}
                disabled={saving}
                onClick={() => saveAndNavigate(`/exams/${examId}`)}
              >
                {examDetails.exam_title}
              </button>
              <span className={styles.breadcrumbSeparator}>{'>'}</span>
              <span className={styles.breadcrumbCurrent}>Build</span>
            </nav>
          )}
          <p className={styles.eyebrow}>Exam Builder</p>
          <h1>Build Exam {examId}</h1>
          <p className={styles.description}>Select and organize questions.</p>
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
          {examStatus !== 'finalized' && activeStep === 'select' && selectionMode === 'manual' && (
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
            disabled: saving || examStatus === 'finalized',
          },
          {
            key: 'review',
            label: 'Order and Finalize',
            status: examStatus === 'finalized' ? 'Finalized' : 'Draft',
            onClick: handleReviewStep,
            disabled: saving,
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

      {!loading && examStatus !== 'finalized' && activeStep === 'select' && (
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
              offeringId={examDetails?.offering_id}
              availableQuestions={availableQuestions}
              attachedQuestions={attachedQuestions}
              onGenerated={handleAutoGenerated}
              onError={message => {
                setError(getAutoGenerationErrorMessage(message))
              }}
              targetTotalMarks={targetTotalMarks}
              disabled={saving}
            />
          )}
        </>
      )}

      {!loading && activeStep === 'review' && !showFinalizePreview && (
        <section className={styles.panel} aria-labelledby="attached-heading">
          <div className={styles.panelHeader}>
            <div>
              <h2 id="attached-heading">Exam Draft Questions</h2>
              <p>Drag questions to reorder.</p>
            </div>
            <span>
              {attachedQuestions.length} attached · {totalMarks} / {targetTotalMarks} marks ·{' '}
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
              {attachedQuestions.map(question => (
                <li
                  key={question.exam_question_id}
                  draggable={!saving && examStatus !== 'finalized'}
                  className={draggedQuestionId === question.exam_question_id ? styles.dragging : ''}
                  aria-label={`Drag ${question.question_text} to reorder`}
                  onDragStart={(event) => {
                    setDraggedQuestionId(question.exam_question_id)
                    if (event.dataTransfer) {
                      event.dataTransfer.effectAllowed = 'move'
                      event.dataTransfer.setData('text/plain', String(question.exam_question_id))
                    }
                  }}
                  onDragOver={(event) => {
                    if (!saving && examStatus !== 'finalized') event.preventDefault()
                  }}
                  onDrop={(event) => {
                    event.preventDefault()
                    reorderAttachedQuestions(question.exam_question_id)
                    setDraggedQuestionId(null)
                  }}
                  onDragEnd={() => setDraggedQuestionId(null)}
                >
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
                          disabled={saving || examStatus === 'finalized'}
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
                          disabled={saving || examStatus === 'finalized'}
                        />
                      </label>

                      <button
                        type="button"
                        className={styles.dangerButton}
                        onClick={() =>
                          handleRemoveQuestion(question.exam_question_id)
                        }
                        disabled={saving || examStatus === 'finalized'}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}

          {examStatus === 'finalized' ? (
            <p className={styles.lockedNotice}>
              This exam is finalized. Questions, order, and marks are locked.
            </p>
          ) : (
            <>
              <div className={styles.finalizationRequirements} aria-labelledby="finalization-requirements-heading">
                <div className={styles.requirementsHeader}>
                  <h3 id="finalization-requirements-heading">Finalization requirements</h3>
                  <span>Current status: <strong>Draft</strong></span>
                </div>
                <ul>
                  {finalizationRequirements.map(requirement => (
                    <li key={requirement.key} className={requirement.met ? styles.requirementMet : styles.requirementMissing}>
                      <span aria-hidden="true">{requirement.met ? '✓' : '!'}</span>
                      {requirement.label}
                    </li>
                  ))}
                </ul>
                {!canFinalize && (
                  <p>Complete requirements before finalizing.</p>
                )}
              </div>
              <div className={styles.footerActions}>
                <button
                  type="button"
                  className={styles.secondary}
                  onClick={() => handleSaveDraft()}
                  disabled={!validExamId || saving || attachedQuestions.length === 0 || !draftDirty}
                >
                  {saving ? 'Saving...' : 'Save Draft'}
                </button>
                <button
                  type="button"
                  className={styles.primary}
                  onClick={handleOpenFinalizePreview}
                  disabled={!validExamId || saving || finalizing || !canFinalize}
                >
                  {saving ? 'Saving...' : 'Preview & Finalize'}
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {!loading && activeStep === 'review' && showFinalizePreview && (
        <section className={styles.panel} aria-labelledby="finalize-preview-heading">
          <div className={styles.previewHeader}>
            <div>
              <p className={styles.eyebrow}>Final Review</p>
              <h2 id="finalize-preview-heading">
                {examDetails?.exam_title || `Exam ${examId}`}
              </h2>
              <p>Review saved questions and marks.</p>
            </div>
            <div className={styles.previewSummary} aria-label="Exam summary">
              <strong>
                {attachedQuestions.length}{' '}
                {attachedQuestions.length === 1 ? 'question' : 'questions'}
              </strong>
              <span>{totalMarks} / {targetTotalMarks} total marks</span>
            </div>
          </div>

          <dl className={styles.previewMetadata}>
            <div>
              <dt>Date</dt>
              <dd>
                {examDetails?.exam_date
                  ? new Date(examDetails.exam_date).toLocaleDateString()
                  : 'Not set'}
              </dd>
            </div>
            <div>
              <dt>Instructions</dt>
              <dd>{examDetails?.instructions || 'No instructions provided.'}</dd>
            </div>
          </dl>

          <ol className={styles.previewQuestionList}>
            {attachedQuestions.map(question => (
              <li key={question.exam_question_id}>
                <div className={styles.previewQuestionHeading}>
                  <strong>
                    {question.question_number}. {question.question_text}
                  </strong>
                  <span>{Number(question.marks)} marks</span>
                </div>
                <p>
                  {[question.difficulty, question.topic]
                    .filter(Boolean)
                    .join(' · ') || 'No question metadata'}
                  {question.is_mandatory ? ' · Mandatory' : ''}
                </p>
                {question.answer_options?.length > 0 && (
                  <ol className={styles.previewOptions}>
                    {question.answer_options.map((option, index) => (
                      <li key={`${question.exam_question_id}-${index}`}>
                        <span>{String.fromCharCode(65 + index)}.</span> {option}
                      </li>
                    ))}
                  </ol>
                )}
              </li>
            ))}
          </ol>

          <div className={styles.finalizeWarning}>
            <strong>Finalization is permanent.</strong>
            <p>
              You will no longer be able to add, remove, reorder, or change the
              marks of these questions.
            </p>
            <label className={styles.acknowledgement}>
              <input
                type="checkbox"
                checked={finalizeAcknowledged}
                onChange={event => setFinalizeAcknowledged(event.target.checked)}
                disabled={finalizing}
              />
              I reviewed this exam and understand that structural editing will be locked.
            </label>
          </div>

          <div className={styles.footerActions}>
            <button
              type="button"
              className={styles.secondary}
              onClick={handleCloseFinalizePreview}
              disabled={finalizing}
            >
              Back to Editing
            </button>
            <button
              type="button"
              className={styles.primary}
              onClick={handleFinalizeExam}
              disabled={finalizing || !finalizeAcknowledged || !canFinalize}
            >
              {finalizing ? 'Finalizing...' : 'Finalize Exam'}
            </button>
          </div>
        </section>
      )}

      {!loading && activeStep === 'review' && !showFinalizePreview && (
        examStatus === 'finalized' ? (
          <ExamVariantPanel examId={examId} examStatus={examStatus} />
        ) : (
          <section className={styles.panel} aria-labelledby="variant-controls-heading">
            <div className={styles.panelHeader}>
              <div>
                <h2 id="variant-controls-heading">Exam Variants</h2>
                <p>Finalize before generating variants.</p>
              </div>
            </div>
          </section>
        )
      )}
    </div>
  )
}
