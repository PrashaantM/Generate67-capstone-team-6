import { useState } from "react"

import { uploadExamResults } from "../../api/results"
import { getBackendErrorMessage } from "../../api/client"

export default function ExamResultsUpload({
  examId,
  examTitle,
  onSuccess,
  onCancel,
}) {
  const [selectedFile, setSelectedFile] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState("")
  const [result, setResult] = useState(null)

  const handleFileChange = (event) => {
    const file = event.target.files?.[0] ?? null

    setSelectedFile(file)
    setError("")
    setResult(null)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()

    if (!selectedFile) {
      setError("Select a CSV file before uploading.")
      return
    }

    setUploading(true)
    setError("")
    setResult(null)

    try {
      const response = await uploadExamResults(
        examId,
        selectedFile
      )

      const uploadResult = response?.data ?? response

      setResult(uploadResult)

      await onSuccess?.(uploadResult)
    } catch (uploadError) {
      setError(
        getBackendErrorMessage?.(
          uploadError,
          "Unable to upload exam results."
        ) ??
          uploadError?.response?.data?.detail ??
          "Unable to upload exam results."
      )
    } finally {
      setUploading(false)
    }
  }

  return (
    <section aria-labelledby={`upload-results-${examId}`}>
      <div>
        <div>
          <h3 id={`upload-results-${examId}`}>
            Upload Results
          </h3>

          {examTitle && <p>{examTitle}</p>}
        </div>

        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={uploading}
          >
            Close
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit}>
        <div>
          <label htmlFor={`results-file-${examId}`}>
            Results CSV
          </label>

          <input
            id={`results-file-${examId}`}
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileChange}
            disabled={uploading}
          />

          <p>
            Upload the completed student responses for this
            exam.
          </p>
        </div>

        {selectedFile && (
          <p>
            Selected file:{" "}
            <strong>{selectedFile.name}</strong>
          </p>
        )}

        {error && (
          <div role="alert">
            {error}
          </div>
        )}

        {result && (
          <div role="status">
            <strong>Results processed successfully.</strong>

            <p>
              Students imported:{" "}
              {result.imported_students ?? 0}
            </p>

            <p>
              Responses imported:{" "}
              {result.imported_responses ?? 0}
            </p>
          </div>
        )}

        <button
          type="submit"
          disabled={!selectedFile || uploading}
        >
          {uploading
            ? "Processing Results..."
            : "Upload and Analyze"}
        </button>
      </form>
    </section>
  )
}