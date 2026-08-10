import React from 'react'
import Tooltip from './Tooltip'
import styles from './CsvImportPanel.module.css'

export default function CsvImportPanel ({
  fileInputId,
  fileInputLabel,
  accept = '.csv,text/csv',
  heading,
  headerCenter,
  collapsed = false,
  file,
  onFileSelect,
  onRemoveFile,
  onCancel,
  cancelLabel = 'Cancel',
  onSubmit,
  submitting = false,
  submitLabel,
  submittingLabel = 'Importing…',
  canSubmit = true,
  submitEmphasized = false,
  disabled = false,
  chooseFileLabel = 'Choose File',
  replaceFileLabel = 'Replace File',
  children,
}) {
  function handleFileInputChange (event) {
    const selected = event.target.files?.[0] ?? null
    event.target.value = ''
    if (selected) onFileSelect(selected)
  }

  const chooseFileInput = (
    <input
      id={fileInputId}
      type="file"
      accept={accept}
      aria-label={fileInputLabel}
      className={styles.hiddenInput}
      onChange={handleFileInputChange}
      disabled={disabled || submitting}
    />
  )

  const chooseButtonLabel = (
    <label
      htmlFor={fileInputId}
      className={`${styles.chooseButton} ${disabled || submitting ? styles.chooseButtonDisabled : ''}`}
    >
      {file ? replaceFileLabel : chooseFileLabel}
    </label>
  )

  const submitButton = (
    <button
      type="submit"
      className={`${styles.submitButton} ${submitEmphasized ? styles.submitButtonEmphasized : ''}`}
      disabled={disabled || submitting || !file || !canSubmit}
    >
      {submitting ? submittingLabel : submitLabel}
    </button>
  )

  const fileStatus = file ? (
    <span className={styles.fileChip}>
      <Tooltip content={file.name}>
        <span className={styles.fileName}>{file.name}</span>
      </Tooltip>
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
  )

  const cancelButton = onCancel && (
    <button
      type="button"
      className={styles.cancelButton}
      onClick={onCancel}
      disabled={submitting}
    >
      {cancelLabel}
    </button>
  )

  if (heading && collapsed) {
    return (
      <div className={styles.panel}>
        <div className={styles.headingRow}>
          <div className={styles.heading}>{heading}</div>
        </div>
      </div>
    )
  }

  if (heading) {
    return (
      <form className={styles.panel} onSubmit={onSubmit} noValidate>
        <div className={styles.headingRow}>
          <div className={styles.heading}>{heading}</div>
          {headerCenter && <div className={styles.headerCenter}>{headerCenter}</div>}
          <div className={styles.submitControls}>
            {submitButton}
            {cancelButton}
          </div>
        </div>
        <div className={styles.fileStatusRow}>
          {chooseButtonLabel}
          {chooseFileInput}
          {fileStatus}
        </div>
        {children}
      </form>
    )
  }

  return (
    <form className={styles.panel} onSubmit={onSubmit} noValidate>
      <div className={styles.fileRow}>
        <div className={styles.fileControls}>
          {chooseButtonLabel}
          {chooseFileInput}
          {fileStatus}
        </div>

        <div className={styles.submitControls}>
          {cancelButton}
          {submitButton}
        </div>
      </div>

      {children}
    </form>
  )
}
