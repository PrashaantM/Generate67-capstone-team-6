import React, { useEffect, useMemo, useState } from "react"
import { Link, useLocation, useNavigate, useParams } from "react-router-dom"
import Papa from "papaparse"
import { fetchExam } from "../api/exams"
import { getBackendErrorMessage, getBackendValidationSummary } from "../api/client"
import { getResultUploadHistory, uploadExamResults } from "../api/results"
import Breadcrumbs from "../components/common/Breadcrumbs"
import CsvPreviewTable from "../components/common/CsvPreviewTable"
import CsvValidationSummary from "../components/common/CsvValidationSummary"
import ResultImportValidationSummary from "../components/common/ResultImportValidationSummary"
import StatusBadge from "../components/common/StatusBadge"
import { useSetPageMeta } from "../components/Layout"
import { useAuth } from "../context/AuthContext"
import { validateCsvPreview } from "../utils/csvPreviewValidation"
import { fetchVariantAnswerKey, fetchVariants } from "../api/variants"
import { fetchVariantAssignments } from "../api/variantAssignments"
import { fetchRoster } from "../api/roster"
import { buildResultsCsv } from "../utils/resultsCsvTemplate"
import { downloadTextFile } from "../utils/downloadTextFile"
import styles from "./ExamToolPage.module.css"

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
  const [downloading, setDownloading] = useState(null)
  const [downloadError, setDownloadError] = useState("")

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
        if (data.status !== "ready" && data.status !== "analytics_available") {
          setContextError("Results can only be uploaded for a ready exam.")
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

  // Everything the file needs is fetched on the click rather than on mount:
  // it is several requests (one answer key per variant) that most visits to
  // this page never need.
  async function handleDownloadResultsCsv(withAnswers) {
    if (!exam?.exam_id) return
    setDownloadError("")
    setDownloading(withAnswers ? "demo" : "template")
    try {
      const variants = await fetchVariants(exam.exam_id)
      const answerKeys = new Map(
        await Promise.all(
          variants.map(async (variant) => [
            variant.variant_id,
            await fetchVariantAnswerKey(exam.exam_id, variant.variant_id),
          ]),
        ),
      )
      const students = await fetchRoster(exam.offering_id).catch(() => [])
      const assignmentRows = await fetchVariantAssignments(exam.exam_id).catch(() => [])
      const assignments = new Map(assignmentRows.map((row) => [row.student_id, row]))

      const csv = buildResultsCsv({
        variants,
        answerKeys,
        students,
        assignments,
        withAnswers,
        seed: exam.exam_id,
      })
      const suffix = withAnswers ? "demo-data" : "template"
      downloadTextFile(csv, `exam-${exam.exam_id}-results-${suffix}.csv`, "text/csv")
    } catch (error) {
      setDownloadError(error?.message || getBackendErrorMessage(error, "Unable to build a results file for this exam."))
    } finally {
      setDownloading(null)
    }
  }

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
          <Breadcrumbs items={[{ label: backLabel, to: backTo }, { label: "Result Upload" }]} />
          <h1 className={styles.title}>Result Upload</h1>
        </header>
        <section className={styles.card}>
          <p className={styles.error} role="alert">
            {contextError || "Choose an exam before opening results upload."}
          </p>
          <Link className={styles.chooseExamLink} to="/exams">
            Choose an Exam
          </Link>
        </section>
      </main>
    )
  }

  return (
    <main className={`${styles.page} ${styles.pageStack}`}>
      <header className={styles.header}>
        <Breadcrumbs items={[{ label: backLabel, to: backTo }, { label: canUpload ? "Result Upload" : "Exam Results" }]} />
        <h1 className={styles.title}>{canUpload ? "Result Upload" : "Exam Results"}</h1>
      </header>
      <section className={styles.card} aria-label="Selected Exam">
        <p className={styles.selectedExamLine}>
          <span className={styles.selectedExamLabel}>Selected Exam</span>
          <span className={styles.selectedExamName}>{location.state?.examTitle || exam.exam_title}</span>
          {offeringLabel && <span className={styles.selectedExamOffering}>Offering: {offeringLabel}</span>}
        </p>
      </section>
      <div className={styles.grid}>
        {canUpload && <section className={styles.card}>
          <form onSubmit={handleSubmit} className={styles.form}>
            <div className={styles.stepHeading}><h2>Upload the results CSV</h2></div>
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
            <button type="submit" className={styles.btnPrimary} disabled={isUploading}>{isUploading ? "Processing..." : "Upload and Process"}</button>
          </form>
          {uploadResult && (
            <section className={styles.success}>
              <h3>Results processed successfully</h3>
              <p><strong>File:</strong> {uploadResult.file_name}</p>
              <p><strong>Status:</strong> {uploadResult.status}</p>
              <p><strong>Students imported:</strong> {uploadResult.students_imported}</p>
              <p><strong>Responses imported:</strong> {uploadResult.responses_imported}</p>
              {/* Only shown when the exam actually mixes in hand-graded
                  questions, so an all-MC upload reads exactly as before. */}
              {uploadResult.responses_awaiting_grading > 0 && (
                <p>{uploadResult.responses_awaiting_grading} responses require manual grading.</p>
              )}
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
            <h2>Start From a File</h2>
            <p className={styles.infoCardText}>
              Both files are built for this exam: the right question columns, and variant values the importer accepts.
            </p>
            <div className={styles.downloadActions}>
              <button
                type="button"
                onClick={() => handleDownloadResultsCsv(false)}
                disabled={Boolean(downloading)}
              >
                {downloading === "template" ? "Building…" : "Download template"}
              </button>
              <button
                type="button"
                onClick={() => handleDownloadResultsCsv(true)}
                disabled={Boolean(downloading)}
              >
                {downloading === "demo" ? "Building…" : "Download demo data"}
              </button>
            </div>
            <p className={styles.infoCardText}>
              The template leaves every answer blank. The demo data fills them in, so an upload lands with marks and manual grading to do.
            </p>
            {downloadError && <p className={styles.infoCardText} role="alert">{downloadError}</p>}
          </section>
        </aside>
      </div>
    </main>
  )
}
