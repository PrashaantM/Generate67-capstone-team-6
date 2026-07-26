import React, { useEffect, useState } from 'react'
import Modal from '../common/Modal'
import useQuestionBankExport from '../../hooks/useQuestionBankExport'
import { fetchQuestions } from '../../api/client'
import styles from './QuestionBankExportModal.module.css'

const FORMAT_LABELS = {
  aiken: 'AIKEN',
  blackboard: 'Blackboard',
  respondus: 'Respondus',
}

function countAikenSkips (questions) {
  return questions.filter(
    (question) => question.answer_options.filter((option) => option.is_correct).length !== 1
  ).length
}

export default function QuestionBankExportModal ({ open, onClose, bankId }) {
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
  } = useQuestionBankExport(bankId)

  const [previewQuestions, setPreviewQuestions] = useState(null)
  const [previewLoading, setPreviewLoading] = useState(false)

  useEffect(() => {
    if (!open) return

    let stale = false
    setPreviewLoading(true)
    fetchQuestions(bankId, statusFilter)
      .then((response) => {
        if (stale) return
        setPreviewQuestions(response.data)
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
  }, [open, bankId, statusFilter])

  const totalCount = previewQuestions?.length ?? 0
  const skippedCount = format === 'aiken' && previewQuestions ? countAikenSkips(previewQuestions) : 0
  const exportCount = totalCount - skippedCount

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Export Question Bank"
      footer={
        <div className={styles.footerActions}>
          <button type="button" className={styles.secondary} onClick={onClose} disabled={downloading}>
            Cancel
          </button>
          <button
            type="button"
            className={styles.primary}
            onClick={handleExport}
            disabled={downloading || previewLoading || totalCount === 0}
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
        <p className={styles.success} role="status">Export downloaded.</p>
      )}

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

      {format === 'respondus' && (
        <div className={styles.fieldGroup}>
          <label className={styles.label} htmlFor="export-extension-select">File type</label>
          <select
            id="export-extension-select"
            className={styles.select}
            value={extension}
            onChange={(event) => setExtension(event.target.value)}
          >
            <option value="txt">.txt</option>
            <option value="rtf">.rtf</option>
            <option value="docx">.docx</option>
            <option value="csv">.csv</option>
          </select>
        </div>
      )}

      <p className={styles.preview}>
        {previewLoading && 'Loading preview...'}
        {!previewLoading && totalCount === 0 && 'No questions match this selection.'}
        {!previewLoading && totalCount > 0 && skippedCount === 0 && (
          `${totalCount} question${totalCount === 1 ? '' : 's'} will be exported in ${FORMAT_LABELS[format]} format.`
        )}
        {!previewLoading && totalCount > 0 && skippedCount > 0 && (
          `${exportCount} of ${totalCount} questions will be exported in ${FORMAT_LABELS[format]} format` +
          ` — ${skippedCount} skipped (multiple correct answers not supported by AIKEN).`
        )}
      </p>
    </Modal>
  )
}
