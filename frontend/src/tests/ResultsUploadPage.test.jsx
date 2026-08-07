import React from "react"
import "@testing-library/jest-dom/vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Routes, Route } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"
import ResultsUploadPage from "../pages/ResultsUploadPage"
import { fetchExam } from "../api/exams"
import { getResultUploadHistory, uploadExamResults } from "../api/results"
import { useSetPageMeta } from "../components/Layout"

vi.mock("../api/exams", () => ({ fetchExam: vi.fn() }))
vi.mock("../api/results", () => ({ uploadExamResults: vi.fn(), getResultUploadHistory: vi.fn() }))
vi.mock("../api/client", () => ({
  getBackendErrorMessage: vi.fn((error, fallback) => {
    const detail = error?.response?.data?.detail
    if (typeof detail === "string") return detail
    if (typeof detail?.message === "string") return detail.message
    return fallback
  }),
  getBackendValidationSummary: vi.fn((error) => error?.response?.data?.detail?.validation_summary || null),
}))
vi.mock("../components/Layout", () => ({ useSetPageMeta: vi.fn() }))

const EXAM = {
  exam_id: 1,
  exam_title: "Midterm",
  status: "completed",
  course_name: "Capstone Software Engineering",
  course_code: "COSC 499",
  offering_section: "001",
  offering_term: "Summer",
  offering_year: 2026,
}

function renderPage(
  entry = "/exams/1/results/upload",
  uploadOrigin = "exam-detail",
  offering = "COSC 499 · Section 001 · Summer 2026"
) {
  return render(
    <MemoryRouter
      initialEntries={[{
        pathname: entry,
        state: {
          examTitle: "Midterm",
          offering,
          uploadOrigin,
        },
      }]}
    >
      <Routes>
        <Route
          path="/exams/:examId/results/upload"
          element={<ResultsUploadPage />}
        />
        <Route path="/results/upload" element={<ResultsUploadPage />} />
        <Route path="/exams" element={<h1>Exam Selection</h1>} />
        <Route path="/exams/:examId" element={<h1>Exam Detail</h1>} />
        <Route path="/exams/:examId/analysis" element={<h1>Analysis Page</h1>} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchExam.mockResolvedValue(EXAM)
  getResultUploadHistory.mockResolvedValue([])
})

describe("ResultsUploadPage selected exam context", () => {
  it("uses full-width Exam Details return navigation", async () => {
    renderPage()

    await screen.findByText("Midterm")

    expect(useSetPageMeta).toHaveBeenLastCalledWith({
      title: "Result Upload",
      hideSidebar: true,
    })

    const backLink = screen.getByRole("link", { name: "Back to Exam Details" })
    expect(backLink).toHaveAttribute("href", "/exams/1")

    fireEvent.click(backLink)
    expect(
      await screen.findByRole("heading", { name: "Exam Detail" })
    ).toBeInTheDocument()
  })

  it("uses full-width Exams return navigation when opened from the list", async () => {
    renderPage("/exams/1/results/upload", "exam-list", undefined)

    await screen.findByText("Midterm")

    expect(useSetPageMeta).toHaveBeenLastCalledWith({
      title: "Result Upload",
      hideSidebar: true,
    })

    const backLink = screen.getByRole("link", { name: "Back to Exams" })
    expect(backLink).toHaveAttribute("href", "/exams")

    fireEvent.click(backLink)
    expect(
      await screen.findByRole("heading", { name: "Exam Selection" })
    ).toBeInTheDocument()
  })

  it("loads and displays the selected exam and offering without manual ID entry", async () => { renderPage(); expect(await screen.findByRole("heading", { name: "Result Upload" })).toBeInTheDocument(); expect(fetchExam).toHaveBeenCalledWith("1"); expect(screen.getByText("Midterm")).toBeInTheDocument(); expect(screen.getByText(/COSC 499 · Section 001 · Summer 2026/)).toBeInTheDocument(); expect(screen.queryByLabelText(/^Exam$/i)).not.toBeInTheDocument(); expect(screen.queryByText(/exam id/i)).not.toBeInTheDocument() })
  it("builds offering context from the production exam payload when route state has none", async () => {
    renderPage("/exams/1/results/upload", "exam-detail", null)

    expect(await screen.findByText(
      /Capstone Software Engineering · Section 001 · Summer 2026/
    )).toBeInTheDocument()
  })
  it("loads upload history for the selected exam", async () => { getResultUploadHistory.mockResolvedValueOnce([{ upload_id: 2, file_name: "results_b.csv", status: "failed", upload_date: "2026-01-02T10:00:00Z" }]); renderPage(); await waitFor(() => expect(getResultUploadHistory).toHaveBeenCalledWith(1)); expect(await screen.findByText("results_b.csv")).toBeInTheDocument() })
  it("shows a clear recovery action when context is missing", async () => { renderPage("/results/upload"); expect(await screen.findByRole("alert")).toHaveTextContent("Choose an exam before opening results upload."); const chooseExamLink = screen.getByRole("link", { name: "Choose an Exam" }); expect(chooseExamLink).toHaveAttribute("href", "/exams"); fireEvent.click(chooseExamLink); expect(await screen.findByRole("heading", { name: "Exam Selection" })).toBeInTheDocument(); expect(fetchExam).not.toHaveBeenCalled() })
  it("rejects a non-completed selected exam", async () => { fetchExam.mockResolvedValueOnce({ ...EXAM, status: "draft" }); renderPage(); expect(await screen.findByRole("alert")).toHaveTextContent("Results can only be uploaded for a completed exam.") })
  it("shows a clear load error", async () => { fetchExam.mockRejectedValueOnce({ response: { data: { detail: "Exam not found" } } }); renderPage(); expect(await screen.findByRole("alert")).toHaveTextContent("Exam not found") })
  it("requires only a CSV file", async () => { const user=userEvent.setup(); renderPage(); await screen.findByText("Midterm"); await user.click(screen.getByRole("button", { name: /upload and process/i })); expect(screen.getByRole("alert")).toHaveTextContent("Choose a CSV file for the selected exam.") })
  it("uploads against the selected exam", async () => {
    const user = userEvent.setup()
    uploadExamResults.mockResolvedValueOnce({
      file_name: "results.csv",
      status: "imported",
      students_imported: 2,
      responses_imported: 4,
      analyze_url: "/exams/1/analysis",
      validation_summary: {
        rows_total: 2,
        rows_accepted: 2,
        rows_rejected: 0,
        warning_count: 0,
        error_count: 0,
        issues: [],
      },
    })
    renderPage()
    await screen.findByText("Midterm")
    const file = new File(["student_number,first_name"], "results.csv", { type: "text/csv" })
    await user.upload(screen.getByLabelText(/drop csv file/i), file)
    await user.click(screen.getByRole("button", { name: /upload and process/i }))
    await waitFor(() => expect(uploadExamResults).toHaveBeenCalledWith(1, file))
    const section = screen.getByRole("heading", { name: /results processed successfully/i }).closest("section")
    expect(within(section).getByText("results.csv")).toBeInTheDocument()
    expect(within(section).getByRole("heading", { name: /import validation summary/i })).toBeInTheDocument()
    expect(within(section).getByText(/2 accepted · 0 rejected · 0 warning/i)).toBeInTheDocument()
  })

  it("shows validation summary when upload fails with structured detail", async () => {
    const user = userEvent.setup()
    uploadExamResults.mockRejectedValueOnce({
      response: {
        data: {
          detail: {
            message: "Results CSV validation failed.",
            validation_summary: {
              rows_total: 2,
              rows_accepted: 0,
              rows_rejected: 2,
              warning_count: 0,
              error_count: 2,
              issues: [
                {
                  row: 2,
                  severity: "error",
                  code: "invalid_email",
                  message: "Row 2: Invalid email address.",
                },
              ],
            },
          },
        },
      },
    })
    renderPage()
    await screen.findByText("Midterm")
    const file = new File(["bad"], "bad.csv", { type: "text/csv" })
    await user.upload(screen.getByLabelText(/drop csv file/i), file)
    await user.click(screen.getByRole("button", { name: /upload and process/i }))
    expect(await screen.findByRole("alert")).toHaveTextContent("Results CSV validation failed.")
    expect(screen.getByRole("heading", { name: /import validation summary/i })).toBeInTheDocument()
    expect(screen.getByText(/Row 2: Invalid email address/i)).toBeInTheDocument()
  })

  it("preserves backend validation messages", async () => {
    const user = userEvent.setup()
    uploadExamResults.mockRejectedValueOnce({ response: { data: { detail: "Row 2: invalid answer label." } } })
    renderPage()
    await screen.findByText("Midterm")
    const file = new File(["bad"], "bad.csv", { type: "text/csv" })
    await user.upload(screen.getByLabelText(/drop csv file/i), file)
    await user.click(screen.getByRole("button", { name: /upload and process/i }))
    expect(await screen.findByRole("alert")).toHaveTextContent("Row 2: invalid answer label.")
  })

  it("navigates to analysis after upload", async () => {
    const user = userEvent.setup()
    uploadExamResults.mockResolvedValueOnce({
      file_name: "results.csv",
      status: "imported",
      students_imported: 2,
      responses_imported: 4,
      analyze_url: "/exams/1/analysis",
      validation_summary: {
        rows_total: 2,
        rows_accepted: 2,
        rows_rejected: 0,
        warning_count: 0,
        error_count: 0,
        issues: [],
      },
    })
    renderPage()
    await screen.findByText("Midterm")
    const file = new File(["x"], "results.csv", { type: "text/csv" })
    await user.upload(screen.getByLabelText(/drop csv file/i), file)
    await user.click(screen.getByRole("button", { name: /upload and process/i }))
    await user.click(await screen.findByRole("button", { name: /analyze results/i }))
    expect(screen.getByRole("heading", { name: "Analysis Page" })).toBeInTheDocument()
  })

  it("shows CSV preview", async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText("Midterm")
    const file = new File(
      ["student_number,first_name,last_name,email,variant_label,q1\n1,A,B,a@x.com,1,A"],
      "results.csv",
      { type: "text/csv" }
    )
    await user.upload(screen.getByLabelText(/drop csv file/i), file)
    expect(await screen.findByText(/1 row.* detected/i)).toBeInTheDocument()
  })

  it("accepts drag and drop", async () => {
    renderPage()
    await screen.findByText("Midterm")
    const file = new File(["x"], "dropped.csv", { type: "text/csv" })
    fireEvent.drop(screen.getByText(/drop csv file here or click to browse/i).closest("label"), {
      dataTransfer: { files: [file] },
    })
    expect(await screen.findByText("Selected: dropped.csv")).toBeInTheDocument()
  })

  it("refreshes history after upload", async () => {
    const user = userEvent.setup()
    uploadExamResults.mockResolvedValueOnce({
      file_name: "results.csv",
      status: "processed",
      students_imported: 2,
      responses_imported: 4,
      analyze_url: "/exams/1/analysis",
      validation_summary: {
        rows_total: 2,
        rows_accepted: 2,
        rows_rejected: 0,
        warning_count: 0,
        error_count: 0,
        issues: [],
      },
    })
    renderPage()
    await screen.findByText("Midterm")
    await waitFor(() => expect(getResultUploadHistory).toHaveBeenCalledTimes(1))
    const file = new File(["x"], "results.csv", { type: "text/csv" })
    await user.upload(screen.getByLabelText(/drop csv file/i), file)
    await user.click(screen.getByRole("button", { name: /upload and process/i }))
    await waitFor(() => expect(getResultUploadHistory).toHaveBeenCalledTimes(2))
  })

  it("documents that the validation summary explains accepted and rejected rows", async () => {
    renderPage()
    await screen.findByText("Midterm")
    expect(
      screen.getByText(/validation summary lists accepted rows, rejected rows, and warnings/i)
    ).toBeInTheDocument()
  })
})
