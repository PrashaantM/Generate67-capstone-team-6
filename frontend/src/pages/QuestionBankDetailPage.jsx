import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { NavLink, useParams, useSearchParams } from 'react-router-dom'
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
import { fetchQuestionBank } from '../api/question_bank'
import { fetchCourseOfferings } from '../api/courses'
import QuestionForm from '../components/questions/QuestionForm'
import QuestionLabels from '../components/questions/QuestionLabels'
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
import {
  buildCsvRowFromValues,
  buildQuestionStructuralChecks,
  validateQuestionRows,
} from '../utils/csvQuestionValidation'
import styles from './QuestionBankDetailPage.module.css'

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
  return {
    question_text: formData.prompt,
    difficulty: formData.difficulty || null,
    label_ids: (formData.labels || []).map(label => label.label_id),
    learning_outcome: formData.outcome || null,
    status: formData.status,
    answer_options: formData.options.map(option => ({
      option_text: option,
    })),
    correct_option_indices: formData.correct,
  }
}

function toFormValues (question) {
  return {
    questionId: question.question_id,
    prompt: question.question_text,
    options: question.answer_options.map(option => option.option_text),
    correct: question.answer_options.reduce(
      (indices, option, index) =>
        option.is_correct ? [...indices, index] : indices,
      []
    ),
    difficulty: question.difficulty || '',
    labels: question.labels || [],
    outcome: question.learning_outcome || '',
    status: question.status,
  }
}

export default function QuestionBankDetailPage () {
  const { bankId } = useParams()
  const [searchParams] = useSearchParams()
  const offeringId = searchParams.get('offering')
  const highlightQuestionId = searchParams.get('question')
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

  // The same click/shift-click/drag multi-select used for the bank table
  // and bank cards, reused here so every selectable list on the platform
  // behaves identically instead of growing its own selection logic.
  const selection = useMultiSelect(questions.map((q) => q.question_id))

  const validBankId = /^\d+$/.test(bankId || '')
  const bankName = bank?.bank_name ?? `Question Bank ${bankId}`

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
    fetchQuestionBank(bankId)
      .then((res) => setBank(res.data))
      .catch(() => setBank(null))
  }, [bankId, validBankId])

  useEffect(() => {
    if (!bank || !offeringId) {
      setOffering(null)
      return
    }
    fetchCourseOfferings(bank.course_id)
      .then((res) => {
        const match = res.data.find(
          (o) => String(o.offering_id) === String(offeringId)
        )
        setOffering(match ?? null)
      })
      .catch(() => setOffering(null))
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
      const response = await fetchQuestions(bankId)
      setQuestions(response.data)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }, [bankId, validBankId])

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
          questionIds.map(questionId => assignQuestionLabels(questionId, labelIds))
        )
      } else {
        await Promise.all(
          questionIds.flatMap(questionId =>
            labelIds.map(labelId => removeQuestionLabel(questionId, labelId))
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
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <nav className={styles.breadcrumb} aria-label="Breadcrumb">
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
            <span className={styles.breadcrumbSeparator}>{'>'}</span>
            <span className={styles.breadcrumbCurrent}>{bankName}</span>
          </nav>
          <h1>{bankName}</h1>
        </div>

        {!formOpen && (
          <div className={styles.headerActions}>
            {questions.length > 0 && (
              <button
                type="button"
                className={`${styles.secondary}${selection.selectionMode ? ` ${styles.selectToggleActive}` : ''}`}
                onClick={selection.toggleSelectionMode}
              >
                {selection.selectionMode ? 'Exit Selection' : 'Select Questions'}
              </button>
            )}
            <button
              type="button"
              className={styles.secondary}
              onClick={openImportPanel}
              disabled={!validBankId || saving}
            >
              Import CSV File
            </button>
            <span className={styles.importHint}>
              Supports CSV
            </span>
            <button
              type="button"
              className={styles.primary}
              onClick={openCreateForm}
              disabled={!validBankId || saving}
            >
              New Question
            </button>
          </div>
        )}
      </div>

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
          <h2>No questions yet</h2>
          <p>Create a question or import questions from a CSV file.</p>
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
                        <td className={styles.qTextCell}>{question.question_text}</td>
                        <td>{question.difficulty ? <DifficultyBadge difficulty={question.difficulty} /> : <span className={styles.qMuted}>—</span>}</td>
                        <td><StatusBadge status={question.status} /></td>
                        <td>
                          <div data-row-selection-ignore>
                            <CollapsedLabels labels={question.labels} />
                          </div>
                        </td>
                        <td className={styles.qActionsCell} data-row-selection-ignore onClick={e => e.stopPropagation()}>
                          <button type="button" className={styles.secondary} onClick={() => openEditForm(question)}>
                            Edit
                          </button>
                          <button type="button" className={styles.danger} onClick={() => handleArchive(question)}>
                            Archive
                          </button>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className={styles.questionDetailRow}>
                          <td colSpan={100}>
                            <div className={styles.questionDetail} data-row-selection-ignore>
                              <ol className={styles.options} type="A">
                                {question.answer_options.map(option => (
                                  <li
                                    key={option.answer_option_id}
                                    className={option.is_correct ? styles.correct : undefined}
                                  >
                                    {option.option_text}
                                    {option.is_correct && ' (correct)'}
                                  </li>
                                ))}
                              </ol>

                              {question.learning_outcome && (
                                <p className={styles.outcome}>
                                  Learning outcome: {question.learning_outcome}
                                </p>
                              )}

                              <QuestionLabels
                                courseId={bank?.course_id}
                                questionId={question.question_id}
                                labels={question.labels || []}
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
