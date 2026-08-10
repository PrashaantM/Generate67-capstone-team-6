import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  bulkAttachExamQuestions,
  deleteExam,
  deleteExamQuestion,
  duplicateExam,
  fetchAvailableExamQuestions,
  fetchExamById,
  fetchExamQuestions,
  getBackendErrorMessage,
  isDuplicateExamTitleError,
  reorderExamQuestions,
  unarchiveExam,
  updateExam,
  updateExamQuestion,
} from '../api/client'
import Breadcrumbs from '../components/common/Breadcrumbs'
import IconButton, { ICONS } from '../components/common/IconButton'
import Modal from '../components/common/Modal'
import PopoverCard from '../components/common/PopoverCard'
import StatusBadge from '../components/common/StatusBadge'
import ExamMetadataForm from '../components/exams/ExamMetadataForm'
import ExamOriginalExportPanel from '../components/exams/ExamOriginalExportPanel'
import ExamQuestionSelectionPanel from '../components/exams/ExamQuestionSelectionPanel'
import ExamVariantPanel from '../components/exams/ExamVariantPanel'
import FinalizeExamModal from '../components/exams/FinalizeExamModal'
import { isIncludedQuestion } from '../components/exams/autoGenerationUtils'
import { useSetPageMeta } from '../components/Layout'
import { useAuth } from '../context/AuthContext'
import { getTomorrowDateString } from '../utils/examDates'
import styles from './ExamDetailPage.module.css'
import { checkDisplayName } from '../utils/nameValidation'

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

// A stable proxy for true insertion order: exam_question_id is a DB
// auto-increment PK, so sorting by it (rather than by question_number, whose
// value is only meaningful for the included-questions finalization sequence
// -- see renumberQuestions above) is how the "Original Order" display mode
// avoids the excluded-questions-always-last grouping that question_number
// carries.
function sortByExamQuestionId (questions) {
  return [...questions].sort(
    (left, right) => Number(left.exam_question_id) - Number(right.exam_question_id)
  )
}

export default function ExamDetailPage () {
  const { examId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { role } = useAuth() || {}
  const canManageExam = role !== 'ta'

  useSetPageMeta({ hideSidebar: true })

  const [exam, setExam] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [success, setSuccess] = useState('')

  // metadata form
  const [form, setForm] = useState({ exam_title: '', exam_date: '', instructions: '' })
  const [metadataDirty, setMetadataDirty] = useState(false)
  const [savingMetadata, setSavingMetadata] = useState(false)
  const [titleSubmitAttempted, setTitleSubmitAttempted] = useState(false)
  const [titleServerError, setTitleServerError] = useState('')
  const [savingInstructions, setSavingInstructions] = useState(false)
  const [deletingDraft, setDeletingDraft] = useState(false)
  const [totalMarksJustSynced, setTotalMarksJustSynced] = useState(false)
  const [totalMarksSyncError, setTotalMarksSyncError] = useState('')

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
  // Busy flag shared by the header row's Duplicate/Archive actions -- they're
  // mutually exclusive, one-at-a-time actions, same as Manage Exams' shared
  // `saving` flag for its Actions column.
  const [examActionBusy, setExamActionBusy] = useState(false)
  const [showDuplicateVariantsDialog, setShowDuplicateVariantsDialog] = useState(false)
  const [showExportPopover, setShowExportPopover] = useState(false)
  const exportButtonRef = useRef(null)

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
        availableResponse.data.filter((question) => {
          if (attachedIds.has(question.question_id)) return false
          if (question.exam_eligible === false) return false
          return true
        })
      )
      const sortedAttached = sortByExamQuestionId(attachedResponse.data)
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
  useEffect(() => {
    if (!canManageExam) {
      setAvailableQuestions([])
      setAttachedQuestions([])
      setQuestionsLoading(false)
      return
    }
    loadQuestionData()
  }, [canManageExam, loadQuestionData])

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
    // Duplicating navigates to the new exam on success and deliberately never
    // clears this flag on the way out (the old page is going away). But this
    // component does not unmount across that navigation, so without a reset
    // here the flag arrives on the duplicate still set, leaving Duplicate and
    // Archive permanently disabled until the page is reloaded.
    setExamActionBusy(false)
    setShowDuplicateVariantsDialog(false)
  }, [examId])

  // Runs after the reset effect above (which clears `success` on every
  // examId change, including this one) so the banner isn't wiped the moment
  // it's set. The state flag is cleared via replace so refreshing or
  // navigating back to this URL doesn't re-show it.
  useEffect(() => {
    if (!location.state?.duplicated) return
    setSuccess('Exam duplicated successfully!')
    navigate(location.pathname, { replace: true, state: {} })
  }, [location, navigate])

  // Linking or unlinking a bank changes pool capacity, which the
  // Auto-generation panel refreshes for itself (see refreshPoolsAfterChange).
  // The page used to also bump a counter for the Exam Parameters card; with
  // that card gone there is nothing left here to invalidate, and the attached
  // questions are reloaded through onQuestionsChanged instead.
  const handlePoolsChanged = useCallback(() => {}, [])

  // ExamVariantPanel generates variants entirely in its own local state --
  // without this, exam.variant_count here would stay stale at 0 after
  // generating one.
  const handleVariantCountChange = useCallback((count) => {
    setExam(current => (current ? { ...current, variant_count: count } : current))
  }, [])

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
    // includedQuestions is in insertion order (see sortByExamQuestionId), not
    // question_number order, so a completed drag reorder can leave array
    // position and question_number disagreeing even though the numbers
    // themselves are a gapless 1..N sequence. Check the sorted numbers
    // instead of array position.
    const sortedNumbers = includedQuestions
      .map(question => Number(question.question_number))
      .sort((left, right) => left - right)
    const hasCompleteOrder = hasQuestions && sortedNumbers.every(
      (number, index) => number === index + 1
    )
    const hasMatchingTotalMarks = hasQuestions && Math.abs(totalMarks - targetTotalMarks) < 0.005

    return [
      { key: 'questions', label: 'Add at least 1 question to the exam.', met: hasQuestions },
      { key: 'marks', label: 'Use active questions with marks greater than zero.', met: hasValidQuestions },
      { key: 'order', label: 'Keep a complete question order starting at 1.', met: hasCompleteOrder },
      { key: 'total-marks', label: `Match assigned marks to the exam target (${targetTotalMarks}).`, met: hasMatchingTotalMarks },
    ]
  }, [attachedQuestions, targetTotalMarks, totalMarks])

  const canFinalize = finalizationRequirements.every(requirement => requirement.met)

  /* ---------------------------- metadata ---------------------------- */

  function updateField (field, value) {
    if (field === 'exam_title') {
      // The server's verdict was about the previous title, so editing it
      // retires the message rather than leaving it to contradict what is
      // now on screen.
      setTitleServerError('')
      // An archived course/offering is already known from the exam load --
      // no need to wait for a rejected Save to tell the instructor a title
      // edit here can't be saved.
      if (exam?.course_status === 'archived') {
        setError('Archived courses cannot be modified')
      } else if (exam?.offering_status === 'archived') {
        setError('Archived course offerings cannot be modified')
      }
    }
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
    // Reported inline under the field by ExamMetadataForm, not in `error`.
    if (checkDisplayName(title).code !== 'ok') {
      setTitleSubmitAttempted(true)
      return false
    }
    if (form.exam_date && form.exam_date < tomorrowDate) {
      setError('Exam date must be tomorrow or later.')
      return false
    }

    setSavingMetadata(true)
    setError('')
    setTitleServerError('')
    setSuccess('')

    try {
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
      if (isDuplicateExamTitleError(err)) {
        setTitleServerError(getErrorMessage(err))
      } else {
        setError(getErrorMessage(err, 'Unable to save exam details.'))
      }
      return false
    } finally {
      setSavingMetadata(false)
    }
  }

  // The front page's Instructions/Standard Rules/Academic Integrity text
  // stays editable after the exam leaves draft (see the front-page-text
  // carve-out in the backend's _validate_exam_update_lifecycle) -- a
  // lighter-weight save than handleSaveMetadata since it never navigates
  // away and only ever touches these three fields.
  async function handleSaveFrontPageText (nextFrontPage) {
    if (savingInstructions) return false
    setSavingInstructions(true)
    setError('')
    try {
      const response = await updateExam(examId, {
        instructions: nextFrontPage.instructions || null,
        standard_rules: nextFrontPage.standard_rules || null,
        integrity_statement: nextFrontPage.integrity_statement || null,
      })
      setExam(current => ({ ...current, ...response.data }))
      setForm(current => ({ ...current, instructions: response.data.instructions || '' }))
      return true
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to save exam front page.'))
      return false
    } finally {
      setSavingInstructions(false)
    }
  }

  async function handleSaveExam () {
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

  // "Cancel" permanently deletes this draft (with confirmation) — the exam
  // row already exists by the time this page renders, so there's no
  // in-between "just discard my edits" state to fall back to. Leaving the
  // page any other way (breadcrumb, back button, another route) intentionally
  // leaves the draft in place; it can still be removed later from Manage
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
    // would stay wrong until that edit's own autosave lands. Defer the sync
    // to the next successful draft autosave (or auto-generation) in that case.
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
      // Appended at the end (not re-sorted by question_number) so a newly
      // added question lands in true insertion order -- see
      // sortByExamQuestionId above for why question_number can't be used as
      // a display-order sort key.
      const merged = [...attachedQuestions, ...response.data]
      const nextAttached = renumberQuestions(merged)
      setAttachedQuestions(nextAttached)
      // If local compaction reassigned a number different from what the
      // server just stored, the draft has diverged from the database even
      // though nothing else changed -- mark it dirty so autosave reconciles
      // it before finalize can be attempted.
      const renumbered = nextAttached.some((item, index) => item.question_number !== merged[index].question_number)
      if (renumbered) setDraftDirty(true)
      setAvailableQuestions(current => current.filter(item => item.question_id !== question.question_id))
      // No top-of-page success banner here -- inserting/removing it on every
      // single add reflowed the whole page around the panel the instructor
      // was actively working in. The panel's own "Saved" status (rendered
      // inline, no layout shift) already confirms the add went through.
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
      const merged = [...attachedQuestions, ...response.data]
      const nextAttached = renumberQuestions(merged)
      setAttachedQuestions(nextAttached)
      // See handleAddQuestion above for why a mismatch here means the draft
      // has silently diverged from what the server just stored.
      const renumbered = nextAttached.some((item, index) => item.question_number !== merged[index].question_number)
      if (renumbered) setDraftDirty(true)
      const addedIds = new Set(questionsToAdd.map(question => question.question_id))
      setAvailableQuestions(current => current.filter(item => !addedIds.has(item.question_id)))
      // See handleAddQuestion above for why this intentionally skips the
      // top-of-page success banner.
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

    // Nothing to reorder/save once every question has been removed --
    // reorderExamQuestions requires at least one item, so calling it with
    // an empty list would 422 forever (draftDirty never clears, so the
    // autosave effect below just keeps retrying and re-showing the error).
    if (normalized.length === 0) {
      setDraftDirty(false)
      setError('')
      return true
    }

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
      // Not re-sorted by question_number -- preserves whatever order was
      // already displayed (including a manual drag rearrangement) instead of
      // collapsing it back into the included-first/excluded-last grouping
      // that question_number encodes for finalization purposes only.
      const nextAttached = normalized.map((question, index) => {
        const result = results[index]
        return result.status === 'fulfilled' ? result.value.data : question
      })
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
      await syncTotalMarksToQuestions(nextAttached)
      return true
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to save exam draft.'))
      return false
    } finally {
      setSaving(false)
    }
  }

  // Autosaves any pending marks/mandatory/exclude/order edit shortly after
  // the last change, the same way adding a question already saves
  // immediately — the instructor should never need to remember to click a
  // separate Save Draft button. Debounced so a burst of edits (e.g. typing
  // into a marks field) settles into a single save once they pause.
  useEffect(() => {
    if (!draftDirty || saving) return undefined
    const timer = setTimeout(() => {
      handleSaveDraft()
    }, 800)
    return () => clearTimeout(timer)
  }, [draftDirty, saving, attachedQuestions])

  async function handleAutoGenerated () {
    const nextAttached = await loadQuestionData()
    setSuccess('Exam draft generated from the selected question bank.')
    await syncTotalMarksToQuestions(nextAttached)
  }

  async function handlePoolQuestionsChanged () {
    const nextAttached = await loadQuestionData()
    await syncTotalMarksToQuestions(nextAttached)
  }

  // Mirrors handleAutoGenerated above: the questions/pool state this page
  // owns is refreshed via the same full reload (attached + available both
  // move when reconciliation inserts fresh pool picks or re-includes
  // previously-excluded rows), then total marks are synced the same way a
  // draft autosave would. removed_mandatory_question_ids surfaces as an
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
    if (saving || finalizing) return
    if (!canFinalize) {
      const firstUnmet = finalizationRequirements.find(requirement => !requirement.met)
      setError(firstUnmet ? firstUnmet.label : 'Complete the finalization requirements before marking this exam ready.')
      return
    }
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
      const response = await updateExam(examId, { status: 'ready' })
      // Merge, don't replace: PATCH /exams/{id} responds with ExamResponse,
      // which — unlike the ExamDetailResponse this page loaded from GET —
      // has no course_id/course_name/offering_* fields. A wholesale replace
      // here would null those out and break the Course Details breadcrumb.
      setExam(current => ({ ...current, ...response.data }))
      setFinalizeAcknowledged(false)
      setShowFinalizePreview(false)
      setSuccess('Exam marked as ready. Variant generation is now available.')
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to mark this exam as ready.'))
    } finally {
      setFinalizing(false)
    }
  }

  // Duplicate/Archive below mirror the identically-named handlers on the
  // Manage Exams list (ExamListView) so the two entry points can't drift --
  // same confirm copy, same keep/discard-variants gate.
  async function runExamDuplicate (keepVariants) {
    if (examActionBusy) return
    setExamActionBusy(true)
    setError('')
    setSuccess('')

    try {
      const response = await duplicateExam(examId, { keep_variants: keepVariants })
      navigate(`/exams/${response.data.exam_id}`, { state: { freshlyCreated: true, duplicated: true } })
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to duplicate this exam.'))
      setExamActionBusy(false)
    }
  }

  function handleDuplicateClick () {
    if (exam.status === 'ready' || exam.status === 'analytics_available') {
      setShowDuplicateVariantsDialog(true)
      return
    }
    runExamDuplicate(false)
  }

  function confirmDuplicateWithVariants (keepVariants) {
    setShowDuplicateVariantsDialog(false)
    runExamDuplicate(keepVariants)
  }

  async function handleArchiveExam () {
    if (examActionBusy) return
    if (!window.confirm('Archive this exam?')) return

    setExamActionBusy(true)
    setError('')
    setSuccess('')

    try {
      const response = await updateExam(examId, { status: 'archived' })
      setExam(current => ({ ...current, ...response.data }))
      setSuccess('Exam archived successfully.')
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to archive this exam. Please try again.'))
    } finally {
      setExamActionBusy(false)
    }
  }

  async function handleUnarchiveExam () {
    if (examActionBusy) return

    setExamActionBusy(true)
    setError('')
    setSuccess('')

    try {
      // The response is ExamResponse, which carries none of the course /
      // offering fields this page reads, so merge rather than replace -- the
      // same reason handleDuplicate's comment gives above.
      const response = await unarchiveExam(examId)
      setExam(current => ({ ...current, ...response.data }))
      setSuccess('Exam unarchived successfully.')
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to unarchive this exam. Please try again.'))
    } finally {
      setExamActionBusy(false)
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
        {canManageExam && (
          <div className={styles.headerActionsCluster}>
            <IconButton
              icon="duplicate"
              label="Duplicate"
              className={styles.headerIconButton}
              disabled={examActionBusy}
              onClick={handleDuplicateClick}
            />
            {/* One slot, not two: an archived exam offers the way back out
                rather than a second archive. Same wording and same blocking
                rules as the exam list's row action. */}
            {exam.status === 'archived' ? (
              <IconButton
                icon="unarchive"
                label={
                  exam.course_status === 'archived'
                    ? 'Course is archived — unarchive the course first'
                    : exam.offering_status === 'archived'
                      ? 'Course offering is archived — unarchive the offering first'
                      : 'Unarchive'
                }
                className={styles.headerIconButton}
                disabled={
                  examActionBusy ||
                  exam.course_status === 'archived' ||
                  exam.offering_status === 'archived'
                }
                onClick={handleUnarchiveExam}
              />
            ) : (
              <IconButton
                icon="archive"
                label="Archive"
                danger
                className={styles.headerIconButton}
                disabled={examActionBusy}
                onClick={handleArchiveExam}
              />
            )}
            <button
              ref={exportButtonRef}
              type="button"
              className={styles.headerActionButton}
              onClick={() => setShowExportPopover(current => !current)}
            >
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d={ICONS.export} strokeLinecap="round" strokeLinejoin="round" /></svg>
              Export Exam
            </button>
            <PopoverCard
              open={showExportPopover}
              onClose={() => setShowExportPopover(false)}
              anchorEl={exportButtonRef.current}
            >
              {/* Downloads the original exam directly, no navigation --
                  picking a specific generated variant is "Export Variants"
                  in the Exam Variants section below instead. */}
              <ExamOriginalExportPanel examId={examId} />
            </PopoverCard>
            {isDraft && (
              <>
                <button
                  type="button"
                  className={styles.headerDangerButton}
                  onClick={handleCancelDraft}
                  disabled={deletingDraft}
                >
                  {deletingDraft ? 'Deleting...' : 'Delete Draft & Exit'}
                </button>
                <button
                  type="button"
                  className={styles.headerReadyButton}
                  onClick={handleOpenFinalizePreview}
                  disabled={saving || finalizing}
                  aria-disabled={!canFinalize}
                  title={!canFinalize ? 'Complete the finalization requirements before marking this exam ready.' : undefined}
                >
                  Mark as ready
                </button>
                <button
                  type="button"
                  className={styles.primary}
                  onClick={handleSaveExam}
                  disabled={savingMetadata || saving || deletingDraft}
                >
                  {savingMetadata ? 'Saving...' : 'Save & Exit'}
                </button>
              </>
            )}
          </div>
        )}
      </div>

      <div className={styles.titleRow}>
        <h1 className={styles.title}>{exam.exam_title} Details</h1>
        <StatusBadge status={exam.status} />
        {!isDraft && (
          <div className={styles.hubActions}>
            {/* canManageExam's equivalents (Upload Results / View Analytics)
                now live in the header row above as the status-cycling
                action button -- these two stay for viewers who can see
                results/analytics without being able to manage the exam. */}
            {!canManageExam && exam.can_view_results && (
              <IconButton
                icon="upload"
                label="View Results"
                to={`/exams/${examId}/results/upload`}
                state={{ examTitle: exam.exam_title, uploadOrigin: 'exam-detail' }}
              />
            )}
            {!canManageExam && exam.can_view_analytics && exam.status === 'analytics_available' && (
              <IconButton
                icon="analytics"
                label="View Analysis"
                to={`/exams/${examId}/analysis`}
              />
            )}
          </div>
        )}
      </div>

      {success && <p className={styles.success} role="status">{success}</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}

      <div className={styles.examOverviewRow}>
        <ExamMetadataForm
          form={form}
          exam={exam}
          isDraft={canManageExam && isDraft}
          canEditInstructions={canManageExam && exam.status !== 'archived'}
          savingMetadata={savingMetadata}
          savingInstructions={savingInstructions}
          saving={saving}
          deletingDraft={deletingDraft}
          totalMarksJustSynced={totalMarksJustSynced}
          totalMarksSyncError={totalMarksSyncError}
          targetTotalMarks={targetTotalMarks}
          attachedQuestions={attachedQuestions.filter(isIncludedQuestion)}
          totalMarks={totalMarks}
          tomorrowDate={tomorrowDate}
          offeringLabel={offeringLabel}
          onFieldChange={updateField}
          onDateChange={updateExamDate}
          onSave={handleSaveExam}
          onCancel={handleCancelDraft}
          onRetryTotalMarksSync={handleRetryTotalMarksSync}
          onSaveFrontPageText={handleSaveFrontPageText}
          showActions={false}
          titleSubmitAttempted={titleSubmitAttempted}
          titleServerError={titleServerError}
        />

        {/* No Exam Parameters card. Every parameter it exposed is set in
            Generation Configuration on the Auto-generate tab while the exam is
            a draft, and once an exam leaves draft its parameters are fixed --
            so on a ready exam the card only repeated read-only values already
            implied by the questions and variants shown below it. */}
      </div>

      {canManageExam && isDraft && (
        <ExamQuestionSelectionPanel
          examId={examId}
          courseId={exam.course_id}
          attachedQuestions={attachedQuestions}
          availableQuestions={availableQuestions}
          questionsLoading={questionsLoading}
          saving={saving}
          finalizing={finalizing}
          draftDirty={draftDirty}
          targetTotalMarks={targetTotalMarks}
          totalMarks={totalMarks}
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
          onOpenFinalizePreview={handleOpenFinalizePreview}
          onAutoGenerated={handleAutoGenerated}
          onPoolsChanged={handlePoolsChanged}
          onQuestionsChanged={handlePoolQuestionsChanged}
          onError={setError}
        />
      )}

      {!isDraft && (
        <section className={styles.panel}>
          <ExamVariantPanel
            examId={examId}
            exam={exam}
            examTitle={exam.exam_title}
            examStatus={exam.status}
            readOnly={!canManageExam}
            onVariantCountChange={handleVariantCountChange}
          />
        </section>
      )}

      {showFinalizePreview && (
        <FinalizeExamModal
          open={showFinalizePreview}
          exam={exam}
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

      <Modal
        open={showDuplicateVariantsDialog}
        onClose={() => setShowDuplicateVariantsDialog(false)}
        title="Duplicate Exam"
        footer={
          <>
            <button type="button" className={styles.secondary} onClick={() => setShowDuplicateVariantsDialog(false)}>
              Cancel
            </button>
            <button type="button" className={styles.secondary} onClick={() => confirmDuplicateWithVariants(false)}>
              Discard Variants
            </button>
            <button type="button" className={styles.primary} onClick={() => confirmDuplicateWithVariants(true)}>
              Keep Variants
            </button>
          </>
        }
      >
        <p>
          This action creates a new draft copy of "{exam.exam_title}." The original exam and
          its variants are unchanged.
        </p>
        <ul className={styles.duplicateVariantsList}>
          <li><strong>Keep Variants:</strong> Copies the existing variants to the new draft.</li>
          <li><strong>Discard Variants:</strong> Creates the draft without variants. Generate new ones when it's ready.</li>
          <li>Analytics and imported results are not copied.</li>
        </ul>
      </Modal>
    </div>
  )
}
