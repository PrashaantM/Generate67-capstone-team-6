import React, { useMemo, useRef, useState } from 'react'
import Papa from 'papaparse'
import { getBackendErrorMessage, importQuestionsCsv } from '../../api/client'
import { MAX_IMPORT_FILE_SIZE_BYTES, MAX_IMPORT_QUESTION_BLOCKS } from '../../utils/aikenParser'
import { getRespondusExtensionCategory } from '../../utils/importFormat'
import {
  DOC_UNSUPPORTED_MESSAGE,
  MAX_FILE_SIZE_MB,
  parseNonCsvTextWithFormat,
  readAndParseNonCsvImportFile,
} from '../../utils/nonCsvQuestionImportParser'
import {
  buildCsvPreviewQuestions,
  buildCsvRowFromValues,
  buildQuestionStructuralChecks,
  collectCsvLabelNames,
  validateQuestionRows,
} from '../../utils/csvQuestionValidation'
import { QUESTION_IMPORT_TEMPLATES, QUESTION_IMPORT_TEMPLATE_ORDER } from '../../utils/questionImportTemplates'
import { useNotify } from '../../context/NotificationContext'
import CsvValidationSummary from '../common/CsvValidationSummary'
import Modal from '../common/Modal'
import Tooltip from '../common/Tooltip'
import ManualFormatPicker from './ManualFormatPicker'
import QuestionImportPreviewTable from './QuestionImportPreviewTable'
import QuestionImportResultPanel from './QuestionImportResultPanel'
import styles from './QuestionAppendImportPanel.module.css'

const DEFAULT_DIFFICULTY = 'medium'
const DEFAULT_TEMPLATE_TAB = 'csv'

const ACCEPT = '.txt,.aiken,.tsv,.csv,.rtf,.doc,.docx,text/plain,text/tab-separated-values,' +
  'text/csv,application/rtf,application/msword,' +
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

// Append-questions-into-an-existing-bank import flow: choose file -> preview
// -> confirm & import. Mirrors QuestionBankImportPanel's format detection
// and lenient (skip-invalid, import-valid) behavior for AIKEN/Blackboard/
// Respondus/RTF/DOCX -- CSV (the labels-column format, question_csv.py)
// stays strict all-or-nothing and keeps its own client-side validation
// (csvQuestionValidation.js), unchanged from before this component existed.
// Both render through the same QuestionImportPreviewTable: CSV's Difficulty
// column is read-only (the CSV already carries one per row) and shows a
// Labels column; the other formats get an editable difficulty column and no
// Labels column, since labels stay CSV-only.
export default function QuestionAppendImportPanel ({
  bankId,
  bankName,
  courseLabelsForImport = [],
  onImported,
  onCancel,
}) {
  const notify = useNotify()

  const [file, setFile] = useState(null)
  const [category, setCategory] = useState(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [importErrors, setImportErrors] = useState([])
  const [confirmSkipOpen, setConfirmSkipOpen] = useState(false)
  const [importResult, setImportResult] = useState(null)

  // Which format's reference documentation (template download, structural
  // rule, sample) is showing before a file is chosen -- purely informational,
  // independent of `category` (the actual uploaded file's detected format).
  const [templateTab, setTemplateTab] = useState(DEFAULT_TEMPLATE_TAB)
  const [dragActive, setDragActive] = useState(false)

  // CSV-specific preview state (unchanged from the page's former inline
  // implementation).
  const [csvPreview, setCsvPreview] = useState(null)

  // Non-CSV-specific preview state, mirroring QuestionBankImportPanel.
  const [preview, setPreview] = useState(null)
  const [bulkDifficulty, setBulkDifficulty] = useState(DEFAULT_DIFFICULTY)
  const [pendingBulkDifficulty, setPendingBulkDifficulty] = useState(null)
  const [difficultyOverrides, setDifficultyOverrides] = useState({})
  const [formatUnknown, setFormatUnknown] = useState(false)
  const [manualFormat, setManualFormat] = useState(null)
  const [pendingFileText, setPendingFileText] = useState(null)

  // Bumped on every file selection so an in-flight read from a superseded
  // file can recognize it's stale and skip applying its result.
  const readGenerationRef = useRef(0)

  function resetFileState () {
    readGenerationRef.current += 1
    setFile(null)
    setCategory(null)
    setPreviewLoading(false)
    setCsvPreview(null)
    setPreview(null)
    setBulkDifficulty(DEFAULT_DIFFICULTY)
    setPendingBulkDifficulty(null)
    setDifficultyOverrides({})
    setSubmitError('')
    setFormatUnknown(false)
    setManualFormat(null)
    setPendingFileText(null)
    setTemplateTab(DEFAULT_TEMPLATE_TAB)
  }

  function handleFileInputChange (event) {
    const selected = event.target.files?.[0] ?? null
    event.target.value = ''
    if (selected) handleFileSelect(selected)
  }

  function handleDragOver (event) {
    event.preventDefault()
    setDragActive(true)
  }

  function handleDragLeave (event) {
    event.preventDefault()
    setDragActive(false)
  }

  function handleDrop (event) {
    event.preventDefault()
    setDragActive(false)
    const dropped = event.dataTransfer.files?.[0]
    if (dropped) handleFileSelect(dropped)
  }

  function downloadTemplate (formatKey) {
    const template = QUESTION_IMPORT_TEMPLATES[formatKey]
    const url = URL.createObjectURL(new Blob([template.downloadContent], { type: template.downloadMimeType }))
    const link = document.createElement('a')
    link.href = url
    link.download = template.downloadFilename
    link.click()
    URL.revokeObjectURL(url)
  }

  function handleFileSelect (selected) {
    const generation = ++readGenerationRef.current
    const detectedCategory = getRespondusExtensionCategory(selected.name)

    setImportResult(null)
    setImportErrors([])
    setSubmitError('')
    setFile(selected)
    setCategory(detectedCategory)
    setPreviewLoading(true)
    setCsvPreview(null)
    setPreview(null)
    setDifficultyOverrides({})
    setFormatUnknown(false)
    setManualFormat(null)
    setPendingFileText(null)

    if (detectedCategory === 'csv') {
      if (selected.size > MAX_IMPORT_FILE_SIZE_BYTES) {
        setPreviewLoading(false)
        setSubmitError(`File is too large. The maximum import file size is ${MAX_FILE_SIZE_MB}MB.`)
        return
      }
      Papa.parse(selected, {
        header: false,
        skipEmptyLines: true,
        complete: (results) => {
          if (readGenerationRef.current !== generation) return // superseded by a later file selection
          const [headerRow, ...dataRows] = results.data
          const headers = headerRow || []
          const rows = dataRows.map((values) => buildCsvRowFromValues(headers, values))
          // Mirrors the server-side cap in import_questions (questions.py) --
          // catching an oversized CSV here avoids rendering a multi-thousand
          // row preview table client-side only to have the backend reject it
          // anyway once submitted.
          if (rows.length > MAX_IMPORT_QUESTION_BLOCKS) {
            setPreviewLoading(false)
            setSubmitError(
              `This file has ${rows.length} row(s), which exceeds the ` +
              `${MAX_IMPORT_QUESTION_BLOCKS} limit per import. Split it into smaller files.`
            )
            return
          }
          setCsvPreview({ headers, rows, totalRowCount: rows.length })
          setPreviewLoading(false)
        },
        error: () => {
          if (readGenerationRef.current !== generation) return
          setPreviewLoading(false)
          setSubmitError('Could not read the selected file. Please try again.')
        },
      })
      return
    }

    readAndParseNonCsvImportFile(selected, detectedCategory).then((result) => {
      if (readGenerationRef.current !== generation) return // superseded by a later file selection

      if (result.status === 'too-large') {
        setPreviewLoading(false)
        setSubmitError(`File is too large. The maximum import file size is ${MAX_FILE_SIZE_MB}MB.`)
        return
      }
      if (result.status === 'doc-unsupported') {
        setPreviewLoading(false)
        setSubmitError(DOC_UNSUPPORTED_MESSAGE)
        return
      }
      if (result.status === 'unknown-format') {
        setFormatUnknown(true)
        setManualFormat(null)
        setPendingFileText(result.text)
        setPreviewLoading(false)
        return
      }

      applyParsedPreview(result.parsed)
      setPreviewLoading(false)
    }).catch(() => {
      if (readGenerationRef.current !== generation) return // superseded by a later file selection
      setPreviewLoading(false)
      setSubmitError('Could not read the selected file. Please try again.')
    })
  }

  // Shared by the normal auto-detected flow and the manual-format-pick flow
  // below: enforces the question-count limit, then commits the preview.
  function applyParsedPreview (parsed) {
    if (parsed.questions.length > MAX_IMPORT_QUESTION_BLOCKS) {
      setSubmitError(
        `This file has ${parsed.questions.length} question blocks, which exceeds the ` +
        `${MAX_IMPORT_QUESTION_BLOCKS} limit per import. Split it into smaller files.`
      )
      setPreview(null)
      return
    }
    setSubmitError('')
    setPreview(parsed)
  }

  function handleManualFormatSelect (format) {
    setManualFormat(format)
    applyParsedPreview(parseNonCsvTextWithFormat(pendingFileText, format))
  }

  function difficultyForRow (questionNumber) {
    return difficultyOverrides[questionNumber] ?? bulkDifficulty
  }

  function handleRowDifficultyChange (questionNumber, value) {
    setDifficultyOverrides((current) => ({ ...current, [questionNumber]: value }))
  }

  function handleBulkDifficultyChange (event) {
    const nextValue = event.target.value
    if (Object.keys(difficultyOverrides).length > 0) {
      setPendingBulkDifficulty(nextValue)
      return
    }
    setBulkDifficulty(nextValue)
  }

  function handleConfirmBulkDifficultyOverwrite () {
    setBulkDifficulty(pendingBulkDifficulty)
    setDifficultyOverrides({})
    setPendingBulkDifficulty(null)
  }

  function handleCancelBulkDifficultyChange () {
    setPendingBulkDifficulty(null)
  }

  const isCsv = category === 'csv'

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

  const previewQuestions = useMemo(() => {
    if (isCsv) {
      return csvPreview ? buildCsvPreviewQuestions(csvPreview.headers, csvPreview.rows, csvRowResults) : []
    }
    return preview?.questions ?? []
  }, [isCsv, csvPreview, csvRowResults, preview])

  const hasPreview = isCsv ? Boolean(csvPreview) : Boolean(preview) && !preview.noQuestionsFound
  const totalCount = previewQuestions.length
  const validQuestions = useMemo(
    () => previewQuestions.filter((question) => question.issues.length === 0),
    [previewQuestions]
  )
  const invalidCount = totalCount - validQuestions.length

  const canSubmit =
    Boolean(file) &&
    !previewLoading &&
    hasPreview &&
    (isCsv ? !hasBlockingCsvErrors : validQuestions.length > 0)

  async function performImport () {
    setSubmitting(true)
    setSubmitError('')
    setImportErrors([])

    const positionIsLine = !isCsv && preview.positionIsLine

    try {
      let result
      if (isCsv) {
        result = await importQuestionsCsv(bankId, file)
      } else {
        const difficulties = {}
        preview.questions.forEach((question, questionIndex) => {
          difficulties[questionIndex + 1] = difficultyForRow(questionIndex + 1)
        })
        result = await importQuestionsCsv(bankId, file, {
          difficulties,
          format: formatUnknown ? manualFormat : undefined,
        })
      }

      setImportResult({
        added: result.added,
        skipped: result.skipped || [],
        warnings: result.warnings || [],
        fileWarnings: result.file_warnings || [],
        positionIsLine,
      })
      resetFileState()
      onImported?.(result)
    } catch (requestError) {
      const data = requestError.response?.data
      const detail = data?.detail
      const status = requestError.response?.status

      if (status === 404 && detail === 'Question bank not found') {
        notify.error(
          'Question bank not found. Use a valid bank ID (for example /banks/1 after seed data exists).'
        )
      } else if (data?.errors?.length) {
        setImportErrors(data.errors)
      } else if (detail?.errors?.length) {
        setImportErrors(detail.errors)
      } else if (typeof detail === 'string') {
        setImportErrors([{ row: 0, message: detail }])
      } else {
        setImportErrors([{ row: 0, message: getBackendErrorMessage(requestError, 'Question import failed.') }])
      }
    } finally {
      setSubmitting(false)
    }
  }

  function handleSubmit (event) {
    event.preventDefault()
    if (!canSubmit || submitting) return

    if (!isCsv && invalidCount > 0) {
      setConfirmSkipOpen(true)
      return
    }

    performImport()
  }

  function handleConfirmSkip () {
    setConfirmSkipOpen(false)
    performImport()
  }

  const activeTemplate = QUESTION_IMPORT_TEMPLATES[templateTab]

  return (
    <div className={styles.panel}>
      <div className={styles.scrollBody}>
        <p className={styles.hint}>
          Importing into: <strong>{bankName}</strong>.
        </p>

        {importErrors.length > 0 && (
          <div className={styles.errorBox} role="alert">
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

        <form id="question-append-import-form" onSubmit={handleSubmit} noValidate>
          {/* The hidden file input lives outside the `!file` block below so
              it stays mounted (and its id stays resolvable) regardless of
              selection state -- only its visible drop-zone chrome is gated
              on `!file`, since re-picking a file goes through the chip's
              remove button first, same as before this box existed. */}
          <input
            id="question-import-input"
            type="file"
            accept={ACCEPT}
            aria-label="Question import file"
            className={styles.hiddenInput}
            onChange={handleFileInputChange}
            disabled={submitting || previewLoading}
          />

          {!file && (
            <>
              <label
                htmlFor="question-import-input"
                className={`${styles.dropZone}${dragActive ? ` ${styles.dropZoneActive}` : ''}`}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
              >
                <p className={styles.dropZoneTitle}>
                  Drag a file here, or <span className={styles.browseLink}>browse</span>
                </p>
                <p className={styles.dropZoneSubtitle}>
                  Up to {MAX_FILE_SIZE_MB}MB · the format is detected automatically
                </p>
              </label>

              <div className={styles.templateTabs} role="tablist" aria-label="Import format reference">
                {QUESTION_IMPORT_TEMPLATE_ORDER.map((key) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={templateTab === key}
                    className={
                      templateTab === key
                        ? `${styles.templateTab} ${styles.templateTabActive}`
                        : styles.templateTab
                    }
                    onClick={() => setTemplateTab(key)}
                  >
                    {QUESTION_IMPORT_TEMPLATES[key].label}
                  </button>
                ))}
              </div>

              <div className={styles.templateStrip}>
                <div>
                  <p className={styles.templateStripTitle}>
                    Start from the {activeTemplate.label} template
                  </p>
                  <p className={styles.templateStripBlurb}>{activeTemplate.blurb}</p>
                </div>
                <button
                  type="button"
                  className={styles.templateDownloadButton}
                  onClick={() => downloadTemplate(templateTab)}
                >
                  {activeTemplate.downloadLabel}
                </button>
              </div>

              <p className={styles.templateRequired}>{activeTemplate.requiredLine}</p>
              <p className={styles.templateOptional}>{activeTemplate.optionalLine}</p>

              <pre className={styles.templateSample}>{activeTemplate.sampleLines.join('\n')}</pre>
            </>
          )}

          {file && (
            <div className={styles.selectedFileRow}>
              <span className={styles.fileChip}>
                <Tooltip content={file.name}>
                  <span className={styles.fileName}>{file.name}</span>
                </Tooltip>
                <button
                  type="button"
                  className={styles.removeButton}
                  aria-label="Remove selected file"
                  onClick={resetFileState}
                  disabled={submitting}
                >
                  ×
                </button>
              </span>
              {previewLoading && <span className={styles.hint}>Reading file…</span>}
            </div>
          )}

          {(category === 'rtf' || category === 'doc' || category === 'docx') && (
            <p className={styles.hint} role="note">
              Formatting such as bold, italics, and embedded images is not preserved
              when importing a {category.toUpperCase()} file.
            </p>
          )}

          {formatUnknown && (
            <ManualFormatPicker
              manualFormat={manualFormat}
              onSelect={handleManualFormatSelect}
              disabled={submitting}
            />
          )}

          {preview?.noQuestionsFound && (
            <div className={styles.errorBox} role="alert">
              No question blocks were found in this file.
            </div>
          )}

          {!hasPreview && submitError && (
            <div className={styles.errorBox} role="alert">
              {submitError}
            </div>
          )}

          {hasPreview && !isCsv && preview.fileWarnings?.length > 0 && (
            <div className={styles.noteBox} role="status">
              <strong>Note:</strong>
              <ul className={styles.errorList}>
                {preview.fileWarnings.map((warning) => (
                  <li key={`${warning.row}-${warning.message}`}>{warning.message}</li>
                ))}
              </ul>
            </div>
          )}

          {hasPreview && (
            <div className={styles.previewSection}>
              {!isCsv && (
                <label className={styles.difficultyField}>
                  Difficulty (bulk — overridable per question below)
                  <select
                    value={bulkDifficulty}
                    onChange={handleBulkDifficultyChange}
                    disabled={submitting}
                  >
                    <option value="easy">Easy</option>
                    <option value="medium">Medium</option>
                    <option value="hard">Hard</option>
                  </select>
                </label>
              )}

              <QuestionImportPreviewTable
                questions={previewQuestions}
                positionIsLine={!isCsv && preview.positionIsLine}
                difficultyMode={isCsv ? 'readonly' : 'editable'}
                difficultyForRow={difficultyForRow}
                onRowDifficultyChange={handleRowDifficultyChange}
                submitting={submitting}
                showLabelsColumn={isCsv}
              />

              {isCsv && <CsvValidationSummary checks={csvStructuralChecks} />}

              {isCsv && csvLabelSummary && (
                <div className={styles.previewSection}>
                  {csvLabelSummary.existing.length > 0 && (
                    <p className={styles.hint}>
                      Existing labels: {csvLabelSummary.existing.map((name) => `✓ ${name}`).join('  ')}
                    </p>
                  )}
                  {csvLabelSummary.created.length > 0 && (
                    <p className={styles.hint}>
                      New labels (will be created): {csvLabelSummary.created.map((name) => `+ ${name}`).join('  ')}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </form>
      </div>

      <div className={styles.footer}>
        <button type="button" className={styles.cancelButton} onClick={() => onCancel?.()} disabled={submitting}>
          Cancel
        </button>
        <button
          type="submit"
          form="question-append-import-form"
          className={styles.submitButton}
          disabled={submitting || !canSubmit}
        >
          {submitting ? 'Importing…' : 'Import'}
        </button>
      </div>

      <Modal
        open={confirmSkipOpen}
        onClose={() => setConfirmSkipOpen(false)}
        title="Skip invalid questions?"
        footer={(
          <>
            <button type="button" className={styles.cancelButton} onClick={() => setConfirmSkipOpen(false)}>
              Cancel
            </button>
            <button type="button" className={styles.submitButton} onClick={handleConfirmSkip}>
              Import {validQuestions.length} Question{validQuestions.length === 1 ? '' : 's'}
            </button>
          </>
        )}
      >
        <p>
          {invalidCount} of {totalCount} question{totalCount === 1 ? '' : 's'} will be skipped
          because of parsing issues. The remaining {validQuestions.length} will be imported.
        </p>
      </Modal>

      <Modal
        open={pendingBulkDifficulty !== null}
        onClose={handleCancelBulkDifficultyChange}
        title="Overwrite individual difficulties?"
        footer={(
          <>
            <button type="button" className={styles.cancelButton} onClick={handleCancelBulkDifficultyChange}>
              Cancel
            </button>
            <button type="button" className={styles.submitButton} onClick={handleConfirmBulkDifficultyOverwrite}>
              Overwrite All
            </button>
          </>
        )}
      >
        <p>
          Changing the bulk difficulty will overwrite every difficulty you set individually.
          Are you sure?
        </p>
      </Modal>

      {importResult && (
        <QuestionImportResultPanel
          heading={`Imported ${importResult.added} question(s) into "${bankName}".`}
          skipped={importResult.skipped}
          warnings={importResult.warnings}
          fileWarnings={importResult.fileWarnings}
          positionIsLine={importResult.positionIsLine}
          onDismiss={() => setImportResult(null)}
        />
      )}
    </div>
  )
}
