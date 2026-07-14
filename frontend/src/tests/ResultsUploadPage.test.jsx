import React, { useState } from "react"
import "@testing-library/jest-dom/vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Routes, Route } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

import ResultsUploadPage from "../pages/ResultsUploadPage"
import { getResultUploadHistory, uploadExamResults } from "../api/results"

vi.mock("../api/results", () => ({
  uploadExamResults: vi.fn(),
  getResultUploadHistory: vi.fn(),
}))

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

beforeEach(() => {
  vi.clearAllMocks()
  getResultUploadHistory.mockResolvedValue([])
})

describe("ResultsUploadPage", () => {
  it("renders the upload form", () => {
    renderPage()

    expect(screen.getByRole("heading", { name: "Result Upload" })).toBeInTheDocument()
    expect(screen.getByLabelText(/exam id/i)).toBeInTheDocument()
    expect(screen.getByText(/drop csv file here or click to browse/i)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /upload and process/i })).toBeInTheDocument()
  })

  it("shows validation error when exam ID or file is missing", async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole("button", { name: /upload and process/i }))

    expect(
      screen.getByText(/please enter an exam id and choose a csv file/i)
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

    await user.type(screen.getByLabelText(/exam id/i), "1")
    await user.upload(screen.getByLabelText(/drop csv file/i), file)
    await user.click(screen.getByRole("button", { name: /upload and process/i }))

    await waitFor(() => {
      expect(uploadExamResults).toHaveBeenCalledWith(1, file)
    })

    expect(
      screen.getByRole("heading", { name: /results processed successfully/i })
    ).toBeInTheDocument()

    expect(screen.getByText("results.csv")).toBeInTheDocument()
    expect(screen.getByText("imported")).toBeInTheDocument()
    expect(screen.getByText("2")).toBeInTheDocument()
    expect(screen.getByText("4")).toBeInTheDocument()
  })

  it("shows backend error message when upload fails", async () => {
    const user = userEvent.setup()

    uploadExamResults.mockRejectedValueOnce(new Error("Upload failed"))

    renderPage()

    const file = new File(["bad csv"], "bad-results.csv", {
      type: "text/csv",
    })

    await user.type(screen.getByLabelText(/exam id/i), "1")
    await user.upload(screen.getByLabelText(/drop csv file/i), file)
    await user.click(screen.getByRole("button", { name: /upload and process/i }))

    expect(
      await screen.findByText(
        /unable to upload results\. check the exam id, variants, and csv columns\./i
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

    await user.type(screen.getByLabelText(/exam id/i), "1")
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

    await user.type(screen.getByLabelText(/exam id/i), "1")
    await user.upload(screen.getByLabelText(/drop csv file/i), file)
    await user.click(screen.getByRole("button", { name: /upload and process/i }))

    const analyzeButton = await screen.findByRole("button", {
      name: /analyze results/i,
    })

    await user.click(analyzeButton)

    expect(screen.getByRole("heading", { name: "Analysis Page" })).toBeInTheDocument()
  })

  it("prompts for an exam ID before fetching history", () => {
    renderPage()

    expect(
      screen.getByText(/enter an exam id to see its upload history/i)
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

    await user.type(screen.getByLabelText(/exam id/i), "1")

    await waitFor(() => {
      expect(getResultUploadHistory).toHaveBeenCalledWith(1)
    })

    expect(await screen.findByText("results_b.csv")).toBeInTheDocument()
    expect(screen.getByText("results_a.csv")).toBeInTheDocument()
    expect(screen.getByText("failed")).toBeInTheDocument()
    expect(screen.getByText("processed")).toBeInTheDocument()
  })

  it("shows a message when there is no upload history for the exam", async () => {
    const user = userEvent.setup()

    getResultUploadHistory.mockResolvedValueOnce([])

    renderPage()

    await user.type(screen.getByLabelText(/exam id/i), "1")

    expect(
      await screen.findByText(/no uploads yet for this exam/i)
    ).toBeInTheDocument()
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

    await user.type(screen.getByLabelText(/exam id/i), "1")

    await waitFor(() => {
      expect(getResultUploadHistory).toHaveBeenCalledTimes(1)
    })

    await user.upload(screen.getByLabelText(/drop csv file/i), file)
    await user.click(screen.getByRole("button", { name: /upload and process/i }))

    await waitFor(() => {
      expect(getResultUploadHistory).toHaveBeenCalledTimes(2)
    })
  })
})
