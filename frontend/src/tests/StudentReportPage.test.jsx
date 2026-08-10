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

import StudentReportPage from "../pages/StudentReportPage";
import {
  fetchStudentReportExport,
  getOfferingReportAvailability,
  getStudentReport,
} from "../api/reports";


vi.mock("../components/Layout", () => ({
  useSetPageMeta: vi.fn(),
}));

vi.mock("../api/reports", () => ({
  getOfferingReportAvailability: vi.fn(),
  getStudentReport: vi.fn(),
  fetchStudentReportExport: vi.fn(),
}));

vi.mock("../api/client", () => ({
  getBackendErrorMessage: vi.fn((_error, fallback) => fallback),
}));


vi.mock("../components/reports/ReportExportPreviewModal", () => ({
  default: ({ preview, onClose }) =>
    preview ? (
      <section role="dialog" aria-label="Export preview">
        <span>{preview.filename}</span>
        <button type="button" onClick={onClose}>Close preview</button>
      </section>
    ) : null,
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
  ],
};

const REPORT = {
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
  student: {
    student_exam_result_id: 101,
    student_id: 5,
    anonymous_id: "STU-AAAAAAAAAAAAAAAAAAAAAAAA",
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
  performance: {
    total_score: 8,
    total_marks: 10,
    percentage: 80,
    percentile: 75,
  },
  cohort: {
    student_count: 2,
    mean_percentage: 75,
    median_percentage: 75,
    population_sd: 5,
    min_percentage: 70,
    max_percentage: 80,
  },
  topics: [
    {
      topic: "Testing",
      question_count: 1,
      correct_count: 0,
      marks_awarded: 0,
      marks_possible: 1,
      percentage: 0,
    },
  ],
  questions: [
    {
      exam_question_id: 301,
      question_number: 1,
      question_text: "Which answer is correct?",
      topics: ["Testing"],
      selected_answer: {
        label: "B",
        text: "Selected answer",
        feedback: "Not quite.",
      },
      correct_answers: [{ label: "A", text: "Correct answer" }],
      is_correct: false,
      marks_awarded: 0,
      marks_possible: 1,
      general_feedback_correct: "Nice work.",
      general_feedback_incorrect: "Review chapter 2.",
      item_difficulty: 0.5,
      point_biserial: 0.25,
      point_biserial_unavailable_reason: null,
      discrimination_index: null,
      discrimination_unavailable_reason:
        "Requires at least 8 completed results.",
    },
  ],
};


const ANONYMIZED_REPORT = {
  ...REPORT,
  student: {
    ...REPORT.student,
    student_number: null,
    first_name: null,
    last_name: null,
    email: null,
  },
};


function LocationProbe() {
  const location = useLocation();
  return (
    <div data-testid="location-probe">
      {location.pathname}
      {location.search}
    </div>
  );
}

function renderPage() {
  return render(
    <MemoryRouter
      initialEntries={[
        "/offerings/10/reports/students/5?courseId=1&examId=99",
      ]}
    >
      <Routes>
        <Route
          path="/offerings/:offeringId/reports/students/:studentId"
          element={<StudentReportPage />}
        />
      </Routes>
    </MemoryRouter>
  );
}


function renderEmbeddedPage(props = {}) {
  return render(
    <MemoryRouter initialEntries={["/?course=1"]}>
      <StudentReportPage
        embedded
        offeringId="10"
        studentId="5"
        courseId="1"
        examId="99"
        {...props}
      />
      <LocationProbe />
    </MemoryRouter>
  );
}


beforeEach(() => {
  vi.clearAllMocks();
  getOfferingReportAvailability.mockResolvedValue(AVAILABILITY);
  getStudentReport.mockImplementation(
    (_examId, _studentId, { anonymize = false } = {}) =>
      Promise.resolve(anonymize ? ANONYMIZED_REPORT : REPORT)
  );
  fetchStudentReportExport.mockResolvedValue({
    blob: {},
    filename: "fatima-ali-report.csv",
    format: "csv",
  });
});


describe("StudentReportPage", () => {
  it("shows identity, labels, selected answer, correct answer, and item metrics", async () => {
    renderPage();

    expect(
      await screen.findByRole("heading", { name: "Fatima Ali" })
    ).toBeInTheDocument();
    expect(screen.getByText("10010020")).toBeInTheDocument();
    expect(screen.getByText("fatima@example.edu")).toBeInTheDocument();
    expect(screen.getByText("B — Selected answer")).toBeInTheDocument();
    expect(screen.getByText("A — Correct answer")).toBeInTheDocument();
    expect(screen.getByText("Not quite.")).toBeInTheDocument();
    expect(screen.getByText("Review chapter 2.")).toBeInTheDocument();
    expect(screen.queryByText("Nice work.")).not.toBeInTheDocument();
    expect(screen.getByText("0.5000")).toBeInTheDocument();
    expect(screen.getAllByText("0.2500")).toHaveLength(2);
    expect(screen.getAllByText("Unavailable").length).toBeGreaterThan(0);
    expect(
      screen.getByRole("img", { name: "Percentile position 75.00%" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("img", {
        name: "Label performance",
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Item-Level Analysis" })
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/UR2\.17\s*·\s*Item diagnostics/i)
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        name: "Detailed Item-Level Analysis",
      })
    ).toBeInTheDocument();
    expect(screen.getByText("Average point-biserial")).toBeInTheDocument();
    expect(
      screen.getByRole("img", {
        name: "0 correct and 1 incorrect answers",
      })
    ).toBeInTheDocument();
    const unavailableMetrics = screen.getAllByText("Unavailable");
    expect(
      unavailableMetrics.some(
        (element) =>
          element.getAttribute("title") ===
          "Requires at least 8 completed results."
      )
    ).toBe(true);
  });

  it("refetches anonymized report data and removes direct PII from the view", async () => {
    const user = userEvent.setup();

    renderPage();

    expect(
      await screen.findByRole("heading", { name: "Fatima Ali" })
    ).toBeInTheDocument();
    expect(screen.getByText("10010020")).toBeInTheDocument();
    expect(screen.getByText("fatima@example.edu")).toBeInTheDocument();

    await user.click(
      screen.getByRole("checkbox", {
        name: "Anonymize report & export",
      })
    );

    expect(
      await screen.findByRole("heading", {
        name: "STU-AAAAAAAAAAAAAAAAAAAAAAAA",
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        name: "STU-AAAAAAAAAAAAAAAAAAAAAAAA",
      })
    ).toBeInTheDocument();
    expect(screen.queryByText("Fatima Ali")).not.toBeInTheDocument();
    expect(screen.queryByText("10010020")).not.toBeInTheDocument();
    expect(screen.queryByText("fatima@example.edu")).not.toBeInTheDocument();
    expect(screen.queryByText("Student number")).not.toBeInTheDocument();
    expect(screen.queryByText("Email")).not.toBeInTheDocument();

    expect(getStudentReport).toHaveBeenLastCalledWith("99", "5", {
      anonymize: true,
    });
  });

  it("loads embedded reports anonymously from the first request when requested", async () => {
    renderEmbeddedPage({ initialAnonymize: true });

    expect(
      await screen.findByRole("heading", {
        name: "STU-AAAAAAAAAAAAAAAAAAAAAAAA",
      })
    ).toBeInTheDocument();
    expect(screen.queryByText("Fatima Ali")).not.toBeInTheDocument();
    expect(screen.queryByText("10010020")).not.toBeInTheDocument();
    expect(screen.queryByText("fatima@example.edu")).not.toBeInTheDocument();

    expect(getStudentReport).toHaveBeenLastCalledWith("99", "5", {
      anonymize: true,
    });
  });

  it("renders internally without route breadcrumbs or navigation", async () => {
    renderEmbeddedPage();

    expect(
      await screen.findByRole("region", {
        name: "Individual student report",
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Fatima Ali" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("navigation", { name: "Breadcrumb" })
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("location-probe")).toHaveTextContent(
      "/?course=1"
    );
  });

  it("exports the individual report with the chosen privacy options", async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByRole("heading", { name: "Fatima Ali" });
    await user.click(
      screen.getByRole("checkbox", { name: "Anonymize report & export" })
    );
    await screen.findByRole("heading", {
      name: "STU-AAAAAAAAAAAAAAAAAAAAAAAA",
    });
    await user.click(
      screen.getByRole("checkbox", { name: "Include answer key" })
    );
    await user.click(screen.getByRole("button", { name: "Export CSV" }));

    await waitFor(() => {
      expect(fetchStudentReportExport).toHaveBeenCalledWith({
        examId: "99",
        studentId: "5",
        format: "csv",
        anonymize: true,
        includeAnswerKey: false,
      });
    });
    expect(
      screen.getByRole("dialog", { name: "Export preview" })
    ).toBeInTheDocument();
    expect(screen.getByText("fatima-ali-report.csv")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Close preview" }));
    expect(
      screen.queryByRole("dialog", { name: "Export preview" })
    ).not.toBeInTheDocument();
  });

  it("changes exams without refetching student availability", async () => {
    const user = userEvent.setup();
    const secondExam = {
      exam_id: 100,
      exam_title: "Midterm Exam",
      exam_date: "2026-06-20",
      status: "analytics_available",
      result_count: 1,
    };
    getOfferingReportAvailability.mockResolvedValue({
      ...AVAILABILITY,
      exams: [...AVAILABILITY.exams, secondExam],
      student_results: [{ student_id: 5, exam_ids: [99, 100] }],
    });
    getStudentReport.mockImplementation((examId) =>
      Promise.resolve({
        ...REPORT,
        context: {
          ...REPORT.context,
          exam_id: Number(examId),
          exam_title:
            String(examId) === "100" ? "Midterm Exam" : "Final Exam",
        },
      })
    );

    renderPage();
    await screen.findByRole("heading", { name: "Fatima Ali" });
    getOfferingReportAvailability.mockClear();

    await user.selectOptions(screen.getByRole("combobox"), "100");

    await waitFor(() => {
      expect(getStudentReport).toHaveBeenLastCalledWith(
        "100",
        "5",
        { anonymize: false }
      );
    });
    expect(getOfferingReportAvailability).not.toHaveBeenCalled();
    expect(
      screen.getByRole("heading", { name: "Fatima Ali" })
    ).toBeInTheDocument();
  });

  it("shows a no-result state for a roster student without processed results", async () => {
    getOfferingReportAvailability.mockResolvedValue({
      ...AVAILABILITY,
      student_results: [],
    });

    renderPage();

    expect(
      await screen.findByRole("heading", {
        name: "No processed result for this student",
      })
    ).toBeInTheDocument();
    expect(getStudentReport).not.toHaveBeenCalled();
  });
});
