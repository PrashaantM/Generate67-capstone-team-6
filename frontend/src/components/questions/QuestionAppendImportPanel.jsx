import React, { useMemo, useRef, useState } from 'react'
import { getBackendErrorMessage, importQuestionsCsv } from '../../api/client'
import { MAX_IMPORT_FILE_SIZE_BYTES, MAX_IMPORT_QUESTION_BLOCKS } from '../../utils/aikenParser'
import { parseRespondusCsvText } from '../../utils/respondusCsvParser'
import { getRespondusExtensionCategory } from '../../utils/importFormat'
import {
  DOC_UNSUPPORTED_MESSAGE,
  MAX_FILE_SIZE_MB,
  parseNonCsvTextWithFormat,
  readAndParseNonCsvImportFile,
} from '../../utils/nonCsvQuestionImportParser'
import { QUESTION_IMPORT_TEMPLATES, QUESTION_IMPORT_TEMPLATE_ORDER } from '../../utils/questionImportTemplates'
import {
  buildExistingQuestionIndex,
  findDuplicateQuestions,
} from '../../utils/duplicateQuestions'
import { useNotify } from '../../context/NotificationContext'
import Modal from '../common/Modal'
import Tooltip from '../common/Tooltip'
import ManualFormatPicker from './ManualFormatPicker'
import QuestionImportPreviewTable from './QuestionImportPreviewTable'
import QuestionImportResultPanel from './QuestionImportResultPanel'
import styles from './QuestionImportPanel.module.css'

const DEFAULT_DIFFICULTY = 'medium'
const DEFAULT_TEMPLATE_TAB = 'csv'
const EMPTY_SKIPPED = new Set()

const ACCEPT = '.txt,.aiken,.tsv,.csv,.rtf,.doc,.docx,text/plain,text/tab-separated-values,' +
  'text/csv,application/rtf,application/msword,' +
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

// Append-questions-into-an-existing-bank import flow: choose file -> preview
// -> confirm & import. Format detection and lenient (skip-invalid,
// import-valid) parsing match QuestionBankImportPanel exactly, for every
// format including .csv (Respondus CSV), so the same file means the same
// thing whether it is imported into a new bank or an existing one.
export default function QuestionAppendImportPanel ({
  bankId,
  bankName,
  // The bank's current questions, so the preview can flag questions it
  // already holds. The caller has them loaded already.
  existingQuestions = [],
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

  const [preview, setPreview] = useState(null)
  // Question numbers the user has chosen not to import. Seeded from the
  // duplicate check, then owned by the user's toggles.
  const [skippedNumbers, setSkippedNumbers] = useState(EMPTY_SKIPPED)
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
    setPreview(null)
    setBulkDifficulty(DEFAULT_DIFFICULTY)
    setPendingBulkDifficulty(null)
    setDifficultyOverrides({})
    setSubmitError('')
    setFormatUnknown(false)
    setManualFormat(null)
    setPendingFileText(null)
    setTemplateTab(DEFAULT_TEMPLATE_TAB)
    setSkippedNumbers(EMPTY_SKIPPED)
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
      selected.text().then((text) => {
        if (readGenerationRef.current !== generation) return // superseded by a later file selection
        applyParsedPreview({ ...parseRespondusCsvText(text), positionIsLine: false })
        setPreviewLoading(false)
      }).catch(() => {
        if (readGenerationRef.current !== generation) return // superseded by a later file selection
        setPreviewLoading(false)
        setSubmitError('Could not read the selected file. Please try again.')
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
    // Duplicates start excluded. Seeded here rather than derived on every
    // render so the user's own toggles are not overwritten afterwards.
    const verdicts = findDuplicateQuestions(
      parsed.questions,
      buildExistingQuestionIndex(existingQuestions)
    )
    setSkippedNumbers(
      new Set(verdicts.flatMap((verdict, index) => (verdict ? [index + 1] : [])))
    )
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

  const previewQuestions = preview?.questions ?? []

  const existingIndex = useMemo(
    () => buildExistingQuestionIndex(existingQuestions),
    [existingQuestions]
  )
  const duplicates = useMemo(
    () => findDuplicateQuestions(previewQuestions, existingIndex),
    [previewQuestions, existingIndex]
  )

  const hasPreview = Boolean(preview) && !preview.noQuestionsFound
  const totalCount = previewQuestions.length
  const validQuestions = useMemo(
    () => previewQuestions.filter((question) => question.issues.length === 0),
    [previewQuestions]
  )
  const invalidCount = totalCount - validQuestions.length
  const importableCount = previewQuestions.filter(
    (question, questionIndex) =>
      question.issues.length === 0 && !skippedNumbers.has(questionIndex + 1)
  ).length

  const excludedCount = totalCount - importableCount

  const canSubmit =
    Boolean(file) &&
    !previewLoading &&
    hasPreview &&
    importableCount > 0

  function handleToggleSkip (questionNumber) {
    setSkippedNumbers((current) => {
      const next = new Set(current)
      if (next.has(questionNumber)) next.delete(questionNumber)
      else next.add(questionNumber)
      return next
    })
  }

  async function performImport () {
    setSubmitting(true)
    setSubmitError('')
    setImportErrors([])

    const positionIsLine = preview.positionIsLine

    try {
      const difficulties = {}
      preview.questions.forEach((question, questionIndex) => {
        difficulties[questionIndex + 1] = difficultyForRow(questionIndex + 1)
      })
      const result = await importQuestionsCsv(bankId, file, {
        difficulties,
        format: formatUnknown ? manualFormat : undefined,
        skipPositions: [...skippedNumbers].sort((a, b) => a - b),
      })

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

    if (excludedCount > 0) {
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

          {hasPreview && preview.fileWarnings?.length > 0 && (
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
              <label className={styles.difficultyField}>
                Difficulty (Override per question)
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

              <QuestionImportPreviewTable
                questions={previewQuestions}
                positionIsLine={preview.positionIsLine}
                difficultyForRow={difficultyForRow}
                onRowDifficultyChange={handleRowDifficultyChange}
                submitting={submitting}
                duplicates={duplicates}
                skippedNumbers={skippedNumbers}
                onToggleSkip={handleToggleSkip}
              />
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
        title="Skip some questions?"
        footer={(
          <>
            <button type="button" className={styles.cancelButton} onClick={() => setConfirmSkipOpen(false)}>
              Cancel
            </button>
            <button type="button" className={styles.submitButton} onClick={handleConfirmSkip}>
              Import {importableCount} Question{importableCount === 1 ? '' : 's'}
            </button>
          </>
        )}
      >
        <p>
          {excludedCount} of {totalCount} question{totalCount === 1 ? '' : 's'} will be skipped
          {invalidCount > 0 && excludedCount > invalidCount
            ? ' — some could not be parsed, the rest you marked to skip'
            : invalidCount > 0
              ? ' because of parsing issues'
              : ' because you marked them to skip'}.
          The remaining {importableCount} will be imported.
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
