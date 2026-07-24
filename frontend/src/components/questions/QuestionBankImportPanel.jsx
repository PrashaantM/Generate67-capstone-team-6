import React, { useMemo, useRef, useState } from 'react'
import { importQuestionBank } from '../../api/question_bank'
import { getBackendErrorMessage } from '../../api/client'
import {
  MAX_IMPORT_FILE_SIZE_BYTES,
  MAX_IMPORT_QUESTION_BLOCKS,
  parseAikenText,
  suggestBankNameFromFilename,
} from '../../utils/aikenParser'
import Modal from '../common/Modal'
import styles from './QuestionBankImportPanel.module.css'

const MAX_FILE_SIZE_MB = Math.round(MAX_IMPORT_FILE_SIZE_BYTES / (1024 * 1024))

// Shared AIKEN question bank import flow: choose file -> preview -> confirm & import.
// An import always creates a brand new question bank.
//
// Parsing is lenient: the preview always shows every question block that could be
// located in the file (valid or not) as a table row, and invalid questions are
// skipped rather than blocking the whole import. The only case with no preview at
// all is a file with no question block whatsoever.
//
// Used from two entry points:
//   - a course offering page, where `courseId`/`offeringId` are already known and
//     fixed (no selectors are rendered here)
//   - the global /question-banks page, where the caller passes `courseId`/`offeringId`
//     as null until the user picks them, and supplies `selectorsSlot` to render its
//     own Course/Offering pickers after the preview is shown
export default function QuestionBankImportPanel ({
  courseId,
  offeringId,
  selectorsSlot,
  defaultCollapsed = false,
  onImported,
}) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed)
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [bankName, setBankName] = useState('')
  const [bankNameTouched, setBankNameTouched] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [confirmSkipOpen, setConfirmSkipOpen] = useState(false)
  const [importResult, setImportResult] = useState(null)
  const [previewLoading, setPreviewLoading] = useState(false)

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
    setSubmitError('')
  }

  function handleFileSelect (event) {
    const selected = event.target.files?.[0] ?? null
    event.target.value = ''
    if (!selected) return

    const generation = ++readGenerationRef.current

    setImportResult(null)
    setSubmitError('')
    setFile(selected)
    setPreview(null)
    setPreviewLoading(true)

    if (!bankNameTouched) {
      setBankName(suggestBankNameFromFilename(selected.name))
    }

    if (selected.size > MAX_IMPORT_FILE_SIZE_BYTES) {
      setPreviewLoading(false)
      setSubmitError(`File is too large. The maximum import file size is ${MAX_FILE_SIZE_MB}MB.`)
      return
    }

    selected.text().then((text) => {
      if (readGenerationRef.current !== generation) return // superseded by a later file selection

      const parsed = parseAikenText(text)
      if (parsed.questions.length > MAX_IMPORT_QUESTION_BLOCKS) {
        setPreviewLoading(false)
        setSubmitError(
          `This file has ${parsed.questions.length} question blocks, which exceeds the ` +
          `${MAX_IMPORT_QUESTION_BLOCKS} limit per import. Split it into smaller files.`
        )
        return
      }

      setPreview(parsed)
      setPreviewLoading(false)
    }).catch(() => {
      if (readGenerationRef.current !== generation) return // superseded by a later file selection

      setPreviewLoading(false)
      setSubmitError('Could not read the selected file. Please try again.')
    })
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
  const hasPreview = Boolean(preview) && !preview.noQuestionsFound
  const canSubmit =
    Boolean(file) &&
    !previewLoading &&
    hasPreview &&
    validQuestions.length > 0 &&
    Boolean(trimmedBankName) &&
    Boolean(courseId)

  async function performImport () {
    setSubmitting(true)
    setSubmitError('')

    try {
      const result = await importQuestionBank(file, {
        courseId,
        bankName: trimmedBankName,
        offeringId: offeringId || undefined,
      })
      setImportResult({
        bankName: result.bank_name,
        questionCount: result.question_count,
        skipped: result.skipped || [],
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

    if (invalidCount > 0) {
      setConfirmSkipOpen(true)
      return
    }

    performImport()
  }

  function handleConfirmSkip () {
    setConfirmSkipOpen(false)
    performImport()
  }

  const submitLabel = invalidCount > 0
    ? `Import ${validQuestions.length} of ${totalCount} Questions`
    : `Import ${totalCount} Question${totalCount === 1 ? '' : 's'}`

  return (
    <div className={styles.panel}>
      <div className={styles.headingRow}>
        <button
          type="button"
          className={styles.sectionToggle}
          onClick={() => setCollapsed((value) => !value)}
          aria-expanded={!collapsed}
        >
          <span className={styles.chevron}>{collapsed ? '▸' : '▾'}</span>
          Create Question Bank
        </button>
        {!collapsed && preview && !preview.noQuestionsFound && (
          <p className={invalidCount > 0 ? styles.structuralErrorMessage : styles.readyMessage}>
            {invalidCount > 0 ? `✕ ${invalidCount} invalid` : '✓ All valid'}
          </p>
        )}
        {!collapsed && preview?.noQuestionsFound && (
          <p className={styles.structuralErrorMessage} role="alert">✕ No question blocks found</p>
        )}
      </div>

      {!collapsed && (
        <form onSubmit={handleSubmit} noValidate>
          <p className={styles.hint}>
            <span className={styles.glossaryTerm} tabIndex={0}>
              AIKEN format
              <span className={styles.glossaryTooltip} role="tooltip">
                Plain text (.txt). One question per block: the question text on its
                own line, options labelled "A.", "B.", … and a final "ANSWER: X" line
                naming the correct option. Blocks are separated by a blank line.
              </span>
            </span>
          </p>

          <div className={styles.fileStatusRow}>
            <label htmlFor="bank-import-file" className={styles.chooseButton}>
              {file ? 'Replace File' : 'Choose File'}
            </label>
            <input
              id="bank-import-file"
              type="file"
              accept=".txt,.aiken,text/plain"
              aria-label="Question bank AIKEN file"
              className={styles.hiddenInput}
              onChange={handleFileSelect}
              disabled={submitting || previewLoading}
            />
            {file ? (
              <span className={styles.fileChip}>
                <span className={styles.fileName} title={file.name}>{file.name}</span>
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
            ) : (
              <span className={styles.noFile}>No file selected</span>
            )}
            {previewLoading && <span className={styles.hint}>Reading file…</span>}

            <button
              type="submit"
              className={styles.submitButton}
              disabled={submitting || !canSubmit}
            >
              {submitting ? 'Importing…' : submitLabel}
            </button>
          </div>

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

          {hasPreview && (
            <div className={styles.previewSection}>
              <div className={styles.bankNameGroup}>
                <label className={styles.bankNameField}>
                  Bank name
                  <input
                    type="text"
                    value={bankName}
                    onChange={handleBankNameChange}
                    maxLength={200}
                    required
                    disabled={submitting}
                  />
                </label>
                <div className={styles.fieldErrorSlot} aria-live="polite">
                  {submitError && (
                    <p className={styles.error} role="alert">{submitError}</p>
                  )}
                </div>
              </div>

              {!courseId && (
                <p className={styles.hint}>Choose a course below to finish the import.</p>
              )}

              {selectorsSlot}

              <div className={styles.tableWrapper}>
                <div className={styles.tableScroll}>
                  <table className={styles.table}>
                    <colgroup>
                      <col className={styles.colQuestionNumber} />
                      <col className={styles.colQuestion} />
                      <col className={styles.colOptions} />
                      <col className={styles.colAnswer} />
                      <col className={styles.colIssues} />
                    </colgroup>
                    <thead>
                      <tr>
                        <th><div className={styles.thResizer}>Q#</div></th>
                        <th><div className={styles.thResizer}>Question</div></th>
                        <th><div className={styles.thResizer}>Options</div></th>
                        <th><div className={styles.thResizer}>Answer</div></th>
                        <th><div className={styles.thResizer}>Issues</div></th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.questions.map((question, questionIndex) => {
                        const isInvalid = question.issues.length > 0
                        return (
                          <tr key={question.row} className={isInvalid ? styles.invalidRow : undefined}>
                            <td>{questionIndex + 1}</td>
                            <td className={styles.questionCell}>{question.questionText || '—'}</td>
                            <td className={styles.optionsCell}>
                              {question.options.length === 0
                                ? '—'
                                : question.options.map((option, index) => (
                                  <React.Fragment key={`${index}-${option.label}`}>
                                    {index > 0 && ' / '}
                                    <span
                                      className={
                                        option.label === question.correctLabel
                                          ? styles.correctOption
                                          : undefined
                                      }
                                    >
                                      {option.label}. {option.text}
                                    </span>
                                  </React.Fragment>
                                ))}
                            </td>
                            <td>{question.correctLabel || '—'}</td>
                            <td className={isInvalid ? styles.issueCell : undefined}>
                              {isInvalid ? `Line ${question.row}: ${question.issues.join('; ')}` : '—'}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                <p className={styles.tableMeta}>
                  {totalCount} question{totalCount === 1 ? '' : 's'} detected · {invalidCount} invalid
                </p>
              </div>
            </div>
          )}
        </form>
      )}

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

      {importResult && (
        <div className={styles.resultBox} role="status">
          <div className={styles.resultHeader}>
            <p className={styles.successMessage}>
              Created "{importResult.bankName}" with {importResult.questionCount} question(s).
            </p>
            <button
              type="button"
              className={styles.removeButton}
              aria-label="Dismiss import result"
              onClick={() => setImportResult(null)}
            >
              ×
            </button>
          </div>
          {importResult.skipped.length > 0 && (
            <div className={styles.errorBox} role="alert">
              <strong>{importResult.skipped.length} question(s) skipped:</strong>
              <ul className={styles.errorList}>
                {importResult.skipped.map((skip) => (
                  <li key={`${skip.question_number}-${skip.message}`}>
                    Question {skip.question_number} (line {skip.row}): {skip.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
