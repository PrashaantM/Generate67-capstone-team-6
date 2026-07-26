import { useEffect, useRef, useState } from "react"
import Papa from "papaparse"

import {
  getBackendErrorMessage,
  getBackendValidationSummary,
} from "../../api/client"
import { uploadExamResults } from "../../api/results"
import { validateCsvPreview } from "../../utils/csvPreviewValidation"
import CsvPreviewTable from "../common/CsvPreviewTable"
import CsvValidationSummary from "../common/CsvValidationSummary"
import ResultImportValidationSummary from "../common/ResultImportValidationSummary"
import styles from "./ExamResultsUpload.module.css"

export default function ExamResultsUpload({
  examId,
  examTitle,
  onAnalyze,
  onCancel,
}) {
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [isDragging, setIsDragging] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")
  const [uploadResult, setUploadResult] = useState(null)
  const [importSummary, setImportSummary] = useState(null)
  const [fileInputKey, setFileInputKey] = useState(0)
  const closeButtonRef = useRef(null)

  useEffect(() => {
    closeButtonRef.current?.focus()
  }, [])

  function handleFileSelected(selectedFile) {
    setFile(selectedFile ?? null)
    setPreview(null)
    setUploadResult(null)
    setImportSummary(null)
    setErrorMessage("")

    if (!selectedFile) return

    if (!selectedFile.name.toLowerCase().endsWith(".csv")) {
      setErrorMessage("Select a CSV file.")
      return
    }

    Papa.parse(selectedFile, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        setPreview({
          headers: results.meta.fields ?? [],
          rows: results.data,
          totalRowCount: results.data.length,
        })
      },
      error: () => {
        setErrorMessage("Unable to read this CSV file.")
      },
    })
  }

  function handleDrop(event) {
    event.preventDefault()
    setIsDragging(false)
    handleFileSelected(event.dataTransfer.files?.[0])
  }

  async function handleSubmit(event) {
    event.preventDefault()

    if (!file) {
      setErrorMessage("Choose a CSV file for this exam.")
      return
    }

    try {
      setIsUploading(true)
      setErrorMessage("")
      setUploadResult(null)
      setImportSummary(null)

      const result = await uploadExamResults(Number(examId), file)
      setUploadResult(result)
      setImportSummary(result.validation_summary ?? null)
      setFile(null)
      setPreview(null)
      setFileInputKey((key) => key + 1)
    } catch (error) {
      setImportSummary(getBackendValidationSummary(error))
      setErrorMessage(
        getBackendErrorMessage(
          error,
          "Unable to upload results. Check the variant labels, answer labels, and CSV columns."
        )
      )
    } finally {
      setIsUploading(false)
    }
  }

  const validationChecks = preview
    ? validateCsvPreview(preview.headers, preview.totalRowCount)
    : []
  const previewHasErrors = validationChecks.some(
    (check) => check.status === "error" || check.valid === false
  )

  return (
    <section
      className={styles.dialog}
      role="dialog"
      aria-modal="true"
      aria-labelledby="results-upload-title"
    >
      <header className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Results import</span>
          <h2 id="results-upload-title">Import Results</h2>
          {examTitle && <p>{examTitle}</p>}
        </div>
        <button
          ref={closeButtonRef}
          type="button"
          className={styles.closeButton}
          onClick={onCancel}
          disabled={isUploading}
          aria-label="Close results import"
        >
          ×
        </button>
      </header>

      <div className={styles.body}>
        {!uploadResult ? (
          <form onSubmit={handleSubmit} className={styles.form}>
            <p className={styles.instructions}>
              Upload student responses using the finalized variant labels. Multi-answer
              responses may use comma- or space-separated labels, such as
              <code>A, C, D</code>.
            </p>

            <label
              className={`${styles.fileDrop} ${
                isDragging ? styles.fileDropActive : ""
              }`}
              onDragOver={(event) => {
                event.preventDefault()
                setIsDragging(true)
              }}
              onDragLeave={(event) => {
                event.preventDefault()
                setIsDragging(false)
              }}
              onDrop={handleDrop}
            >
              <strong>Drop CSV file here or click to browse</strong>
              <small>
                Required student fields, variant reference, and q1…qN answer columns
              </small>
              <input
                key={fileInputKey}
                type="file"
                accept=".csv,text/csv"
                onChange={(event) =>
                  handleFileSelected(event.target.files?.[0])
                }
                disabled={isUploading}
              />
            </label>

            {file && (
              <p className={styles.selectedFile}>
                Selected: <strong>{file.name}</strong>
              </p>
            )}

            {preview && (
              <div className={styles.preview}>
                <CsvPreviewTable
                  headers={preview.headers}
                  rows={preview.rows}
                  totalRowCount={preview.totalRowCount}
                />
                <CsvValidationSummary checks={validationChecks} />
              </div>
            )}

            {errorMessage && (
              <p className={styles.error} role="alert">
                {errorMessage}
              </p>
            )}

            {importSummary && (
              <ResultImportValidationSummary
                summary={importSummary}
                title="Import validation summary"
              />
            )}

            <footer className={styles.actions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={onCancel}
                disabled={isUploading}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={styles.primaryButton}
                disabled={!file || isUploading || previewHasErrors}
              >
                {isUploading ? "Validating and processing…" : "Upload Results"}
              </button>
            </footer>
          </form>
        ) : (
          <div className={styles.success} role="status">
            <div className={styles.successIcon} aria-hidden="true">✓</div>
            <h3>Results processed successfully</h3>
            <p>
              <strong>{uploadResult.file_name}</strong> passed validation and is
              ready for analysis.
            </p>
            <dl className={styles.resultStats}>
              <div>
                <dt>Students imported</dt>
                <dd>{uploadResult.students_imported ?? 0}</dd>
              </div>
              <div>
                <dt>Responses imported</dt>
                <dd>{uploadResult.responses_imported ?? 0}</dd>
              </div>
            </dl>
            <ResultImportValidationSummary
              summary={uploadResult.validation_summary ?? importSummary}
              title="Import validation summary"
            />
            <footer className={styles.actions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={onCancel}
              >
                Close
              </button>
              <button
                type="button"
                className={styles.primaryButton}
                onClick={() => onAnalyze?.(uploadResult)}
              >
                Analyze Results
              </button>
            </footer>
          </div>
        )}
      </div>
    </section>
  )
}
