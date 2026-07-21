import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  bulkAttachExamQuestions,
  deleteExam,
  deleteExamQuestion,
  fetchAvailableExamQuestions,
  fetchExamById,
  fetchExamQuestions,
  fetchQuestions,
  getBackendErrorMessage,
  reorderExamQuestions,
  updateExam,
  updateExamQuestion,
} from '../api/client'
import { fetchOfferingBanks, fetchQuestionBank } from '../api/question_bank'
import Breadcrumbs from '../components/common/Breadcrumbs'
import IconButton from '../components/common/IconButton'
import InfoTooltip from '../components/common/InfoTooltip'
import MiniCalendar from '../components/common/MiniCalendar'
import Modal from '../components/common/Modal'
import PopoverCard from '../components/common/PopoverCard'
import StatusBadge from '../components/common/StatusBadge'
import ExamAutoGenerationPanel from '../components/exams/ExamAutoGenerationPanel'
import ExamParametersPanel from '../components/exams/ExamParametersPanel'
import ExamVariantPanel from '../components/exams/ExamVariantPanel'
import QuestionBankSelect from '../components/exams/QuestionBankSelect'
import useDragReorder from '../hooks/useDragReorder'
import useResizableColumns from '../hooks/useResizableColumns'
import { useSetPageMeta } from '../components/Layout'
import styles from './ExamDetailPage.module.css'

function getErrorMessage (error, fallback) {
  return getBackendErrorMessage(error, fallback)
}

function formatDateInputValue (date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function getTomorrowDateString () {
  const tomorrow = new Date()
  tomorrow.setHours(0, 0, 0, 0)
  tomorrow.setDate(tomorrow.getDate() + 1)
  return formatDateInputValue(tomorrow)
}

function renumberQuestions (questions) {
  return questions.map((question, index) => ({
    ...question,
    question_number: index + 1,
  }))
}

function sortByQuestionNumber (questions) {
  return [...questions].sort(
    (left, right) => Number(left.question_number) - Number(right.question_number)
  )
}

const DEFAULT_QUESTION_COLUMN_WIDTHS = {
  order: 44,
  question: 320,
  difficulty: 110,
  topic: 150,
  options: 90,
  marks: 90,
  mandatory: 100,
  actions: 110,
}

export default function ExamDetailPage () {
  const { examId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const isFreshlyCreatedDraft = Boolean(location.state?.freshlyCreated)

  useSetPageMeta({ hideSidebar: true })

  const [exam, setExam] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [success, setSuccess] = useState('')

  // metadata form
  const [form, setForm] = useState({ exam_title: '', exam_date: '', instructions: '' })
  const [metadataDirty, setMetadataDirty] = useState(false)
  const [savingMetadata, setSavingMetadata] = useState(false)
  const [deletingDraft, setDeletingDraft] = useState(false)
  const [totalMarksJustSynced, setTotalMarksJustSynced] = useState(false)

  // question selection
  const [selectionMode, setSelectionMode] = useState('manual')
  const [availableBanks, setAvailableBanks] = useState([])
  const [selectedBankId, setSelectedBankId] = useState('')
  const bankSelectionTouchedRef = useRef(false)
  const [availableQuestions, setAvailableQuestions] = useState([])
  const [attachedQuestions, setAttachedQuestions] = useState([])
  const [questionsLoading, setQuestionsLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [draftDirty, setDraftDirty] = useState(false)
  const [panelCollapsed, setPanelCollapsed] = useState(false)
  const [error, setError] = useState('')

  const [previewBankId, setPreviewBankId] = useState(null)
  const [previewBank, setPreviewBank] = useState(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewAnchor, setPreviewAnchor] = useState(null)

  const [selectedAvailableIds, setSelectedAvailableIds] = useState(() => new Set())
  const lastClickedAvailableIndexRef = useRef(null)

  const [bankQuestionDetails, setBankQuestionDetails] = useState(new Map())
  const [optionsPopover, setOptionsPopover] = useState({ question: null, anchor: null })

  const [showFinalizePreview, setShowFinalizePreview] = useState(false)
  const [finalizeAcknowledged, setFinalizeAcknowledged] = useState(false)
  const [finalizing, setFinalizing] = useState(false)

  const { resizeHandleProps, columnStyle } = useResizableColumns(DEFAULT_QUESTION_COLUMN_WIDTHS)

  const isDraft = exam?.status === 'draft'
  const tomorrowDate = getTomorrowDateString()

  const loadExam = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      const response = await fetchExamById(examId)
      const data = response.data
      setExam(data)
      setForm({
        exam_title: data.exam_title || '',
        exam_date: data.exam_date || '',
        instructions: data.instructions || '',
      })
      setMetadataDirty(false)
    } catch (err) {
      setLoadError(getErrorMessage(err, 'Failed to load exam'))
      setExam(null)
    } finally {
      setLoading(false)
    }
  }, [examId])

  const loadQuestionData = useCallback(async () => {
    setQuestionsLoading(true)
    try {
      const [availableResponse, attachedResponse] = await Promise.all([
        fetchAvailableExamQuestions(examId),
        fetchExamQuestions(examId),
      ])

      const attachedIds = new Set(attachedResponse.data.map(question => question.question_id))
      setAvailableQuestions(
        availableResponse.data.filter(question => !attachedIds.has(question.question_id))
      )
      const sortedAttached = sortByQuestionNumber(attachedResponse.data)
      setAttachedQuestions(sortedAttached)
      setDraftDirty(false)
      return sortedAttached
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to load exam questions.'))
      return []
    } finally {
      setQuestionsLoading(false)
    }
  }, [examId])

  useEffect(() => { loadExam() }, [loadExam])
  useEffect(() => { loadQuestionData() }, [loadQuestionData])

  // ExamDetailPage stays mounted across /exams/:examId navigations (no route
  // remount), so any UI-only state that isn't already re-derived by the two
  // loaders above must be explicitly reset here or it leaks from one exam's
  // session into the next (stale banners, a modal left open, etc).
  useEffect(() => {
    setSuccess('')
    setError('')
    setShowFinalizePreview(false)
    setFinalizeAcknowledged(false)
    setFinalizing(false)
    setOptionsPopover({ question: null, anchor: null })
    setPreviewBankId(null)
    setPreviewBank(null)
    setPreviewAnchor(null)
    setSelectionMode('manual')
    setPanelCollapsed(false)
    setSelectedAvailableIds(new Set())
    lastClickedAvailableIndexRef.current = null
    bankSelectionTouchedRef.current = false
    setSelectedBankId('')
  }, [examId])

  useEffect(() => {
    if (!success) return undefined
    const timer = window.setTimeout(() => setSuccess(''), 4000)
    return () => window.clearTimeout(timer)
  }, [success])

  useEffect(() => {
    if (!totalMarksJustSynced) return undefined
    const timer = window.setTimeout(() => setTotalMarksJustSynced(false), 2500)
    return () => window.clearTimeout(timer)
  }, [totalMarksJustSynced])

  useEffect(() => {
    if (!exam?.offering_id) return
    let cancelled = false
    fetchOfferingBanks(exam.offering_id, { status: 'active' })
      .then(banks => { if (!cancelled) setAvailableBanks(banks || []) })
      .catch(() => { if (!cancelled) setAvailableBanks([]) })
    return () => { cancelled = true }
  }, [exam?.offering_id])

  useEffect(() => {
    if (!bankSelectionTouchedRef.current && !selectedBankId && availableBanks.length > 0) {
      setSelectedBankId(String(availableBanks[0].bank_id))
    }
  }, [availableBanks, selectedBankId])

  function handleBankSelectionChange (value) {
    bankSelectionTouchedRef.current = true
    setSelectedBankId(value)
    setSelectedAvailableIds(new Set())
    lastClickedAvailableIndexRef.current = null
  }

  useEffect(() => {
    if (!selectedBankId) return undefined
    let cancelled = false
    fetchQuestions(selectedBankId)
      .then(response => {
        if (cancelled) return
        setBankQuestionDetails(new Map(response.data.map(question => [question.question_id, question])))
      })
      .catch(() => { if (!cancelled) setBankQuestionDetails(new Map()) })
    return () => { cancelled = true }
  }, [selectedBankId])

  function openOptionsPopover (question, anchorEl) {
    setOptionsPopover({ question, anchor: anchorEl })
  }

  function closeOptionsPopover () {
    setOptionsPopover({ question: null, anchor: null })
  }

  const selectedBank = useMemo(
    () => availableBanks.find(bank => String(bank.bank_id) === String(selectedBankId)),
    [availableBanks, selectedBankId]
  )

  const bankAttachedQuestions = useMemo(
    () => attachedQuestions.filter(question => String(question.bank_id) === String(selectedBankId)),
    [attachedQuestions, selectedBankId]
  )

  const bankAvailableQuestions = useMemo(
    () => availableQuestions.filter(question => String(question.bank_id) === String(selectedBankId)),
    [availableQuestions, selectedBankId]
  )

  const totalMarks = useMemo(
    () => attachedQuestions.reduce((total, question) => total + Number(question.marks || 0), 0),
    [attachedQuestions]
  )

  const targetTotalMarks = Number(exam?.total_marks || 0)

  const finalizationRequirements = useMemo(() => {
    const hasQuestions = attachedQuestions.length > 0
    const hasValidQuestions = hasQuestions && attachedQuestions.every(
      question => question.status === 'active' && Number(question.marks) > 0
    )
    const hasCompleteOrder = hasQuestions && attachedQuestions.every(
      (question, index) => Number(question.question_number) === index + 1
    )
    const hasMatchingTotalMarks = hasQuestions && Math.abs(totalMarks - targetTotalMarks) < 0.005

    return [
      { key: 'questions', label: 'Select at least one question.', met: hasQuestions },
      { key: 'marks', label: 'Use active questions with marks greater than zero.', met: hasValidQuestions },
      { key: 'order', label: 'Keep a complete question order starting at 1.', met: hasCompleteOrder },
      { key: 'total-marks', label: `Match assigned marks to the exam target (${targetTotalMarks}).`, met: hasMatchingTotalMarks },
    ]
  }, [attachedQuestions, targetTotalMarks, totalMarks])

  const canFinalize = finalizationRequirements.every(requirement => requirement.met)

  /* ---------------------------- metadata ---------------------------- */

  function updateField (field, value) {
    setForm(current => ({ ...current, [field]: value }))
    setMetadataDirty(true)
  }

  function updateExamDate (value) {
    if (value && value < tomorrowDate) {
      setError('Exam date must be tomorrow or later.')
      updateField('exam_date', tomorrowDate)
      return
    }
    setError('')
    updateField('exam_date', value)
  }

  async function handleSaveMetadata () {
    if (savingMetadata) return false

    const title = form.exam_title.trim()

    if (!title) {
      setError('Exam title is required.')
      return false
    }
    if (form.exam_date && form.exam_date < tomorrowDate) {
      setError('Exam date must be tomorrow or later.')
      return false
    }

    setSavingMetadata(true)
    setError('')
    setSuccess('')

    try {
      const response = await updateExam(examId, {
        exam_title: title,
        exam_date: form.exam_date || null,
        instructions: form.instructions || null,
      })
      setExam(response.data)
      setMetadataDirty(false)
      setSuccess('Exam details saved.')
      return true
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to save exam details.'))
      return false
    } finally {
      setSavingMetadata(false)
    }
  }

  function handleCancelMetadata () {
    if (!exam) return
    setForm({
      exam_title: exam.exam_title || '',
      exam_date: exam.exam_date || '',
      instructions: exam.instructions || '',
    })
    setMetadataDirty(false)
    setError('')
  }

  async function handleSaveAndContinueLater () {
    if (metadataDirty) {
      const saved = await handleSaveMetadata()
      if (!saved) return
    }
    if (draftDirty) {
      const saved = await handleSaveDraft()
      if (!saved) return
    }
    navigate('/exams')
  }

  // Duplicating or blank-creating an exam persists the new draft row
  // immediately (same as any other draft), so "Cancel" here is just a
  // convenience shortcut to undo that specific action, not a save gate.
  // Leaving a freshly created draft any other way (breadcrumb, back button,
  // another route) intentionally leaves it in place — identical to how any
  // other draft exam behaves once it exists. It can still be removed later
  // from Manage Exams via "Delete Permanently".
  async function handleCancelDraft () {
    if (deletingDraft) return
    if (!window.confirm('Discard this draft exam? It will be permanently deleted.')) return

    setDeletingDraft(true)
    setError('')

    try {
      await deleteExam(examId)
      navigate('/exams')
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to discard this draft.'))
      setDeletingDraft(false)
    }
  }

  /* --------------------------- bank preview -------------------------- */

  async function handlePreviewBank (bankId, anchorEl) {
    setPreviewBankId(bankId)
    setPreviewAnchor(anchorEl)
    setPreviewLoading(true)
    setPreviewBank(null)
    try {
      const response = await fetchQuestionBank(bankId)
      setPreviewBank(response.data)
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to load question bank preview.'))
      setPreviewBankId(null)
    } finally {
      setPreviewLoading(false)
    }
  }

  function closeBankPreview () {
    setPreviewBankId(null)
    setPreviewAnchor(null)
  }

  /* ------------------------- question selection ----------------------- */

  // Total Marks is a fully autosaved, read-only field — it always mirrors
  // the sum of attached question marks and is never hand-edited, so there
  // is no manual value for this sync to ever clobber.
  async function syncTotalMarksToQuestions (nextQuestions) {
    if (!isDraft) return
    const nextTotal = nextQuestions.reduce((total, question) => total + Number(question.marks || 0), 0)
    if (Math.abs(nextTotal - Number(exam.total_marks || 0)) < 0.005) return

    try {
      const response = await updateExam(examId, { total_marks: nextTotal })
      setExam(response.data)
      setTotalMarksJustSynced(true)
    } catch {
      // Non-critical: the question change itself already succeeded, and
      // the finalization requirements will simply keep flagging the
      // mismatch until the next successful sync.
    }
  }

  async function handleAddQuestion (question) {
    if (saving) return
    setSaving(true)
    setError('')
    setSuccess('')

    const nextNumber = attachedQuestions.reduce(
      (max, item) => Math.max(max, Number(item.question_number || 0)),
      0
    ) + 1

    try {
      const response = await bulkAttachExamQuestions(examId, {
        questions: [{ question_id: question.question_id, question_number: nextNumber, marks: 1, is_mandatory: false }],
      })
      const nextAttached = sortByQuestionNumber([...attachedQuestions, ...response.data])
      setAttachedQuestions(nextAttached)
      setAvailableQuestions(current => current.filter(item => item.question_id !== question.question_id))
      setSuccess('Question added to the exam.')
      await syncTotalMarksToQuestions(nextAttached)
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to add this question.'))
    } finally {
      setSaving(false)
    }
  }

  function toggleAvailableSelection (question, index, event) {
    const id = question.question_id
    setSelectedAvailableIds(current => {
      const next = new Set(current)
      if (event?.shiftKey && lastClickedAvailableIndexRef.current !== null) {
        const start = Math.min(lastClickedAvailableIndexRef.current, index)
        const end = Math.max(lastClickedAvailableIndexRef.current, index)
        const shouldSelect = !next.has(id)
        for (let i = start; i <= end; i += 1) {
          const rangeId = bankAvailableQuestions[i]?.question_id
          if (rangeId == null) continue
          if (shouldSelect) next.add(rangeId)
          else next.delete(rangeId)
        }
      } else if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
    lastClickedAvailableIndexRef.current = index
  }

  function toggleSelectAllAvailable () {
    setSelectedAvailableIds(current => {
      if (bankAvailableQuestions.length > 0 && current.size === bankAvailableQuestions.length) {
        return new Set()
      }
      return new Set(bankAvailableQuestions.map(question => question.question_id))
    })
  }

  async function handleAddSelectedQuestions () {
    if (saving || selectedAvailableIds.size === 0) return
    setSaving(true)
    setError('')
    setSuccess('')

    const questionsToAdd = bankAvailableQuestions.filter(question => selectedAvailableIds.has(question.question_id))
    let nextNumber = attachedQuestions.reduce(
      (max, item) => Math.max(max, Number(item.question_number || 0)),
      0
    ) + 1
    const payloadQuestions = questionsToAdd.map(question => {
      const entry = { question_id: question.question_id, question_number: nextNumber, marks: 1, is_mandatory: false }
      nextNumber += 1
      return entry
    })

    try {
      const response = await bulkAttachExamQuestions(examId, { questions: payloadQuestions })
      const nextAttached = sortByQuestionNumber([...attachedQuestions, ...response.data])
      setAttachedQuestions(nextAttached)
      const addedIds = new Set(questionsToAdd.map(question => question.question_id))
      setAvailableQuestions(current => current.filter(item => !addedIds.has(item.question_id)))
      setSelectedAvailableIds(new Set())
      lastClickedAvailableIndexRef.current = null
      setSuccess(`${questionsToAdd.length} question${questionsToAdd.length === 1 ? '' : 's'} added to the exam.`)
      await syncTotalMarksToQuestions(nextAttached)
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to add the selected questions.'))
    } finally {
      setSaving(false)
    }
  }

  async function handleRemoveQuestion (examQuestionId) {
    if (saving) return

    if (!window.confirm('Remove this question from the exam draft?')) return

    setSaving(true)
    setError('')
    setSuccess('')

    try {
      await deleteExamQuestion(examId, examQuestionId)
      // Removed rows are deleted on the server immediately, but other rows'
      // marks/mandatory/order edits only live in local state until the next
      // save — filter and renumber locally instead of refetching so those
      // unsaved edits on the remaining questions survive the removal.
      const removedQuestion = attachedQuestions.find(question => question.exam_question_id === examQuestionId)
      const nextAttached = renumberQuestions(
        attachedQuestions.filter(question => question.exam_question_id !== examQuestionId)
      )
      if (removedQuestion) {
        setAvailableQuestions(current => [
          ...current,
          { ...removedQuestion, option_count: removedQuestion.answer_options?.length ?? 0 },
        ])
      }
      setAttachedQuestions(nextAttached)
      setDraftDirty(true)
      setSuccess('Question removed.')
      await syncTotalMarksToQuestions(nextAttached)
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to remove this question.'))
    } finally {
      setSaving(false)
    }
  }

  function updateLocalMarks (examQuestionId, marks) {
    setAttachedQuestions(current =>
      current.map(question => question.exam_question_id === examQuestionId ? { ...question, marks } : question)
    )
    setDraftDirty(true)
    setSuccess('')
  }

  function updateLocalMandatory (examQuestionId, isMandatory) {
    setAttachedQuestions(current =>
      current.map(question => question.exam_question_id === examQuestionId ? { ...question, is_mandatory: isMandatory } : question)
    )
    setDraftDirty(true)
    setSuccess('')
  }

  function handleReorderWithinBank (nextIdsForBank) {
    setAttachedQuestions(current => {
      const bankItemsById = new Map(current.map(question => [question.exam_question_id, question]))
      let cursor = 0
      const merged = current.map(question => {
        if (String(question.bank_id) !== String(selectedBankId)) return question
        const nextId = nextIdsForBank[cursor]
        cursor += 1
        return bankItemsById.get(nextId)
      })
      return renumberQuestions(merged)
    })
    setDraftDirty(true)
    setSuccess('')
  }

  const { handleProps: dragHandleProps, dropProps: dragDropProps, draggedId, dragOverId } = useDragReorder(
    bankAttachedQuestions,
    'exam_question_id',
    handleReorderWithinBank
  )

  async function handleSaveDraft () {
    if (saving) return false
    if (!draftDirty) return true

    const normalized = renumberQuestions(attachedQuestions)
    const invalidMarks = normalized.some(
      question => Number(question.marks) <= 0 || Number.isNaN(Number(question.marks))
    )
    if (invalidMarks) {
      setError('Marks must be greater than zero.')
      return false
    }

    setSaving(true)
    setError('')
    setSuccess('')

    try {
      await reorderExamQuestions(examId, {
        questions: normalized.map(question => ({
          exam_question_id: question.exam_question_id,
          question_number: question.question_number,
        })),
      })

      const updatedRows = await Promise.all(
        normalized.map(question =>
          updateExamQuestion(examId, question.exam_question_id, {
            marks: Number(question.marks),
            is_mandatory: Boolean(question.is_mandatory),
          })
        )
      )

      const nextAttached = sortByQuestionNumber(updatedRows.map(response => response.data))
      setAttachedQuestions(nextAttached)
      setDraftDirty(false)
      setSuccess('Exam draft saved.')
      await syncTotalMarksToQuestions(nextAttached)
      return true
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to save exam draft.'))
      return false
    } finally {
      setSaving(false)
    }
  }

  async function handleAutoGenerated () {
    const nextAttached = await loadQuestionData()
    setSuccess('Exam draft generated from the selected question bank.')
    await syncTotalMarksToQuestions(nextAttached)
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
      setExam(response.data)
      setFinalizeAcknowledged(false)
      setShowFinalizePreview(false)
      setSuccess('Exam finalized. Variant generation is now available.')
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to finalize this exam.'))
    } finally {
      setFinalizing(false)
    }
  }

  /* ------------------------------ render ------------------------------ */

  if (loading) {
    return <div className={styles.loading}>Loading exam…</div>
  }

  if (loadError || !exam) {
    return <div className={styles.alertError}>{loadError || 'Exam not found.'}</div>
  }

  const offeringLabel = [
    exam.course_name,
    exam.offering_section ? `Section ${exam.offering_section}` : null,
    exam.offering_term && exam.offering_year ? `${exam.offering_term} ${exam.offering_year}` : null,
  ].filter(Boolean).join(' · ')

  return (
    <div className={styles.page}>
      <Breadcrumbs
        items={[
          { label: 'Exams', to: '/exams' },
          { label: `${exam.offering_term || ''} ${exam.offering_year || ''} · Section ${exam.offering_section || ''}`, to: `/courses/${exam.course_id}?offering=${exam.offering_id}` },
          { label: exam.exam_title },
        ]}
      />

      <div className={styles.titleRow}>
        <h1 className={styles.title}>{exam.exam_title} Details</h1>
        <StatusBadge status={exam.status} />
        {!isDraft && (
          <div className={styles.hubActions}>
            <IconButton
              icon="export"
              label="Export Exam"
              onClick={() => navigate(`/exports?examId=${examId}`)}
            />
            {exam.status === 'completed' && (
              <IconButton
                icon="upload"
                label="Upload Results"
                onClick={() => navigate(`/exams/${examId}/results/upload`, {
                  state: { examTitle: exam.exam_title, uploadOrigin: 'exam-detail' },
                })}
              />
            )}
            {exam.status === 'analytics_available' && (
              <IconButton
                icon="analytics"
                label="View Analysis"
                onClick={() => navigate(`/exams/${examId}/analysis`)}
              />
            )}
          </div>
        )}
        {isFreshlyCreatedDraft && isDraft && (
          <div className={styles.freshDraftActions}>
            <button
              type="button"
              className={styles.secondary}
              onClick={handleCancelDraft}
              disabled={deletingDraft}
            >
              {deletingDraft ? 'Discarding...' : 'Cancel'}
            </button>
            <button
              type="button"
              className={styles.primary}
              onClick={handleSaveAndContinueLater}
              disabled={deletingDraft || savingMetadata}
            >
              Save &amp; Continue Later
            </button>
          </div>
        )}
      </div>

      {success && <p className={styles.success} role="status">{success}</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}

      <section className={styles.panel}>
        <div className={styles.metadataRow}>
          <label className={styles.metadataField}>
            Exam Title
            <input
              className={styles.input}
              value={form.exam_title}
              disabled={!isDraft || savingMetadata}
              onChange={event => updateField('exam_title', event.target.value)}
            />
          </label>

          <label className={styles.metadataField}>
            Course Offering
            <InfoTooltip text="The course, section, and term this exam belongs to. Locked after the exam is created — duplicate the exam to build one for a different offering." />
            <input className={styles.input} value={offeringLabel} disabled readOnly title={offeringLabel} />
          </label>

          <label className={styles.metadataField}>
            Exam Date
            <MiniCalendar
              value={form.exam_date}
              onChange={value => updateExamDate(value)}
              min={tomorrowDate}
            />
          </label>

          <label className={styles.metadataField}>
            Total Marks
            <div className={styles.totalMarksDisplay}>
              <input
                className={styles.input}
                type="number"
                value={targetTotalMarks}
                disabled
                readOnly
                title="Auto-calculated from the marks of attached questions. Adjust individual question marks below to change this."
              />
              {totalMarksJustSynced && <span className={styles.autoSavedTag}>Auto-saved</span>}
            </div>
          </label>

          <label className={`${styles.metadataField} ${styles.instructionsField}`}>
            Instructions
            <textarea
              className={styles.input}
              rows={3}
              value={form.instructions}
              disabled={!isDraft || savingMetadata}
              onChange={event => updateField('instructions', event.target.value)}
              placeholder="Shown to students on the exam cover page (optional)."
            />
          </label>

          <div className={styles.metadataActions}>
            <button
              type="button"
              className={styles.secondary}
              onClick={handleCancelMetadata}
              disabled={!isDraft || savingMetadata || !metadataDirty}
            >
              Discard Changes
            </button>
            <button
              type="button"
              className={styles.primary}
              onClick={handleSaveMetadata}
              disabled={!isDraft || savingMetadata || !metadataDirty}
            >
              {savingMetadata ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>
      </section>

      <section className={styles.panel}>
        <ExamParametersPanel examId={examId} examStatus={exam.status} />
      </section>

      {isDraft ? (
        <section className={styles.panel}>
          <div className={styles.selectHeaderRow}>
            <button
              type="button"
              className={styles.sectionToggle}
              onClick={() => setPanelCollapsed(current => !current)}
              aria-expanded={!panelCollapsed}
            >
              <span className={styles.chevron} aria-hidden="true">{panelCollapsed ? '▸' : '▾'}</span>
              Select Your Questions
            </button>

            <div className={styles.modeToggle} role="tablist" aria-label="Question selection mode">
              <button
                type="button"
                role="tab"
                aria-selected={selectionMode === 'manual'}
                className={selectionMode === 'manual' ? styles.modeActive : styles.modeButton}
                onClick={() => setSelectionMode('manual')}
              >
                Manual Selection
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={selectionMode === 'auto'}
                className={selectionMode === 'auto' ? styles.modeActive : styles.modeButton}
                onClick={() => setSelectionMode('auto')}
              >
                Generate Variants
              </button>
            </div>

            <div className={styles.bankPicker}>
              {availableBanks.length === 0 ? (
                <button
                  type="button"
                  className={styles.previewLink}
                  onClick={() => navigate(`/courses/${exam.course_id}/banks?offeringId=${exam.offering_id}`)}
                >
                  No question banks assigned — manage banks
                </button>
              ) : (
                <QuestionBankSelect
                  banks={availableBanks}
                  value={selectedBankId}
                  onChange={handleBankSelectionChange}
                  onPreview={handlePreviewBank}
                />
              )}
            </div>
          </div>

          {!panelCollapsed && (selectionMode === 'manual' ? (
            <>
              <div className={styles.tableToolbar}>
                <div className={styles.tableHeadingRow}>
                  <h3 className={styles.tableHeading}>
                    {selectedBank ? selectedBank.bank_name : 'Available Questions'}
                  </h3>
                  {selectedBank && (
                    <>
                      <IconButton
                        icon="edit"
                        label="Edit this question bank"
                        onClick={() => navigate(`/banks/${selectedBank.bank_id}`)}
                      />
                      <span className={styles.muted}>Click to edit this bank</span>
                    </>
                  )}
                </div>
                <div className={styles.tableToolbarActions}>
                  <span className={styles.tableMeta}>
                    {attachedQuestions.length} attached · {totalMarks} / {targetTotalMarks} marks ·{' '}
                    {draftDirty ? 'Unsaved changes' : 'Saved'}
                  </span>
                  {bankAvailableQuestions.length > 0 && (
                    <>
                      <label className={styles.selectAllLabel}>
                        <input
                          type="checkbox"
                          checked={bankAvailableQuestions.length > 0 && selectedAvailableIds.size === bankAvailableQuestions.length}
                          onChange={toggleSelectAllAvailable}
                        />
                        Select all available
                      </label>
                      <button
                        type="button"
                        className={styles.secondary}
                        onClick={handleAddSelectedQuestions}
                        disabled={saving || selectedAvailableIds.size === 0}
                      >
                        Add Selected ({selectedAvailableIds.size})
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className={styles.secondary}
                    onClick={handleSaveDraft}
                    disabled={saving || !draftDirty}
                  >
                    {saving ? 'Saving...' : 'Save Draft'}
                  </button>
                  <button
                    type="button"
                    className={styles.primary}
                    onClick={handleOpenFinalizePreview}
                    disabled={saving || finalizing || !canFinalize}
                  >
                    Finalize Exam
                  </button>
                </div>
              </div>

              {questionsLoading ? (
                <p className={styles.muted}>Loading questions...</p>
              ) : !selectedBankId ? (
                <p className={styles.muted}>Choose a question bank above to see its questions.</p>
              ) : (
                  <div className={styles.tableWrap}>
                    <table className={styles.questionTable}>
                      <thead>
                        <tr>
                          {[
                            ['order', ''],
                            ['question', 'Question'],
                            ['difficulty', 'Difficulty'],
                            ['topic', 'Topic'],
                            ['options', 'Options'],
                            ['marks', 'Marks'],
                            ['mandatory', 'Mandatory'],
                            ['actions', ''],
                          ].map(([key, label]) => (
                            <th key={key} style={columnStyle(key)}>
                              {label}
                              <span
                                className={styles.resizeHandle}
                                {...resizeHandleProps(key, DEFAULT_QUESTION_COLUMN_WIDTHS[key])}
                              />
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {bankAttachedQuestions.map(question => (
                          <tr
                            key={question.exam_question_id}
                            className={[
                              draggedId === question.exam_question_id ? styles.dragging : '',
                              dragOverId === question.exam_question_id ? styles.dragOver : '',
                            ].filter(Boolean).join(' ')}
                            {...dragHandleProps(question)}
                            {...dragDropProps(question)}
                          >
                            <td style={columnStyle('order')}>
                              <span className={styles.dragHandle} title="Drag row to reorder">
                                <svg className={styles.dragGrip} viewBox="0 0 10 16" fill="currentColor" aria-hidden="true">
                                  <circle cx="2.5" cy="2.5" r="1.5" />
                                  <circle cx="7.5" cy="2.5" r="1.5" />
                                  <circle cx="2.5" cy="8" r="1.5" />
                                  <circle cx="7.5" cy="8" r="1.5" />
                                  <circle cx="2.5" cy="13.5" r="1.5" />
                                  <circle cx="7.5" cy="13.5" r="1.5" />
                                </svg>
                                {question.question_number}
                              </span>
                            </td>
                            <td style={columnStyle('question')}>{question.question_text}</td>
                            <td style={columnStyle('difficulty')}>{question.difficulty || '—'}</td>
                            <td style={columnStyle('topic')}>{question.topic || '—'}</td>
                            <td style={columnStyle('options')}>
                              <button
                                type="button"
                                className={styles.optionsButton}
                                onClick={event => openOptionsPopover(question, event.currentTarget)}
                              >
                                {question.answer_options?.length ?? '—'} options
                              </button>
                            </td>
                            <td style={columnStyle('marks')}>
                              <input
                                type="number"
                                min="0.5"
                                step="0.5"
                                className={styles.marksInput}
                                value={question.marks}
                                onChange={event => updateLocalMarks(question.exam_question_id, event.target.value)}
                              />
                            </td>
                            <td style={columnStyle('mandatory')}>
                              <input
                                type="checkbox"
                                checked={Boolean(question.is_mandatory)}
                                onChange={event => updateLocalMandatory(question.exam_question_id, event.target.checked)}
                              />
                            </td>
                            <td style={columnStyle('actions')}>
                              <IconButton
                                icon="edit"
                                label="View in question bank"
                                onClick={() => navigate(`/banks/${question.bank_id}?question=${question.question_id}`)}
                              />
                              <IconButton icon="remove" label="Remove" danger onClick={() => handleRemoveQuestion(question.exam_question_id)} />
                            </td>
                          </tr>
                        ))}

                        {bankAvailableQuestions.map((question, index) => (
                          <tr key={question.question_id} className={styles.availableRow}>
                            <td style={columnStyle('order')}>
                              <span className={styles.availableSelectCell}>
                                <input
                                  type="checkbox"
                                  aria-label={`Select ${question.question_text}`}
                                  checked={selectedAvailableIds.has(question.question_id)}
                                  onClick={event => {
                                    event.preventDefault()
                                    toggleAvailableSelection(question, index, event)
                                  }}
                                  onChange={() => {}}
                                />
                                <button
                                  type="button"
                                  className={styles.addButton}
                                  aria-label={`Add ${question.question_text}`}
                                  onClick={() => handleAddQuestion(question)}
                                  disabled={saving}
                                >
                                  +
                                </button>
                              </span>
                            </td>
                            <td style={columnStyle('question')}>{question.question_text}</td>
                            <td style={columnStyle('difficulty')}>{question.difficulty || '—'}</td>
                            <td style={columnStyle('topic')}>{question.topic || '—'}</td>
                            <td style={columnStyle('options')}>
                              <button
                                type="button"
                                className={styles.optionsButton}
                                onClick={event => openOptionsPopover(question, event.currentTarget)}
                              >
                                {question.option_count ?? '—'} options
                              </button>
                            </td>
                            <td style={columnStyle('marks')}>—</td>
                            <td style={columnStyle('mandatory')}>—</td>
                            <td style={columnStyle('actions')} />
                          </tr>
                        ))}

                        {bankAttachedQuestions.length === 0 && bankAvailableQuestions.length === 0 && (
                          <tr>
                            <td colSpan={8} className={styles.emptyCell}>No questions in this bank.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
              )}

              <div className={styles.finalizationRequirements} aria-labelledby="finalization-requirements-heading">
                <div className={styles.requirementsHeader}>
                  <h3 id="finalization-requirements-heading">Finalization requirements</h3>
                </div>
                <ul>
                  {finalizationRequirements.map(requirement => (
                    <li
                      key={requirement.key}
                      className={requirement.met ? styles.requirementMet : styles.requirementMissing}
                    >
                      <span aria-hidden="true">{requirement.met ? '✓' : '!'}</span>
                      {requirement.label}
                    </li>
                  ))}
                </ul>
                {!canFinalize && <p>Complete requirements before finalizing.</p>}
              </div>
            </>
          ) : (
            <ExamAutoGenerationPanel
              examId={examId}
              offeringId={exam.offering_id}
              selectedBankId={selectedBankId}
              availableQuestions={availableQuestions}
              attachedQuestions={attachedQuestions}
              onGenerated={handleAutoGenerated}
              onError={setError}
              targetTotalMarks={targetTotalMarks}
              disabled={saving}
            />
          ))}
        </section>
      ) : null}

      {!isDraft && (
        <section className={styles.panel}>
          <ExamVariantPanel examId={examId} examStatus={exam.status} />
        </section>
      )}

      {showFinalizePreview && (
        <Modal
          open={showFinalizePreview}
          onClose={handleCloseFinalizePreview}
          title="Finalize Exam"
          footer={(
            <>
              <button type="button" className={styles.secondary} onClick={handleCloseFinalizePreview} disabled={finalizing}>
                Back to Editing
              </button>
              <button
                type="button"
                className={styles.primary}
                onClick={handleFinalizeExam}
                disabled={finalizing || !finalizeAcknowledged}
              >
                {finalizing ? 'Finalizing...' : 'Finalize Exam'}
              </button>
            </>
          )}
        >
          <p>
            <strong>{attachedQuestions.length}</strong> questions, <strong>{totalMarks}</strong> / {targetTotalMarks} marks.
          </p>

          <ol className={styles.previewQuestionList}>
            {attachedQuestions.map(question => (
              <li key={question.exam_question_id}>
                <div className={styles.previewQuestionHeading}>
                  <strong>{question.question_number}. {question.question_text}</strong>
                  <span>{Number(question.marks)} marks</span>
                </div>
                <p>
                  {[question.difficulty, question.topic].filter(Boolean).join(' · ') || 'No question metadata'}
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

          <p>Finalizing is permanent: questions, order, and marks will be locked.</p>
          <label className={styles.acknowledgement}>
            <input
              type="checkbox"
              checked={finalizeAcknowledged}
              onChange={event => setFinalizeAcknowledged(event.target.checked)}
              disabled={finalizing}
            />
            I reviewed this exam and understand that structural editing will be locked.
          </label>
        </Modal>
      )}

      <PopoverCard
        open={previewBankId !== null}
        onClose={closeBankPreview}
        anchorEl={previewAnchor}
      >
        <div className={styles.bankPreview}>
          <div className={styles.optionsPopoverHeader}>
            <h3>{previewBank?.bank_name || 'Question Bank Preview'}</h3>
            <button
              type="button"
              className={styles.optionsPopoverClose}
              aria-label="Close"
              onClick={closeBankPreview}
            >
              ×
            </button>
          </div>
          {previewLoading ? (
            <p className={styles.muted}>Loading preview...</p>
          ) : previewBank ? (
            <>
              <p>{previewBank.description || 'No description provided.'}</p>
              <p className={styles.muted}>{previewBank.question_count} questions</p>
              {previewBank.topics?.length > 0 && <p>Topics: {previewBank.topics.join(', ')}</p>}
              {previewBank.learning_outcomes?.length > 0 && (
                <p>Learning outcomes: {previewBank.learning_outcomes.join(', ')}</p>
              )}
            </>
          ) : null}
        </div>
      </PopoverCard>

      <PopoverCard
        open={Boolean(optionsPopover.question)}
        onClose={closeOptionsPopover}
        anchorEl={optionsPopover.anchor}
      >
        {optionsPopover.question && (() => {
          const detail = bankQuestionDetails.get(optionsPopover.question.question_id)
          return (
            <div className={styles.optionsPopover}>
              <div className={styles.optionsPopoverHeader}>
                <h3>{optionsPopover.question.question_text}</h3>
                <button
                  type="button"
                  className={styles.optionsPopoverClose}
                  aria-label="Close"
                  onClick={closeOptionsPopover}
                >
                  ×
                </button>
              </div>
              {!detail ? (
                <p className={styles.muted}>Loading answer choices...</p>
              ) : (
                <ol className={styles.optionsPopoverList}>
                  {detail.answer_options.map(option => (
                    <li
                      key={option.answer_option_id}
                      className={option.is_correct ? styles.optionCorrect : undefined}
                    >
                      <span className={styles.optionLabel}>{option.default_label}.</span> {option.option_text}
                      {option.is_correct && <span className={styles.optionCorrectTag}>Correct</span>}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )
        })()}
      </PopoverCard>
    </div>
  )
}
