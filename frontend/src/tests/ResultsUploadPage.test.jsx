import React, { useState } from "react"
import "@testing-library/jest-dom/vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Routes, Route } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

import ResultsUploadPage from "../pages/ResultsUploadPage"
import { getResultUploadHistory, uploadExamResults } from "../api/results"
import { fetchExams } from "../api/client"

vi.mock("../api/results", () => ({
  uploadExamResults: vi.fn(),
  getResultUploadHistory: vi.fn(),
}))

vi.mock("../api/client", async () => {
  const actual = await vi.importActual("../api/client")
  return {
    ...actual,
    fetchExams: vi.fn(),
  }
})

const EXAM = { exam_id: 1, exam_title: 'Midterm', status: 'finalized' }
const DRAFT_EXAM = { exam_id: 2, exam_title: 'Draft Quiz', status: 'draft' }
const ARCHIVED_EXAM = { exam_id: 3, exam_title: 'Old Exam', status: 'archived' }

function renderPage() {
  render(
    <MemoryRouter initialEntries={["/results/upload"]}>
      <Routes>
        <Route path="/results/upload" element={<ResultsUploadPage />} />
        <Route path="/exams/:examId/analysis" element={<h1>Analysis Page</h1>} />
      </Routes>
    </MemoryRouter>
  )
}

async function selectExam(user) {
  await user.selectOptions(await screen.findByLabelText(/exam/i), '1')
}

beforeEach(() => {
  vi.clearAllMocks()
  getResultUploadHistory.mockResolvedValue([])
  fetchExams.mockResolvedValue({ data: [EXAM] })
})

describe("ResultsUploadPage", () => {
  it("renders the upload form", async () => {
    renderPage()

    expect(screen.getByRole("heading", { name: "Result Upload" })).toBeInTheDocument()
    expect(await screen.findByLabelText(/exam/i)).toBeInTheDocument()
    expect(screen.getByText(/drop csv file here or click to browse/i)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /upload and process/i })).toBeInTheDocument()
  })

  it("shows validation error when exam ID or file is missing", async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole("button", { name: /upload and process/i }))

    expect(
      screen.getByText(/please choose an exam and a csv file/i)
    ).toBeInTheDocument()

    expect(uploadExamResults).not.toHaveBeenCalled()
  })

  it("uploads a selected CSV and shows success details", async () => {
    const user = userEvent.setup()

    uploadExamResults.mockResolvedValueOnce({
      file_name: "results.csv",
      status: "imported",
      students_imported: 2,
      responses_imported: 4,
      analyze_url: "/exams/1/analysis",
    })

    renderPage()

    const file = new File(["student_number,first_name"], "results.csv", {
      type: "text/csv",
    })

    await selectExam(user)
    await user.upload(screen.getByLabelText(/drop csv file/i), file)
    await user.click(screen.getByRole("button", { name: /upload and process/i }))

    await waitFor(() => {
      expect(uploadExamResults).toHaveBeenCalledWith(1, file)
    })

    const successHeading = screen.getByRole("heading", { name: /results processed successfully/i })
    expect(successHeading).toBeInTheDocument()
    const successSection = successHeading.closest("section")

    expect(within(successSection).getByText("results.csv")).toBeInTheDocument()
    expect(within(successSection).getByText("imported")).toBeInTheDocument()
    expect(within(successSection).getByText("2")).toBeInTheDocument()
    expect(within(successSection).getByText("4")).toBeInTheDocument()
  })

  it("shows fallback error message when upload fails without backend detail", async () => {
    const user = userEvent.setup()

    uploadExamResults.mockRejectedValueOnce(new Error("Upload failed"))

    renderPage()

    const file = new File(["bad csv"], "bad-results.csv", {
      type: "text/csv",
    })

    await selectExam(user)
    await user.upload(screen.getByLabelText(/drop csv file/i), file)
    await user.click(screen.getByRole("button", { name: /upload and process/i }))

    expect(
      await screen.findByText(
        /unable to upload results\. check the selected exam, variant labels, and csv columns\./i
      )
    ).toBeInTheDocument()
  })

  it("shows exact backend validation message when upload fails", async () => {
    const user = userEvent.setup()

    uploadExamResults.mockRejectedValueOnce({
      response: {
        data: {
          detail: "Row 2: email must be a valid email address.",
        },
      },
    })

    renderPage()

    const file = new File(["bad csv"], "bad-results.csv", {
      type: "text/csv",
    })

    await selectExam(user)
    await user.upload(screen.getByLabelText(/drop csv file/i), file)
    await user.click(screen.getByRole("button", { name: /upload and process/i }))

    expect(
      await screen.findByRole("alert")
    ).toHaveTextContent("Row 2: email must be a valid email address.")
  })

  it("navigates to analysis page after successful upload", async () => {
    const user = userEvent.setup()

    uploadExamResults.mockResolvedValueOnce({
      file_name: "results.csv",
      status: "imported",
      students_imported: 2,
      responses_imported: 4,
      analyze_url: "/exams/1/analysis",
    })

    renderPage()

    const file = new File(["student_number,first_name"], "results.csv", {
      type: "text/csv",
    })

    await selectExam(user)
    await user.upload(screen.getByLabelText(/drop csv file/i), file)
    await user.click(screen.getByRole("button", { name: /upload and process/i }))

    const analyzeButton = await screen.findByRole("button", {
      name: /analyze results/i,
    })

    await user.click(analyzeButton)

    expect(screen.getByRole("heading", { name: "Analysis Page" })).toBeInTheDocument()
  })

  it("prompts for an exam to be chosen before fetching history", () => {
    renderPage()

    expect(
      screen.getByText(/choose an exam to see its upload history/i)
    ).toBeInTheDocument()
    expect(getResultUploadHistory).not.toHaveBeenCalled()
  })

  it("fetches and displays upload history for the entered exam ID", async () => {
    const user = userEvent.setup()

    getResultUploadHistory.mockResolvedValueOnce([
      {
        upload_id: 2,
        file_name: "results_b.csv",
        status: "failed",
        upload_date: "2026-01-02T10:00:00Z",
      },
      {
        upload_id: 1,
        file_name: "results_a.csv",
        status: "processed",
        upload_date: "2026-01-01T10:00:00Z",
      },
    ])

    renderPage()

    await selectExam(user)

    await waitFor(() => {
      expect(getResultUploadHistory).toHaveBeenCalledWith(1)
    })

    expect(await screen.findByText("results_b.csv")).toBeInTheDocument()
    expect(screen.getByText("results_a.csv")).toBeInTheDocument()
    const table = screen.getByRole("table")
    expect(within(table).getByText("Failed")).toBeInTheDocument()
    expect(within(table).getByText("Processed")).toBeInTheDocument()
  })

  it("shows a message when there is no upload history for the exam", async () => {
    const user = userEvent.setup()

    getResultUploadHistory.mockResolvedValueOnce([])

    renderPage()

    await selectExam(user)

    expect(
      await screen.findByText(/no uploads yet for this exam/i)
    ).toBeInTheDocument()
  })

  it("shows a CSV preview and validation checklist after choosing a file", async () => {
    const user = userEvent.setup()
    renderPage()

    const file = new File(
      ["student_number,first_name,last_name,email,variant_label,q1\n1,A,B,a@x.com,1,A"],
      "results.csv",
      { type: "text/csv" }
    )

    await user.upload(screen.getByLabelText(/drop csv file/i), file)

    expect(await screen.findByText(/1 row.* detected/i)).toBeInTheDocument()
    expect(screen.getByRole("columnheader", { name: "student_number" })).toBeInTheDocument()
    expect(screen.getByText(/All required columns are present\./)).toBeInTheDocument()
    expect(screen.getByText(/At least one question column/)).toBeInTheDocument()
  })

  it("flags missing required columns in the validation checklist", async () => {
    const user = userEvent.setup()
    renderPage()

    const file = new File(["student_number\n1"], "results.csv", { type: "text/csv" })

    await user.upload(screen.getByLabelText(/drop csv file/i), file)

    expect(await screen.findByText(/Missing required column\(s\)/)).toBeInTheDocument()
    expect(screen.getByText(/No question columns/)).toBeInTheDocument()
  })

  it("accepts a dropped CSV file via drag and drop", async () => {
    renderPage()

    const file = new File(
      ["student_number,first_name,last_name,email,variant_label,q1\n1,A,B,a@x.com,1,A"],
      "dropped.csv",
      { type: "text/csv" }
    )

    const dropzone = screen.getByText(/drop csv file here or click to browse/i).closest("label")

    fireEvent.drop(dropzone, {
      dataTransfer: { files: [file] },
    })

    expect(await screen.findByText("Selected: dropped.csv")).toBeInTheDocument()
  })

  it("refreshes upload history after a successful upload", async () => {
    const user = userEvent.setup()

    uploadExamResults.mockResolvedValueOnce({
      file_name: "results.csv",
      status: "processed",
      students_imported: 2,
      responses_imported: 4,
      analyze_url: "/exams/1/analysis",
    })

    getResultUploadHistory.mockResolvedValue([])

    renderPage()

    const file = new File(["student_number,first_name"], "results.csv", {
      type: "text/csv",
    })

    await selectExam(user)

    await waitFor(() => {
      expect(getResultUploadHistory).toHaveBeenCalledTimes(1)
    })

    await user.upload(screen.getByLabelText(/drop csv file/i), file)
    await user.click(screen.getByRole("button", { name: /upload and process/i }))

    await waitFor(() => {
      expect(getResultUploadHistory).toHaveBeenCalledTimes(2)
    })
  })

  it("only lists finalized exams and excludes draft or archived exams", async () => {
    fetchExams.mockResolvedValueOnce({ data: [EXAM, DRAFT_EXAM, ARCHIVED_EXAM] })

    renderPage()

    const select = await screen.findByLabelText(/exam/i)
    expect(within(select).getByText("Midterm")).toBeInTheDocument()
    expect(within(select).queryByText(/Draft Quiz/)).not.toBeInTheDocument()
    expect(within(select).queryByText(/Old Exam/)).not.toBeInTheDocument()
  })

  it("shows an empty state when no eligible exams exist", async () => {
    fetchExams.mockResolvedValueOnce({ data: [DRAFT_EXAM, ARCHIVED_EXAM] })

    renderPage()

    expect(
      await screen.findByText(
        /no eligible exams\. an exam must be finalized and have generated variants before results can be uploaded\./i
      )
    ).toBeInTheDocument()
    expect(screen.queryByLabelText(/exam/i)).not.toBeInTheDocument()
  })

  it("surfaces a load error when fetching exams fails", async () => {
    fetchExams.mockRejectedValueOnce({
      response: { data: { detail: "Unable to reach the exam service." } },
    })

    renderPage()

    expect(
      await screen.findByRole("alert")
    ).toHaveTextContent("Unable to reach the exam service.")
    expect(screen.queryByLabelText(/exam/i)).not.toBeInTheDocument()
  })
})
