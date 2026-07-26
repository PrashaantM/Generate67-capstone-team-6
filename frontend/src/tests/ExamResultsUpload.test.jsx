import "@testing-library/jest-dom/vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { uploadExamResults } from "../api/results"
import ExamResultsUpload from "../components/results/ExamResultsUpload"

vi.mock("../api/results", () => ({
  uploadExamResults: vi.fn(),
}))

vi.mock("../api/client", () => ({
  getBackendErrorMessage: vi.fn(
    (error, fallback) => error?.response?.data?.detail?.message
      ?? error?.response?.data?.detail
      ?? fallback
  ),
  getBackendValidationSummary: vi.fn(
    (error) => error?.response?.data?.detail?.validation_summary ?? null
  ),
}))

const VALID_CSV = [
  "student_number,first_name,last_name,email,variant_label,q1",
  "10000001,Asha,Patel,asha@example.com,1,\"A, C\"",
].join("\n")

describe("ExamResultsUpload", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("previews a valid CSV and processes it against the current exam", async () => {
    const user = userEvent.setup()
    uploadExamResults.mockResolvedValue({
      file_name: "results.csv",
      status: "processed",
      students_imported: 1,
      responses_imported: 1,
      validation_summary: {
        rows_total: 1,
        rows_accepted: 1,
        rows_rejected: 0,
        warning_count: 0,
        error_count: 0,
        issues: [],
      },
    })

    render(
      <ExamResultsUpload
        examId="17"
        examTitle="Midterm"
        onAnalyze={vi.fn()}
        onCancel={vi.fn()}
      />
    )

    const file = new File([VALID_CSV], "results.csv", { type: "text/csv" })
    await user.upload(screen.getByLabelText(/drop csv file/i), file)

    expect(await screen.findByText(/1 row.* detected/i)).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Upload Results" }))

    await waitFor(() => {
      expect(uploadExamResults).toHaveBeenCalledWith(17, file)
    })
    expect(
      await screen.findByRole("heading", {
        name: "Results processed successfully",
      })
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Analyze Results" })
    ).toBeEnabled()
  })

  it("blocks upload when the local CSV preview is invalid", async () => {
    const user = userEvent.setup()

    render(
      <ExamResultsUpload
        examId="17"
        examTitle="Midterm"
        onAnalyze={vi.fn()}
        onCancel={vi.fn()}
      />
    )

    const file = new File(["wrong_header\nvalue"], "bad.csv", {
      type: "text/csv",
    })
    await user.upload(screen.getByLabelText(/drop csv file/i), file)

    expect(await screen.findByText(/missing required column/i)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Upload Results" })).toBeDisabled()
    expect(uploadExamResults).not.toHaveBeenCalled()
  })

  it("shows structured backend validation failures", async () => {
    const user = userEvent.setup()
    uploadExamResults.mockRejectedValue({
      response: {
        data: {
          detail: {
            message: "Results CSV validation failed.",
            validation_summary: {
              rows_total: 1,
              rows_accepted: 0,
              rows_rejected: 1,
              warning_count: 0,
              error_count: 1,
              issues: [
                {
                  row: 2,
                  severity: "error",
                  code: "invalid_answer",
                  message: "Row 2: invalid answer label.",
                },
              ],
            },
          },
        },
      },
    })

    render(
      <ExamResultsUpload
        examId="17"
        examTitle="Midterm"
        onAnalyze={vi.fn()}
        onCancel={vi.fn()}
      />
    )

    await user.upload(
      screen.getByLabelText(/drop csv file/i),
      new File([VALID_CSV], "results.csv", { type: "text/csv" })
    )
    await user.click(await screen.findByRole("button", { name: "Upload Results" }))

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Results CSV validation failed."
    )
    expect(
      screen.getByText(/Row 2: invalid answer label\./)
    ).toBeInTheDocument()
  })

  it("hands the processed upload back only when Analyze Results is clicked", async () => {
    const user = userEvent.setup()
    const onAnalyze = vi.fn()
    const result = {
      file_name: "results.csv",
      status: "processed",
      students_imported: 1,
      responses_imported: 1,
    }
    uploadExamResults.mockResolvedValue(result)

    render(
      <ExamResultsUpload
        examId="17"
        examTitle="Midterm"
        onAnalyze={onAnalyze}
        onCancel={vi.fn()}
      />
    )

    await user.upload(
      screen.getByLabelText(/drop csv file/i),
      new File([VALID_CSV], "results.csv", { type: "text/csv" })
    )
    await user.click(await screen.findByRole("button", { name: "Upload Results" }))
    await user.click(
      await screen.findByRole("button", { name: "Analyze Results" })
    )

    expect(onAnalyze).toHaveBeenCalledWith(result)
  })
})
