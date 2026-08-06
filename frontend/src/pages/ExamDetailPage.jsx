import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  bulkAttachExamQuestions,
  deleteExam,
  deleteExamQuestion,
  fetchAvailableExamQuestions,
  fetchExamById,
  fetchExamQuestions,
  fetchExams,
  getBackendErrorMessage,
  reorderExamQuestions,
  updateExam,
  updateExamQuestion,
} from '../api/client'
import Breadcrumbs from '../components/common/Breadcrumbs'
import IconButton, { ICONS } from '../components/common/IconButton'
import Modal from '../components/common/Modal'
import StatusBadge from '../components/common/StatusBadge'
import ExamMetadataForm from '../components/exams/ExamMetadataForm'
import ExamParametersPanel from '../components/exams/ExamParametersPanel'
import ExamQuestionSelectionPanel from '../components/exams/ExamQuestionSelectionPanel'
import ExamVariantPanel from '../components/exams/ExamVariantPanel'
import FinalizeExamModal from '../components/exams/FinalizeExamModal'
import { isIncludedQuestion } from '../components/exams/autoGenerationUtils'
import { useSetPageMeta } from '../components/Layout'
import { useAuth } from '../context/AuthContext'
import { getTomorrowDateString } from '../utils/examDates'
import styles from './ExamDetailPage.module.css'
import { validateDisplayName } from '../utils/nameValidation'

function getErrorMessage (error, fallback) {
  return getBackendErrorMessage(error, fallback)
}

// Finalization requires included (non-excluded) questions to form a gapless
// 1..N sequence. Numbering everything by raw array position would let an
// excluded question anywhere but the end "use up" a number and leave a gap
// in that sequence, so included questions are numbered first and excluded
// questions are pushed after them — order within each group is preserved.
function renumberQuestions (questions) {
  const included = questions.filter(isIncludedQuestion)
  const excluded = questions.filter(question => !isIncludedQuestion(question))
  const numberById = new Map(
    [...included, ...excluded].map((question, index) => [question.exam_question_id, index + 1])
  )
  return questions.map(question => ({
    ...question,
    question_number: numberById.get(question.exam_question_id),
  }))
}

function sortByQuestionNumber (questions) {
  return [...questions].sort(
    (left, right) => Number(left.question_number) - Number(right.question_number)
  )
}

export default function ExamDetailPage () {
  const { examId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { role } = useAuth() || {}
  const canManageExam = role !== 'ta'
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
  const [totalMarksSyncError, setTotalMarksSyncError] = useState('')
  const [showExamParameters, setShowExamParameters] = useState(false)

  // question selection
  const [availableQuestions, setAvailableQuestions] = useState([])
  const [attachedQuestions, setAttachedQuestions] = useState([])
  const [questionsLoading, setQuestionsLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [draftDirty, setDraftDirty] = useState(false)
  const [error, setError] = useState('')
  // Tracks the highest question_number ever assigned to this exam, independent
  // of the locally-compacted numbers shown in attachedQuestions (removal
  // renumbers those locally to close gaps without persisting it — see
  // renumberQuestions below). Assigning new questions from this ref instead
  // of the local max avoids colliding with a still-persisted question_number
  // that a not-yet-saved local renumber has since moved elsewhere.
  const nextQuestionNumberRef = useRef(0)

  const [showFinalizePreview, setShowFinalizePreview] = useState(false)
  const [finalizeAcknowledged, setFinalizeAcknowledged] = useState(false)
  const [finalizing, setFinalizing] = useState(false)
  // Bumped whenever a question bank is linked/unlinked so ExamParametersPanel
  // (which only refetches pool-availability capacity when attachedQuestions
  // changes) knows to refresh too -- linking a bank changes capacity without
  // touching any attached question.
  const [poolsVersion, setPoolsVersion] = useState(0)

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
      // Defense in depth: paper/OMR exams stay MC/MA/TF-only (FR3.5 bank types
      // like short_answer/cloze are stored in banks but not exam-eligible yet).
      setAvailableQuestions(
        availableResponse.data.filter((question) => {
          if (attachedIds.has(question.question_id)) return false
          if (question.exam_eligible === false) return false
          const type = question.question_type || 'mc'
          return type !== 'short_answer' && type !== 'cloze'
        })
      )
      const sortedAttached = sortByQuestionNumber(attachedResponse.data)
      setAttachedQuestions(sortedAttached)
      setDraftDirty(false)
      nextQuestionNumberRef.current = sortedAttached.reduce(
        (max, item) => Math.max(max, Number(item.question_number || 0)),
        0
      )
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
  // session into the next (stale banners, a modal left open, etc). The
  // question-selection panel below owns an equivalent reset for its own
  // local UI state (bank selection, popovers, checkboxes).
  useEffect(() => {
    setSuccess('')
    setError('')
    setShowFinalizePreview(false)
    setFinalizeAcknowledged(false)
    setFinalizing(false)
    setTotalMarksJustSynced(false)
    setTotalMarksSyncError('')
    setPoolsVersion(0)
  }, [examId])

  const handlePoolsChanged = useCallback(() => setPoolsVersion(current => current + 1), [])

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

  const totalMarks = useMemo(
    () => attachedQuestions
      .filter(isIncludedQuestion)
      .reduce((total, question) => total + Number(question.marks || 0), 0),
    [attachedQuestions]
  )

  const targetTotalMarks = Number(exam?.total_marks || 0)

  // A prior sync failure can become stale on its own — e.g. the offending
  // question gets removed and the totals happen to agree again — without
  // another sync ever running (the add/remove path defers syncing while
  // draftDirty is already true). Clear the error whenever reality already
  // matches, rather than leaving a resolved mismatch flagged as failing.
  useEffect(() => {
    if (!totalMarksSyncError) return
    if (Math.abs(totalMarks - targetTotalMarks) < 0.005) {
      setTotalMarksSyncError('')
    }
  }, [totalMarks, targetTotalMarks, totalMarksSyncError])

  const finalizationRequirements = useMemo(() => {
    const includedQuestions = attachedQuestions.filter(isIncludedQuestion)
    const hasQuestions = includedQuestions.length > 0
    const hasValidQuestions = hasQuestions && includedQuestions.every(
      question => question.status === 'active' && Number(question.marks) > 0
    )
    const hasCompleteOrder = hasQuestions && includedQuestions.every(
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
    const titleError = validateDisplayName(title, 'Exam title')
    if (titleError) {
      setError(titleError)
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
      const existing = await fetchExams({ offering_id: Number(exam.offering_id) })
      const duplicate = (existing.data || []).some(item =>
        String(item.exam_id) !== String(examId) &&
        item.status !== 'archived' &&
        item.exam_title?.trim().toLocaleLowerCase() === title.toLocaleLowerCase()
      )
      if (duplicate) {
        setError('An exam with this title already exists for this course offering.')
        return false
      }
      const response = await updateExam(examId, {
        exam_title: title,
        exam_date: form.exam_date || null,
        instructions: form.instructions || null,
      })
      setExam(current => ({ ...current, ...response.data }))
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
    navigate(`/?course=${exam.course_id}`)
  }

  // Duplicating an exam persists the new draft row immediately (same as any
  // other draft), so "Cancel" here is just a convenience shortcut to undo
  // that specific action, not a save gate. Leaving a freshly duplicated
  // draft any other way (breadcrumb, back button, another route)
  // intentionally leaves it in place — identical to how any other draft
  // exam behaves once it exists. It can still be removed later from Manage
  // Exams via "Delete Permanently". (Fresh blank creation, by contrast, has
  // no row to leave behind — see NewExamPage, which only calls the create
  // API once the instructor explicitly saves exam details.)
  async function handleCancelDraft () {
    if (deletingDraft) return
    if (!window.confirm('Discard this draft exam? It will be permanently deleted.')) return

    setDeletingDraft(true)
    setError('')

    try {
      await deleteExam(examId)
      navigate(`/?course=${exam.course_id}`)
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to discard this draft.'))
      setDeletingDraft(false)
    }
  }

  /* ------------------------- question selection ----------------------- */

  // Total Marks is a fully autosaved, read-only field — it always mirrors
  // the sum of attached question marks and is never hand-edited. A failed
  // sync is surfaced (totalMarksSyncError) with a retry action, since the
  // field is no longer editable and the user otherwise has no way to
  // reconcile a stuck mismatch.
  async function syncTotalMarksToQuestions (nextQuestions) {
    if (!isDraft) return
    const nextTotal = nextQuestions
      .filter(isIncludedQuestion)
      .reduce((total, question) => total + Number(question.marks || 0), 0)
    if (Math.abs(nextTotal - Number(exam.total_marks || 0)) < 0.005) {
      setTotalMarksSyncError('')
      return
    }

    try {
      const response = await updateExam(examId, { total_marks: nextTotal })
      setExam(current => ({ ...current, ...response.data }))
      setTotalMarksJustSynced(true)
      setTotalMarksSyncError('')
    } catch (err) {
      setTotalMarksSyncError(getErrorMessage(err, 'Unable to sync Total Marks with the attached questions.'))
    }
  }

  function handleRetryTotalMarksSync () {
    syncTotalMarksToQuestions(attachedQuestions)
  }

  // Shared with ExamAutoGenerationPanel's own bulkAttachExamQuestions call
  // (syncMandatoryQuestions) so it allocates question_numbers from the same
  // monotonic counter as handleAddQuestion/handleAddSelectedQuestions below,
  // instead of recomputing a max from the (possibly locally-compacted, not
  // yet persisted) attachedQuestions it's handed as a prop.
  function peekNextQuestionNumberBase () {
    return nextQuestionNumberRef.current
  }

  function commitQuestionNumbers (highestUsed) {
    nextQuestionNumberRef.current = Math.max(nextQuestionNumberRef.current, highestUsed)
  }

  async function handleAddQuestion (question) {
    if (saving) return
    // If another attached question has an unsaved local mark/mandatory edit
    // (draftDirty), the sum of "current" marks includes a value that isn't
    // actually persisted yet. Syncing total_marks against that would push a
    // total to the server that the per-question marks don't back up, and it
    // would stay wrong if the user never saves that edit. Defer the sync to
    // the next successful Save Draft (or auto-generation) in that case.
    const hadUnsavedEdits = draftDirty
    setSaving(true)
    setError('')
    setSuccess('')

    const nextNumber = nextQuestionNumberRef.current + 1

    try {
      // marks is intentionally omitted -- see handleAddSelectedQuestions.
      const response = await bulkAttachExamQuestions(examId, {
        questions: [{ question_id: question.question_id, question_number: nextNumber, is_mandatory: false }],
      })
      nextQuestionNumberRef.current = nextNumber
      const nextAttached = renumberQuestions(sortByQuestionNumber([...attachedQuestions, ...response.data]))
      setAttachedQuestions(nextAttached)
      setAvailableQuestions(current => current.filter(item => item.question_id !== question.question_id))
      setSuccess('Question added to the exam.')
      if (!hadUnsavedEdits) {
        await syncTotalMarksToQuestions(nextAttached)
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to add this question.'))
    } finally {
      setSaving(false)
    }
  }

  async function handleAddSelectedQuestions (questionsToAdd) {
    if (saving || questionsToAdd.length === 0) return false
    const hadUnsavedEdits = draftDirty
    setSaving(true)
    setError('')
    setSuccess('')

    let nextNumber = nextQuestionNumberRef.current
    const payloadQuestions = questionsToAdd.map(question => {
      nextNumber += 1
      // marks is intentionally omitted -- the backend fills it in from the
      // question's own points (e.g. imported from Respondus) and falls back
      // to the difficulty-based default when points isn't set either.
      return { question_id: question.question_id, question_number: nextNumber, is_mandatory: false }
    })

    try {
      const response = await bulkAttachExamQuestions(examId, { questions: payloadQuestions })
      nextQuestionNumberRef.current = nextNumber
      const nextAttached = renumberQuestions(sortByQuestionNumber([...attachedQuestions, ...response.data]))
      setAttachedQuestions(nextAttached)
      const addedIds = new Set(questionsToAdd.map(question => question.question_id))
      setAvailableQuestions(current => current.filter(item => !addedIds.has(item.question_id)))
      setSuccess(`${questionsToAdd.length} question${questionsToAdd.length === 1 ? '' : 's'} added to the exam.`)
      if (!hadUnsavedEdits) {
        await syncTotalMarksToQuestions(nextAttached)
      }
      return true
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to add the selected questions.'))
      return false
    } finally {
      setSaving(false)
    }
  }

  async function handleRemoveQuestion (examQuestionId) {
    if (saving) return

    if (!window.confirm('Remove this question from the exam draft?')) return

    // Capture before this removal's own setDraftDirty(true) below — this
    // reflects whether some OTHER attached question already had an unsaved
    // local mark/mandatory edit, which would make a total-marks sync right
    // now use figures that aren't actually persisted yet (see handleAddQuestion).
    const hadUnsavedEdits = draftDirty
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
      if (!hadUnsavedEdits) {
        await syncTotalMarksToQuestions(nextAttached)
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to remove this question.'))
    } finally {
      setSaving(false)
    }
  }

  // Returns the exam_question_ids that were actually removed (server-
  // confirmed), which may be a strict subset of examQuestionIds if some
  // deletes failed — callers must not assume all-or-nothing.
  async function handleBulkRemoveQuestions (examQuestionIds) {
    if (saving || examQuestionIds.length === 0) return []

    const count = examQuestionIds.length
    if (!window.confirm(`Remove ${count} question${count === 1 ? '' : 's'} from the exam draft?`)) return []

    // Same reasoning as handleRemoveQuestion above: capture before this
    // batch's own setDraftDirty(true) so a total-marks sync doesn't treat
    // some OTHER attached question's unsaved edit as already persisted.
    const hadUnsavedEdits = draftDirty
    setSaving(true)
    setError('')
    setSuccess('')

    try {
      // allSettled (not all) so one failed delete doesn't stop us from
      // reflecting the others' server-confirmed success in local state —
      // with Promise.all, a single rejection left every already-deleted
      // row still rendered as attached, out of sync with the database.
      const results = await Promise.allSettled(examQuestionIds.map(id => deleteExamQuestion(examId, id)))
      const removedIds = new Set(
        examQuestionIds.filter((_, index) => results[index].status === 'fulfilled')
      )
      const failedCount = count - removedIds.size

      if (removedIds.size > 0) {
        const removedQuestions = attachedQuestions.filter(question => removedIds.has(question.exam_question_id))
        const nextAttached = renumberQuestions(
          attachedQuestions.filter(question => !removedIds.has(question.exam_question_id))
        )
        setAvailableQuestions(current => [
          ...current,
          ...removedQuestions.map(question => ({ ...question, option_count: question.answer_options?.length ?? 0 })),
        ])
        setAttachedQuestions(nextAttached)
        setDraftDirty(true)
        if (!hadUnsavedEdits) {
          await syncTotalMarksToQuestions(nextAttached)
        }
      }

      if (failedCount > 0) {
        const firstFailure = results.find(result => result.status === 'rejected')
        setError(getErrorMessage(
          firstFailure?.reason,
          removedIds.size > 0
            ? `${failedCount} of ${count} questions could not be removed.`
            : 'Unable to remove the selected questions.'
        ))
      } else {
        setSuccess(`${count} question${count === 1 ? '' : 's'} removed.`)
      }
      return Array.from(removedIds)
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

  function updateLocalExcluded (examQuestionId, isExcluded) {
    // is_mandatory is left untouched here: the mandatory checkbox is hidden
    // while a question is excluded and every mandatory-aware query already
    // filters on is_excluded, so there's no need to clear it — doing so
    // would silently lose a question's mandatory status if it's re-included.
    setAttachedQuestions(current => current.map(question => question.exam_question_id === examQuestionId
      ? { ...question, is_excluded: isExcluded }
      : question))
    setDraftDirty(true)
    setSuccess('')
  }

  function handleReorderWithinBank (nextIdsForBank, bankId) {
    setAttachedQuestions(current => {
      const bankItemsById = new Map(current.map(question => [question.exam_question_id, question]))
      let cursor = 0
      const merged = current.map(question => {
        if (String(question.bank_id) !== String(bankId)) return question
        const nextId = nextIdsForBank[cursor]
        cursor += 1
        return bankItemsById.get(nextId)
      })
      return renumberQuestions(merged)
    })
    setDraftDirty(true)
    setSuccess('')
  }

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

      // allSettled (not all) so one failed update doesn't stop us from
      // reflecting the others' server-confirmed success in local state —
      // same reasoning as handleBulkRemoveQuestions above.
      const results = await Promise.allSettled(
        normalized.map(question =>
          updateExamQuestion(examId, question.exam_question_id, {
            marks: Number(question.marks),
            is_mandatory: Boolean(question.is_mandatory),
            is_excluded: Boolean(question.is_excluded),
          })
        )
      )

      const failedCount = results.filter(result => result.status === 'rejected').length
      const nextAttached = sortByQuestionNumber(
        normalized.map((question, index) => {
          const result = results[index]
          return result.status === 'fulfilled' ? result.value.data : question
        })
      )
      setAttachedQuestions(nextAttached)

      if (failedCount > 0) {
        const firstFailure = results.find(result => result.status === 'rejected')
        const count = normalized.length
        setDraftDirty(true)
        setError(getErrorMessage(
          firstFailure?.reason,
          `${failedCount} of ${count} question${count === 1 ? '' : 's'} could not be saved.`
        ))
        return false
      }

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

  // Mirrors handleAutoGenerated above: the questions/pool state this page
  // owns is refreshed via the same full reload (attached + available both
  // move when reconciliation inserts fresh pool picks or re-includes
  // previously-excluded rows), then total marks are synced the same way a
  // Save Draft would. removed_mandatory_question_ids surfaces as an
  // explicit notice since silently demoting a mandatory question is
  // surprising even though it's expected behavior.
  async function handleReconciled (result) {
    // Reconciliation returns the authoritative post-save question set. Update
    // the exam target immediately so Auto-generation does not briefly keep the
    // previous (often zero) expected total while the follow-up reload runs.
    const reconciledTotalMarks = (result?.questions || [])
      .filter(isIncludedQuestion)
      .reduce((sum, question) => sum + Number(question.marks || 0), 0)
    if (result?.questions) {
      setExam(current => ({ ...current, total_marks: reconciledTotalMarks }))
    }

    const nextAttached = await loadQuestionData()
    const removedMandatoryCount = result?.removed_mandatory_question_ids?.length || 0
    setSuccess(
      removedMandatoryCount > 0
        ? `Exam parameters and questions reconciled. ${removedMandatoryCount} mandatory question${removedMandatoryCount === 1 ? '' : 's'} removed to fit the new target.`
        : 'Exam parameters and questions reconciled.'
    )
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
      // Merge, don't replace: PATCH /exams/{id} responds with ExamResponse,
      // which — unlike the ExamDetailResponse this page loaded from GET —
      // has no course_id/course_name/offering_* fields. A wholesale replace
      // here would null those out and break the Course Details breadcrumb.
      setExam(current => ({ ...current, ...response.data }))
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
      <div className={styles.topNavigationRow}>
        <Breadcrumbs
          items={[
            { label: 'Back to Course Details', to: `/?course=${exam.course_id}` },
            { label: exam.exam_title },
          ]}
        />
        {canManageExam && <button type="button" className={styles.headerActionButton} onClick={() => navigate(`/exports?examId=${examId}`)}>
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d={ICONS.export} strokeLinecap="round" strokeLinejoin="round" /></svg>
          Export Exam
        </button>}
      </div>

      <div className={styles.titleRow}>
        <h1 className={styles.title}>{exam.exam_title} Details</h1>
        <StatusBadge status={exam.status} />
        {!isDraft && (
          <div className={styles.hubActions}>
            {canManageExam && exam.status === 'completed' && (
              <IconButton
                icon="upload"
                label="Upload Results"
                onClick={() => navigate(`/exams/${examId}/results/upload`, {
                  state: { examTitle: exam.exam_title, uploadOrigin: 'exam-detail' },
                })}
              />
            )}
            {!canManageExam && exam.can_view_results && (
              <IconButton
                icon="upload"
                label="View Results"
                onClick={() => navigate(`/exams/${examId}/results/upload`, {
                  state: { examTitle: exam.exam_title, uploadOrigin: 'exam-detail' },
                })}
              />
            )}
            {exam.can_view_analytics && exam.status === 'analytics_available' && (
              <IconButton
                icon="analytics"
                label="View Analysis"
                onClick={() => navigate(`/exams/${examId}/analysis`)}
              />
            )}
          </div>
        )}
        {canManageExam && isFreshlyCreatedDraft && isDraft && (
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

      <div className={styles.examOverviewRow}>
        <ExamMetadataForm
          form={form}
          isDraft={canManageExam && isDraft}
          savingMetadata={savingMetadata}
          metadataDirty={metadataDirty}
          totalMarksJustSynced={totalMarksJustSynced}
          totalMarksSyncError={totalMarksSyncError}
          targetTotalMarks={targetTotalMarks}
          tomorrowDate={tomorrowDate}
          offeringLabel={offeringLabel}
          onFieldChange={updateField}
          onDateChange={updateExamDate}
          onSave={handleSaveMetadata}
          onCancel={handleCancelMetadata}
          onRetryTotalMarksSync={handleRetryTotalMarksSync}
        />

        {canManageExam && <div className={styles.examParametersCard}>
          <button
            type="button"
            className={styles.examParametersTrigger}
            onClick={() => setShowExamParameters(true)}
          >
            <span className={styles.examParametersTriggerIcon} aria-hidden="true">›</span>
            <span>
              <strong>Exam Parameters</strong>
              <small>Open configuration</small>
            </span>
          </button>
        </div>}
      </div>

      {canManageExam && <Modal
        open={showExamParameters}
        onClose={() => setShowExamParameters(false)}
        title="Exam Parameters"
        xwide
      >
        <ExamParametersPanel
          examId={examId}
          examStatus={exam.status}
          attachedQuestions={attachedQuestions}
          poolsVersion={poolsVersion}
          onReconciled={handleReconciled}
          defaultExpanded
        />
      </Modal>}

      {canManageExam && isDraft && (
        <ExamQuestionSelectionPanel
          examId={examId}
          courseId={exam.course_id}
          offeringId={exam.offering_id}
          attachedQuestions={attachedQuestions}
          availableQuestions={availableQuestions}
          questionsLoading={questionsLoading}
          saving={saving}
          finalizing={finalizing}
          draftDirty={draftDirty}
          targetTotalMarks={targetTotalMarks}
          totalMarks={totalMarks}
          finalizationRequirements={finalizationRequirements}
          canFinalize={canFinalize}
          onAddQuestion={handleAddQuestion}
          onAddSelectedQuestions={handleAddSelectedQuestions}
          onRemoveQuestion={handleRemoveQuestion}
          onBulkRemoveQuestions={handleBulkRemoveQuestions}
          onUpdateMarks={updateLocalMarks}
          onUpdateMandatory={updateLocalMandatory}
          onUpdateExcluded={updateLocalExcluded}
          onReorderWithinBank={handleReorderWithinBank}
          onPeekNextQuestionNumberBase={peekNextQuestionNumberBase}
          onCommitQuestionNumbers={commitQuestionNumbers}
          onSaveDraft={handleSaveDraft}
          onOpenFinalizePreview={handleOpenFinalizePreview}
          onAutoGenerated={handleAutoGenerated}
          onPoolsChanged={handlePoolsChanged}
          onError={setError}
        />
      )}

      {!isDraft && (
        <section className={styles.panel}>
          <ExamVariantPanel examId={examId} examStatus={exam.status} readOnly={!canManageExam} />
        </section>
      )}

      {showFinalizePreview && (
        <FinalizeExamModal
          open={showFinalizePreview}
          attachedQuestions={attachedQuestions.filter(isIncludedQuestion)}
          totalMarks={totalMarks}
          targetTotalMarks={targetTotalMarks}
          finalizeAcknowledged={finalizeAcknowledged}
          finalizing={finalizing}
          onClose={handleCloseFinalizePreview}
          onFinalize={handleFinalizeExam}
          onAcknowledgeChange={setFinalizeAcknowledged}
        />
      )}
    </div>
  )
}
