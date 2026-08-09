import React, { useMemo, useRef, useState } from 'react'
import { importQuestionBank } from '../../api/question_bank'
import { getBackendErrorMessage } from '../../api/client'
import {
  MAX_IMPORT_FILE_SIZE_BYTES,
  MAX_IMPORT_QUESTION_BLOCKS,
  suggestBankNameFromFilename,
} from '../../utils/aikenParser'
import { parseRespondusCsvText } from '../../utils/respondusCsvParser'
import { getRespondusExtensionCategory } from '../../utils/importFormat'
import {
  DOC_UNSUPPORTED_MESSAGE,
  MAX_FILE_SIZE_MB,
  parseNonCsvTextWithFormat,
  readAndParseNonCsvImportFile,
} from '../../utils/nonCsvQuestionImportParser'
import { QUESTION_IMPORT_TEMPLATES, QUESTION_IMPORT_TEMPLATE_ORDER } from '../../utils/questionImportTemplates'
import { findDuplicateQuestions } from '../../utils/duplicateQuestions'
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

// Shared question bank import flow: choose file -> preview -> confirm & import.
// An import always creates a brand new question bank.
//
// The format is chosen by file extension first — .csv is Respondus CSV;
// .rtf and .docx are Respondus text extracted from the document; .doc is
// rejected outright (see getRespondusExtensionCategory) — and any other
// extension (including .txt) falls back to content-based detection between
// AIKEN, Blackboard, and Respondus text (see detectImportFormat). Every
// parser returns the same preview shape (row, questionText, options,
// correctLabels, issues), so everything below this point is
// format-independent, aside from the `positionIsLine` flag that decides
// whether a row's position is a meaningful file line number to display.
//
// Parsing is lenient: the preview always shows every question that could be
// located in the file (valid or not) as a table row, and invalid questions are
// skipped rather than blocking the whole import. The only case with no preview at
// all is a file with no question found whatsoever.
//
// Rendered inside the /question-banks page's "Import Bank" modal. The
// caller owns the course choice (courseId is null until one is picked) and
// passes it in through `selectorsSlot`, since only this flow needs one --
// the append flow's destination bank is already fixed.
export default function QuestionBankImportPanel ({
  courseId,
  selectorsSlot,
  onImported,
  onCancel,
}) {
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [bankName, setBankName] = useState('')
  const [bankNameTouched, setBankNameTouched] = useState(false)
  const [bulkDifficulty, setBulkDifficulty] = useState(DEFAULT_DIFFICULTY)
  const [pendingBulkDifficulty, setPendingBulkDifficulty] = useState(null)
  const [difficultyOverrides, setDifficultyOverrides] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [confirmSkipOpen, setConfirmSkipOpen] = useState(false)
  const [importResult, setImportResult] = useState(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [fileFormatCategory, setFileFormatCategory] = useState(null)
  // formatUnknown: client-side detection (see detectImportFormat) couldn't
  // tell AIKEN/Blackboard/Respondus apart for this .txt-like file -- the
  // user must pick one manually before a preview can be generated.
  // manualFormat is that pick; pendingFileText is the file's text, held
  // onto so a pick (or a change of mind) can (re-)generate the preview
  // without re-reading the file.
  const [formatUnknown, setFormatUnknown] = useState(false)
  const [manualFormat, setManualFormat] = useState(null)
  const [pendingFileText, setPendingFileText] = useState(null)

  // Which format's reference documentation (template download, structural
  // rule, sample) is showing before a file is chosen -- purely informational,
  // independent of the uploaded file's detected format.
  const [templateTab, setTemplateTab] = useState(DEFAULT_TEMPLATE_TAB)
  const [dragActive, setDragActive] = useState(false)
  // Question numbers the user has chosen not to import. An import always
  // creates a new bank, so there is nothing to compare against except the
  // file itself -- only in-file duplicates seed this.
  const [skippedNumbers, setSkippedNumbers] = useState(EMPTY_SKIPPED)

  // Bumped on every file selection so an in-flight read from a superseded
  // file can recognize it's stale and skip applying its result.
  const readGenerationRef = useRef(0)

  function resetImportState () {
    readGenerationRef.current += 1
    setFile(null)
    setPreview(null)
    setPreviewLoading(false)
    setBankName('')
    setBankNameTouched(false)
    setBulkDifficulty(DEFAULT_DIFFICULTY)
    setPendingBulkDifficulty(null)
    setDifficultyOverrides({})
    setSubmitError('')
    setFileFormatCategory(null)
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
    const category = getRespondusExtensionCategory(selected.name)

    setImportResult(null)
    setSubmitError('')
    setFile(selected)
    setPreview(null)
    setPreviewLoading(true)
    setDifficultyOverrides({})
    setFileFormatCategory(category)
    setFormatUnknown(false)
    setManualFormat(null)
    setPendingFileText(null)

    if (!bankNameTouched) {
      setBankName(suggestBankNameFromFilename(selected.name))
    }

    if (category === 'csv') {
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

    readAndParseNonCsvImportFile(selected, category).then((result) => {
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
    const verdicts = findDuplicateQuestions(parsed.questions)
    setSkippedNumbers(
      new Set(verdicts.flatMap((verdict, index) => (verdict ? [index + 1] : [])))
    )
  }

  // The user picked a format manually because client-side detection came
  // back ambiguous (see formatUnknown) -- (re-)generate the preview with
  // the chosen parser. Picking again (changing their mind) simply re-runs
  // this against the same stored file text.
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

  function handleRemoveFile () {
    resetImportState()
  }

  function handleBankNameChange (event) {
    setBankNameTouched(true)
    setBankName(event.target.value)
  }

  const trimmedBankName = bankName.trim()
  const totalCount = preview?.questions.length ?? 0
  const validQuestions = useMemo(
    () => preview?.questions.filter((question) => question.issues.length === 0) ?? [],
    [preview]
  )
  const invalidCount = totalCount - validQuestions.length
  const duplicates = useMemo(
    () => findDuplicateQuestions(preview?.questions ?? []),
    [preview]
  )
  const importableCount = (preview?.questions ?? []).filter(
    (question, questionIndex) =>
      question.issues.length === 0 && !skippedNumbers.has(questionIndex + 1)
  ).length
  const excludedCount = totalCount - importableCount
  const hasPreview = Boolean(preview) && !preview.noQuestionsFound
  const canSubmit =
    Boolean(file) &&
    !previewLoading &&
    hasPreview &&
    importableCount > 0 &&
    Boolean(trimmedBankName) &&
    Boolean(courseId)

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

    const positionIsLine = preview.positionIsLine
    const difficulties = {}
    preview.questions.forEach((question, questionIndex) => {
      difficulties[questionIndex + 1] = difficultyForRow(questionIndex + 1)
    })

    try {
      const result = await importQuestionBank(file, {
        courseId,
        bankName: trimmedBankName,
        difficulties,
        format: formatUnknown ? manualFormat : undefined,
        skipPositions: [...skippedNumbers].sort((a, b) => a - b),
      })
      setImportResult({
        bankName: result.bank_name,
        questionCount: result.question_count,
        skipped: result.skipped || [],
        warnings: result.warnings || [],
        fileWarnings: result.file_warnings || [],
        positionIsLine,
      })
      resetImportState()
      onImported?.(result)
    } catch (requestError) {
      setSubmitError(getBackendErrorMessage(requestError, 'Question bank import failed.'))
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

  const submitLabel = excludedCount > 0
    ? `Import ${importableCount} of ${totalCount} Questions`
    : `Import ${totalCount} Question${totalCount === 1 ? '' : 's'}`


  const activeTemplate = QUESTION_IMPORT_TEMPLATES[templateTab]

  return (
    <div className={styles.panel}>
      <div className={styles.scrollBody}>
        {preview && !preview.noQuestionsFound && (
          <p className={invalidCount > 0 ? styles.structuralErrorMessage : styles.readyMessage}>
            {invalidCount > 0 ? `✕ ${invalidCount} invalid` : '✓ All valid! Set difficulty per question below if needed.'}
          </p>
        )}
        {preview?.noQuestionsFound && (
          <p className={styles.structuralErrorMessage} role="alert">✕ No question blocks found</p>
        )}

        <form id="question-bank-import-form" onSubmit={handleSubmit} noValidate>
          {/* The hidden file input stays mounted regardless of selection
              state so its id stays resolvable -- only the visible drop-zone
              chrome is gated on `!file`, since re-picking goes through the
              chip's remove button first. */}
          <input
            id="bank-import-file"
            type="file"
            accept={ACCEPT}
            aria-label="Question bank import file"
            className={styles.hiddenInput}
            onChange={handleFileInputChange}
            disabled={submitting || previewLoading}
          />

          {!file && (
            <>
              <label
                htmlFor="bank-import-file"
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
                  onClick={handleRemoveFile}
                  disabled={submitting}
                >
                  ×
                </button>
              </span>
              {previewLoading && <span className={styles.hint}>Reading file…</span>}
            </div>
          )}

          {(fileFormatCategory === 'rtf' || fileFormatCategory === 'doc' || fileFormatCategory === 'docx') && (
            <p className={styles.hint} role="note">
              Formatting such as bold, italics, and embedded images is not preserved
              when importing a {fileFormatCategory.toUpperCase()} file.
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
              <div className={styles.fieldRow}>
                <label className={`${styles.bankNameField} ${styles.bankNameSlot}`}>
                  Bank name
                  <input
                    type="text"
                    value={bankName}
                    onChange={handleBankNameChange}
                    maxLength={200}
                    required
                    disabled={submitting}
                  />
                  <div className={styles.fieldErrorSlot} aria-live="polite">
                    {submitError && (
                      <p className={styles.error} role="alert">{submitError}</p>
                    )}
                  </div>
                </label>

                <div className={styles.courseSlot}>{selectorsSlot}</div>

                <label className={`${styles.bankNameField} ${styles.difficultySlot}`}>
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
              </div>

              <QuestionImportPreviewTable
                questions={preview.questions}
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
          form="question-bank-import-form"
          className={styles.submitButton}
          disabled={submitting || !canSubmit}
        >
          {submitting ? 'Importing…' : submitLabel}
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
          heading={`Created "${importResult.bankName}" with ${importResult.questionCount} question(s).`}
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
