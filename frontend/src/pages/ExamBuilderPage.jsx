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
import ExamWizardSteps from '../components/exams/ExamWizardSteps'
import ExamSettingsDrawer from '../components/exams/ExamSettingsDrawer'
import ExamReviewPane from '../components/exams/ExamReviewPane'
import ExamGeneratePanel from '../components/exams/ExamGeneratePanel'
import CurrentExamSummaryPane from '../components/exams/CurrentExamSummaryPane'
import QuestionBrowserPane from '../components/exams/QuestionBrowserPane'
import QuestionFilterSidebar from '../components/exams/QuestionFilterSidebar'
import QuestionSelectionWorkspace from '../components/exams/QuestionSelectionWorkspace'
import { getTomorrowDateString } from '../components/exams/ExamSettingsForm'
import useExamConstructionConfig from '../hooks/useExamConstructionConfig'
import useQuestionFilters from '../hooks/useQuestionFilters'
import Tabs from '../components/common/Tabs'
import styles from './ExamBuilderPage.module.css'

const SELECTION_MODE_OPTIONS = [
  { value: 'manual', label: 'Manual Selection' },
  { value: 'auto', label: 'Auto-Generate' },
  { value: 'review', label: 'Review' },
  { value: 'generate', label: 'Generate' },
]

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

  const [selectionMode, setSelectionMode] = useState('manual')
  const [courseId, setCourseId] = useState(null)
  const [availableQuestions, setAvailableQuestions] = useState([])
  const [attachedQuestions, setAttachedQuestions] = useState([])
  const [selectedQuestionIds, setSelectedQuestionIds] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [draftDirty, setDraftDirty] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [examMeta, setExamMeta] = useState({ exam_title: '', exam_date: '', instructions: '', status: 'draft' })
  const [savingMetadata, setSavingMetadata] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const tomorrowDate = getTomorrowDateString()

  const constructionConfig = useExamConstructionConfig(validExamId ? examId : null)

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

  const {
    filters,
    updateFilter,
    resetFilters,
    hasActiveFilters,
    facets,
    filteredQuestions,
  } = useQuestionFilters(availableQuestions)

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
      setExamMeta({
        exam_title: examResponse.data.exam_title || '',
        exam_date: examResponse.data.exam_date || '',
        instructions: examResponse.data.instructions || '',
        status: examResponse.data.status || 'draft',
      })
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
      return true
    }

    if (!draftDirty) {
      if (options.navigateAfter) navigate(options.navigateAfter)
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

    if (selectedQuestions.length > 0) {
      await handleAttachSelected({ navigateAfter: '/exams' })
      return
    }

    await handleSaveDraft({ navigateAfter: '/exams' })
  }

  async function handleAutoGenerated () {
    await loadBuilderData()
    setSuccess('Exam draft generated from linked question pools.')
  }

  function updateExamMetaField (field, value) {
    setExamMeta(current => ({ ...current, [field]: value }))
  }

  async function handleSaveMetadata () {
    if (savingMetadata) return

    setSavingMetadata(true)
    setError('')
    setSuccess('')

    try {
      await updateExam(examId, {
        exam_title: examMeta.exam_title.trim(),
        exam_date: examMeta.exam_date || null,
        instructions: examMeta.instructions.trim() || null,
      })
      setSuccess('Exam details saved.')
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSavingMetadata(false)
    }
  }

  const modeToggle = (
    <Tabs
      value={selectionMode}
      onChange={setSelectionMode}
      options={SELECTION_MODE_OPTIONS}
      ariaLabel="Question selection mode"
      disabled={saving}
    />
  )

  const currentExamSummaryPane = (
    <CurrentExamSummaryPane
      attachedQuestions={attachedQuestions}
      totalMarks={totalMarks}
      draftDirty={draftDirty}
      saving={saving}
      validExamId={validExamId}
      onMoveQuestion={moveAttachedQuestion}
      onUpdateMarks={updateLocalMarks}
      onUpdateMandatory={updateLocalMandatory}
      onRemoveQuestion={handleRemoveQuestion}
      onSaveDraft={handleSaveDraft}
    />
  )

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
          <button
            type="button"
            className={styles.secondary}
            onClick={() => setSettingsOpen(true)}
          >
            Settings
          </button>
          <button
            type="button"
            className={styles.secondary}
            onClick={handleBackToExams}
            disabled={saving}
          >
            {saving ? 'Saving...' : 'Back to Exams'}
          </button>
        </div>
      </div>

      <ExamWizardSteps
        activeStep="select"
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

      {!loading && selectionMode === 'manual' && (
        <QuestionSelectionWorkspace
          toolbar={modeToggle}
          rightPaneLabel={`Current Exam (${attachedQuestions.length})`}
          leftPane={
            <QuestionFilterSidebar
              filters={filters}
              onUpdateFilter={updateFilter}
              onReset={resetFilters}
              hasActiveFilters={hasActiveFilters}
              facets={facets}
            />
          }
          leftPaneLabel="Filters"
          centerPane={
            <QuestionBrowserPane
              questions={filteredQuestions}
              selectedIds={selectedQuestionIds}
              onToggle={toggleQuestion}
              title="Available Questions"
              description="Select questions to add to this exam draft."
              emptyTitle={
                availableQuestions.length === 0
                  ? 'No available questions'
                  : 'No questions match your filters'
              }
              emptyDescription={
                availableQuestions.length === 0
                  ? 'All eligible questions may already be attached.'
                  : 'Try adjusting or resetting your filters.'
              }
              toolbarActions={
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
              }
            />
          }
          rightPane={currentExamSummaryPane}
        />
      )}

      {!loading && selectionMode === 'auto' && (
        <ExamAutoGenerationPanel
          examId={examId}
          courseId={courseId}
          availableQuestions={availableQuestions}
          attachedQuestions={attachedQuestions}
          onGenerated={handleAutoGenerated}
          onError={setError}
          disabled={saving}
          constructionConfig={constructionConfig}
        >
          {({ config, pool, actions }) => (
            <QuestionSelectionWorkspace
              toolbar={modeToggle}
              actions={actions}
              rightPaneLabel={`Current Exam (${attachedQuestions.length})`}
              leftPane={config}
              leftPaneLabel="Auto-Generate Settings"
              centerPane={pool}
              rightPane={currentExamSummaryPane}
            />
          )}
        </ExamAutoGenerationPanel>
      )}

      {!loading && selectionMode === 'review' && (
        <QuestionSelectionWorkspace
          toolbar={modeToggle}
          rightPaneLabel={`Current Exam (${attachedQuestions.length})`}
          centerPane={
            <ExamReviewPane
              attachedQuestions={attachedQuestions}
              examInstructions={examMeta.instructions}
            />
          }
          rightPane={currentExamSummaryPane}
        />
      )}

      {!loading && selectionMode === 'generate' && (
        <QuestionSelectionWorkspace
          toolbar={modeToggle}
          rightPaneLabel={`Current Exam (${attachedQuestions.length})`}
          centerPane={
            <ExamGeneratePanel
              examId={examId}
              examStatus={examMeta.status}
              onFinalized={() =>
                setExamMeta(current => ({ ...current, status: 'finalized' }))
              }
            />
          }
          rightPane={currentExamSummaryPane}
        />
      )}

      <ExamSettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        examId={examId}
        examStatus={examMeta.status}
        examTitle={examMeta.exam_title}
        examDate={examMeta.exam_date}
        instructions={examMeta.instructions}
        tomorrowDate={tomorrowDate}
        onTitleChange={value => updateExamMetaField('exam_title', value)}
        onDateChange={value => updateExamMetaField('exam_date', value)}
        onInstructionsChange={value => updateExamMetaField('instructions', value)}
        onSaveMetadata={handleSaveMetadata}
        savingMetadata={savingMetadata}
        constructionConfig={constructionConfig}
      />
    </div>
  )
}
