import React, { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import Papa from "papaparse"
import { getBackendErrorMessage } from "../api/client"
import { getResultUploadHistory, uploadExamResults } from "../api/results"
import CsvPreviewTable from "../components/common/CsvPreviewTable"
import StatusBadge from "../components/common/StatusBadge"
import { validateCsvPreview } from "../utils/csvPreviewValidation"
import styles from "./ResultsUploadPage.module.css"

function formatUploadDate(uploadDate) {
  return new Date(uploadDate).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })
}

export default function ResultsUploadPage() {
  const navigate = useNavigate()

  const [examId, setExamId] = useState("")
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [isDragging, setIsDragging] = useState(false)
  const [uploadResult, setUploadResult] = useState(null)
  const [isUploading, setIsUploading] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")
  const [uploadHistory, setUploadHistory] = useState([])
  const [historyRefreshToken, setHistoryRefreshToken] = useState(0)
  const [fileInputKey, setFileInputKey] = useState(0)

  useEffect(() => {
    if (!examId) {
      setUploadHistory([])
      return
    }

    let cancelled = false

    getResultUploadHistory(Number(examId))
      .then((history) => {
        if (!cancelled) {
          setUploadHistory(history)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setUploadHistory([])
        }
      })

    return () => {
      cancelled = true
    }
  }, [examId, historyRefreshToken])

  function handleFileSelected(selectedFile) {
    setFile(selectedFile)
    setUploadResult(null)
    setErrorMessage("")

    if (!selectedFile) {
      setPreview(null)
      return
    }

    Papa.parse(selectedFile, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        setPreview({
          headers: results.meta.fields || [],
          rows: results.data,
          totalRowCount: results.data.length,
        })
      },
      error: () => {
        setPreview(null)
      },
    })
  }

  function handleDragOver(event) {
    event.preventDefault()
    setIsDragging(true)
  }

  function handleDragLeave(event) {
    event.preventDefault()
    setIsDragging(false)
  }

  function handleDrop(event) {
    event.preventDefault()
    setIsDragging(false)

    const droppedFile = event.dataTransfer.files?.[0]
    if (droppedFile) {
      handleFileSelected(droppedFile)
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()

    if (!examId || !file) {
      setErrorMessage("Please enter an exam ID and choose a CSV file.")
      return
    }

    try {
      setIsUploading(true)
      setErrorMessage("")
      setUploadResult(null)

      const result = await uploadExamResults(Number(examId), file)
      setUploadResult(result)
      setFile(null)
      setPreview(null)
      setFileInputKey((key) => key + 1)
    } catch (error) {
      setErrorMessage(
        getBackendErrorMessage(error, "Unable to upload results. Check the exam ID, variants, and CSV columns.")
      )
    } finally {
      setIsUploading(false)
      setHistoryRefreshToken((token) => token + 1)
    }
  }

  function handleAnalyze() {
    if (uploadResult?.analyze_url) {
      navigate(uploadResult.analyze_url)
    }
  }

  const validationChecks = preview
    ? validateCsvPreview(preview.headers, preview.totalRowCount)
    : []

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1>Result Upload</h1>
        <p>Upload CSV result files linked to exam variants.</p>
      </header>

      <div className={styles.grid}>
        <section className={styles.uploadCard}>
          <h2>Upload Results</h2>

          <form onSubmit={handleSubmit} className={styles.form}>
            <label>
              Exam ID
              <input
                type="number"
                value={examId}
                onChange={(event) => setExamId(event.target.value)}
                placeholder="Example: 1"
              />
            </label>

            <label
              className={`${styles.fileDrop} ${isDragging ? styles.fileDropActive : ""}`}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              <strong>Drop CSV file here or click to browse</strong>
              <small>
                q1...qN should contain selected answer labels, such as A, B, C,
                or D
              </small>
              <input
                key={fileInputKey}
                type="file"
                accept=".csv"
                onChange={(event) => handleFileSelected(event.target.files[0])}
              />
            </label>

            {file && <p className={styles.selectedFile}>Selected: {file.name}</p>}

            {preview && (
              <div className={styles.previewSection}>
                <CsvPreviewTable
                  headers={preview.headers}
                  rows={preview.rows}
                  totalRowCount={preview.totalRowCount}
                />
                <ul className={styles.checklist}>
                  {validationChecks.map((check) => (
                    <li
                      key={check.message}
                      className={check.ok ? styles.checkOk : styles.checkWarn}
                    >
                      {check.ok ? "✓" : "⚠"} {check.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {errorMessage && <p className={styles.error} role="alert">{errorMessage}</p>}

            <button type="submit" disabled={isUploading}>
              {isUploading ? "Processing..." : "Upload and Process"}
            </button>
          </form>

          {uploadResult && (
            <section className={styles.success}>
              <h3>Results processed successfully</h3>
              <p>
                <strong>File:</strong> {uploadResult.file_name}
              </p>
              <p>
                <strong>Status:</strong> {uploadResult.status}
              </p>
              <p>
                <strong>Students imported:</strong>{" "}
                {uploadResult.students_imported}
              </p>
              <p>
                <strong>Responses imported:</strong>{" "}
                {uploadResult.responses_imported}
              </p>

              <button type="button" onClick={handleAnalyze}>
                Analyze Results
              </button>
            </section>
          )}
        </section>

        <aside className={styles.sidePanel}>
          <section className={styles.infoCard}>
            <h2>Upload History</h2>
            {!examId && <p className={styles.infoCardText}>Enter an exam ID to see its upload history.</p>}
            {examId && uploadHistory.length === 0 && (
              <p className={styles.infoCardText}>No uploads yet for this exam.</p>
            )}
            {uploadHistory.length > 0 && (
              <table className={styles.historyTable}>
                <thead>
                  <tr>
                    <th>File Name</th>
                    <th>Uploaded At</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {uploadHistory.map((upload) => (
                    <tr key={upload.upload_id}>
                      <td>{upload.file_name}</td>
                      <td>{formatUploadDate(upload.upload_date)}</td>
                      <td>
                        <StatusBadge status={upload.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className={styles.infoCard}>
            <h2>CSV Format</h2>
            <pre>{`student_number,first_name,last_name,email,variant_label,q1,q2
100001,Asha,Patel,asha@example.com,1,A,B
100002,Noah,Lee,noah@example.com,2,C,D`}</pre>
            <p>
              Each row is one student: variant_label identifies which variant they took, followed by their answer to each question (q1…qN, one column per question).
            </p>
          </section>
        </aside>
      </div>
    </main>
  )
}
