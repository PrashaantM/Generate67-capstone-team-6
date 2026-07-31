import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { NavLink, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import Papa from 'papaparse'
import {
  archiveQuestion,
  assignQuestionLabels,
  createQuestion,
  fetchCourseLabels,
  fetchQuestions,
  importQuestionsCsv,
  removeQuestionLabel,
  updateQuestion,
} from '../api/client'
import { duplicateQuestionBank, fetchQuestionBank } from '../api/question_bank'
import { fetchCourseOfferings, fetchCourses } from '../api/courses'
import { useAuth } from '../context/AuthContext'
import QuestionForm from '../components/questions/QuestionForm'
import QuestionLabels from '../components/questions/QuestionLabels'
import ExamUsagePanel from '../components/questions/ExamUsagePanel'
import QuestionLabelPicker from '../components/questions/QuestionLabelPicker'
import CollapsedLabels from '../components/questions/CollapsedLabels'
import DifficultyBadge from '../components/questions/DifficultyBadge'
import StatusBadge from '../components/common/StatusBadge'
import { useSetPageMeta } from '../components/Layout'
import useMultiSelect from '../hooks/useMultiSelect'
import { useNotify } from '../context/NotificationContext'
import CsvImportPanel from '../components/common/CsvImportPanel'
import CsvPreviewTable from '../components/common/CsvPreviewTable'
import CsvValidationSummary from '../components/common/CsvValidationSummary'
import Modal from '../components/common/Modal'
import QuestionBankExportModal from '../components/questions/QuestionBankExportModal'
import QuestionBankShareModal from '../components/questions/QuestionBankShareModal'
import {
  buildCsvRowFromValues,
  buildQuestionStructuralChecks,
  validateQuestionRows,
} from '../utils/csvQuestionValidation'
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

// Mirrors the backend's semicolon-separated label parsing (see
// app/parsers/question_csv.py::_parse_labels): trims each name, drops blanks,
// and dedups case-insensitively while keeping first-seen casing.
function parseLabelsCell (raw) {
  const seen = new Set()
  const names = []
  String(raw ?? '').split(';').forEach(part => {
    const name = part.trim()
    if (!name) return
    const key = name.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    names.push(name)
  })
  return names
}

// Finds the CSV column matching "labels" case-insensitively and collects
// every distinct label name referenced across all preview rows.
function collectCsvLabelNames (headers, rows) {
  const labelsHeader = (headers || []).find(header => header.trim().toLowerCase() === 'labels')
  if (!labelsHeader) return []

  const seen = new Set()
  const names = []
  rows.forEach(row => {
    parseLabelsCell(row[labelsHeader]).forEach(name => {
      const key = name.toLowerCase()
      if (seen.has(key)) return
      seen.add(key)
      names.push(name)
    })
  })
  return names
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
    answer_options: formData.options.map(option => ({
      option_text: option,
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
  const [offering, setOffering] = useState(null)
  const [questions, setQuestions] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [editingQuestion, setEditingQuestion] = useState(null)
  const [error, setError] = useState('')
  const [importOpen, setImportOpen] = useState(false)
  const [csvFile, setCsvFile] = useState(null)
  const [csvPreview, setCsvPreview] = useState(null)
  const [courseLabelsForImport, setCourseLabelsForImport] = useState([])
  const [importing, setImporting] = useState(false)
  const [importErrors, setImportErrors] = useState([])
  const [expandedQuestionIds, setExpandedQuestionIds] = useState(() => new Set())
  const [bulkLabelMode, setBulkLabelMode] = useState(null) // 'add' | 'remove' | null
  const [bulkLabelSelection, setBulkLabelSelection] = useState([])
  const [bulkApplying, setBulkApplying] = useState(false)
  const [bulkError, setBulkError] = useState('')
  const [statusFilter, setStatusFilter] = useState('active')
  const [exportModalOpen, setExportModalOpen] = useState(false)
  const [shareModalOpen, setShareModalOpen] = useState(false)
  const [copyOpen, setCopyOpen] = useState(false)
  const [copyCourses, setCopyCourses] = useState([])
  const [copyTargetCourseId, setCopyTargetCourseId] = useState('')
  const [copyOfferings, setCopyOfferings] = useState([])
  const [copyTargetOfferingId, setCopyTargetOfferingId] = useState('')
  const [copyName, setCopyName] = useState('')
  const [copying, setCopying] = useState(false)
  const [copyError, setCopyError] = useState('')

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

  useEffect(() => {
    if (!bank || !offeringId) {
      setOffering(null)
      return
    }
    let stale = false
    fetchCourseOfferings(bank.course_id)
      .then((res) => {
        if (stale) return
        const match = res.data.find(
          (o) => String(o.offering_id) === String(offeringId)
        )
        setOffering(match ?? null)
      })
      .catch(() => {
        if (stale) return
        setOffering(null)
      })
    return () => { stale = true }
  }, [bank, offeringId])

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
    setImportErrors([])
    setImportOpen(false)
    setFormOpen(true)
  }

  function openEditForm (question) {
    setEditingQuestion(question)
    setError('')
    setImportErrors([])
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
    const confirmed = window.confirm(
      'Archive this question? It will be removed from the active list.'
    )

    if (!confirmed) return

    setImportErrors([])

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
    setImportErrors([])

    try {
      await updateQuestion(bankId, question.question_id, { status: 'active' })
      notify.success('Question activated successfully.')
      await loadQuestions()
    } catch (requestError) {
      notify.error(getErrorMessage(requestError))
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
    setImportErrors([])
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
    if (importing) return
    setImportOpen(false)
    setCsvFile(null)
    setCsvPreview(null)
    setImportErrors([])
  }

  function handleCsvFileSelect (file) {
    setCsvFile(file)
    setImportErrors([])
    Papa.parse(file, {
      header: false,
      skipEmptyLines: true,
      complete: (results) => {
        const [headerRow, ...dataRows] = results.data
        const headers = headerRow || []
        const rows = dataRows.map((values) => buildCsvRowFromValues(headers, values))
        setCsvPreview({
          headers,
          rows,
          totalRowCount: rows.length,
        })
      },
      error: () => setCsvPreview(null),
    })
  }

  function handleCsvRemoveFile () {
    setCsvFile(null)
    setCsvPreview(null)
    setImportErrors([])
  }

  async function handleImportSubmit (event) {
    event.preventDefault()
    if (!csvFile || hasBlockingCsvErrors) return

    setImporting(true)
    setImportErrors([])

    try {
      const result = await importQuestionsCsv(bankId, csvFile)
      const rejected = csvPreview ? csvPreview.totalRowCount - result.added : 0
      notify.success(`Imported ${result.added} question(s), ${rejected} rejected.`)
      setImportOpen(false)
      setCsvFile(null)
      setCsvPreview(null)
      await loadQuestions()
    } catch (requestError) {
      const data = requestError.response?.data
      const detail = data?.detail
      const status = requestError.response?.status

      if (status === 404 && detail === 'Question bank not found') {
        notify.error(
          'Question bank not found. Use a valid bank ID (for example /banks/1 after seed data exists).'
        )
        return
      }

      if (data?.errors?.length) {
        setImportErrors(data.errors)
      } else if (detail?.errors?.length) {
        setImportErrors(detail.errors)
      } else if (typeof detail === 'string') {
        setImportErrors([{ row: 0, message: detail }])
      } else {
        setImportErrors([{ row: 0, message: 'Question import failed.' }])
      }
    } finally {
      setImporting(false)
    }
  }

  const csvStructuralChecks = useMemo(
    () => (csvPreview ? buildQuestionStructuralChecks(csvPreview.headers, csvPreview.totalRowCount) : []),
    [csvPreview]
  )
  const csvRowResults = useMemo(
    () => (csvPreview ? validateQuestionRows(csvPreview.rows, csvPreview.headers) : []),
    [csvPreview]
  )
  const hasBlockingCsvErrors =
    csvStructuralChecks.some((check) => !check.ok) ||
    csvRowResults.some((row) => row.errors.length > 0)

  const csvLabelSummary = useMemo(() => {
    if (!csvPreview) return null
    const detectedNames = collectCsvLabelNames(csvPreview.headers, csvPreview.rows)
    if (detectedNames.length === 0) return null

    const existingNamesLower = new Set(
      courseLabelsForImport.map((label) => label.name.toLowerCase())
    )

    return {
      existing: detectedNames.filter((name) => existingNamesLower.has(name.toLowerCase())),
      created: detectedNames.filter((name) => !existingNamesLower.has(name.toLowerCase())),
    }
  }, [csvPreview, courseLabelsForImport])

  return (
    <div className={`${styles.page}${formOpen ? ` ${styles.pageFormOpen}` : ''}`}>
      <div className={styles.header}>
        <div>
          <nav className={styles.breadcrumb} aria-label="Breadcrumb">
            {cameFromOverview ? (
              <NavLink to="/question-banks" className={styles.breadcrumbLink}>
                Question Banks
              </NavLink>
            ) : (
              <>
                <NavLink to="/courses" className={styles.breadcrumbLink}>
                  Courses
                </NavLink>
                {bank && offering && (
                  <>
                    <span className={styles.breadcrumbSeparator}>{'>'}</span>
                    <NavLink
                      to={`/courses/${bank.course_id}?offering=${offering.offering_id}`}
                      className={styles.breadcrumbLink}
                    >
                      {offering.term} {offering.year} · Section {offering.section}
                    </NavLink>
                  </>
                )}
                {bank && (
                  <>
                    <span className={styles.breadcrumbSeparator}>{'>'}</span>
                    <NavLink
                      to={`/courses/${bank.course_id}/banks${offeringId ? `?offeringId=${offeringId}` : ''}`}
                      className={styles.breadcrumbLink}
                    >
                      Question Banks
                    </NavLink>
                  </>
                )}
              </>
            )}
            <span className={styles.breadcrumbSeparator}>{'>'}</span>
            <span className={styles.breadcrumbCurrent}>{bankName}</span>
          </nav>
          <h1>{bankName}</h1>
        </div>

        {!formOpen && (
          <div className={styles.headerActions}>
            {questions.length > 0 && canEditBank && (
              <button
                type="button"
                className={`${styles.secondary}${selection.selectionMode ? ` ${styles.selectToggleActive}` : ''}`}
                onClick={selection.toggleSelectionMode}
              >
                {selection.selectionMode ? 'Exit Selection' : 'Select Questions'}
              </button>
            )}
            {(!validBankId || canEditBank) && (
              <>
                <span
                  className={styles.tooltipWrap}
                  data-tooltip={
                    bankArchived
                      ? 'Archived question banks are read-only'
                      : 'Import multiple-choice questions in bulk from a CSV file (short-answer/cloze: use Blackboard/Respondus import from the banks overview)'
                  }
                >
                  <button
                    type="button"
                    className={styles.secondary}
                    onClick={openImportPanel}
                    disabled={!validBankId || saving || bankArchived}
                  >
                    Import CSV File
                  </button>
                </span>
                <span className={styles.importHint}>
                  MC CSV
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
            <span className={styles.tooltipWrap} data-tooltip="Export this question bank">
              <button
                type="button"
                className={styles.secondary}
                onClick={() => setExportModalOpen(true)}
                disabled={!validBankId}
              >
                Export
              </button>
            </span>
            {canCopyBank && (
              <span className={styles.tooltipWrap} data-tooltip="Deep-copy this bank into another course">
                <button
                  type="button"
                  className={styles.secondary}
                  onClick={openCopyModal}
                  disabled={!validBankId}
                >
                  Copy to Another Course
                </button>
              </span>
            )}
            {canManageShares && (
              <span className={styles.tooltipWrap} data-tooltip="Share this question bank with another instructor">
                <button
                  type="button"
                  className={styles.secondary}
                  onClick={() => setShareModalOpen(true)}
                  disabled={!validBankId}
                >
                  Share
                </button>
              </span>
            )}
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
      )}

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <Modal
        open={importOpen}
        onClose={closeImportPanel}
        title="Import Questions CSV File"
        wide
      >
        <p className={styles.importHint}>
          Importing into: <strong>{bankName}</strong>. Required columns: prompt, option_a, option_b, correct, difficulty.
        </p>
        {importErrors.length > 0 && (
          <div className={styles.importError} role="alert">
            <strong>Import validation failed:</strong>
            <ul className={styles.errorList}>
              {importErrors.map((importError) => (
                <li key={`${importError.row}-${importError.message}`}>
                  {importError.row > 0 ? `Row ${importError.row}: ` : ''}
                  {importError.message}
                </li>
              ))}
            </ul>
          </div>
        )}
        <CsvImportPanel
          fileInputId="question-csv-input"
          fileInputLabel="Question import CSV file"
          file={csvFile}
          onFileSelect={handleCsvFileSelect}
          onRemoveFile={handleCsvRemoveFile}
          onSubmit={handleImportSubmit}
          submitting={importing}
          submitLabel="Import Questions"
          canSubmit={!hasBlockingCsvErrors}
        >
          {csvPreview && (
            <div className={styles.csvPreviewSection}>
              <CsvPreviewTable
                headers={csvPreview.headers}
                rows={csvPreview.rows}
                totalRowCount={csvPreview.totalRowCount}
                maxRows={csvPreview.rows.length}
                rowMeta={csvRowResults}
              />
              <CsvValidationSummary checks={csvStructuralChecks} />

              {csvLabelSummary && (
                <div className={styles.csvPreviewSection}>
                  {csvLabelSummary.existing.length > 0 && (
                    <p className={styles.importHint}>
                      Existing labels: {csvLabelSummary.existing.map((name) => `✓ ${name}`).join('  ')}
                    </p>
                  )}
                  {csvLabelSummary.created.length > 0 && (
                    <p className={styles.importHint}>
                      New labels (will be created): {csvLabelSummary.created.map((name) => `+ ${name}`).join('  ')}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </CsvImportPanel>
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
                <button
                  type="button"
                  className={styles.secondary}
                  onClick={() => openBulkLabelModal('add')}
                  disabled={selection.selectedIds.size === 0}
                >
                  Add Labels
                </button>
                <button
                  type="button"
                  className={styles.secondary}
                  onClick={() => openBulkLabelModal('remove')}
                  disabled={selection.selectedIds.size === 0}
                >
                  Remove Labels
                </button>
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
