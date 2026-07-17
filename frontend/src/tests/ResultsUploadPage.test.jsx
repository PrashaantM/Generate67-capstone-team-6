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
vi.mock("../api/client", () => ({ getBackendErrorMessage: vi.fn((error, fallback) => typeof error?.response?.data?.detail === "string" ? error.response.data.detail : fallback) }))
vi.mock("../components/Layout", () => ({ useSetPageMeta: vi.fn() }))

const EXAM = {
  exam_id: 1,
  exam_title: "Midterm",
  status: "finalized",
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
  it("uses Exam Details navigation when opened from an exam", async () => {
    renderPage()

    await screen.findByText("Midterm")

    expect(useSetPageMeta).toHaveBeenLastCalledWith({
      title: "Result Upload",
      backTo: "/exams/1",
      backLabel: "Back to Exam Details",
      emphasizeBack: true,
      breadcrumb: [
        { label: "Exams", to: "/exams" },
        { label: "Midterm", to: "/exams/1" },
        { label: "Upload Results" },
      ],
    })
    expect(
      screen.queryByRole("button", { name: "Back to Exam" })
    ).not.toBeInTheDocument()
  })

  it("uses Exams navigation when opened from the exam list", async () => {
    renderPage("/exams/1/results/upload", "exam-list")

    await screen.findByText("Midterm")

    expect(useSetPageMeta).toHaveBeenLastCalledWith({
      title: "Result Upload",
      backTo: "/exams",
      backLabel: "Back to Exams",
      emphasizeBack: true,
      breadcrumb: [
        { label: "Exams", to: "/exams" },
        { label: "Upload Results" },
      ],
    })
  })

  it("loads and displays the selected exam and offering without manual ID entry", async () => { renderPage(); expect(await screen.findByRole("heading", { name: "Result Upload" })).toBeInTheDocument(); expect(fetchExam).toHaveBeenCalledWith("1"); expect(screen.getByText("Midterm")).toBeInTheDocument(); expect(screen.getByText(/COSC 499 · Section 001 · Summer 2026/)).toBeInTheDocument(); expect(screen.queryByLabelText(/^Exam$/i)).not.toBeInTheDocument(); expect(screen.queryByText(/exam id/i)).not.toBeInTheDocument() })
  it("builds offering context from the production exam payload when route state has none", async () => {
    renderPage("/exams/1/results/upload", "exam-detail", null)

    expect(await screen.findByText(
      /Capstone Software Engineering · Section 001 · Summer 2026/
    )).toBeInTheDocument()
  })
  it("loads upload history for the selected exam", async () => { getResultUploadHistory.mockResolvedValueOnce([{ upload_id: 2, file_name: "results_b.csv", status: "failed", upload_date: "2026-01-02T10:00:00Z" }]); renderPage(); await waitFor(() => expect(getResultUploadHistory).toHaveBeenCalledWith(1)); expect(await screen.findByText("results_b.csv")).toBeInTheDocument() })
  it("shows a clear recovery action when context is missing", async () => { renderPage("/results/upload"); expect(await screen.findByRole("alert")).toHaveTextContent("Choose an exam before opening results upload."); fireEvent.click(screen.getByRole("button", { name: "Choose an Exam" })); expect(await screen.findByRole("heading", { name: "Exam Selection" })).toBeInTheDocument(); expect(fetchExam).not.toHaveBeenCalled() })
  it("rejects a non-finalized selected exam", async () => { fetchExam.mockResolvedValueOnce({ ...EXAM, status: "draft" }); renderPage(); expect(await screen.findByRole("alert")).toHaveTextContent("Results can only be uploaded for a finalized exam.") })
  it("shows a clear load error", async () => { fetchExam.mockRejectedValueOnce({ response: { data: { detail: "Exam not found" } } }); renderPage(); expect(await screen.findByRole("alert")).toHaveTextContent("Exam not found") })
  it("requires only a CSV file", async () => { const user=userEvent.setup(); renderPage(); await screen.findByText("Midterm"); await user.click(screen.getByRole("button", { name: /upload and process/i })); expect(screen.getByRole("alert")).toHaveTextContent("Choose a CSV file for the selected exam.") })
  it("uploads against the selected exam", async () => { const user=userEvent.setup(); uploadExamResults.mockResolvedValueOnce({ file_name:"results.csv", status:"imported", students_imported:2, responses_imported:4, analyze_url:"/exams/1/analysis" }); renderPage(); await screen.findByText("Midterm"); const file=new File(["student_number,first_name"],"results.csv",{type:"text/csv"}); await user.upload(screen.getByLabelText(/drop csv file/i),file); await user.click(screen.getByRole("button",{name:/upload and process/i})); await waitFor(()=>expect(uploadExamResults).toHaveBeenCalledWith(1,file)); const section=screen.getByRole("heading",{name:/results processed successfully/i}).closest("section"); expect(within(section).getByText("results.csv")).toBeInTheDocument() })
  it("preserves backend validation messages", async () => { const user=userEvent.setup(); uploadExamResults.mockRejectedValueOnce({response:{data:{detail:"Row 2: invalid answer label."}}}); renderPage(); await screen.findByText("Midterm"); const file=new File(["bad"],"bad.csv",{type:"text/csv"}); await user.upload(screen.getByLabelText(/drop csv file/i),file); await user.click(screen.getByRole("button",{name:/upload and process/i})); expect(await screen.findByRole("alert")).toHaveTextContent("Row 2: invalid answer label.") })
  it("navigates to analysis after upload", async () => { const user=userEvent.setup(); uploadExamResults.mockResolvedValueOnce({ file_name:"results.csv", status:"imported", students_imported:2, responses_imported:4, analyze_url:"/exams/1/analysis" }); renderPage(); await screen.findByText("Midterm"); const file=new File(["x"],"results.csv",{type:"text/csv"}); await user.upload(screen.getByLabelText(/drop csv file/i),file); await user.click(screen.getByRole("button",{name:/upload and process/i})); await user.click(await screen.findByRole("button",{name:/analyze results/i})); expect(screen.getByRole("heading",{name:"Analysis Page"})).toBeInTheDocument() })
  it("shows CSV preview", async () => { const user=userEvent.setup(); renderPage(); await screen.findByText("Midterm"); const file=new File(["student_number,first_name,last_name,email,variant_label,q1\n1,A,B,a@x.com,1,A"],"results.csv",{type:"text/csv"}); await user.upload(screen.getByLabelText(/drop csv file/i),file); expect(await screen.findByText(/1 row.* detected/i)).toBeInTheDocument() })
  it("accepts drag and drop", async () => { renderPage(); await screen.findByText("Midterm"); const file=new File(["x"],"dropped.csv",{type:"text/csv"}); fireEvent.drop(screen.getByText(/drop csv file here or click to browse/i).closest("label"),{dataTransfer:{files:[file]}}); expect(await screen.findByText("Selected: dropped.csv")).toBeInTheDocument() })
  it("refreshes history after upload", async () => { const user=userEvent.setup(); uploadExamResults.mockResolvedValueOnce({file_name:"results.csv",status:"processed",students_imported:2,responses_imported:4,analyze_url:"/exams/1/analysis"}); renderPage(); await screen.findByText("Midterm"); await waitFor(()=>expect(getResultUploadHistory).toHaveBeenCalledTimes(1)); const file=new File(["x"],"results.csv",{type:"text/csv"}); await user.upload(screen.getByLabelText(/drop csv file/i),file); await user.click(screen.getByRole("button",{name:/upload and process/i})); await waitFor(()=>expect(getResultUploadHistory).toHaveBeenCalledTimes(2)) })
})
