import React, { useState } from "react"
import { useNavigate } from "react-router-dom"
import { getBackendErrorMessage } from "../api/client"
import { uploadExamResults } from "../api/results"
import styles from "./ResultsUploadPage.module.css"

export default function ResultsUploadPage() {
  const navigate = useNavigate()

  const [examId, setExamId] = useState("")
  const [file, setFile] = useState(null)
  const [uploadResult, setUploadResult] = useState(null)
  const [isUploading, setIsUploading] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")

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
    } catch (error) {
      setErrorMessage(
        getBackendErrorMessage(error, "Unable to upload results. Check the exam ID, variants, and CSV columns.")
      )
    } finally {
      setIsUploading(false)
    }
  }

  function handleAnalyze() {
    if (uploadResult?.analyze_url) {
      navigate(uploadResult.analyze_url)
    }
  }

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

            <label className={styles.fileDrop}>
              <strong>Drop CSV file here or click to browse</strong>
              <small>
                q1...qN should contain selected answer labels, such as A, B, C,
                or D
              </small>
              <input
                type="file"
                accept=".csv"
                onChange={(event) => setFile(event.target.files[0])}
              />
            </label>

            {file && <p className={styles.selectedFile}>Selected: {file.name}</p>}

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
            <div className={styles.historyRow}>
              <span>results_mid1_a.csv</span>
              <span>Midterm 1</span>
              <span className={styles.badge}>Imported</span>
            </div>
            <div className={styles.historyRow}>
              <span>results_quiz3.csv</span>
              <span>Quiz 3</span>
              <span className={styles.badge}>Imported</span>
            </div>
            <div className={styles.historyRow}>
              <span>results_q2_v2.csv</span>
              <span>Quiz 2</span>
              <span className={styles.failedBadge}>Failed</span>
            </div>
          </section>

          <section className={styles.infoCard}>
            <h2>CSV Format</h2>
            <pre>{`student_number,first_name,last_name,email,variant_label,generation_id,variant_id,q1,q2
100001,Asha,Patel,asha@example.com,1,3,42,A,B
100002,Noah,Lee,noah@example.com,2,3,43,C,D`}</pre>
            <p>
              Include <strong>generation_id</strong> or <strong>variant_id</strong> when
              an exam has multiple variant generations that reuse the same local label.
              q1, q2, and later question columns should contain the selected answer label
              written by the student. The backend compares that label against the variant
              answer key and calculates whether each response is correct.
            </p>
          </section>
        </aside>
      </div>
    </main>
  )
}