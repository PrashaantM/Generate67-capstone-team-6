import React, { useEffect, useMemo, useState } from "react"
import { useLocation, useNavigate, useParams } from "react-router-dom"
import Papa from "papaparse"
import { fetchExam } from "../api/exams"
import { getBackendErrorMessage, getBackendValidationSummary } from "../api/client"
import { getResultUploadHistory, uploadExamResults } from "../api/results"
import CsvPreviewTable from "../components/common/CsvPreviewTable"
import CsvValidationSummary from "../components/common/CsvValidationSummary"
import ResultImportValidationSummary from "../components/common/ResultImportValidationSummary"
import StatusBadge from "../components/common/StatusBadge"
import { useSetPageMeta } from "../components/Layout"
import { useAuth } from "../context/AuthContext"
import { validateCsvPreview } from "../utils/csvPreviewValidation"
import styles from "./ResultsUploadPage.module.css"

function formatUploadDate(uploadDate) {
  return new Date(uploadDate).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true })
}

function formatOffering(exam, stateOffering) {
  if (typeof stateOffering === "string" && stateOffering.trim()) {
    return stateOffering.trim()
  }

  const course = exam?.course_name || exam?.course_code
  const section = exam?.offering_section || exam?.section
  const term = exam?.offering_term || exam?.term
  const year = exam?.offering_year || exam?.year
  const termAndYear = term && year ? `${term} ${year}` : term || year

  return [
    course,
    section ? `Section ${section}` : null,
    termAndYear,
  ]
    .filter(Boolean)
    .join(" · ")
}

export default function ResultsUploadPage() {
  const { examId } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { role } = useAuth() || {}
  const canUpload = role !== "ta"
  const [exam, setExam] = useState(null)
  const [examLoading, setExamLoading] = useState(Boolean(examId))
  const [contextError, setContextError] = useState("")
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [isDragging, setIsDragging] = useState(false)
  const [uploadResult, setUploadResult] = useState(null)
  const [importSummary, setImportSummary] = useState(null)
  const [isUploading, setIsUploading] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")
  const [uploadHistory, setUploadHistory] = useState([])
  const [historyRefreshToken, setHistoryRefreshToken] = useState(0)
  const [fileInputKey, setFileInputKey] = useState(0)

  useEffect(() => {
    if (!examId) {
      setExamLoading(false)
      setContextError("Choose an exam before opening results upload.")
      return
    }
    let cancelled = false
    setExamLoading(true)
    setContextError("")
    fetchExam(examId)
      .then((data) => {
        if (cancelled) return
        if (data.status !== "completed" && data.status !== "analytics_available") {
          setContextError("Results can only be uploaded for a completed exam.")
          setExam(null)
          return
        }
        setExam(data)
      })
      .catch((error) => {
        if (cancelled) return
        setExam(null)
        setContextError(getBackendErrorMessage(error, "Unable to load the selected exam. Return to Exams and choose it again."))
      })
      .finally(() => { if (!cancelled) setExamLoading(false) })
    return () => { cancelled = true }
  }, [examId])

  useEffect(() => {
    if (!exam?.exam_id) { setUploadHistory([]); return }
    let cancelled = false
    getResultUploadHistory(exam.exam_id)
      .then((history) => { if (!cancelled) setUploadHistory(history) })
      .catch(() => { if (!cancelled) setUploadHistory([]) })
    return () => { cancelled = true }
  }, [exam?.exam_id, historyRefreshToken])

  const offeringLabel = useMemo(
    () => formatOffering(exam, location.state?.offering),
    [exam, location.state]
  )

  const uploadOrigin = location.state?.uploadOrigin === "exam-list"
    ? "exam-list"
    : "exam-detail"
  const returnToExams = !examId || uploadOrigin === "exam-list"
  const backTo = returnToExams ? "/exams" : `/exams/${examId}`
  const backLabel = returnToExams ? "Back to Exams" : "Back to Exam Details"

  useSetPageMeta({
    title: "Result Upload",
    hideSidebar: true,
  })

  function handleFileSelected(selectedFile) {
    setFile(selectedFile); setUploadResult(null); setImportSummary(null); setErrorMessage("")
    if (!selectedFile) { setPreview(null); return }
    Papa.parse(selectedFile, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => setPreview({ headers: results.meta.fields || [], rows: results.data, totalRowCount: results.data.length }),
      error: () => setPreview(null),
    })
  }

  function handleDragOver(event) { event.preventDefault(); setIsDragging(true) }
  function handleDragLeave(event) { event.preventDefault(); setIsDragging(false) }
  function handleDrop(event) { event.preventDefault(); setIsDragging(false); const droppedFile = event.dataTransfer.files?.[0]; if (droppedFile) handleFileSelected(droppedFile) }

  async function handleSubmit(event) {
    event.preventDefault()
    if (!exam?.exam_id || !file) { setErrorMessage("Choose a CSV file for the selected exam."); return }
    try {
      setIsUploading(true); setErrorMessage(""); setUploadResult(null); setImportSummary(null)
      const result = await uploadExamResults(exam.exam_id, file)
      setUploadResult(result)
      setImportSummary(result.validation_summary || null)
      setFile(null); setPreview(null); setFileInputKey((key) => key + 1)
    } catch (error) {
      setImportSummary(getBackendValidationSummary(error))
      setErrorMessage(getBackendErrorMessage(error, "Unable to upload results. Check the selected exam, variant labels, and CSV columns."))
    } finally {
      setIsUploading(false); setHistoryRefreshToken((token) => token + 1)
    }
  }

  const validationChecks = preview ? validateCsvPreview(preview.headers, preview.totalRowCount) : []
  if (examLoading) return <main className={styles.page}>Loading selected exam…</main>
  if (contextError || !exam) {
    return (
      <main className={styles.page}>
        <header className={styles.header}>
          <button
            type="button"
            className={styles.backButton}
            onClick={() => navigate(backTo)}
          >
            <span aria-hidden="true">←</span>
            {backLabel}
          </button>
          <h1>Result Upload</h1>
        </header>
        <section className={styles.uploadCard}>
          <p className={styles.error} role="alert">
            {contextError || "Choose an exam before opening results upload."}
          </p>
          <button type="button" onClick={() => navigate("/exams")}>
            Choose an Exam
          </button>
        </section>
      </main>
    )
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <button
          type="button"
          className={styles.backButton}
          onClick={() => navigate(backTo)}
        >
          <span aria-hidden="true">←</span>
          {backLabel}
        </button>
        <h1>{canUpload ? "Result Upload" : "Exam Results"}</h1>
        <p>{canUpload ? "Upload a CSV of student answers for the selected exam so they can be graded against its finalized variants and turned into analysis." : "View processed result uploads for this assigned exam."}</p>
      </header>
      <section className={styles.uploadCard} aria-labelledby="selected-exam-heading">
        <h2 id="selected-exam-heading">Selected Exam</h2>
        <p><strong>{location.state?.examTitle || exam.exam_title}</strong></p>
        {offeringLabel && <p><strong>Offering:</strong> {offeringLabel}</p>}
      </section>
      <div className={styles.grid}>
        {canUpload && <section className={styles.uploadCard}>
          <form onSubmit={handleSubmit} className={styles.form}>
            <div className={styles.stepHeading}><span className={styles.stepNum}>1</span><h2>Upload the results CSV</h2></div>
            <p className={styles.stepHint}>Every row needs a <code>variant_label</code>. If that label is reused across generations, also include <code>generation_id</code> or the unique <code>variant_id</code>.</p>
            <label className={`${styles.fileDrop} ${isDragging ? styles.fileDropActive : ""}`} onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleDrop}>
              <strong>Drop CSV file here or click to browse</strong>
              <small>q1...qN should contain selected answer labels such as A, B, C, or D</small>
              <input key={fileInputKey} type="file" accept=".csv" onChange={(event) => handleFileSelected(event.target.files[0])} />
            </label>
            {file && <p className={styles.selectedFile}>Selected: {file.name}</p>}
            {preview && <div className={styles.previewSection}><CsvPreviewTable headers={preview.headers} rows={preview.rows} totalRowCount={preview.totalRowCount} /><CsvValidationSummary checks={validationChecks} /></div>}
            {errorMessage && <p className={styles.error} role="alert">{errorMessage}</p>}
            {importSummary && !uploadResult && (
              <ResultImportValidationSummary
                summary={importSummary}
                title="Import validation summary"
              />
            )}
            <button type="submit" disabled={isUploading}>{isUploading ? "Processing..." : "Upload and Process"}</button>
          </form>
          {uploadResult && (
            <section className={styles.success}>
              <h3>Results processed successfully</h3>
              <p><strong>File:</strong> {uploadResult.file_name}</p>
              <p><strong>Status:</strong> {uploadResult.status}</p>
              <p><strong>Students imported:</strong> {uploadResult.students_imported}</p>
              <p><strong>Responses imported:</strong> {uploadResult.responses_imported}</p>
              <ResultImportValidationSummary
                summary={uploadResult.validation_summary || importSummary}
                title="Import validation summary"
              />
              <button type="button" onClick={() => uploadResult?.analyze_url && navigate(uploadResult.analyze_url)}>Analyze Results</button>
            </section>
          )}
        </section>}
        <aside className={styles.sidePanel}>
          <section className={styles.infoCard}><h2>Upload History</h2>{uploadHistory.length === 0 && <p className={styles.infoCardText}>No uploads yet for this exam.</p>}{uploadHistory.length > 0 && <table className={styles.historyTable}><thead><tr><th>File Name</th><th>Uploaded At</th><th>Status</th></tr></thead><tbody>{uploadHistory.map((upload) => <tr key={upload.upload_id}><td>{upload.file_name}</td><td>{formatUploadDate(upload.upload_date)}</td><td><StatusBadge status={upload.status} /></td></tr>)}</tbody></table>}</section>
          <section className={styles.infoCard}>
            <h2>CSV Format</h2>
            <p className={styles.infoCardText}>Use <code>variant_label</code> alone when it is unique for the exam. For labels reused across generations, pair it with <code>generation_id</code>:</p>
            <pre>{`student_number,first_name,last_name,email,variant_label,generation_id,q1,q2\n100001,Asha,Patel,asha@example.com,1,12,A,B`}</pre>
            <p className={styles.infoCardText}>Alternatively, include <code>variant_id</code> as the unique variant reference. Any supplied label and generation must match that variant.</p>
            <p className={styles.infoCardText}>
              After upload, the validation summary lists accepted rows, rejected rows, and warnings such as incomplete scans or unrecognized student IDs.
            </p>
          </section>
        </aside>
      </div>
    </main>
  )
}
