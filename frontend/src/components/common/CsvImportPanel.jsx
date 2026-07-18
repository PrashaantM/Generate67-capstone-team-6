import React from 'react'
import styles from './CsvImportPanel.module.css'

export default function CsvImportPanel ({
  fileInputId,
  fileInputLabel,
  accept = '.csv,text/csv',
  file,
  onFileSelect,
  onRemoveFile,
  onCancel,
  onSubmit,
  submitting = false,
  submitLabel,
  submittingLabel = 'Importing…',
  canSubmit = true,
  disabled = false,
  children,
}) {
  function handleFileInputChange (event) {
    const selected = event.target.files?.[0] ?? null
    event.target.value = ''
    if (selected) onFileSelect(selected)
  }

  return (
    <form className={styles.panel} onSubmit={onSubmit} noValidate>
      <div className={styles.fileRow}>
        <div className={styles.fileControls}>
          <label
            htmlFor={fileInputId}
            className={`${styles.chooseButton} ${disabled || submitting ? styles.chooseButtonDisabled : ''}`}
          >
            {file ? 'Replace File' : 'Choose File'}
          </label>
          <input
            id={fileInputId}
            type="file"
            accept={accept}
            aria-label={fileInputLabel}
            className={styles.hiddenInput}
            onChange={handleFileInputChange}
            disabled={disabled || submitting}
          />
          {file ? (
            <span className={styles.fileChip}>
              <span className={styles.fileName} title={file.name}>{file.name}</span>
              <button
                type="button"
                className={styles.removeButton}
                aria-label="Remove selected file"
                onClick={onRemoveFile}
                disabled={disabled || submitting}
              >
                ×
              </button>
            </span>
          ) : (
            <span className={styles.noFile}>No file selected</span>
          )}
        </div>

        <div className={styles.submitControls}>
          {onCancel && (
            <button
              type="button"
              className={styles.cancelButton}
              onClick={onCancel}
              disabled={submitting}
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            className={styles.submitButton}
            disabled={disabled || submitting || !file || !canSubmit}
          >
            {submitting ? submittingLabel : submitLabel}
          </button>
        </div>
      </div>

      {children}
    </form>
  )
}
