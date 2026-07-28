import React, { useEffect, useMemo, useRef, useState } from 'react'
import mammoth from 'mammoth'
import { importQuestionBank } from '../../api/question_bank'
import { getBackendErrorMessage } from '../../api/client'
import {
  MAX_IMPORT_FILE_SIZE_BYTES,
  MAX_IMPORT_QUESTION_BLOCKS,
  parseAikenText,
  suggestBankNameFromFilename,
} from '../../utils/aikenParser'
import { parseBlackboardText } from '../../utils/blackboardParser'
import { parseRespondusText, renumberQuestionsByPosition } from '../../utils/respondusParser'
import { parseRespondusCsvText } from '../../utils/respondusCsvParser'
import { rtfToPlainText } from '../../utils/rtfText'
import { detectImportFormat, getRespondusExtensionCategory } from '../../utils/importFormat'
import Modal from '../common/Modal'
import Tooltip from '../common/Tooltip'
import DifficultySelector from './DifficultySelector'
import styles from './QuestionBankImportPanel.module.css'

const MAX_FILE_SIZE_MB = Math.round(MAX_IMPORT_FILE_SIZE_BYTES / (1024 * 1024))

const DEFAULT_DIFFICULTY = 'medium'

// Mirrors DOC_UNSUPPORTED_MESSAGE in backend/app/parsers/respondus_binary.py.
const DOC_UNSUPPORTED_MESSAGE = (
  'Legacy .doc files are not supported. Please save the file as .docx or ' +
  '.txt and try again.'
)

const MANUAL_FORMAT_OPTIONS = [
  { value: 'aiken', label: 'AIKEN' },
  { value: 'blackboard', label: 'Blackboard' },
  { value: 'respondus', label: 'Respondus' },
]

function importQuestionTypeLabel (questionType) {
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
      return 'Multiple choice'
    default:
      return '—'
  }
}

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
  // Renders without its own heading/collapse toggle and outer card chrome,
  // for embedding inside a container (e.g. a tab panel) that already
  // supplies both. Content is always shown in this mode.
  bare = false,
  // Keeps the submit button continuously pulsing instead of just once when
  // courseId first gets picked -- for pages where courseId is fixed from
  // the start (e.g. a course-scoped route) and that pick-moment pulse would
  // otherwise never fire.
  alwaysHighlightSubmit = false,
  onImported,
}) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed)
  const isCollapsed = bare ? false : collapsed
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

  // Bumped on every file selection so an in-flight read from a superseded
  // file can recognize it's stale and skip applying its result.
  const readGenerationRef = useRef(0)

  // Briefly pulses the submit button to draw the eye to what's now
  // unblocked -- not a persistent state, so it clears itself on a timer
  // after the same few seconds either way. Normally that's the moment
  // courseId first becomes set (the user just picked a course); on pages
  // with no course picker (alwaysHighlightSubmit, courseId fixed from the
  // start), there's no such transition, so it fires once the file finishes
  // parsing into a preview instead.
  const highlightTrigger = alwaysHighlightSubmit
    ? Boolean(preview) && !preview?.noQuestionsFound
    : Boolean(courseId)
  const [highlightPulse, setHighlightPulse] = useState(false)
  const prevHighlightTriggerRef = useRef(highlightTrigger)
  useEffect(() => {
    const had = prevHighlightTriggerRef.current
    prevHighlightTriggerRef.current = highlightTrigger
    if (!had && highlightTrigger) {
      setHighlightPulse(true)
      const timer = setTimeout(() => setHighlightPulse(false), 2500)
      return () => clearTimeout(timer)
    }
  }, [highlightTrigger])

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
  }

  function handleFileSelect (event) {
    const selected = event.target.files?.[0] ?? null
    event.target.value = ''
    if (!selected) return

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

    if (selected.size > MAX_IMPORT_FILE_SIZE_BYTES) {
      setPreviewLoading(false)
      setSubmitError(`File is too large. The maximum import file size is ${MAX_FILE_SIZE_MB}MB.`)
      return
    }

    if (category === 'doc') {
      setPreviewLoading(false)
      setSubmitError(DOC_UNSUPPORTED_MESSAGE)
      return
    }

    const readPromise = category === 'docx'
      ? selected.arrayBuffer()
        .then((buffer) => mammoth.extractRawText({ arrayBuffer: buffer }))
        .then((result) => result.value)
      : selected.text()

    readPromise.then((text) => {
      if (readGenerationRef.current !== generation) return // superseded by a later file selection

      let parsed
      if (category === 'csv') {
        parsed = { ...parseRespondusCsvText(text), positionIsLine: false }
      } else if (category === 'rtf' || category === 'docx') {
        const plainText = category === 'rtf' ? rtfToPlainText(text) : text
        const result = parseRespondusText(plainText)
        parsed = {
          questions: renumberQuestionsByPosition(result.questions),
          noQuestionsFound: result.noQuestionsFound,
          positionIsLine: false,
        }
      } else {
        // An empty file has no signal for any format -- there's nothing to
        // disambiguate, so skip the picker and let AIKEN's own "no question
        // blocks found" handling produce the result, same as before.
        const format = text.trim() ? detectImportFormat(text) : 'aiken'
        if (format === 'unknown') {
          setFormatUnknown(true)
          setManualFormat(null)
          setPendingFileText(text)
          setPreviewLoading(false)
          return
        }
        const result = format === 'blackboard'
          ? parseBlackboardText(text)
          : format === 'respondus'
            ? parseRespondusText(text)
            : parseAikenText(text)
        parsed = { ...result, positionIsLine: true }
      }

      applyParsedPreview(parsed)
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

  // The user picked a format manually because client-side detection came
  // back ambiguous (see formatUnknown) -- (re-)generate the preview with
  // the chosen parser. Picking again (changing their mind) simply re-runs
  // this against the same stored file text.
  function handleManualFormatSelect (format) {
    setManualFormat(format)
    const result = format === 'blackboard'
      ? parseBlackboardText(pendingFileText)
      : format === 'respondus'
        ? parseRespondusText(pendingFileText)
        : parseAikenText(pendingFileText)
    applyParsedPreview({ ...result, positionIsLine: true })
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
        offeringId: offeringId || undefined,
        format: formatUnknown ? manualFormat : undefined,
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

  const submitButtonClassName = highlightPulse
    ? `${styles.submitButton} ${styles.submitButtonHighlight}`
    : styles.submitButton

  return (
    <div className={bare ? styles.panelBare : styles.panel}>
      {!bare && (
        <div className={styles.headingRow}>
          <div className={styles.headingSide}>
            <button
              type="button"
              className={styles.sectionToggle}
              onClick={() => setCollapsed((value) => !value)}
              aria-expanded={!collapsed}
            >
              <span className={styles.chevron}>{collapsed ? '▸' : '▾'}</span>
              Create Question Bank
            </button>
          </div>
          <div className={styles.headingCenter}>
            {!collapsed && preview && !preview.noQuestionsFound && (
              <p className={invalidCount > 0 ? styles.structuralErrorMessage : styles.readyMessage}>
                {invalidCount > 0 ? `✕ ${invalidCount} invalid` : '✓ All valid! Set difficulty per question below if needed.'}
              </p>
            )}
            {!collapsed && preview?.noQuestionsFound && (
              <p className={styles.structuralErrorMessage} role="alert">✕ No question blocks found</p>
            )}
          </div>
          <div className={styles.headingSide} />
        </div>
      )}

      {bare && preview && !preview.noQuestionsFound && (
        <p className={invalidCount > 0 ? styles.structuralErrorMessage : styles.readyMessage}>
          {invalidCount > 0 ? `✕ ${invalidCount} invalid` : '✓ All valid! Set difficulty per question below if needed.'}
        </p>
      )}
      {bare && preview?.noQuestionsFound && (
        <p className={styles.structuralErrorMessage} role="alert">✕ No question blocks found</p>
      )}

      {!isCollapsed && (
        <form onSubmit={handleSubmit} noValidate>
          <p className={styles.hint}>
            <Tooltip
              content={'Plain text (.txt). One question per block: the question text on its ' +
                'own line, options labelled "A.", "B.", … and a final "ANSWER: X" line ' +
                'naming the correct option. Blocks are separated by a blank line.'}
            >
              <span className={styles.glossaryTerm} tabIndex={0}>
                AIKEN format
              </span>
            </Tooltip>
            {' · '}
            <Tooltip
              content={'Plain text, tab-delimited. One question per line, starting with a type ' +
                'code: MC or MA followed by the question text and option/correct-incorrect ' +
                'pairs; TF followed by the question text and true/false; or FIB / Type: F / FB ' +
                'for short-answer and fill-in-the-blank with accepted answers. The format is ' +
                'detected automatically — no need to choose it.'}
            >
              <span className={styles.glossaryTerm} tabIndex={0}>
                Blackboard format
              </span>
            </Tooltip>
            {' · '}
            <Tooltip
              content={'Plain text (.txt), CSV (.csv), or Word (.rtf/.docx). Each question starts ' +
                'with a number ("1.") followed by the question text, and options labelled ' +
                '"A.", "B.", … A correct option is marked with a "*" directly before its ' +
                'letter (e.g. "*B."), or listed in a trailing "Answers:" section. Type F / ' +
                'fill-in-the-blank lines are also accepted for short-answer/cloze. The ' +
                'format is detected automatically — no need to choose it.'}
            >
              <span className={styles.glossaryTerm} tabIndex={0}>
                Respondus format
              </span>
            </Tooltip>
          </p>

          <div className={styles.fileStatusRow}>
            <label htmlFor="bank-import-file" className={styles.chooseButton}>
              {file ? 'Replace File' : 'Choose File'}
            </label>
            <input
              id="bank-import-file"
              type="file"
              accept=".txt,.aiken,.tsv,.csv,.rtf,.doc,.docx,text/plain,text/tab-separated-values,text/csv,application/rtf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              aria-label="Question bank import file"
              className={styles.hiddenInput}
              onChange={handleFileSelect}
              disabled={submitting || previewLoading}
            />
            {file ? (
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
            ) : (
              <span className={styles.noFile}>No file selected</span>
            )}
            {previewLoading && <span className={styles.hint}>Reading file…</span>}
          </div>

          {(fileFormatCategory === 'rtf' || fileFormatCategory === 'doc' || fileFormatCategory === 'docx') && (
            <p className={styles.hint} role="note">
              Formatting such as bold, italics, and embedded images is not preserved
              when importing a {fileFormatCategory.toUpperCase()} file.
            </p>
          )}

          {formatUnknown && (
            <div className={styles.noteBox} role="alert">
              <strong>Could not automatically detect this file&apos;s format.</strong>
              <p className={styles.manualFormatPrompt}>
                Please choose the format that matches this file:
              </p>
              <div
                className={styles.manualFormatChoices}
                role="radiogroup"
                aria-label="Select the import format"
              >
                {MANUAL_FORMAT_OPTIONS.map((option) => (
                  <label key={option.value} className={styles.manualFormatOption}>
                    <input
                      type="radio"
                      name="manual-format"
                      value={option.value}
                      checked={manualFormat === option.value}
                      onChange={() => handleManualFormatSelect(option.value)}
                      disabled={submitting}
                    />
                    {option.label}
                  </label>
                ))}
              </div>
            </div>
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
                  <div className={styles.fieldErrorSlot} aria-live="polite">
                    {submitError && (
                      <p className={styles.error} role="alert">{submitError}</p>
                    )}
                  </div>
                </label>
                <div className={styles.difficultyAndSubmitRow}>
                  <label className={styles.bankNameField}>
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

                  {!selectorsSlot && (
                    <button
                      type="submit"
                      className={submitButtonClassName}
                      disabled={submitting || !canSubmit}
                    >
                      {submitting ? 'Importing…' : submitLabel}
                    </button>
                  )}
                </div>
              </div>

              <div className={styles.tableWrapper}>
                <div className={styles.tableScroll}>
                  <table className={styles.table}>
                    <colgroup>
                      <col className={styles.colQuestionNumber} />
                      <col className={styles.colType} />
                      <col className={styles.colQuestion} />
                      <col className={styles.colOptions} />
                      <col className={styles.colAnswer} />
                      <col className={styles.colDifficulty} />
                      <col className={styles.colIssues} />
                    </colgroup>
                    <thead>
                      <tr>
                        <th><div className={styles.thResizer}>Q#</div></th>
                        <th><div className={styles.thResizer}>Type</div></th>
                        <th><div className={styles.thResizer}>Question</div></th>
                        <th><div className={styles.thResizer}>Options</div></th>
                        <th><div className={styles.thResizer}>Answer</div></th>
                        <th><div className={styles.thResizer}>Difficulty</div></th>
                        <th><div className={styles.thResizer}>Issues</div></th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.questions.map((question, questionIndex) => {
                        const isInvalid = question.issues.length > 0
                        const hasWarning = !isInvalid && question.warnings?.length > 0
                        const questionNumber = questionIndex + 1
                        const isFillIn = (question.acceptedAnswers?.length > 0)
                          || question.questionType === 'short_answer'
                          || question.questionType === 'cloze'
                        return (
                          <tr
                            key={question.row}
                            className={
                              isInvalid
                                ? styles.invalidRow
                                : hasWarning
                                  ? styles.warningRow
                                  : undefined
                            }
                          >
                            <td>{questionNumber}</td>
                            <td className={styles.typeCell}>
                              {importQuestionTypeLabel(question.questionType)}
                            </td>
                            <td className={styles.questionCell}>{question.questionText || '—'}</td>
                            <td className={styles.optionsCell}>
                              {isFillIn
                                ? '—'
                                : question.options.length === 0
                                  ? '—'
                                  : question.options.map((option, index) => (
                                    <React.Fragment key={`${index}-${option.label}`}>
                                      {index > 0 && ' / '}
                                      <span
                                        className={
                                          question.correctLabels.includes(option.label)
                                            ? styles.correctOption
                                            : undefined
                                        }
                                      >
                                        {option.label}. {option.text}
                                      </span>
                                    </React.Fragment>
                                  ))}
                            </td>
                            <td>
                              {isFillIn
                                ? (question.acceptedAnswers?.length > 0
                                  ? question.acceptedAnswers.map((entry, index) => (
                                    <React.Fragment key={`${index}-${entry.text}`}>
                                      {index > 0 && ' / '}
                                      <span className={styles.correctOption}>
                                        {entry.blankKey
                                          ? `${entry.blankKey}: ${entry.text}`
                                          : entry.text}
                                      </span>
                                    </React.Fragment>
                                  ))
                                  : '—')
                                : question.correctLabels.length > 0
                                  ? question.correctLabels.join(', ')
                                  : '—'}
                            </td>
                            <td>
                              <DifficultySelector
                                value={difficultyForRow(questionNumber)}
                                onChange={(value) => handleRowDifficultyChange(questionNumber, value)}
                                disabled={submitting || isInvalid}
                                ariaLabel={`Difficulty for question ${questionNumber}`}
                                compact
                              />
                            </td>
                            <td
                              className={
                                isInvalid
                                  ? styles.issueCell
                                  : hasWarning
                                    ? styles.warningCell
                                    : undefined
                              }
                            >
                              {isInvalid
                                ? `${preview.positionIsLine ? `Line ${question.row}: ` : ''}${question.issues.join('; ')}`
                                : hasWarning
                                  ? question.warnings.join('; ')
                                  : '—'}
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

              {selectorsSlot && (
              <div className={styles.importFooter}>
                {selectorsSlot}

                <button
                  type="submit"
                  className={submitButtonClassName}
                  disabled={submitting || !canSubmit}
                >
                  {submitting ? 'Importing…' : submitLabel}
                </button>
              </div>
              )}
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
                    Question {skip.question_number}
                    {importResult.positionIsLine ? ` (line ${skip.row})` : ''}: {skip.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {importResult.warnings.length > 0 && (
            <div className={styles.errorBox} role="status">
              <strong>{importResult.warnings.length} question(s) imported with a warning:</strong>
              <ul className={styles.errorList}>
                {importResult.warnings.map((warning) => (
                  <li key={`${warning.question_number}-${warning.message}`}>
                    Question {warning.question_number}
                    {importResult.positionIsLine ? ` (line ${warning.row})` : ''}: {warning.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {importResult.fileWarnings.length > 0 && (
            <div className={styles.noteBox} role="status">
              <strong>Note:</strong>
              <ul className={styles.errorList}>
                {importResult.fileWarnings.map((warning) => (
                  <li key={`${warning.row}-${warning.message}`}>{warning.message}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
