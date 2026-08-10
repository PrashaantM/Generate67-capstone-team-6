import React, { useState } from 'react'
import { downloadOriginalExport, getBackendErrorMessage } from '../../api/client'
import styles from './ExamExportPanel.module.css'

// Reuses ExamExportPanel's own CSS module -- same visual language (panel/
// field/actions/alert classes), just a format picker instead of a variant
// picker since there's no variant involved in downloading the original exam.
export default function ExamOriginalExportPanel ({ examId }) {
  const [format, setFormat] = useState('pdf')
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState('')
  const [downloadedFormat, setDownloadedFormat] = useState(null)

  function updateFormat (value) {
    setFormat(value)
    setDownloadedFormat(null)
  }

  async function handleDownload () {
    if (downloading || !examId) return
    setDownloading(true)
    setError('')
    setDownloadedFormat(null)
    try {
      await downloadOriginalExport(examId, format)
      setDownloadedFormat(format)
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Unable to download the original exam.'))
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className={styles.panel}>
      {error && <div className={styles.alertError}>{error}</div>}
      {downloadedFormat && !error && (
        <div className={styles.alertSuccess}>{downloadedFormat.toUpperCase()} downloaded.</div>
      )}

      <div className={styles.fieldGroup}>
        <label className={styles.label} htmlFor="export-original-format-select">
          Format
        </label>
        <select
          id="export-original-format-select"
          className={styles.select}
          value={format}
          onChange={event => updateFormat(event.target.value)}
          disabled={!examId}
        >
          <option value="pdf">PDF</option>
          <option value="docx">DOCX</option>
        </select>
      </div>

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.btnPdf}
          disabled={!examId || downloading}
          onClick={handleDownload}
        >
          {downloading ? 'Generating...' : `Download Original Exam (${format.toUpperCase()})`}
        </button>
      </div>
    </div>
  )
}
