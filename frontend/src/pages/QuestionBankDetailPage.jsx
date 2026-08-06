import React, { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  archiveQuestion,
  assignQuestionLabels,
  createQuestion,
  fetchCourseLabels,
  fetchQuestions,
  removeQuestionLabel,
  updateQuestion,
} from '../api/client'
import { duplicateQuestionBank, fetchQuestionBank, updateBankStatus, updateQuestionBank } from '../api/question_bank'
import { fetchCourseOfferings, fetchCourses } from '../api/courses'
import { useAuth } from '../context/AuthContext'
import QuestionForm from '../components/questions/QuestionForm'
import QuestionLabels from '../components/questions/QuestionLabels'
import ExamUsagePanel from '../components/questions/ExamUsagePanel'
import QuestionLabelPicker from '../components/questions/QuestionLabelPicker'
import CollapsedLabels from '../components/questions/CollapsedLabels'
import DifficultyBadge from '../components/questions/DifficultyBadge'
import StatusBadge from '../components/common/StatusBadge'
import Breadcrumbs from '../components/common/Breadcrumbs'
import { useSetPageMeta } from '../components/Layout'
import useMultiSelect from '../hooks/useMultiSelect'
import { useNotify } from '../context/NotificationContext'
import Dropdown from '../components/common/Dropdown'
import { ICONS } from '../components/common/IconButton'
import Modal from '../components/common/Modal'
import QuestionAppendImportPanel from '../components/questions/QuestionAppendImportPanel'
import QuestionBankExportModal from '../components/questions/QuestionBankExportModal'
import QuestionBankShareModal from '../components/questions/QuestionBankShareModal'
import QuestionBankHistoryModal from '../components/questions/QuestionBankHistoryModal'
import styles from './QuestionBankDetailPage.module.css'
import { MAX_NAME_LENGTH, validateDisplayName } from '../utils/nameValidation'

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

function toApiPayload (formData) {
  const questionType = formData.questionType || 'mc'
  const base = {
    question_text: formData.prompt,
    difficulty: formData.difficulty || null,
    topic: formData.topic || null,
    learning_outcome: formData.outcome || null,
    status: formData.status,
    question_type: questionType,
    label_ids: (formData.labels || []).map(label => label.label_id),
    points: formData.points ?? null,
  }

  if (questionType === 'short_answer' || questionType === 'cloze') {
    return {
      ...base,
      accepted_answers: (formData.acceptedAnswers || [])
        .map((entry) => ({
          answer_text: typeof entry === 'string' ? entry : entry.text,
          blank_key:
            questionType === 'cloze'
              ? (typeof entry === 'string' ? null : entry.blankKey || null)
              : null,
        }))
        .filter((entry) => entry.answer_text && entry.answer_text.trim()),
    }
  }

  return {
    ...base,
    general_feedback_correct: formData.generalFeedbackCorrect || null,
    general_feedback_incorrect: formData.generalFeedbackIncorrect || null,
    answer_options: formData.options.map((option, index) => ({
      option_text: option,
      feedback: (formData.optionFeedback || [])[index] || null,
    })),
    correct_option_indices: formData.correct,
  }
}

function toFormValues (question) {
  const questionType = question.question_type || 'mc'
  const isFillIn = questionType === 'short_answer' || questionType === 'cloze'
  const options = question.answer_options || []

  return {
    questionId: question.question_id,
    questionType,
    prompt: question.question_text,
    options: isFillIn
      ? ['', '', '', '']
      : options.filter((o) => o.is_displayed !== false).map((option) => option.option_text),
    optionFeedback: isFillIn
      ? ['', '', '', '']
      : options.filter((o) => o.is_displayed !== false).map((option) => option.feedback || ''),
    correct: isFillIn
      ? []
      : options.reduce(
          (indices, option, index) =>
            option.is_correct ? [...indices, index] : indices,
          []
        ),
    acceptedAnswers: isFillIn
      ? options
          .filter((o) => o.is_displayed === false || o.is_correct)
          .map((o) => ({
            text: o.option_text,
            blankKey: o.blank_key || '',
          }))
      : [{ text: '', blankKey: '' }],
    difficulty: question.difficulty || '',
    topic: question.topic || '',
    labels: question.labels || [],
    outcome: question.learning_outcome || '',
    status: question.status,
    generalFeedbackCorrect: question.general_feedback_correct || '',
    generalFeedbackIncorrect: question.general_feedback_incorrect || '',
    points: question.points ?? null,
    // Backend rejects question_text/question_type/answer_options changes
    // once a question is attached to any exam (see update_question's
    // changes_exam_content check) -- surfaced here so the form can warn
    // up front instead of only after a rejected save.
    examCoverageCount: question.exam_coverage_count ?? 0,
  }
}

function questionTypeLabel (questionType) {
  switch (questionType) {
    case 'ma':
      return 'Multi-select'
    case 'tf':
      return 'True / False'
    case 'short_answer':
      return 'Short answer'
    case 'cloze':
      return 'Cloze'
    case 'mc':
    default:
      return 'Multiple choice'
  }
}

function formatDifficulty (value) {
  if (!value) return null
  return value.charAt(0).toUpperCase() + value.slice(1)
}

export default function QuestionBankDetailPage () {
  const { bankId } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth() || {}
  const [searchParams] = useSearchParams()
  const offeringId = searchParams.get('offering')
  const highlightQuestionId = searchParams.get('question')
  // The global Question Banks overview links here with ?courseId=, while the
  // course-scoped bank list doesn't -- use that to send the "Question Banks"
  // breadcrumb back to wherever the user actually came from.
  const cameFromOverview = searchParams.has('courseId')
  const [bank, setBank] = useState(null)
  const [questions, setQuestions] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [editingQuestion, setEditingQuestion] = useState(null)
  const [error, setError] = useState('')
  const [importOpen, setImportOpen] = useState(false)
  const [courseLabelsForImport, setCourseLabelsForImport] = useState([])
  const [expandedQuestionIds, setExpandedQuestionIds] = useState(() => new Set())
  const [bulkLabelMode, setBulkLabelMode] = useState(null) // 'add' | 'remove' | null
  const [bulkLabelSelection, setBulkLabelSelection] = useState([])
  const [bulkApplying, setBulkApplying] = useState(false)
  const [bulkError, setBulkError] = useState('')
  const [bulkStatusUpdating, setBulkStatusUpdating] = useState(false)
  const [statusFilter, setStatusFilter] = useState('active')
  const [exportModalOpen, setExportModalOpen] = useState(false)
  const [shareModalOpen, setShareModalOpen] = useState(false)
  const [historyModalOpen, setHistoryModalOpen] = useState(false)
  const [copyOpen, setCopyOpen] = useState(false)
  const [copyCourses, setCopyCourses] = useState([])
  const [copyTargetCourseId, setCopyTargetCourseId] = useState('')
  const [copyOfferings, setCopyOfferings] = useState([])
  const [copyTargetOfferingId, setCopyTargetOfferingId] = useState('')
  const [copyName, setCopyName] = useState('')
  const [copying, setCopying] = useState(false)
  const [copyError, setCopyError] = useState('')
  const [renameOpen, setRenameOpen] = useState(false)
  const [renameName, setRenameName] = useState('')
  const [renameError, setRenameError] = useState('')
  const [renaming, setRenaming] = useState(false)
  const [bankStatusUpdating, setBankStatusUpdating] = useState(false)

  // The same click/shift-click/drag multi-select used for the bank table
  // and bank cards, reused here so every selectable list on the platform
  // behaves identically instead of growing its own selection logic.
  const selection = useMultiSelect(questions.map((q) => q.question_id))

  const validBankId = /^\d+$/.test(bankId || '')
  const bankName = bank?.bank_name ?? `Question Bank ${bankId}`
  const bankArchived = bank?.status === 'archived'
  // UR2.27: a bank reached via a share (not the caller's own course) still
  // has can_edit/can_copy/can_manage_shares reflecting the share's
  // permission level, so these gate the edit/copy/share UI instead of
  // strict ownership.
  const canEditBank = Boolean(bank?.can_edit)
  const canCopyBank = Boolean(bank?.can_copy)
  const canManageShares = Boolean(bank?.can_manage_shares)

  const notify = useNotify()

  useSetPageMeta({ hideSidebar: true })

  function toggleExpanded (questionId) {
    setExpandedQuestionIds((current) => {
      const next = new Set(current)
      if (next.has(questionId)) next.delete(questionId)
      else next.add(questionId)
      return next
    })
  }

  function handleRowClick (event, question, index) {
    if (selection.selectionMode) {
      selection.handleItemClick(event, question.question_id, index)
      return
    }
    toggleExpanded(question.question_id)
  }

  useEffect(() => {
    if (!validBankId) return
    let stale = false

    function loadBank () {
      fetchQuestionBank(bankId)
        .then((res) => {
          if (stale) return
          setBank(res.data)
        })
        .catch(() => {
          if (stale) return
          setBank(null)
        })
    }

    loadBank()

    function handleVisibility () {
      if (document.visibilityState === 'visible') loadBank()
    }
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      stale = true
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [bankId, validBankId])

  const loadQuestions = useCallback(async () => {
    if (!validBankId) {
      setError('Invalid question bank ID.')
      setLoading(false)
      return
    }

    setLoading(true)
    setError('')

    try {
      const response = await fetchQuestions(bankId, statusFilter)
      setQuestions(response.data)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }, [bankId, validBankId, statusFilter])

  useEffect(() => {
    loadQuestions()
  }, [loadQuestions])

  // Scrolls to, expands, and briefly highlights a question deep-linked from
  // elsewhere (e.g. the "view in bank" action on a question attached to an
  // exam) — rows are collapsed by default, so it needs expanding too or the
  // linked content wouldn't actually be visible.
  useEffect(() => {
    if (!highlightQuestionId || loading || questions.length === 0) return
    const id = Number(highlightQuestionId)
    setExpandedQuestionIds((current) => (current.has(id) ? current : new Set(current).add(id)))
    const node = document.getElementById(`question-${highlightQuestionId}`)
    if (node) node.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [highlightQuestionId, loading, questions.length])

  function openCreateForm () {
    setEditingQuestion(null)
    setError('')
    setImportOpen(false)
    setFormOpen(true)
  }

  function openEditForm (question) {
    setEditingQuestion(question)
    setError('')
    setImportOpen(false)
    setFormOpen(true)
  }

  function closeForm () {
    if (saving) return
    setFormOpen(false)
    setEditingQuestion(null)
    setError('')
  }

  async function handleSave (formData) {
    if (saving) return

    setSaving(true)

    try {
      const payload = toApiPayload(formData)

      if (editingQuestion) {
        await updateQuestion(
          bankId,
          editingQuestion.question_id,
          payload
        )
        notify.success('Question updated successfully.')
      } else {
        await createQuestion(bankId, payload)
        notify.success('Question created successfully.')
      }

      setFormOpen(false)
      setEditingQuestion(null)
      await loadQuestions()
    } catch (requestError) {
      notify.error(getErrorMessage(requestError))
    } finally {
      setSaving(false)
    }
  }

  async function handleArchive (question) {
    try {
      await archiveQuestion(bankId, question.question_id)
      notify.success('Question archived successfully.')
      await loadQuestions()
    } catch (requestError) {
      notify.error(getErrorMessage(requestError))
    }
  }

  function openBulkLabelModal (mode) {
    setBulkLabelMode(mode)
    setBulkLabelSelection([])
    setBulkError('')
  }

  function closeBulkLabelModal () {
    if (bulkApplying) return
    setBulkLabelMode(null)
    setBulkLabelSelection([])
    setBulkError('')
  }

  async function handleApplyBulkLabels () {
    if (bulkLabelSelection.length === 0 || selection.selectedIds.size === 0) return

    setBulkApplying(true)
    setBulkError('')

    try {
      const questionIds = Array.from(selection.selectedIds)
      const labelIds = bulkLabelSelection.map(label => label.label_id)

      if (bulkLabelMode === 'add') {
        await Promise.all(
          questionIds.map(questionId => assignQuestionLabels(bankId, questionId, labelIds))
        )
      } else {
        await Promise.all(
          questionIds.flatMap(questionId =>
            labelIds.map(labelId => removeQuestionLabel(bankId, questionId, labelId))
          )
        )
      }

      notify.success(
        `${bulkLabelMode === 'add' ? 'Added' : 'Removed'} label(s) on ${questionIds.length} question(s).`
      )
      setBulkLabelMode(null)
      setBulkLabelSelection([])
      selection.clearSelection()
      await loadQuestions()
    } catch (requestError) {
      setBulkError(getErrorMessage(requestError))
    } finally {
      setBulkApplying(false)
    }
  }

  async function handleUnarchive (question) {

    try {
      await updateQuestion(bankId, question.question_id, { status: 'active' })
      notify.success('Question activated successfully.')
      await loadQuestions()
    } catch (requestError) {
      notify.error(getErrorMessage(requestError))
    }
  }

  async function handleBulkArchive () {
    if (selection.selectedIds.size === 0) return

    setBulkStatusUpdating(true)
    try {
      const questionIds = Array.from(selection.selectedIds)
      await Promise.all(questionIds.map(questionId => archiveQuestion(bankId, questionId)))
      notify.success(`Archived ${questionIds.length} question(s).`)
      selection.clearSelection()
      await loadQuestions()
    } catch (requestError) {
      notify.error(getErrorMessage(requestError))
      // Promise.all rejects on the first failure, but earlier requests in
      // the batch may have already succeeded server-side -- reload so the
      // list reflects those instead of showing stale status badges.
      await loadQuestions()
    } finally {
      setBulkStatusUpdating(false)
    }
  }

  async function handleBulkActivate () {
    if (selection.selectedIds.size === 0) return

    setBulkStatusUpdating(true)
    try {
      const questionIds = Array.from(selection.selectedIds)
      await Promise.all(
        questionIds.map(questionId => updateQuestion(bankId, questionId, { status: 'active' }))
      )
      notify.success(`Activated ${questionIds.length} question(s).`)
      selection.clearSelection()
      await loadQuestions()
    } catch (requestError) {
      notify.error(getErrorMessage(requestError))
      // Promise.all rejects on the first failure, but earlier requests in
      // the batch may have already succeeded server-side -- reload so the
      // list reflects those instead of showing stale status badges.
      await loadQuestions()
    } finally {
      setBulkStatusUpdating(false)
    }
  }

  function openCopyModal () {
    setCopyError('')
    setCopyName('')
    setCopyTargetCourseId('')
    setCopyTargetOfferingId('')
    setCopyOfferings([])
    setCopyOpen(true)
    fetchCourses()
      .then((res) => {
        const eligibleOtherCourses = res.data.filter(
          (course) =>
            course.status !== 'archived' && String(course.course_id) !== String(bank?.course_id)
        )
        setCopyCourses(eligibleOtherCourses)
      })
      .catch(() => setCopyCourses([]))
  }

  function closeCopyModal () {
    if (copying) return
    setCopyOpen(false)
  }

  function handleCopyTargetCourseChange (courseId) {
    setCopyTargetCourseId(courseId)
    setCopyTargetOfferingId('')

    if (!courseId) {
      setCopyOfferings([])
      return
    }

    fetchCourseOfferings(courseId)
      .then((res) => {
        setCopyOfferings(res.data.filter((offering) => offering.status !== 'archived'))
      })
      .catch(() => setCopyOfferings([]))
  }

  async function handleCopySubmit (event) {
    event.preventDefault()
    if (!copyTargetCourseId || copying) return
    const nameError = copyName.trim()
      ? validateDisplayName(copyName, 'Bank name')
      : ''
    if (nameError) {
      setCopyError(nameError)
      return
    }

    setCopying(true)
    setCopyError('')

    try {
      const response = await duplicateQuestionBank(bankId, {
        targetCourseId: Number(copyTargetCourseId),
        targetOfferingId: copyTargetOfferingId ? Number(copyTargetOfferingId) : null,
        newName: copyName,
      })
      setCopyOpen(false)
      navigate(`/banks/${response.data.bank_id}`)
    } catch (requestError) {
      setCopyError(getErrorMessage(requestError))
    } finally {
      setCopying(false)
    }
  }

  function openImportPanel () {
    setFormOpen(false)
    setEditingQuestion(null)
    setImportOpen(true)
    if (bank?.course_id) {
      fetchCourseLabels(bank.course_id)
        .then(setCourseLabelsForImport)
        .catch(() => setCourseLabelsForImport([]))
    }
  }

  function closeImportPanel () {
    setImportOpen(false)
  }

  function handleQuestionsImported () {
    loadQuestions()
  }

  function openRenameModal () {
    setRenameName(bank?.bank_name ?? '')
    setRenameError('')
    setRenameOpen(true)
  }

  function closeRenameModal () {
    if (renaming) return
    setRenameOpen(false)
  }

  async function handleRenameSubmit (event) {
    event.preventDefault()
    if (renaming || !bank) return

    const nameError = validateDisplayName(renameName, 'Bank name')
    if (nameError) {
      setRenameError(nameError)
      return
    }

    setRenaming(true)
    setRenameError('')

    try {
      await updateQuestionBank(bankId, bank.course_id, { bank_name: renameName.trim() })
      setBank((current) => ({ ...current, bank_name: renameName.trim() }))
      setRenameOpen(false)
      notify.success('Question bank renamed successfully.')
    } catch (requestError) {
      setRenameError(getErrorMessage(requestError))
    } finally {
      setRenaming(false)
    }
  }

  function handleToggleBankStatus () {
    if (bankStatusUpdating || !bank) return

    const newStatus = bank.status === 'active' ? 'archived' : 'active'
    if (newStatus === 'archived') {
      const confirmed = window.confirm(
        'Archive this question bank? It becomes read-only until unarchived.'
      )
      if (!confirmed) return
    }

    setBankStatusUpdating(true)
    updateBankStatus(bankId, bank.course_id, newStatus)
      .then(() => {
        setBank((current) => ({ ...current, status: newStatus }))
        notify.success(newStatus === 'archived' ? 'Question bank archived.' : 'Question bank unarchived.')
      })
      .catch((requestError) => {
        notify.error(getErrorMessage(requestError))
      })
      .finally(() => setBankStatusUpdating(false))
  }

  return (
    <div className={`${styles.page}${formOpen ? ` ${styles.pageFormOpen}` : ''}`}>
      <div className={styles.header}>
        <div>
          <Breadcrumbs
            items={
              cameFromOverview
                ? [
                    { label: 'Question Banks', to: '/question-banks' },
                    { label: bankName },
                  ]
                : [
                    {
                      label: 'Back to Course Details',
                      to: bank ? `/?course=${bank.course_id}` : '/',
                    },
                    ...(bank
                      ? [{
                          label: 'Question Banks',
                          to: `/courses/${bank.course_id}/banks${offeringId ? `?offeringId=${offeringId}` : ''}`,
                        }]
                      : []),
                    { label: bankName },
                  ]
            }
          />
          <div className={styles.titleRow}>
            <h1>{bankName}</h1>
            {!formOpen && canEditBank && (
              <>
                <span className={`${styles.tooltipWrap} ${styles.tooltipWrapBelow}`} data-tooltip="Rename bank">
                  <button
                    type="button"
                    className={styles.iconButtonBorderless}
                    aria-label="Rename bank"
                    onClick={openRenameModal}
                    disabled={!validBankId || bankArchived}
                  >
                    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                      <path d={ICONS.edit} strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                </span>
                <span
                  className={`${styles.tooltipWrap} ${styles.tooltipWrapBelow}`}
                  data-tooltip={bankArchived ? 'Unarchive bank' : 'Archive bank'}
                >
                  <button
                    type="button"
                    className={styles.iconButtonBorderless}
                    aria-label={bankArchived ? 'Unarchive bank' : 'Archive bank'}
                    onClick={handleToggleBankStatus}
                    disabled={!validBankId || bankStatusUpdating}
                  >
                    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                      <path
                        d={bankArchived ? ICONS.unarchive : ICONS.archive}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                </span>
              </>
            )}
          </div>
          {bank && (
            <p className={styles.bankMeta}>
              {bank.question_count ?? 0} question{bank.question_count === 1 ? '' : 's'}
            </p>
          )}
        </div>

        {!formOpen && (
          <div className={styles.headerActions}>
            {(!validBankId || canEditBank) && (
              <>
                <span
                  className={styles.tooltipWrap}
                  data-tooltip={
                    bankArchived
                      ? 'Archived question banks are read-only'
                      : 'Import questions in bulk from a CSV, AIKEN, Blackboard, or Respondus (text/RTF/DOCX) file'
                  }
                >
                  <button
                    type="button"
                    className={styles.primary}
                    onClick={openImportPanel}
                    disabled={!validBankId || saving || bankArchived}
                  >
                    Import Questions
                  </button>
                </span>
                <span
                  className={styles.tooltipWrap}
                  data-tooltip={
                    bankArchived
                      ? 'Archived question banks are read-only'
                      : 'Add a single question to this bank'
                  }
                >
                  <button
                    type="button"
                    className={styles.primary}
                    onClick={openCreateForm}
                    disabled={!validBankId || saving || bankArchived}
                  >
                    New Question
                  </button>
                </span>
              </>
            )}
            <Dropdown
              align="right"
              trigger={({ toggle, open }) => (
                <button
                  type="button"
                  className={styles.secondary}
                  aria-haspopup="menu"
                  aria-expanded={open}
                  onClick={toggle}
                  disabled={!validBankId}
                >
                  More ▾
                </button>
              )}
              panelClassName={styles.moreMenuPanel}
            >
              {({ close }) => (
                <div role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.moreMenuItem}
                    onClick={() => {
                      setExportModalOpen(true)
                      close()
                    }}
                  >
                    Export CSV
                  </button>
                  {canCopyBank && (
                    <button
                      type="button"
                      role="menuitem"
                      className={styles.moreMenuItem}
                      onClick={() => {
                        openCopyModal()
                        close()
                      }}
                    >
                      Copy to another course
                    </button>
                  )}
                  {canManageShares && (
                    <button
                      type="button"
                      role="menuitem"
                      className={styles.moreMenuItem}
                      onClick={() => {
                        setShareModalOpen(true)
                        close()
                      }}
                    >
                      Share with instructors
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.moreMenuItem}
                    onClick={() => {
                      setHistoryModalOpen(true)
                      close()
                    }}
                  >
                    History
                  </button>
                </div>
              )}
            </Dropdown>
          </div>
        )}
      </div>

      {!canEditBank && bank && (
        <p className={styles.readOnlyBanner} role="status">
          You have view-only access to this question bank. You can read questions but cannot add, edit, archive, or tag them.
        </p>
      )}

      <QuestionBankExportModal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        bankIds={[bankId]}
      />

      <QuestionBankShareModal
        open={shareModalOpen}
        bankId={bankId}
        bankName={bank?.bank_name}
        isCreator={user?.user_id != null && Number(bank?.created_by_user_id) === Number(user.user_id)}
        onClose={() => {
          setShareModalOpen(false)
          if (validBankId) {
            fetchQuestionBank(bankId).then((res) => setBank(res.data)).catch(() => {})
          }
        }}
      />

      <Modal open={renameOpen} onClose={closeRenameModal} title="Rename Question Bank">
        <form className={styles.modalBody} onSubmit={handleRenameSubmit}>
          <div className={styles.section}>
            <label className={styles.label} htmlFor="rename-bank-name">
              Bank name
            </label>
            <input
              id="rename-bank-name"
              className={styles.input}
              type="text"
              value={renameName}
              maxLength={MAX_NAME_LENGTH}
              onChange={(event) => setRenameName(event.target.value)}
              required
            />
          </div>

          {renameError && (
            <p className={styles.error} role="alert">
              {renameError}
            </p>
          )}

          <div className={styles.modalActions}>
            <button type="button" className={styles.secondary} onClick={closeRenameModal} disabled={renaming}>
              Cancel
            </button>
            <button type="submit" className={styles.primary} disabled={renaming}>
              {renaming ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      </Modal>

      <QuestionBankHistoryModal
        open={historyModalOpen}
        bankId={bankId}
        courseId={bank?.course_id}
        bankName={bank?.bank_name}
        canSeeShares={canManageShares}
        onClose={() => setHistoryModalOpen(false)}
      />

      <Modal open={copyOpen} onClose={closeCopyModal} title="Copy Question Bank">
        <form className={styles.modalBody} onSubmit={handleCopySubmit}>
          <p className={styles.importHint}>
            Deep-copies every question, answer option, and tag from{' '}
            <strong>{bankName}</strong> into a new bank in the course you choose.
          </p>

          <div className={styles.section}>
            <label className={styles.label} htmlFor="copy-target-course">
              Target course
            </label>
            <select
              id="copy-target-course"
              className={styles.select}
              value={copyTargetCourseId}
              onChange={(event) => handleCopyTargetCourseChange(event.target.value)}
              required
            >
              <option value="">Select a course...</option>
              {copyCourses.map((course) => (
                <option key={course.course_id} value={course.course_id}>
                  {course.course_code} — {course.course_name}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.section}>
            <label className={styles.label} htmlFor="copy-target-offering">
              Course offering (optional)
            </label>
            <select
              id="copy-target-offering"
              className={styles.select}
              value={copyTargetOfferingId}
              onChange={(event) => setCopyTargetOfferingId(event.target.value)}
              disabled={!copyTargetCourseId || copyOfferings.length === 0}
            >
              <option value="">No offering</option>
              {copyOfferings.map((offering) => (
                <option key={offering.offering_id} value={offering.offering_id}>
                  {offering.term} {offering.year} · Section {offering.section}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.section}>
            <label className={styles.label} htmlFor="copy-bank-name">
              New bank name (optional — defaults to "Copy of {bankName}")
            </label>
            <input
              id="copy-bank-name"
              className={styles.input}
              type="text"
              value={copyName}
              maxLength={MAX_NAME_LENGTH}
              onChange={(event) => setCopyName(event.target.value)}
              placeholder={`Copy of ${bankName}`}
            />
          </div>

          {copyCourses.length === 0 && (
            <p className={styles.message}>
              You don't own any other active courses to copy this bank into.
            </p>
          )}

          {copyError && (
            <p className={styles.error} role="alert">
              {copyError}
            </p>
          )}

          <div className={styles.modalActions}>
            <button type="button" className={styles.secondary} onClick={closeCopyModal} disabled={copying}>
              Cancel
            </button>
            <button
              type="submit"
              className={styles.primary}
              disabled={copying || !copyTargetCourseId}
            >
              {copying ? 'Copying...' : 'Copy'}
            </button>
          </div>
        </form>
      </Modal>

      {!formOpen && (
        <div className={styles.statusRow}>
          <div className={styles.statusTabs} role="tablist" aria-label="Question status filter">
            <button
              type="button"
              role="tab"
              aria-selected={statusFilter === 'active'}
              className={
                statusFilter === 'active'
                  ? `${styles.statusTab} ${styles.statusTabActive}`
                  : styles.statusTab
              }
              onClick={() => setStatusFilter('active')}
            >
              Active
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={statusFilter === 'archived'}
              className={
                statusFilter === 'archived'
                  ? `${styles.statusTab} ${styles.statusTabActive}`
                  : styles.statusTab
              }
              onClick={() => setStatusFilter('archived')}
            >
              Archived
            </button>
          </div>

          {questions.length > 0 && canEditBank && (
            <button
              type="button"
              className={`${styles.secondary}${selection.selectionMode ? ` ${styles.selectToggleActive}` : ''}`}
              onClick={selection.toggleSelectionMode}
            >
              {selection.selectionMode ? 'Exit Selection' : 'Select Questions'}
            </button>
          )}
        </div>
      )}

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <Modal
        open={importOpen}
        onClose={closeImportPanel}
        title="Import Questions"
        xwide
      >
        <QuestionAppendImportPanel
          bankId={bankId}
          bankName={bankName}
          courseLabelsForImport={courseLabelsForImport}
          onImported={handleQuestionsImported}
          onCancel={closeImportPanel}
        />
      </Modal>

      {formOpen && (
        <div className={styles.formSection}>
          {saving && (
            <p className={styles.saving} role="status">
              Saving question...
            </p>
          )}

          <QuestionForm
            key={
              editingQuestion
                ? `edit-${editingQuestion.question_id}`
                : 'create'
            }
            initial={
              editingQuestion
                ? toFormValues(editingQuestion)
                : null
            }
            courseId={bank?.course_id}
            onSave={handleSave}
            onCancel={closeForm}
          />
        </div>
      )}

      {!formOpen && loading && (
        <p className={styles.message}>Loading questions...</p>
      )}

      {!formOpen && !loading && !error && questions.length === 0 && (
        <div className={styles.empty}>
          {statusFilter === 'archived' ? (
            <>
              <h2>No archived questions</h2>
              <p>Questions you archive will show up here.</p>
            </>
          ) : (
            <>
              <h2>No questions yet</h2>
              <p>Create a question or import questions from a CSV file.</p>
            </>
          )}
        </div>
      )}

      {!formOpen && !loading && questions.length > 0 && (
        <>
          {selection.selectionMode && (
            <div className={styles.selectionToolbar}>
              <div className={styles.selectionToolbarLeft}>
                <label className={styles.selectAllChip}>
                  <input
                    type="checkbox"
                    aria-label="Select all questions"
                    checked={selection.allSelected}
                    onChange={selection.toggleSelectAll}
                  />
                  Select All
                </label>
                <span className={styles.selectionCount}>
                  {selection.selectedIds.size > 0
                    ? `${selection.selectedIds.size} question(s) selected`
                    : 'Click, shift-click, or drag across questions to select them'}
                </span>
              </div>

              <div className={styles.headerActions}>
                <span
                  className={styles.tooltipWrap}
                  data-tooltip={
                    bankArchived
                      ? 'Archived question banks are read-only'
                      : statusFilter === 'archived'
                        ? 'Archived questions are read only'
                        : undefined
                  }
                >
                  <button
                    type="button"
                    className={styles.secondary}
                    onClick={() => openBulkLabelModal('add')}
                    disabled={selection.selectedIds.size === 0 || bankArchived || statusFilter === 'archived'}
                  >
                    Add Labels
                  </button>
                </span>
                <span
                  className={styles.tooltipWrap}
                  data-tooltip={
                    bankArchived
                      ? 'Archived question banks are read-only'
                      : statusFilter === 'archived'
                        ? 'Archived questions are read only'
                        : undefined
                  }
                >
                  <button
                    type="button"
                    className={styles.secondary}
                    onClick={() => openBulkLabelModal('remove')}
                    disabled={selection.selectedIds.size === 0 || bankArchived || statusFilter === 'archived'}
                  >
                    Remove Labels
                  </button>
                </span>
                {statusFilter === 'archived' ? (
                  <span
                    className={styles.tooltipWrap}
                    data-tooltip={bankArchived ? 'Archived question banks are read-only' : undefined}
                  >
                    <button
                      type="button"
                      className={styles.secondary}
                      onClick={handleBulkActivate}
                      disabled={selection.selectedIds.size === 0 || bankArchived || bulkStatusUpdating}
                    >
                      Activate
                    </button>
                  </span>
                ) : (
                  <span
                    className={styles.tooltipWrap}
                    data-tooltip={bankArchived ? 'Archived question banks are read-only' : undefined}
                  >
                    <button
                      type="button"
                      className={styles.danger}
                      onClick={handleBulkArchive}
                      disabled={selection.selectedIds.size === 0 || bankArchived || bulkStatusUpdating}
                    >
                      Archive
                    </button>
                  </span>
                )}
                <button
                  type="button"
                  className={styles.secondary}
                  onClick={selection.clearSelection}
                  disabled={selection.selectedIds.size === 0}
                >
                  Clear Selection
                </button>
                <button
                  type="button"
                  className={styles.secondary}
                  onClick={selection.exitSelectionMode}
                >
                  Done
                </button>
              </div>
            </div>
          )}

          <div className={styles.questionTableWrap}>
            <table className={styles.questionTable}>
              <thead>
                <tr>
                  {selection.selectionMode && <th className={styles.qCheckboxCell} />}
                  <th className={styles.qNumHeader}>#</th>
                  <th>Question</th>
                  <th>Difficulty</th>
                  <th>Status</th>
                  <th>Exam usage</th>
                  <th>Labels</th>
                  <th className={styles.qActionsHeader}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {questions.map((question, index) => {
                  const isSelected = selection.isSelected(question.question_id)
                  const isExpanded = expandedQuestionIds.has(question.question_id)
                  const isHighlighted = String(question.question_id) === highlightQuestionId
                  return (
                    <React.Fragment key={question.question_id}>
                      <tr
                        id={`question-${question.question_id}`}
                        className={[
                          isHighlighted ? styles.questionHighlighted : '',
                          isSelected ? styles.questionRowSelected : '',
                        ].filter(Boolean).join(' ')}
                        onMouseDown={event => selection.handleItemMouseDown(event, index)}
                        onMouseEnter={() => selection.handleItemMouseEnter(index)}
                        onClick={event => handleRowClick(event, question, index)}
                      >
                        {selection.selectionMode && (
                          <td className={styles.qCheckboxCell}>
                            <input
                              type="checkbox"
                              className={styles.selectCheckbox}
                              aria-label={`Select question ${index + 1}`}
                              checked={isSelected}
                              onChange={() => {}}
                              tabIndex={-1}
                            />
                          </td>
                        )}
                        <td className={styles.qNumCell}>
                          <span className={styles.expandCaret}>{isExpanded ? '▾' : '▸'}</span>
                          Q{index + 1}
                        </td>
                        <td className={styles.qTextCell}>
                          <div className={styles.questionIdentity}>
                            <span className={styles.typeBadge}>
                              {questionTypeLabel(question.question_type || 'mc')}
                            </span>
                            {(question.question_type === 'short_answer'
                              || question.question_type === 'cloze') && (
                              <span className={styles.bankOnlyHint}>Bank only</span>
                            )}
                          </div>
                          <div>{question.question_text}</div>
                        </td>
                        <td>{question.difficulty ? <DifficultyBadge difficulty={question.difficulty} /> : <span className={styles.qMuted}>—</span>}</td>
                        <td>
                          <StatusBadge status={question.status} />
                        </td>
                        <td className={styles.coverageCell}>
                          {question.exam_coverage_count > 0 ? (
                            <span className={styles.coverageHint}>
                              Used in {question.exam_coverage_count} exam
                              {question.exam_coverage_count === 1 ? '' : 's'}
                            </span>
                          ) : (
                            <span className={styles.qMuted}>—</span>
                          )}
                        </td>
                        <td>
                          <div data-row-selection-ignore>
                            <CollapsedLabels labels={question.labels} />
                          </div>
                        </td>
                        <td className={styles.qActionsCell} data-row-selection-ignore onClick={e => e.stopPropagation()}>
                          {!canEditBank ? null : question.status === 'archived' ? (
                            <span
                              className={styles.tooltipWrap}
                              data-tooltip={bankArchived ? 'Archived question banks are read-only' : undefined}
                            >
                              <button
                                type="button"
                                className={styles.secondary}
                                onClick={() => handleUnarchive(question)}
                                disabled={bankArchived}
                              >
                                Activate
                              </button>
                            </span>
                          ) : (
                            <>
                              <span
                                className={styles.tooltipWrap}
                                data-tooltip={bankArchived ? 'Archived question banks are read-only' : undefined}
                              >
                                <button
                                  type="button"
                                  className={styles.secondary}
                                  onClick={() => openEditForm(question)}
                                  disabled={bankArchived}
                                >
                                  Edit
                                </button>
                              </span>
                              <span
                                className={styles.tooltipWrap}
                                data-tooltip={bankArchived ? 'Archived question banks are read-only' : undefined}
                              >
                                <button
                                  type="button"
                                  className={styles.danger}
                                  onClick={() => handleArchive(question)}
                                  disabled={bankArchived}
                                >
                                  Archive
                                </button>
                              </span>
                            </>
                          )}
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className={styles.questionDetailRow}>
                          <td colSpan={100}>
                            <div className={styles.questionDetail} data-row-selection-ignore>
                              <div className={styles.detailLeftColumn}>
                                {(() => {
                                  const questionType = question.question_type || 'mc'
                                  const isFillIn = questionType === 'short_answer' || questionType === 'cloze'
                                  const displayedOptions = (question.answer_options || []).filter(
                                    (option) => option.is_displayed !== false
                                  )
                                  const acceptedOptions = (question.answer_options || []).filter(
                                    (option) => option.is_displayed === false || option.is_correct
                                  )
                                  if (isFillIn) {
                                    return (
                                      <div className={styles.acceptedAnswers}>
                                        <p className={styles.answerHeading}>Accepted answers</p>
                                        <ul className={styles.acceptedList}>
                                          {acceptedOptions.map((option) => (
                                            <li key={option.answer_option_id}>
                                              {option.blank_key ? (
                                                <span className={styles.blankKey}>{option.blank_key}: </span>
                                              ) : null}
                                              {option.option_text}
                                            </li>
                                          ))}
                                        </ul>
                                      </div>
                                    )
                                  }
                                  return (
                                    <ol className={styles.options} type="A">
                                      {displayedOptions.map(option => (
                                        <li
                                          key={option.answer_option_id}
                                          className={option.is_correct ? styles.correct : undefined}
                                        >
                                          {option.option_text}
                                          {option.is_correct && ' (correct)'}
                                          {option.feedback && (
                                            <span className={styles.optionFeedback}>
                                              {option.feedback}
                                            </span>
                                          )}
                                        </li>
                                      ))}
                                    </ol>
                                  )
                                })()}

                                {question.learning_outcome && (
                                  <p className={styles.outcome}>
                                    Learning outcome: {question.learning_outcome}
                                  </p>
                                )}

                                {question.points != null && (
                                  <p className={styles.pointsLine}>
                                    Points: {question.points}
                                  </p>
                                )}

                                {question.general_feedback_correct && (
                                  <p className={styles.generalFeedback}>
                                    Feedback (correct): {question.general_feedback_correct}
                                  </p>
                                )}

                                {question.general_feedback_incorrect && (
                                  <p className={styles.generalFeedback}>
                                    Feedback (incorrect): {question.general_feedback_incorrect}
                                  </p>
                                )}

                                <QuestionLabels
                                  courseId={bank?.course_id}
                                  bankId={bankId}
                                  questionId={question.question_id}
                                  labels={question.labels || []}
                                  disabled={!canEditBank}
                                  onLabelsChange={newLabels => {
                                    setQuestions(current =>
                                      current.map(q =>
                                        q.question_id === question.question_id
                                          ? { ...q, labels: newLabels }
                                          : q
                                      )
                                    )
                                  }}
                                />
                              </div>

                              <ExamUsagePanel
                                bankId={bankId}
                                questionId={question.question_id}
                              />
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      <Modal
        open={bulkLabelMode !== null}
        onClose={closeBulkLabelModal}
        title={bulkLabelMode === 'add' ? 'Add Labels' : 'Remove Labels'}
      >
        <p className={styles.importHint}>
          {selection.selectedIds.size} question(s) selected.
        </p>
        <QuestionLabelPicker
          courseId={bank?.course_id}
          value={bulkLabelSelection}
          onChange={setBulkLabelSelection}
          disabled={bulkApplying}
        />
        {bulkError && (
          <p className={styles.error} role="alert">
            {bulkError}
          </p>
        )}
        <div className={styles.headerActions} style={{ marginTop: '1rem' }}>
          <button
            type="button"
            className={styles.secondary}
            onClick={closeBulkLabelModal}
            disabled={bulkApplying}
          >
            Cancel
          </button>
          <button
            type="button"
            className={styles.primary}
            onClick={handleApplyBulkLabels}
            disabled={bulkApplying || bulkLabelSelection.length === 0}
          >
            {bulkApplying ? 'Applying...' : 'Apply'}
          </button>
        </div>
      </Modal>
    </div>
  )
}
