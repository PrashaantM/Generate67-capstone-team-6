import React from "react";
import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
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
  fetchBulkStudentReportsExport,
  fetchStudentReportExport,
  getExamReportOverview,
  getOfferingReportAvailability,
  getReportFilterOptions,
} from "../api/reports";

vi.mock("../components/Layout", () => ({
  useSetPageMeta: vi.fn(),
}));

vi.mock("../api/reports", () => ({
  getOfferingReportAvailability: vi.fn(),
  getReportFilterOptions: vi.fn(),
  getExamReportOverview: vi.fn(),
  fetchStudentReportExport: vi.fn(),
  fetchBulkStudentReportsExport: vi.fn(),
}));

vi.mock("../api/client", () => ({
  getBackendErrorMessage: vi.fn((_error, fallback) => fallback),
}));

vi.mock("../components/reports/ReportExportPreviewModal", () => ({
  default: ({ preview, onClose }) =>
    preview ? (
      <section role="dialog" aria-label="Export preview">
        <span>{preview.filename}</span>
        <button type="button" onClick={onClose}>
          Close preview
        </button>
      </section>
    ) : null,
}));

vi.mock("../pages/StudentReportPage", () => ({
  default: ({ studentId, initialAnonymize, onReturn }) => (
    <section aria-label="Individual student report">
      <span>Internal report for student {studentId}</span>
      <span>{initialAnonymize ? "Anonymized report" : "Identified report"}</span>
      <button type="button" onClick={onReturn}>
        Return to all reports
      </button>
    </section>
  ),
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

const FILTER_OPTIONS = {
  offerings: [
    {
      offering_id: 10,
      course_id: 1,
      course_code: "COSC 499",
      course_name: "Capstone",
      term: "Summer",
      year: 2026,
      section: "001",
      exams: AVAILABILITY.exams,
    },
    {
      offering_id: 11,
      course_id: 1,
      course_code: "COSC 499",
      course_name: "Capstone",
      term: "Winter",
      year: 2025,
      section: "002",
      exams: [
        {
          exam_id: 77,
          exam_title: "Historical Final",
          exam_date: "2025-12-10",
          status: "analytics_available",
          result_count: 2,
        },
      ],
    },
    {
      offering_id: 20,
      course_id: 2,
      course_code: "COSC 341",
      course_name: "Human Computer Interaction",
      term: "Winter",
      year: 2026,
      section: "001",
      exams: [
        {
          exam_id: 88,
          exam_title: "HCI Final",
          exam_date: "2026-04-20",
          status: "analytics_available",
          result_count: 2,
        },
      ],
    },
  ],
};

const SECOND_AVAILABILITY = {
  offering_id: 20,
  course_id: 2,
  course_code: "COSC 341",
  course_name: "Human Computer Interaction",
  term: "Winter",
  year: 2026,
  section: "001",
  exams: FILTER_OPTIONS.offerings[2].exams,
  student_results: [
    { student_id: 5, exam_ids: [88] },
    { student_id: 6, exam_ids: [88] },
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
    {
      student_exam_result_id: 102,
      student_id: 6,
      anonymous_id: "STU-BBBBBBBBBBBBBBBBBBBBBBBB",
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

const ANONYMIZED_OVERVIEW = {
  ...OVERVIEW,
  students: OVERVIEW.students.map((student) => ({
    ...student,
    student_number: null,
    first_name: null,
    last_name: null,
    email: null,
  })),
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
      initialEntries={["/offerings/10/reports?courseId=1&examId=99"]}
    >
      <Routes>
        <Route
          path="/offerings/:offeringId/reports"
          element={
            <>
              <StudentReportsPage />
              <LocationProbe />
            </>
          }
        />

        <Route
          path="/offerings/:offeringId/reports/students/:studentId"
          element={<LocationProbe />}
        />
      </Routes>
    </MemoryRouter>
  );
}

function renderEmbeddedPage(onContextChange = vi.fn()) {
  function EmbeddedHarness() {
    const [selectedStudent, setSelectedStudent] = React.useState(null);

    return (
      <>
        <StudentReportsPage
          embedded
          offeringId="10"
          courseId="1"
          onContextChange={onContextChange}
          selectedStudent={selectedStudent}
          onOpenStudent={setSelectedStudent}
          onCloseStudent={() => setSelectedStudent(null)}
        />

        <LocationProbe />
      </>
    );
  }

  return render(
    <MemoryRouter initialEntries={["/?course=1"]}>
      <EmbeddedHarness />
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();

  getOfferingReportAvailability.mockImplementation((offeringId) =>
    Promise.resolve(
      String(offeringId) === "20"
        ? SECOND_AVAILABILITY
        : AVAILABILITY
    )
  );

  getReportFilterOptions.mockResolvedValue(FILTER_OPTIONS);

  getExamReportOverview.mockImplementation(
    (_examId, { anonymize = false } = {}) =>
      Promise.resolve(anonymize ? ANONYMIZED_OVERVIEW : OVERVIEW)
  );

  fetchStudentReportExport.mockResolvedValue({
    blob: {},
    filename: "fatima-ali-report.pdf",
    format: "pdf",
  });

  fetchBulkStudentReportsExport.mockResolvedValue({
    blob: {},
    filename: "selected-student-reports.csv",
    format: "csv",
  });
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

    expect(
      screen.getAllByText("75.00%").length
    ).toBeGreaterThanOrEqual(2);

    expect(
      screen.getByRole("group", {
        name: /Cohort score distribution for 2 students/,
      })
    ).toBeInTheDocument();

    expect(
      screen.getByText("Mean 75.00%")
    ).toBeInTheDocument();

    expect(
      screen.getByText("Median 75.00%")
    ).toBeInTheDocument();

    const distributionSection = screen.getByRole("region", {
      name: "Cohort Score Distribution",
    });

    expect(
      within(distributionSection).getByText("Students")
    ).toBeInTheDocument();

    expect(
      within(distributionSection).getByText("Score band (%)")
    ).toBeInTheDocument();

    expect(
      screen.getByTestId("mean-reference-marker")
    ).toHaveAttribute("data-position", "75");

    expect(
      screen.getByTestId("median-reference-marker")
    ).toHaveAttribute("data-position", "75");

    expect(
      screen.getByRole("img", {
        name: "Cohort score distribution chart for 2 students",
      })
    ).toBeInTheDocument();

    expect(
      screen.getByLabelText("Report filters")
    ).toBeInTheDocument();

    const filters =
      screen.getByLabelText("Report filters");

    const headline =
      screen.getByRole("heading", {
        name: "Student Reports & Export",
      });

    const pageChildren = [
      ...filters.closest("main").children,
    ];

    expect(
      pageChildren.indexOf(filters)
    ).toBeGreaterThan(
      pageChildren.indexOf(
        headline.closest("header")
      )
    );

    const reportLink =
      screen.getAllByRole("link", {
        name: "View report",
      })[0];

    expect(reportLink).toHaveAttribute(
      "href",
      "/offerings/10/reports/students/5?courseId=1&examId=99"
    );

    expect(
      screen.getAllByRole("button", {
        name: "Export PDF",
      })
    ).toHaveLength(2);
  });

  it("refetches anonymized overview data and removes direct PII from the view", async () => {
    const user = userEvent.setup();

    renderPage();

    expect(await screen.findByText("Fatima Ali")).toBeInTheDocument();
    expect(screen.getByText("fatima@example.edu")).toBeInTheDocument();
    expect(screen.getByText("10010020")).toBeInTheDocument();

    await user.click(
      screen.getByRole("checkbox", {
        name: "Anonymize reports & exports",
      })
    );

    expect(
      await screen.findByText("STU-AAAAAAAAAAAAAAAAAAAAAAAA")
    ).toBeInTheDocument();

    expect(
      screen.getByText("STU-BBBBBBBBBBBBBBBBBBBBBBBB")
    ).toBeInTheDocument();
    expect(screen.queryByText("Fatima Ali")).not.toBeInTheDocument();
    expect(screen.queryByText("Emma Brown")).not.toBeInTheDocument();
    expect(screen.queryByText("fatima@example.edu")).not.toBeInTheDocument();
    expect(screen.queryByText("emma@example.edu")).not.toBeInTheDocument();
    expect(screen.queryByText("10010020")).not.toBeInTheDocument();
    expect(screen.queryByText("10010006")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sort by Anonymous ID ascending" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Sort by Student #/ })
    ).not.toBeInTheDocument();

    expect(getExamReportOverview).toHaveBeenLastCalledWith("99", {
      anonymize: true,
    });
  });

  it("opens embedded individual reports in the current anonymized mode", async () => {
    const user = userEvent.setup();

    renderEmbeddedPage();

    await screen.findByText("Fatima Ali");

    await user.click(
      screen.getByRole("checkbox", {
        name: "Anonymize reports & exports",
      })
    );

    await screen.findByText("STU-AAAAAAAAAAAAAAAAAAAAAAAA");

    await user.click(
      screen.getAllByRole("button", {
        name: "View report",
      })[0]
    );

    expect(
      screen.getByRole("region", {
        name: "Individual student report",
      })
    ).toBeInTheDocument();
    expect(screen.getByText("Anonymized report")).toBeInTheDocument();
  });

  it("opens an individual report internally and restores the same roster state", async () => {
    const user = userEvent.setup();

    renderEmbeddedPage();

    await screen.findByText("Fatima Ali");

    const originalLocation =
      screen.getByTestId("location-probe").textContent;

    await user.click(
      screen.getByRole("button", {
        name: "Sort by Student ascending",
      })
    );

    expect(
      screen.getByRole("button", {
        name: "Sort by Student descending",
      })
    ).toBeInTheDocument();

    await user.click(
      screen.getAllByRole("button", {
        name: "View report",
      })[0]
    );

    expect(
      screen.getByRole("region", {
        name: "Individual student report",
      })
    ).toBeInTheDocument();

    expect(
      screen.getByText(
        "Internal report for student 6"
      )
    ).toBeInTheDocument();

    expect(
      screen.queryByRole("heading", {
        name: "Student Reports & Export",
      })
    ).not.toBeInTheDocument();

    expect(
      screen.getByTestId("location-probe")
    ).toHaveTextContent(originalLocation);

    await user.click(
      screen.getByRole("button", {
        name: "Return to all reports",
      })
    );

    expect(
      screen.getByRole("heading", {
        name: "Student Roster",
      })
    ).toBeInTheDocument();

    expect(
      screen.getByRole("button", {
        name: "Sort by Student descending",
      })
    ).toBeInTheDocument();

    expect(
      screen.getByTestId("location-probe")
    ).toHaveTextContent(originalLocation);
  });

  it("exports one report and selected reports with current options", async () => {
    const user = userEvent.setup();

    renderPage();

    await screen.findByText("Fatima Ali");

    await user.click(
      screen.getAllByRole("button", {
        name: "Export PDF",
      })[0]
    );

    await waitFor(() => {
      expect(
        fetchStudentReportExport
      ).toHaveBeenCalledWith({
        examId: "99",
        studentId: 5,
        format: "pdf",
        anonymize: false,
        includeAnswerKey: true,
      });
    });

    expect(
      screen.getByRole("dialog", {
        name: "Export preview",
      })
    ).toBeInTheDocument();

    expect(
      screen.getByText("fatima-ali-report.pdf")
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", {
        name: "Close preview",
      })
    );

    await user.click(
      screen.getByRole("checkbox", {
        name: "Select report for Fatima Ali",
      })
    );

    await user.click(
      screen.getByRole("checkbox", {
        name: "Anonymize reports & exports",
      })
    );

    await user.click(
      screen.getByRole("button", {
        name: "Export selected CSV",
      })
    );

    await waitFor(() => {
      expect(
        fetchBulkStudentReportsExport
      ).toHaveBeenCalledWith({
        examId: "99",
        studentIds: [5],
        format: "csv",
        anonymize: true,
        includeAnswerKey: true,
      });
    });

    expect(
      screen.getByRole("dialog", {
        name: "Export preview",
      })
    ).toBeInTheDocument();

    expect(
      screen.getByText(
        "selected-student-reports.csv"
      )
    ).toBeInTheDocument();
  });

  it("supports course, year, offering, exam, and selected-student filters", async () => {
    const user = userEvent.setup();

    renderPage();

    await screen.findByText("Fatima Ali");

    expect(
      screen.getByLabelText("Course")
    ).toHaveValue("1");

    expect(
      screen.getByLabelText("Year")
    ).toHaveValue("2026");

    expect(
      screen.getByLabelText("Offering")
    ).toHaveValue("10");

    expect(
      screen.getByLabelText("Exam")
    ).toHaveValue("99");

    expect(
      screen.getByRole("combobox", {
        name: "Student group",
      })
    ).toHaveValue("all");

    await user.click(
      screen.getByRole("checkbox", {
        name: "Select report for Fatima Ali",
      })
    );

    await user.selectOptions(
      screen.getByRole("combobox", {
        name: "Student group",
      }),
      "selected"
    );

    expect(
      screen.getByText("Fatima Ali")
    ).toBeInTheDocument();

    expect(
      screen.queryByText("Emma Brown")
    ).not.toBeInTheDocument();

    await user.selectOptions(
      screen.getByLabelText("Course"),
      "2"
    );

    await waitFor(() => {
      expect(
        screen.getByTestId("location-probe")
      ).toHaveTextContent(
        "/offerings/20/reports?courseId=2&examId=88"
      );
    });
  });

  it("keeps course filter changes inside the embedded Courses workspace", async () => {
    const user = userEvent.setup();

    const onContextChange = vi.fn();

    renderEmbeddedPage(onContextChange);

    await screen.findByText("Fatima Ali");

    const originalLocation =
      screen.getByTestId("location-probe").textContent;

    await user.selectOptions(
      screen.getByLabelText("Course"),
      "2"
    );

    expect(
      onContextChange
    ).toHaveBeenCalledWith({
      courseId: 2,
      offeringId: 20,
      examId: 88,
    });

    expect(
      screen.getByTestId("location-probe")
    ).toHaveTextContent(originalLocation);
  });

  it("keeps year and exam changes inside the embedded Courses workspace", async () => {
    const user = userEvent.setup();

    const onContextChange = vi.fn();

    renderEmbeddedPage(onContextChange);

    await screen.findByText("Fatima Ali");

    const originalLocation =
      screen.getByTestId("location-probe").textContent;

    await user.selectOptions(
      screen.getByLabelText("Year"),
      "2025"
    );

    expect(
      onContextChange
    ).toHaveBeenCalledWith({
      courseId: 1,
      offeringId: 11,
      examId: 77,
    });

    expect(
      screen.getByTestId("location-probe")
    ).toHaveTextContent(originalLocation);
  });

  it("filters the roster by a selected score band and clears the filter", async () => {
    const user = userEvent.setup();

    renderPage();

    await screen.findByText("Fatima Ali");

    const scoreBandButton =
      screen.getByRole("button", {
        name: /70–79%: 1 student\. Filter roster to this score band/,
      });

    await user.hover(scoreBandButton);

    expect(
      screen.getByTestId(
        "score-band-highlight-70"
      )
    ).toHaveAttribute("data-state", "hover");

    await user.click(scoreBandButton);

    const activeBandHighlight =
      screen.getByTestId(
        "score-band-highlight-70"
      );

    const activeBandBar =
      screen.getByTestId(
        "active-score-band-bar"
      );

    expect(
      activeBandHighlight
    ).toHaveAttribute(
      "data-state",
      "active"
    );

    expect(
      activeBandBar
    ).toHaveAttribute(
      "x",
      activeBandHighlight.getAttribute("x")
    );

    expect(
      activeBandBar
    ).toHaveAttribute(
      "width",
      activeBandHighlight.getAttribute("width")
    );

    expect(
      screen.getByText("Emma Brown")
    ).toBeInTheDocument();

    expect(
      screen.queryByText("Fatima Ali")
    ).not.toBeInTheDocument();

    expect(
      screen.getByRole("button", {
        name: "← Show all scores",
      })
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", {
        name: "← Show all scores",
      })
    );

    expect(
      screen.getByText("Emma Brown")
    ).toBeInTheDocument();

    expect(
      screen.getByText("Fatima Ali")
    ).toBeInTheDocument();
  });

  it("uses identical fractional score-band boundaries for the chart and roster", async () => {
    const user = userEvent.setup();

    getExamReportOverview.mockResolvedValue({
      ...OVERVIEW,
      cohort: {
        ...OVERVIEW.cohort,
        mean_percentage: 42.25,
        median_percentage: 42.25,
        min_percentage: 39.5,
        max_percentage: 45,
      },
      students: [
        {
          ...OVERVIEW.students[0],
          percentage: 39.5,
        },
        {
          ...OVERVIEW.students[1],
          percentage: 45,
        },
      ],
    });

    renderPage();

    await screen.findByText("Fatima Ali");

    await user.click(
      screen.getByRole("button", {
        name: /30–39%: 1 student\. Filter roster to this score band/,
      })
    );

    expect(
      screen.getByText("Fatima Ali")
    ).toBeInTheDocument();

    expect(
      screen.queryByText("Emma Brown")
    ).not.toBeInTheDocument();
  });

  it("changes exams without refetching availability or replacing the page shell", async () => {
    const user = userEvent.setup();

    const secondExam = {
      exam_id: 100,
      exam_title: "Midterm Exam",
      exam_date: "2026-06-20",
      status: "analytics_available",
      result_count: 2,
    };

    getOfferingReportAvailability.mockResolvedValue({
      ...AVAILABILITY,
      exams: [
        ...AVAILABILITY.exams,
        secondExam,
      ],
      student_results:
        AVAILABILITY.student_results.map(
          (entry) => ({
            ...entry,
            exam_ids: [99, 100],
          })
        ),
    });

    getExamReportOverview.mockImplementation(
      (examId) =>
        Promise.resolve({
          ...OVERVIEW,
          context: {
            ...OVERVIEW.context,
            exam_id: Number(examId),
            exam_title:
              String(examId) === "100"
                ? "Midterm Exam"
                : "Final Exam",
          },
        })
    );

    renderPage();

    await screen.findByText("Fatima Ali");

    getOfferingReportAvailability.mockClear();
    getReportFilterOptions.mockClear();

    await user.selectOptions(
      screen.getByLabelText("Exam"),
      "100"
    );

    await waitFor(() => {
      expect(
        getExamReportOverview
      ).toHaveBeenLastCalledWith("100", { anonymize: false });
    });

    expect(
      getOfferingReportAvailability
    ).not.toHaveBeenCalled();

    expect(
      getReportFilterOptions
    ).not.toHaveBeenCalled();

    expect(
      screen.getByRole("heading", {
        name: "Student Reports & Export",
      })
    ).toBeInTheDocument();

    expect(
      screen.getByLabelText("Report filters")
    ).toBeInTheDocument();
  });

  it("hides mean and median chart annotations when statistics are unavailable", async () => {
    getExamReportOverview.mockResolvedValue({
      ...OVERVIEW,
      cohort: {
        ...OVERVIEW.cohort,
        mean_percentage: null,
        median_percentage: null,
        population_sd: null,
      },
    });

    renderPage();

    await screen.findByText("Fatima Ali");

    expect(
      screen.queryByText("Mean Unavailable")
    ).not.toBeInTheDocument();

    expect(
      screen.queryByText("Median Unavailable")
    ).not.toBeInTheDocument();

    expect(
      screen.queryByText("At or above mean")
    ).not.toBeInTheDocument();

    expect(
      screen.queryByText("Below mean")
    ).not.toBeInTheDocument();

    expect(
      screen.getAllByText("Unavailable").length
    ).toBeGreaterThanOrEqual(3);
  });

  it("sorts student rows by text and numeric columns", async () => {
    const user = userEvent.setup();

    renderPage();

    await screen.findByText("Fatima Ali");

    const studentRows = () =>
      screen
        .getAllByRole("row")
        .slice(1)
        .filter((row) =>
          within(row).queryByRole("link", {
            name: "View report",
          })
        );

    expect(
      studentRows()[0]
    ).toHaveTextContent("Fatima Ali");

    await user.click(
      screen.getByRole("button", {
        name: "Sort by Student ascending",
      })
    );

    expect(
      studentRows()[0]
    ).toHaveTextContent("Emma Brown");

    await user.click(
      screen.getByRole("button", {
        name: "Sort by Student descending",
      })
    );

    expect(
      studentRows()[0]
    ).toHaveTextContent("Fatima Ali");

    await user.click(
      screen.getByRole("button", {
        name: "Sort by Student # ascending",
      })
    );

    expect(
      studentRows()[0]
    ).toHaveTextContent("10010006");

    await user.click(
      screen.getByRole("button", {
        name: "Sort by Student # descending",
      })
    );

    expect(
      studentRows()[0]
    ).toHaveTextContent("10010020");
  });

  it("keeps cohort statistics based on all processed results for a selected group", async () => {
    const user = userEvent.setup();

    renderPage();

    await screen.findByText("Fatima Ali");

    await user.click(
      screen.getByRole("checkbox", {
        name: "Select report for Fatima Ali",
      })
    );

    await user.selectOptions(
      screen.getByRole("combobox", {
        name: "Student group",
      }),
      "selected"
    );

    const cohortSummary =
      screen.getByLabelText("Cohort summary");

    const studentCountCard =
      within(cohortSummary)
        .getByText("Students")
        .closest("article");

    expect(
      studentCountCard
    ).toHaveTextContent("2");

    expect(
      screen.getByRole("group", {
        name: /Cohort score distribution for 2 students/,
      })
    ).toBeInTheDocument();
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

    expect(
      getExamReportOverview
    ).not.toHaveBeenCalled();
  });
});
