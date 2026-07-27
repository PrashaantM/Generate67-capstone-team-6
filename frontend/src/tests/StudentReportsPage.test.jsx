import React from "react";
import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import StudentReportsPage from "../pages/StudentReportsPage";
import {
  downloadBulkStudentReports,
  downloadStudentReport,
  getExamReportOverview,
  getOfferingReportAvailability,
} from "../api/reports";


vi.mock("../components/Layout", () => ({
  useSetPageMeta: vi.fn(),
}));

vi.mock("../api/reports", () => ({
  getOfferingReportAvailability: vi.fn(),
  getExamReportOverview: vi.fn(),
  downloadStudentReport: vi.fn(),
  downloadBulkStudentReports: vi.fn(),
}));

vi.mock("../api/client", () => ({
  getBackendErrorMessage: vi.fn((_error, fallback) => fallback),
}));


const AVAILABILITY = {
  offering_id: 10,
  course_id: 1,
  course_code: "COSC 499",
  course_name: "Capstone",
  term: "Summer",
  year: 2026,
  section: "001",
  exams: [
    {
      exam_id: 99,
      exam_title: "Final Exam",
      exam_date: "2026-07-20",
      status: "analytics_available",
      result_count: 2,
    },
  ],
  student_results: [
    { student_id: 5, exam_ids: [99] },
    { student_id: 6, exam_ids: [99] },
  ],
};

const OVERVIEW = {
  context: {
    course_id: 1,
    course_code: "COSC 499",
    course_name: "Capstone",
    offering_id: 10,
    term: "Summer",
    year: 2026,
    section: "001",
    exam_id: 99,
    exam_title: "Final Exam",
    exam_date: "2026-07-20",
    total_marks: 10,
    topic_source: "current_question_metadata",
    generated_at: "2026-07-23T00:00:00Z",
  },
  cohort: {
    student_count: 2,
    mean_percentage: 75,
    median_percentage: 75,
    population_sd: 5,
    min_percentage: 70,
    max_percentage: 80,
  },
  students: [
    {
      student_exam_result_id: 101,
      student_id: 5,
      student_number: "10010020",
      first_name: "Fatima",
      last_name: "Ali",
      email: "fatima@example.edu",
      variant_id: 1,
      variant_label: "1",
      generation_id: 4,
      total_score: 8,
      percentage: 80,
      percentile: 75,
    },
    {
      student_exam_result_id: 102,
      student_id: 6,
      student_number: "10010006",
      first_name: "Emma",
      last_name: "Brown",
      email: "emma@example.edu",
      variant_id: 2,
      variant_label: "2",
      generation_id: 4,
      total_score: 7,
      percentage: 70,
      percentile: 25,
    },
  ],
};


function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location-probe">{location.pathname}{location.search}</div>;
}


function renderPage() {
  return render(
    <MemoryRouter
      initialEntries={["/offerings/10/reports?courseId=1"]}
    >
      <Routes>
        <Route
          path="/offerings/:offeringId/reports"
          element={<StudentReportsPage />}
        />
        <Route
          path="/offerings/:offeringId/reports/students/:studentId"
          element={<LocationProbe />}
        />
      </Routes>
    </MemoryRouter>
  );
}


beforeEach(() => {
  vi.clearAllMocks();
  getOfferingReportAvailability.mockResolvedValue(AVAILABILITY);
  getExamReportOverview.mockResolvedValue(OVERVIEW);
  downloadStudentReport.mockResolvedValue(undefined);
  downloadBulkStudentReports.mockResolvedValue(undefined);
});


describe("StudentReportsPage", () => {
  it("shows the selected exam summary and report actions for each student", async () => {
    renderPage();

    expect(await screen.findByText("Fatima Ali")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        name: "Student Reports & Export",
      })
    ).toBeInTheDocument();
    expect(screen.getByText("80.00%")).toBeInTheDocument();
    expect(screen.getAllByText("75.00%").length).toBeGreaterThanOrEqual(2);

    const reportLink = screen.getAllByRole("link", {
      name: "View report",
    })[0];
    expect(reportLink).toHaveAttribute(
      "href",
      "/offerings/10/reports/students/5?courseId=1&examId=99"
    );
    expect(
      screen.getAllByRole("button", { name: "Export PDF" })
    ).toHaveLength(2);
  });

  it("exports one report and selected reports with current options", async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByText("Fatima Ali");

    await user.click(
      screen.getAllByRole("button", { name: "Export PDF" })[0]
    );
    await waitFor(() => {
      expect(downloadStudentReport).toHaveBeenCalledWith({
        examId: "99",
        studentId: 5,
        format: "pdf",
        anonymize: false,
        includeAnswerKey: true,
      });
    });

    await user.click(
      screen.getByRole("checkbox", {
        name: "Select report for Fatima Ali",
      })
    );
    await user.click(
      screen.getByRole("checkbox", { name: "Anonymize exports" })
    );
    await user.click(
      screen.getByRole("button", { name: "Export selected CSV" })
    );

    await waitFor(() => {
      expect(downloadBulkStudentReports).toHaveBeenCalledWith({
        examId: "99",
        studentIds: [5],
        format: "csv",
        anonymize: true,
        includeAnswerKey: true,
      });
    });
  });

  it("shows a recovery state when the offering has no processed results", async () => {
    getOfferingReportAvailability.mockResolvedValue({
      ...AVAILABILITY,
      exams: [],
      student_results: [],
    });

    renderPage();

    expect(
      await screen.findByRole("heading", {
        name: "No processed results yet",
      })
    ).toBeInTheDocument();
    expect(getExamReportOverview).not.toHaveBeenCalled();
  });
});
