import React, { useMemo, useState } from 'react'
import { importQuestionBank } from '../../api/question_bank'
import { getBackendErrorMessage } from '../../api/client'
import { parseAikenText, suggestBankNameFromFilename } from '../../utils/aikenParser'
import styles from './QuestionBankImportPanel.module.css'

// Shared AIKEN question bank import flow: choose file -> preview -> confirm & import.
// An import always creates a brand new question bank.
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
  fileButtonExtra,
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
  const [rowErrors, setRowErrors] = useState([])
  const [successMessage, setSuccessMessage] = useState('')

  function resetImportState () {
    setFile(null)
    setPreview(null)
    setBankName('')
    setBankNameTouched(false)
    setSubmitError('')
    setRowErrors([])
  }

  function handleFileSelect (event) {
    const selected = event.target.files?.[0] ?? null
    event.target.value = ''
    if (!selected) return

    setSuccessMessage('')
    setSubmitError('')
    setRowErrors([])
    setFile(selected)

    if (!bankNameTouched) {
      setBankName(suggestBankNameFromFilename(selected.name))
    }

    selected.text().then((text) => {
      const { questions, errors } = parseAikenText(text)
      setPreview({ questions, errors })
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
  const hasParseErrors = Boolean(preview?.errors?.length)
  const hasQuestions = Boolean(preview?.questions?.length)
  const canSubmit =
    Boolean(file) &&
    hasQuestions &&
    !hasParseErrors &&
    Boolean(trimmedBankName) &&
    Boolean(courseId)

  async function handleSubmit (event) {
    event.preventDefault()
    if (!canSubmit || submitting) return

    setSubmitting(true)
    setSubmitError('')
    setRowErrors([])
    setSuccessMessage('')

    try {
      const result = await importQuestionBank(file, {
        courseId,
        bankName: trimmedBankName,
        offeringId: offeringId || undefined,
      })
      setSuccessMessage(`Created "${result.bank_name}" with ${result.question_count} question(s).`)
      resetImportState()
      onImported?.(result)
    } catch (requestError) {
      const data = requestError.response?.data
      if (Array.isArray(data?.errors)) {
        setRowErrors(data.errors)
      } else {
        setSubmitError(getBackendErrorMessage(requestError, 'Question bank import failed.'))
      }
    } finally {
      setSubmitting(false)
    }
  }

  const questionCountLabel = useMemo(() => {
    if (!preview) return null
    const count = preview.questions.length
    return `${count} question${count === 1 ? '' : 's'} parsed`
  }, [preview])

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
        {!collapsed && preview && !hasParseErrors && hasQuestions && (
          <p className={styles.readyMessage}>{'✓ ' + questionCountLabel}</p>
        )}
        {!collapsed && preview && hasParseErrors && (
          <p className={styles.structuralErrorMessage} role="alert">
            {`✕ ${preview.errors.length} issue(s) found in the file`}
          </p>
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
            <div className={styles.fileControlsColumn}>
              <label htmlFor="bank-import-file" className={styles.chooseButton}>
                {file ? 'Replace File' : 'Choose File'}
              </label>
              {fileButtonExtra}
            </div>
            <input
              id="bank-import-file"
              type="file"
              accept=".txt,.aiken,text/plain"
              aria-label="Question bank AIKEN file"
              className={styles.hiddenInput}
              onChange={handleFileSelect}
              disabled={submitting}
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

            <button
              type="submit"
              className={styles.submitButton}
              disabled={submitting || !canSubmit}
            >
              {submitting ? 'Importing…' : 'Confirm & Import'}
            </button>
          </div>

          {successMessage && (
            <p className={styles.successMessage} role="status">{successMessage}</p>
          )}

          {rowErrors.length > 0 && (
            <div className={styles.errorBox} role="alert">
              <strong>Import failed. Nothing was created:</strong>
              <ul className={styles.errorList}>
                {rowErrors.map((rowError) => (
                  <li key={`${rowError.row}-${rowError.message}`}>
                    {rowError.row > 0 ? `Line ${rowError.row}: ` : ''}{rowError.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {preview && (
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

              {hasParseErrors && (
                <div className={styles.errorBox} role="alert">
                  <strong>This file could not be fully parsed. Nothing will be imported:</strong>
                  <ul className={styles.errorList}>
                    {preview.errors.map((parseError) => (
                      <li key={`${parseError.row}-${parseError.message}`}>
                        Line {parseError.row}: {parseError.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {!hasParseErrors && hasQuestions && !courseId && (
                <p className={styles.hint}>Choose a course below to finish the import.</p>
              )}

              {!hasParseErrors && hasQuestions && selectorsSlot}

              {!hasParseErrors && hasQuestions && (
                <ol className={styles.questionList}>
                  {preview.questions.map((question, index) => (
                    <li key={question.row} className={styles.questionItem}>
                      <p className={styles.questionText}>
                        <span className={styles.questionNumber}>Q{index + 1}</span>
                        <span>{question.questionText}</span>
                      </p>
                      <ul className={styles.optionList}>
                        {question.options.map((option) => (
                          <li
                            key={option.label}
                            className={
                              option.label === question.correctLabel ? styles.correctOption : undefined
                            }
                          >
                            {option.label}. {option.text}
                            {option.label === question.correctLabel && ' (correct)'}
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
        </form>
      )}
    </div>
  )
}
