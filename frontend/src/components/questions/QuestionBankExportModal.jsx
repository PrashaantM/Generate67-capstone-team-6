import React, { useEffect, useState } from 'react'
import Modal from '../common/Modal'
import useQuestionBankExport from '../../hooks/useQuestionBankExport'
import { fetchQuestions } from '../../api/client'
import styles from './QuestionBankExportModal.module.css'

const FORMAT_LABELS = {
  aiken: 'AIKEN',
  blackboard: 'Blackboard',
  respondus: 'Respondus',
  printable: 'Printable (PDF/Docx)',
}

const EXTENSION_OPTIONS = {
  respondus: [
    ['txt', '.txt'],
    ['rtf', '.rtf'],
    ['docx', '.docx'],
    ['csv', '.csv'],
  ],
  printable: [
    ['pdf', '.pdf'],
    ['docx', '.docx'],
  ],
}

const FILL_IN_TYPES = new Set(['short_answer', 'cloze'])

function isFillInQuestion (question) {
  return FILL_IN_TYPES.has(question.question_type)
}

function countCorrectOptions (question) {
  return (question.answer_options || []).filter((option) => option.is_correct).length
}

function countAcceptedAnswers (question) {
  return (question.answer_options || []).filter(
    (option) => option.is_displayed === false && option.option_text
  ).length
}

// Mirror backend export builders (see is_export_supported): every format has a
// fill-in type code except AIKEN, whose ANSWER: line holds one option letter,
// so only AIKEN skips a written answer -- and it also skips multi-correct
// questions for the same reason. Printable includes every type and never skips.
//
// The fill-in capable formats still have something to skip. Blackboard's SR
// line and Respondus' Type: F block are both made of accepted answers, so a
// written question that has none stored is dropped by all three of them --
// counted as zero here, the preview promised to export questions the file
// then came back without.
function countExportSkips (questions, format) {
  if (format === 'printable') return 0

  if (format !== 'aiken') {
    return questions.filter(
      (question) =>
        isFillInQuestion(question) && countAcceptedAnswers(question) === 0
    ).length
  }

  return questions.filter(
    (question) => isFillInQuestion(question) || countCorrectOptions(question) !== 1
  ).length
}

function describeExportSkips (questions, format) {
  if (format === 'printable') return ''

  if (format !== 'aiken') {
    const unanswered = questions.filter(
      (question) =>
        isFillInQuestion(question) && countAcceptedAnswers(question) === 0
    ).length
    return unanswered > 0
      ? `${unanswered} short answer or fill in the blank (no accepted answers to export)`
      : ''
  }

  const fillInSkips = questions.filter(isFillInQuestion).length
  const multiSkips = questions.filter(
    (question) => !isFillInQuestion(question) && countCorrectOptions(question) !== 1
  ).length

  const parts = []
  if (fillInSkips > 0) {
    parts.push(
      `${fillInSkips} short answer or fill in the blank (not supported by AIKEN)`
    )
  }
  if (multiSkips > 0) {
    parts.push(
      `${multiSkips} with multiple correct answers (not supported by AIKEN)`
    )
  }
  return parts.join('; ')
}

export default function QuestionBankExportModal ({ open, onClose, bankIds, courseId, title, topSlot }) {
  const {
    format,
    setFormat,
    statusFilter,
    setStatusFilter,
    extension,
    setExtension,
    downloading,
    error,
    lastExported,
    handleExport,
  } = useQuestionBankExport(bankIds, courseId)

  const isBulk = bankIds.length > 1

  const [previewQuestions, setPreviewQuestions] = useState(null)
  const [previewLoading, setPreviewLoading] = useState(false)

  useEffect(() => {
    if (!open || bankIds.length === 0) return

    let stale = false
    setPreviewLoading(true)
    Promise.all(bankIds.map((bankId) => fetchQuestions(bankId, statusFilter)))
      .then((responses) => {
        if (stale) return
        setPreviewQuestions(responses.flatMap((response) => response.data))
      })
      .catch(() => {
        if (stale) return
        setPreviewQuestions(null)
      })
      .finally(() => {
        if (stale) return
        setPreviewLoading(false)
      })

    return () => { stale = true }
    // bankIds is compared by content (bankIds.join) since callers may pass a
    // freshly-mapped array each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, bankIds.join(','), statusFilter])

  const totalCount = previewQuestions?.length ?? 0
  const skippedCount = previewQuestions ? countExportSkips(previewQuestions, format) : 0
  const exportCount = totalCount - skippedCount
  const bankCountSuffix = isBulk ? ` across ${bankIds.length} question banks` : ''
  const skipReason = previewQuestions && skippedCount > 0
    ? describeExportSkips(previewQuestions, format)
    : ''

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title || (isBulk ? 'Export All Question Banks' : 'Export Question Bank')}
      footer={
        <div className={styles.footerActions}>
          <button type="button" className={styles.secondary} onClick={onClose} disabled={downloading}>
            Cancel
          </button>
          <button
            type="button"
            className={styles.primary}
            onClick={handleExport}
            disabled={downloading || previewLoading || totalCount === 0 || exportCount === 0}
          >
            {downloading ? 'Exporting...' : 'Confirm & Export'}
          </button>
        </div>
      }
    >
      {error && (
        <p className={styles.error} role="alert">{error}</p>
      )}
      {lastExported && !error && (
        <p className={styles.success} role="status">
          {isBulk ? 'Zip file downloaded.' : 'Export downloaded.'}
        </p>
      )}

      {topSlot}

      <div className={styles.fieldGroup}>
        <label className={styles.label} htmlFor="export-format-select">Format</label>
        <select
          id="export-format-select"
          className={styles.select}
          value={format}
          onChange={(event) => setFormat(event.target.value)}
        >
          <option value="aiken">AIKEN</option>
          <option value="blackboard">Blackboard</option>
          <option value="respondus">Respondus</option>
          <option value="printable">Printable (PDF/Docx)</option>
        </select>
      </div>

      <div className={styles.fieldGroup}>
        <label className={styles.label} htmlFor="export-status-select">Questions</label>
        <select
          id="export-status-select"
          className={styles.select}
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
        >
          <option value="active">Active only</option>
          <option value="archived">Archived only</option>
          <option value="all">All</option>
        </select>
      </div>

      {EXTENSION_OPTIONS[format] && (
        <div className={styles.fieldGroup}>
          <label className={styles.label} htmlFor="export-extension-select">File type</label>
          <select
            id="export-extension-select"
            className={styles.select}
            value={extension}
            onChange={(event) => setExtension(event.target.value)}
          >
            {EXTENSION_OPTIONS[format].map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
      )}

      {isBulk && (
        <p className={styles.preview}>
          Every bank with at least one exportable question will be downloaded together as one zip file. Empty banks are skipped.
        </p>
      )}

      <p className={styles.preview}>
        {previewLoading && 'Loading preview...'}
        {!previewLoading && totalCount === 0 && 'No questions match this selection.'}
        {!previewLoading && totalCount > 0 && skippedCount === 0 && (
          `${totalCount} question${totalCount === 1 ? '' : 's'} will be exported in ${FORMAT_LABELS[format]} format${bankCountSuffix}.`
        )}
        {!previewLoading && totalCount > 0 && skippedCount > 0 && (
          `${exportCount} of ${totalCount} questions will be exported in ${FORMAT_LABELS[format]} format${bankCountSuffix}` +
          ` — ${skippedCount} skipped (${skipReason}).`
        )}
      </p>
    </Modal>
  )
}
