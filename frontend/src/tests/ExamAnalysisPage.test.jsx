import React from "react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  MemoryRouter,
  Route,
  Routes,
  useNavigate,
} from "react-router-dom";
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  getCoursePerformance,
  getExamSimilarity,
  getExamSummary,
} from "../api/analysis";
import { getBackendErrorMessage } from "../api/client";
import { fetchExam } from "../api/exams";
import { removeExamResults } from "../api/results";
import ExamAnalysisPage from "../pages/ExamAnalysisPage";
import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";

vi.mock("../api/analysis", () => ({
  getCoursePerformance: vi.fn(),
  getExamSimilarity: vi.fn(),
  getExamSummary: vi.fn(),
}));

vi.mock("../api/client", () => ({
  getBackendErrorMessage: vi.fn(),
}));

vi.mock("../api/exams", () => ({
  fetchExam: vi.fn(),
}));

vi.mock("../api/results", () => ({
  removeExamResults: vi.fn(),
}));

vi.mock("html2canvas", () => ({
  default: vi.fn().mockResolvedValue({
    width: 1200,
    height: 800,
    toDataURL: vi.fn(
      () => "data:image/png;base64,test-image"
    ),
  }),
}));

vi.mock("jspdf", () => ({
  jsPDF: vi.fn(function MockJsPDF() {
    return {
      internal: {
        pageSize: {
          getWidth: vi.fn(() => 210),
          getHeight: vi.fn(() => 297),
        },
      },
      setFont: vi.fn(),
      setFontSize: vi.fn(),
      setTextColor: vi.fn(),
      setFillColor: vi.fn(),
      setDrawColor: vi.fn(),
      setLineWidth: vi.fn(),
      roundedRect: vi.fn(),
      rect: vi.fn(),
      line: vi.fn(),
      text: vi.fn(),
      splitTextToSize: vi.fn((text) => [text]),
      addImage: vi.fn(),
      addPage: vi.fn(),
      output: vi.fn(
        () =>
          new Blob(["test-pdf"], {
            type: "application/pdf",
          })
      ),
    };
  }),
}));

vi.mock("../api/variants", () => ({
  formatVariantDisplayLabel: vi.fn(
    (variant) =>
      variant.display_label ??
      variant.variant_label ??
      `Variant ${variant.variant_id}`
  ),
}));

vi.mock("../components/Layout", () => ({
  useSetPageMeta: vi.fn(),
}));

vi.mock(
  "../components/analysis/AnalysisCharts",
  () => ({
    CoursePerformanceTrend: ({ exams }) => (
      <div data-testid="course-performance-trend">
        Course performance exams: {exams.length}
        <table>
          <caption>
            Accessible course exam performance values
          </caption>
          <thead>
            <tr>
              <th>Exam</th>
              <th>Offering</th>
              <th>Students</th>
              <th>Average score</th>
            </tr>
          </thead>
          <tbody>
            {exams.map((exam, index) => (
              <tr key={exam.exam_id ?? index}>
                <th>{exam.exam_title ?? "Exam"}</th>
                <td>
                  {[
                    exam.term,
                    exam.year,
                    exam.section
                      ? `Section ${exam.section}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </td>
                <td>{exam.student_count}</td>
                <td>
                  {`${Number(
                    exam.average_percentage ?? 0
                  ).toFixed(1)}%`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ),

    DifficultyDiscriminationScatter: ({
      questions,
    }) => (
      <div data-testid="difficulty-discrimination-scatter">
        Scatter questions: {questions.length}
      </div>
    ),

    ScoreHistogram: ({ buckets }) => (
      <div data-testid="score-histogram">
        Histogram buckets: {buckets.length}
      </div>
    ),

    SimilarityOverview: ({ questions }) => (
      <div data-testid="similarity-overview">
        Similarity questions: {questions.length}
      </div>
    ),

    VariantPerformanceChart: ({ variants }) => (
      <div data-testid="variant-performance-chart">
        Variant results: {variants.length}
      </div>
    ),
  })
);

vi.mock("../pages/StudentReportsPage", () => ({
  default: () => (
    <div data-testid="student-reports-page">
      Student Reports
    </div>
  ),
}));

const examFixture = {
  exam_id: 42,
  exam_title: "Midterm Exam",
  course_id: 7,
  offering_id: 12,
  offering_term: "Fall",
  offering_year: 2026,
  offering_section: "001",
};

const similarityFixture = {
  overall_similarity_score: 0.8,
  questions: [
    {
      exam_question_id: 101,
      question_number: 1,
      similarity_score: 0.9,
      variant_stats: [
        {
          variant_id: 201,
          display_label: "Variant A",
          correct_rate: 0.8,
          correct_count: 8,
          response_count: 10,
        },
        {
          variant_id: 202,
          display_label: "Variant B",
          correct_rate: 0.7,
          correct_count: 7,
          response_count: 10,
        },
      ],
    },
    {
      exam_question_id: 102,
      question_number: 2,
      similarity_score: 0.6,
      variant_stats: [
        {
          variant_id: 201,
          display_label: "Variant A",
          correct_rate: 0.6,
          correct_count: 6,
          response_count: 10,
        },
        {
          variant_id: 202,
          display_label: "Variant B",
          correct_rate: 0.4,
          correct_count: 4,
          response_count: 10,
        },
      ],
    },
  ],
};

const summaryFixture = {
  student_count: 20,
  average_percentage: 75.25,
  median_percentage: 77.5,
  standard_deviation: 8.4,
  min_percentage: 50,
  max_percentage: 95,
  score_distribution: [
    {
      range: "0–49%",
      count: 1,
    },
    {
      range: "50–59%",
      count: 3,
    },
    {
      range: "60–69%",
      count: 4,
    },
    {
      range: "70–79%",
      count: 6,
    },
    {
      range: "80–89%",
      count: 4,
    },
    {
      range: "90–100%",
      count: 2,
    },
  ],
  variants: [
    {
      variant_id: 201,
      display_label: "Variant A",
      student_count: 10,
      average_percentage: 78,
      median_percentage: 80,
      standard_deviation: 7.5,
      min_percentage: 60,
      max_percentage: 95,
    },
    {
      variant_id: 202,
      display_label: "Variant B",
      student_count: 10,
      average_percentage: 72.5,
      median_percentage: 75,
      standard_deviation: 9.2,
      min_percentage: 50,
      max_percentage: 90,
    },
  ],
  questions: [
    {
      exam_question_id: 101,
      question_number: 1,
      difficulty: 0.85,
      point_biserial: 0.35,
      discrimination_index: 0.45,
      correct_count: 17,
      response_count: 20,
      general_feedback_correct: "Nice work.",
      general_feedback_incorrect: "Review chapter 2.",
    },
    {
      exam_question_id: 102,
      question_number: 2,
      difficulty: 0.65,
      point_biserial: 0.2,
      discrimination_index: 0.25,
      correct_count: 13,
      response_count: 20,
    },
    {
      exam_question_id: 103,
      question_number: 3,
      difficulty: 0.4,
      point_biserial: -0.1,
      discrimination_index: -0.05,
      correct_count: 8,
      response_count: 20,
    },
  ],
};

const coursePerformanceFixture = {
  exams: [
    {
      exam_id: 31,
      exam_title: "Midterm Exam",
      exam_date: "2025-10-15",
      section: "001",
      term: "Fall",
      year: 2025,
      student_count: 18,
      average_percentage: 72.5,
      median_percentage: 74,
      standard_deviation: 9.1,
      min_percentage: 45,
      max_percentage: 92,
    },
    {
      exam_id: 42,
      exam_title: "Midterm Exam",
      exam_date: "2026-10-14",
      section: "001",
      term: "Fall",
      year: 2026,
      student_count: 20,
      average_percentage: 75.25,
      median_percentage: 77.5,
      standard_deviation: 8.4,
      min_percentage: 50,
      max_percentage: 95,
    },
  ],
};

const emptySummaryFixture = {
  student_count: 0,
  average_percentage: null,
  median_percentage: null,
  standard_deviation: null,
  min_percentage: null,
  max_percentage: null,
  score_distribution: [],
  variants: [],
  questions: [],
};

const emptySimilarityFixture = {
  overall_similarity_score: null,
  questions: [],
};

function AnalysisNavigationControls() {
  const navigate = useNavigate();

  return (
    <button
      type="button"
      onClick={() =>
        navigate("/exams/99/analysis")
      }
    >
      Open second exam
    </button>
  );
}

function renderPage(
  initialEntry = "/exams/42/analysis"
) {
  return render(
    <MemoryRouter
      initialEntries={[initialEntry]}
    >
      <AnalysisNavigationControls />

      <Routes>
        <Route
          path="/exams/:examId/analysis"
          element={<ExamAnalysisPage />}
        />

        <Route
          path="/exams/:examId"
          element={<div>Exam Details Page</div>}
        />

        <Route
          path="/"
          element={<div>Course Analytics Page</div>}
        />

        <Route
          path="/courses"
          element={<div>Courses Page</div>}
        />

        <Route
          path="/courses/:courseId"
          element={<div>Course Offering Page</div>}
        />
      </Routes>
    </MemoryRouter>
  );
}

function mockSuccessfulAnalysis({
  exam = examFixture,
  similarity = similarityFixture,
  summary = summaryFixture,
  coursePerformance = coursePerformanceFixture,
} = {}) {
  fetchExam.mockResolvedValue(exam);

  getExamSimilarity.mockResolvedValue(
    similarity
  );

  getExamSummary.mockResolvedValue(
    summary
  );

  getCoursePerformance.mockResolvedValue(
    coursePerformance
  );
}

async function waitForAnalysisToLoad() {
  await screen.findByRole("heading", {
    name: "Midterm Exam Analysis",
  });
}

Object.defineProperty(
  URL,
  "createObjectURL",
  {
    configurable: true,
    writable: true,
    value: vi.fn(() => "about:blank"),
  }
);

Object.defineProperty(
  URL,
  "revokeObjectURL",
  {
    configurable: true,
    writable: true,
    value: vi.fn(),
  }
);

describe("ExamAnalysisPage", () => {
  beforeEach(() => {
    fetchExam.mockReset();
    getExamSimilarity.mockReset();
    getExamSummary.mockReset();
    getCoursePerformance.mockReset();
    getBackendErrorMessage.mockReset();
    removeExamResults.mockReset();
    html2canvas.mockClear();
    jsPDF.mockClear();

    getBackendErrorMessage.mockImplementation(
      (_error, fallbackMessage) =>
        fallbackMessage
    );
  });

  it("shows a loading state while the analysis requests are pending", () => {
    fetchExam.mockReturnValue(
      new Promise(() => {})
    );

    getExamSimilarity.mockReturnValue(
      new Promise(() => {})
    );

    getExamSummary.mockReturnValue(
      new Promise(() => {})
    );

    renderPage();

    expect(
      screen.getByText(
        "Loading exam analysis..."
      )
    ).toBeInTheDocument();
  });

  it("loads the exam, similarity, summary, and course performance", async () => {
    mockSuccessfulAnalysis();

    renderPage();

    await waitForAnalysisToLoad();

    expect(fetchExam).toHaveBeenCalledWith(
      "42"
    );

    expect(
      getExamSimilarity
    ).toHaveBeenCalledWith(42);

    expect(
      getExamSummary
    ).toHaveBeenCalledWith(42);

    await waitFor(() => {
      expect(
        getCoursePerformance
      ).toHaveBeenCalledWith(7);
    });
  });

  it("renders the exam header and course analytics breadcrumb links", async () => {
    mockSuccessfulAnalysis();

    renderPage();

    await waitForAnalysisToLoad();

    const breadcrumb =
      screen.getByRole(
        "navigation",
        {
          name: "Breadcrumb",
        }
      );

    const courseDetailsLink =
      within(breadcrumb).getByRole(
        "link",
        {
          name: "Back to Course Details",
        }
      );

    expect(
      courseDetailsLink
    ).toBeInTheDocument();

    expect(
      courseDetailsLink
    ).toHaveAttribute(
      "href",
      "/?course=7"
    );

    const analyticsLink =
      within(breadcrumb).getByRole(
        "link",
        {
          name: "Analytics",
        }
      );

    expect(
      analyticsLink
    ).toBeInTheDocument();

    expect(
      analyticsLink
    ).toHaveAttribute(
      "href",
      "/?course=7&view=analytics"
    );

    expect(
      within(breadcrumb).getByText(
        "Midterm Exam Analysis"
      )
    ).toHaveAttribute(
      "aria-current",
      "page"
    );

    expect(
      within(
        breadcrumb
      ).queryByRole("link", {
        name: "Back to Exam Details",
      })
    ).not.toBeInTheDocument();
  });

  it("removes analytics after confirmation and returns to course Analytics", async () => {
    mockSuccessfulAnalysis();

    removeExamResults.mockResolvedValue({
      message: "Removed.",
    });

    vi.stubGlobal(
      "confirm",
      vi.fn(() => true)
    );

    renderPage();

    await waitForAnalysisToLoad();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Delete Analysis",
      })
    );

    expect(
      window.confirm
    ).toHaveBeenCalledWith(
      'Remove all uploaded results for "Midterm Exam"?\n\n' +
        "This will delete student responses, scores, upload history, and the " +
        "current analysis. You will be able to import a new results CSV afterward."
    );

    await waitFor(() => {
      expect(
        removeExamResults
      ).toHaveBeenCalledWith("42");
    });

    expect(
      await screen.findByText(
        "Course Analytics Page"
      )
    ).toBeInTheDocument();
  });

  it("does not remove analytics when confirmation is declined", async () => {
    mockSuccessfulAnalysis();

    vi.stubGlobal(
      "confirm",
      vi.fn(() => false)
    );

    renderPage();

    await waitForAnalysisToLoad();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Delete Analysis",
      })
    );

    expect(
      removeExamResults
    ).not.toHaveBeenCalled();
  });

  it("renders the overall exam summary statistics", async () => {
    mockSuccessfulAnalysis();

    renderPage();

    await waitForAnalysisToLoad();

    const summarySection =
      screen.getByRole("region", {
        name: "Overall exam statistics",
      });

    expect(
      within(
        summarySection
      ).getByText("Students")
    ).toBeInTheDocument();

    expect(
      within(
        summarySection
      ).getByText("20")
    ).toBeInTheDocument();

    expect(
      within(
        summarySection
      ).getByText("Average")
    ).toBeInTheDocument();

    expect(
      within(
        summarySection
      ).getByText("75.3%")
    ).toBeInTheDocument();

    expect(
      within(
        summarySection
      ).getByText("Median")
    ).toBeInTheDocument();

    expect(
      within(
        summarySection
      ).getByText("77.5%")
    ).toBeInTheDocument();

    expect(
      within(
        summarySection
      ).getByText(
        "Standard Deviation"
      )
    ).toBeInTheDocument();

    expect(
      within(
        summarySection
      ).getByText("8.4%")
    ).toBeInTheDocument();

    expect(
      within(
        summarySection
      ).getByText("Lowest")
    ).toBeInTheDocument();

    expect(
      within(
        summarySection
      ).getByText("50.0%")
    ).toBeInTheDocument();

    expect(
      within(
        summarySection
      ).getByText("Highest")
    ).toBeInTheDocument();

    expect(
      within(
        summarySection
      ).getByText("95.0%")
    ).toBeInTheDocument();

    expect(
      within(
        summarySection
      ).getByText(
        "Questions to Review"
      )
    ).toBeInTheDocument();

    expect(
      within(
        summarySection
      ).getByText("1")
    ).toBeInTheDocument();
  });

  it("renders all analysis quadrants", async () => {
    mockSuccessfulAnalysis();

    renderPage();

    await waitForAnalysisToLoad();

    expect(
      screen.getByRole("heading", {
        name: "Score Distribution",
      })
    ).toBeInTheDocument();

    expect(
      screen.getByTestId(
        "score-histogram"
      )
    ).toHaveTextContent(
      "Histogram buckets: 6"
    );

    expect(
      screen.getByRole("heading", {
        name: "Question Analysis",
      })
    ).toBeInTheDocument();

    expect(
      screen.getByTestId(
        "difficulty-discrimination-scatter"
      )
    ).toHaveTextContent(
      "Scatter questions: 3"
    );

    expect(
      screen.getByRole("heading", {
        name: "Variant Performance",
      })
    ).toBeInTheDocument();

    expect(
      screen.getByTestId(
        "variant-performance-chart"
      )
    ).toHaveTextContent(
      "Variant results: 2"
    );

    expect(
      screen.getByRole("heading", {
        name: "Question Similarity",
      })
    ).toBeInTheDocument();

    expect(
      screen.getByTestId(
        "similarity-overview"
      )
    ).toHaveTextContent(
      "Similarity questions: 2"
    );
  });

  it("renders the course performance trend", async () => {
    mockSuccessfulAnalysis();

    renderPage();

    await waitForAnalysisToLoad();

    expect(
      screen.getByRole("heading", {
        name: "Course Performance Trend",
      })
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(
        screen.getByTestId(
          "course-performance-trend"
        )
      ).toHaveTextContent(
        "Course performance exams: 2"
      );
    });
  });

  it("keeps the exam dashboard available when course performance loading fails", async () => {
    mockSuccessfulAnalysis();

    const coursePerformanceError =
      new Error(
        "Course performance request failed"
      );

    getCoursePerformance.mockRejectedValue(
      coursePerformanceError
    );

    getBackendErrorMessage.mockImplementation(
      (error, fallbackMessage) =>
        error ===
        coursePerformanceError
          ? "Course performance is unavailable."
          : fallbackMessage
    );

    renderPage();

    await waitForAnalysisToLoad();

    expect(
      screen.getByRole("region", {
        name: "Overall exam statistics",
      })
    ).toBeInTheDocument();

    expect(
      await screen.findByText(
        "Course performance is unavailable."
      )
    ).toBeInTheDocument();

    expect(
      getBackendErrorMessage
    ).toHaveBeenCalledWith(
      coursePerformanceError,
      "Unable to load course performance."
    );

    expect(
      screen.queryByText(
        "Analysis could not be loaded"
      )
    ).not.toBeInTheDocument();

    expect(
      screen.queryByTestId(
        "course-performance-trend"
      )
    ).not.toBeInTheDocument();
  });

  it("passes item statistics to the difficulty and discrimination scatter plot", async () => {
    mockSuccessfulAnalysis();

    renderPage();

    await waitForAnalysisToLoad();

    expect(
      screen.getByTestId(
        "difficulty-discrimination-scatter"
      )
    ).toHaveTextContent(
      "Scatter questions: 3"
    );

    const heading =
      screen.getByRole("heading", {
        name: "Question Analysis",
      });

    const section =
      heading.closest("section");

    expect(section).not.toBeNull();

    expect(
      within(section).getByText(
        /Difficulty,\s*discrimination,\s*and\s*item-level\s*performance/i
      )
    ).toBeInTheDocument();
  });

  it("renders the questions-to-review summary", async () => {
    mockSuccessfulAnalysis();

    renderPage();

    await waitForAnalysisToLoad();

    const summarySection =
      screen.getByRole("region", {
        name: "Overall exam statistics",
      });

    const reviewLabel =
      within(
        summarySection
      ).getByText(
        "Questions to Review"
      );

    const reviewCard =
      reviewLabel.closest("article");

    expect(
      reviewCard
    ).not.toBeNull();

    expect(
      within(
        reviewCard
      ).getByText("1")
    ).toBeInTheDocument();
  });

  it("renders the exact variant comparison values", async () => {
    mockSuccessfulAnalysis();

    renderPage();

    await waitForAnalysisToLoad();

    const heading =
      screen.getByRole("heading", {
        name: "Variant Performance",
      });

    const section =
      heading.closest("section");

    expect(section).not.toBeNull();

    const table =
      within(section).getByRole(
        "table"
      );

    const rows =
      within(table).getAllByRole(
        "row"
      );

    expect(rows).toHaveLength(3);

    expect(
      within(
        rows[1]
      ).getByText("Variant A")
    ).toBeInTheDocument();

    expect(
      within(rows[1]).getByText(
        "10"
      )
    ).toBeInTheDocument();

    expect(
      within(rows[1]).getByText(
        "78.0%"
      )
    ).toBeInTheDocument();

    expect(
      within(rows[1]).getByText(
        "80.0%"
      )
    ).toBeInTheDocument();

    expect(
      within(rows[1]).getByText(
        "7.5%"
      )
    ).toBeInTheDocument();

    expect(
      within(rows[1]).getByText(
        /60\.0%/
      )
    ).toBeInTheDocument();

    expect(
      within(rows[1]).getByText(
        /95\.0%/
      )
    ).toBeInTheDocument();
  });

  it("renders item statistics and their interpretation labels", async () => {
    mockSuccessfulAnalysis();

    renderPage();

    await waitForAnalysisToLoad();

    const heading =
      screen.getByRole("heading", {
        name: "Question Analysis",
      });

    const section =
      heading.closest("section");

    expect(section).not.toBeNull();

    const table =
      within(section).getByRole(
        "table"
      );

    const rows =
      within(table).getAllByRole(
        "row"
      );

    expect(rows).toHaveLength(4);

    expect(
      within(rows[1]).getByText(
        "Q1"
      )
    ).toBeInTheDocument();

    expect(
      within(rows[1]).getByText(
        "85%"
      )
    ).toBeInTheDocument();

    expect(
      within(rows[1]).getByText(
        "Easy"
      )
    ).toBeInTheDocument();

    expect(
      within(rows[1]).getByText(
        "0.350"
      )
    ).toBeInTheDocument();

    expect(
      within(rows[1]).getAllByText(
        "Strong"
      )
    ).toHaveLength(2);

    expect(
      within(rows[2]).getAllByText(
        "Moderate"
      )
    ).toHaveLength(2);

    expect(
      within(rows[2]).getAllByText(
        "Acceptable"
      )
    ).toHaveLength(1);

    expect(
      within(rows[3]).getByText(
        "Difficult"
      )
    ).toBeInTheDocument();

    expect(
      within(rows[3]).getAllByText(
        "Review"
      )
    ).toHaveLength(2);

    expect(
      within(rows[1]).getByLabelText(
        "Has feedback"
      )
    ).toBeInTheDocument();

    expect(
      within(
        rows[2]
      ).queryByLabelText(
        "Has feedback"
      )
    ).not.toBeInTheDocument();

    expect(
      within(rows[2]).getByText(
        "—"
      )
    ).toBeInTheDocument();
  });

  it("marks a question still being hand-graded instead of scoring it", async () => {
    /**
     * Its statistics come back null, and Number(null) is 0, which is finite:
     * a question nobody had graded printed 0%, Difficult and Weak, and was
     * counted among the questions needing review.
     */
    mockSuccessfulAnalysis({
      summary: {
        ...summaryFixture,
        questions_awaiting_grading: 1,
        questions: [
          summaryFixture.questions[0],
          {
            exam_question_id: 104,
            question_number: 4,
            difficulty: null,
            point_biserial: null,
            discrimination_index: null,
            awaiting_grading_count: 12,
            is_fully_graded: false,
            correct_count: 5,
            response_count: 20,
          },
        ],
      },
    });

    renderPage();

    await waitForAnalysisToLoad();

    const section = screen
      .getByRole("heading", {
        name: "Question Analysis",
      })
      .closest("section");

    const rows = within(
      within(section).getByRole("table")
    ).getAllByRole("row");

    // The question is still listed, rather than dropped from the table.
    expect(
      within(rows[2]).getByText("Q4")
    ).toBeInTheDocument();

    expect(
      within(rows[2]).getAllByText("N/A")
    ).toHaveLength(3);

    expect(
      within(rows[2]).getAllByText(
        "Awaiting grading"
      )
    ).toHaveLength(3);

    expect(
      within(rows[2]).queryByText(
        "Difficult"
      )
    ).not.toBeInTheDocument();

    const reviewCard = within(
      screen.getByRole("region", {
        name: "Overall exam statistics",
      })
    )
      .getByText("Questions to Review")
      .closest("article");

    // Q1 is strong on both measures and Q4 has nothing to judge, so neither
    // question is one to review.
    expect(
      within(reviewCard).getByText("0")
    ).toBeInTheDocument();
  });

  it("renders question-level variant performance", async () => {
    mockSuccessfulAnalysis();

    renderPage();

    await waitForAnalysisToLoad();

    const heading =
      screen.getByRole("heading", {
        name: "Question Similarity",
      });

    const section =
      heading.closest("section");

    expect(section).not.toBeNull();

    const table =
      within(section).getByRole(
        "table"
      );

    const rows =
      within(table).getAllByRole(
        "row"
      );

    expect(rows).toHaveLength(3);

    expect(
      within(rows[1]).getByText(
        "Q1"
      )
    ).toBeInTheDocument();

    expect(
      within(rows[1]).getByText(
        "90%"
      )
    ).toBeInTheDocument();

    expect(
      within(rows[1]).getByText(
        "Variant A"
      )
    ).toBeInTheDocument();

    expect(
      within(rows[1]).getByText(
        /80%\s*awarded\s*credit/
      )
    ).toBeInTheDocument();

    expect(
      within(rows[1]).getByText(
        /8\s*\/\s*10\s*fully\s*correct/
      )
    ).toBeInTheDocument();

    expect(
      within(rows[2]).getByText(
        "Variant B"
      )
    ).toBeInTheDocument();

    expect(
      within(rows[2]).getByText(
        /40%\s*awarded\s*credit/
      )
    ).toBeInTheDocument();

    expect(
      within(rows[2]).getByText(
        /4\s*\/\s*10\s*fully\s*correct/
      )
    ).toBeInTheDocument();
  });

  it("requests a filtered summary and refreshes the scatter plot when a variant is selected", async () => {
    const filteredSummary = {
      ...summaryFixture,
      student_count: 10,
      questions: [
        {
          exam_question_id: 101,
          question_number: 1,
          difficulty: 0.7,
          point_biserial: 0.28,
          discrimination_index: 0.3,
          correct_count: 7,
          response_count: 10,
        },
      ],
    };

    fetchExam.mockResolvedValue(
      examFixture
    );

    getExamSimilarity.mockResolvedValue(
      similarityFixture
    );

    getExamSummary
      .mockResolvedValueOnce(
        summaryFixture
      )
      .mockResolvedValueOnce(
        filteredSummary
      );

    getCoursePerformance.mockResolvedValue(
      coursePerformanceFixture
    );

    renderPage();

    await waitForAnalysisToLoad();

    const variantFilter =
      screen.getByLabelText(
        "Variant"
      );

    expect(
      variantFilter
    ).toHaveValue("");

    expect(
      screen.getByTestId(
        "difficulty-discrimination-scatter"
      )
    ).toHaveTextContent(
      "Scatter questions: 3"
    );

    fireEvent.change(
      variantFilter,
      {
        target: {
          value: "202",
        },
      }
    );

    await waitFor(() => {
      expect(
        getExamSummary
      ).toHaveBeenLastCalledWith(
        42,
        "202"
      );
    });

    await waitFor(() => {
      expect(
        variantFilter
      ).toHaveValue("202");
    });

    await waitFor(() => {
      expect(
        screen.getByTestId(
          "difficulty-discrimination-scatter"
        )
      ).toHaveTextContent(
        "Scatter questions: 1"
      );
    });

    expect(
      screen.getByRole("region", {
        name: "Overall exam statistics",
      })
    ).toHaveTextContent("10");
  });

  it("keeps the previous variant and summary when a new variant request fails", async () => {
    const variantASummary = {
      ...summaryFixture,
      student_count: 10,
      average_percentage: 81,
    };

    fetchExam.mockResolvedValue(
      examFixture
    );

    getExamSimilarity.mockResolvedValue(
      similarityFixture
    );

    getExamSummary
      .mockResolvedValueOnce(
        summaryFixture
      )
      .mockResolvedValueOnce(
        variantASummary
      )
      .mockRejectedValueOnce(
        new Error(
          "Variant B request failed"
        )
      );

    getCoursePerformance.mockResolvedValue(
      coursePerformanceFixture
    );

    renderPage();

    await waitForAnalysisToLoad();

    const variantFilter =
      screen.getByLabelText(
        "Variant"
      );

    fireEvent.change(
      variantFilter,
      {
        target: {
          value: "201",
        },
      }
    );

    await waitFor(() => {
      expect(
        variantFilter
      ).toHaveValue("201");
    });

    expect(
      screen.getAllByText(
        "81.0%"
      ).length
    ).toBeGreaterThan(0);

    fireEvent.change(
      variantFilter,
      {
        target: {
          value: "202",
        },
      }
    );

    expect(
      await screen.findByText(
        "Unable to update the analysis for the selected variant."
      )
    ).toBeInTheDocument();

    expect(
      variantFilter
    ).toHaveValue("201");

    expect(
      screen.getAllByText(
        "81.0%"
      ).length
    ).toBeGreaterThan(0);

    expect(
      getExamSummary
    ).toHaveBeenLastCalledWith(
      42,
      "202"
    );
  });

  it("shows the no-results state and disables variant filtering", async () => {
    mockSuccessfulAnalysis({
      similarity:
        emptySimilarityFixture,
      summary:
        emptySummaryFixture,
      coursePerformance: {
        exams: [],
      },
    });

    renderPage();

    await waitForAnalysisToLoad();

    expect(
      screen.getByRole("heading", {
        name: "No results available yet",
      })
    ).toBeInTheDocument();

    expect(
      screen.getByText(
        /Import processed exam results to generate this dashboard/i
      )
    ).toBeInTheDocument();

    expect(
      screen.getByLabelText(
        "Variant"
      )
    ).toBeDisabled();

    expect(
      screen.getByRole("button", {
        name: "Export Analysis",
      })
    ).toBeDisabled();

    expect(
      screen.queryByRole("heading", {
        name: "Question Analysis",
      })
    ).not.toBeInTheDocument();
  });

  it("shows section-level empty states when results exist but chart data is missing", async () => {
    mockSuccessfulAnalysis({
      similarity:
        emptySimilarityFixture,
      summary: {
        ...summaryFixture,
        student_count: 1,
        score_distribution: [],
        variants: [],
        questions: [],
      },
      coursePerformance: {
        exams: [],
      },
    });

    renderPage();

    await waitForAnalysisToLoad();

    expect(
      screen.getByTestId(
        "course-performance-trend"
      )
    ).toHaveTextContent(
      "Course performance exams: 0"
    );

    expect(
      screen.getByText(
        "No score-distribution data is available."
      )
    ).toBeInTheDocument();

    expect(
      screen.queryByTestId(
        "score-histogram"
      )
    ).not.toBeInTheDocument();

    expect(
      screen.queryByTestId(
        "difficulty-discrimination-scatter"
      )
    ).not.toBeInTheDocument();

    expect(
      screen.getAllByText(
        "No question-level responses were found."
      )
    ).toHaveLength(2);

    expect(
      screen.getAllByText(
        "No variant performance data is available."
      )
    ).toHaveLength(2);

    expect(
      screen.queryByTestId(
        "variant-performance-chart"
      )
    ).not.toBeInTheDocument();

    expect(
      screen.getAllByText(
        "No cross-variant similarity data is available."
      )
    ).toHaveLength(2);

    expect(
      screen.queryByTestId(
        "similarity-overview"
      )
    ).not.toBeInTheDocument();

    const summarySection =
      screen.getByRole("region", {
        name: "Overall exam statistics",
      });

    const reviewLabel =
      within(
        summarySection
      ).getByText(
        "Questions to Review"
      );

    const reviewCard =
      reviewLabel.closest("article");

    expect(
      reviewCard
    ).not.toBeNull();

    expect(
      within(
        reviewCard
      ).getByText("0")
    ).toBeInTheDocument();
  });

  it("displays a backend error message when loading fails", async () => {
    const requestError =
      new Error("Request failed");

    fetchExam.mockRejectedValue(
      requestError
    );

    getExamSimilarity.mockResolvedValue(
      emptySimilarityFixture
    );

    getExamSummary.mockResolvedValue(
      emptySummaryFixture
    );

    getBackendErrorMessage.mockReturnValue(
      "You do not have access to this exam."
    );

    renderPage();

    expect(
      await screen.findByText(
        "Analysis could not be loaded"
      )
    ).toBeInTheDocument();

    expect(
      screen.getByText(
        "You do not have access to this exam."
      )
    ).toBeInTheDocument();

    expect(
      getBackendErrorMessage
    ).toHaveBeenCalledWith(
      requestError,
      "Unable to load exam analysis."
    );

    expect(
      screen.queryByLabelText(
        "Variant"
      )
    ).not.toBeInTheDocument();

    expect(
      getCoursePerformance
    ).not.toHaveBeenCalled();
  });

  it("retries all analysis requests after a loading error", async () => {
    fetchExam
      .mockRejectedValueOnce(
        new Error(
          "Temporary error"
        )
      )
      .mockResolvedValueOnce(
        examFixture
      );

    getExamSimilarity.mockResolvedValue(
      similarityFixture
    );

    getExamSummary.mockResolvedValue(
      summaryFixture
    );

    getCoursePerformance.mockResolvedValue(
      coursePerformanceFixture
    );

    getBackendErrorMessage.mockReturnValue(
      "Temporary analysis error."
    );

    renderPage();

    await screen.findByText(
      "Temporary analysis error."
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Try Again",
      })
    );

    await waitForAnalysisToLoad();

    expect(
      fetchExam
    ).toHaveBeenCalledTimes(2);

    expect(
      getExamSimilarity
    ).toHaveBeenCalledTimes(2);

    expect(
      getExamSummary
    ).toHaveBeenCalledTimes(2);

    await waitFor(() => {
      expect(
        getCoursePerformance
      ).toHaveBeenCalledTimes(1);
    });
  });

  it("clears the previous exam state when navigating to another exam", async () => {
    let rejectSecondExam;

    const secondExamRequest =
      new Promise(
        (_resolve, reject) => {
          rejectSecondExam =
            reject;
        }
      );

    fetchExam
      .mockResolvedValueOnce(
        examFixture
      )
      .mockReturnValueOnce(
        secondExamRequest
      );

    getExamSimilarity
      .mockResolvedValueOnce(
        similarityFixture
      )
      .mockResolvedValueOnce(
        emptySimilarityFixture
      );

    getExamSummary
      .mockResolvedValueOnce(
        summaryFixture
      )
      .mockResolvedValueOnce(
        emptySummaryFixture
      );

    getCoursePerformance.mockResolvedValue(
      coursePerformanceFixture
    );

    renderPage();

    await waitForAnalysisToLoad();

    expect(
      screen.getByRole("heading", {
        name:
          "Midterm Exam Analysis",
      })
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Open second exam",
      })
    );

    expect(
      screen.getByText(
        "Loading exam analysis..."
      )
    ).toBeInTheDocument();

    expect(
      screen.queryByRole("heading", {
        name:
          "Midterm Exam Analysis",
      })
    ).not.toBeInTheDocument();

    expect(
      screen.queryByRole("region", {
        name:
          "Overall exam statistics",
      })
    ).not.toBeInTheDocument();

    rejectSecondExam(
      new Error(
        "Second exam failed"
      )
    );

    expect(
      await screen.findByText(
        "Analysis could not be loaded"
      )
    ).toBeInTheDocument();

    expect(
      screen.queryByText(
        "Midterm Exam Analysis"
      )
    ).not.toBeInTheDocument();

    expect(
      fetchExam
    ).toHaveBeenLastCalledWith(
      "99"
    );

    expect(
      getExamSimilarity
    ).toHaveBeenLastCalledWith(
      99
    );

    expect(
      getExamSummary
    ).toHaveBeenLastCalledWith(
      99
    );
  });

  it("switches between Overview and Student Report without navigating away", async () => {
    mockSuccessfulAnalysis();

    renderPage();

    await waitForAnalysisToLoad();

    const overviewButton =
      screen.getByRole(
        "button",
        {
          name: "Overview",
        }
      );

    const studentReportButton =
      screen.getByRole(
        "button",
        {
          name: "Student Report",
        }
      );

    expect(
      overviewButton
    ).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    expect(
      studentReportButton
    ).toHaveAttribute(
      "aria-pressed",
      "false"
    );

    fireEvent.click(
      studentReportButton
    );

    expect(
      screen.getByTestId(
        "student-reports-page"
      )
    ).toBeInTheDocument();

    expect(
      studentReportButton
    ).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    expect(
      overviewButton
    ).toHaveAttribute(
      "aria-pressed",
      "false"
    );

    fireEvent.click(
      overviewButton
    );

    expect(
      screen.queryByTestId(
        "student-reports-page"
      )
    ).not.toBeInTheDocument();

    expect(
      screen.getByRole("heading", {
        name:
          "Midterm Exam Analysis",
      })
    ).toBeInTheDocument();
  });

  it("gives the PDF preview an accessible dialog name", async () => {
    mockSuccessfulAnalysis();

    renderPage();

    await waitForAnalysisToLoad();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Export Analysis",
      })
    );

    const dialog =
      await screen.findByRole(
        "dialog",
        {
          name:
            "Analysis PDF Preview",
        }
      );

    expect(
      dialog
    ).toBeInTheDocument();

    expect(
      within(dialog).getByTitle(
        "Midterm Exam analysis PDF preview"
      )
    ).toBeInTheDocument();

    expect(
      within(dialog).getByText(
        "Close",
        {
          selector: "button",
        }
      )
    ).toBeInTheDocument();

    expect(
      within(dialog).getByText(
        "Download",
        {
          selector: "button",
        }
      )
    ).toBeInTheDocument();
  });

  describe("manual grading", () => {
    /**
     * The banner exists to answer the question a reader arrives with when
     * statistics are missing, so it has to state what is left and why, and it
     * must not carry the reader to the grading tab by itself.
     */
    const awaiting = {
      ...summaryFixture,
      responses_awaiting_grading: 50,
      questions_awaiting_grading: 5,
      manual_grading_question_count: 5,
    };

    it("says how much is left and why the statistics are short", async () => {
      getExamSummary.mockResolvedValue(awaiting);
      renderPage();

      expect(
        await screen.findByText(
          "5 questions are waiting to be graded."
        )
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          "Questions that are not fully graded are marked below and left out of the totals."
        )
      ).toBeInTheDocument();
    });

    it("counts a single question in the singular", async () => {
      getExamSummary.mockResolvedValue({
        ...awaiting,
        responses_awaiting_grading: 4,
        questions_awaiting_grading: 1,
      });
      renderPage();

      expect(
        await screen.findByText(
          "1 question is waiting to be graded."
        )
      ).toBeInTheDocument();
    });

    it("drops the banner once nothing is awaiting grading", async () => {
      getExamSummary.mockResolvedValue({
        ...awaiting,
        responses_awaiting_grading: 0,
        questions_awaiting_grading: 0,
      });
      renderPage();

      await screen.findByRole("heading", {
        name: "Score Distribution",
      });
      expect(
        screen.queryByRole("button", {
          name: "Go to grading",
        })
      ).not.toBeInTheDocument();
    });

    it("keeps the tab after grading is finished, for regrading", async () => {
      /**
       * The count of questions still awaiting grading falls to zero, but
       * regrading one student's marks lives on this tab and is used after
       * grading rather than during it. That is why the tab keys off every
       * hand-graded question rather than the outstanding ones.
       */
      getExamSummary.mockResolvedValue({
        ...awaiting,
        responses_awaiting_grading: 0,
        questions_awaiting_grading: 0,
      });
      renderPage();

      expect(
        await screen.findByRole("button", {
          name: "Manual Grading",
        })
      ).toBeInTheDocument();
    });

    it("offers no tab on an exam with nothing graded by hand", async () => {
      getExamSummary.mockResolvedValue({
        ...summaryFixture,
        responses_awaiting_grading: 0,
        questions_awaiting_grading: 0,
        manual_grading_question_count: 0,
      });
      renderPage();

      await screen.findByRole("heading", {
        name: "Score Distribution",
      });
      expect(
        screen.queryByRole("button", {
          name: "Manual Grading",
        })
      ).not.toBeInTheDocument();
    });

    it("opens the tab only when the banner is used", async () => {
      getExamSummary.mockResolvedValue(awaiting);
      renderPage();

      const button = await screen.findByRole("button", {
        name: "Go to grading",
      });
      expect(
        screen.queryByRole("heading", {
          name: "Manual Grading",
        })
      ).not.toBeInTheDocument();

      fireEvent.click(button);

      expect(
        await screen.findByRole("heading", {
          name: "Manual Grading",
        })
      ).toBeInTheDocument();
    });
  });

  it("exports question and similarity tables as semantic whole-row pages", async () => {
    const manyQuestions =
      Array.from(
        {
          length: 11,
        },
        (_, index) => ({
          exam_question_id:
            1000 + index,
          question_number:
            index + 1,
          difficulty: 0.6,
          point_biserial: 0.3,
          discrimination_index: 0.4,
          correct_count: 12,
          response_count: 20,
        })
      );

    const manySimilarityQuestions =
      Array.from(
        {
          length: 8,
        },
        (_, index) => ({
          exam_question_id:
            2000 + index,
          question_number:
            index + 1,
          similarity_score: 0.8,
          variant_stats: [],
        })
      );

    mockSuccessfulAnalysis({
      summary: {
        ...summaryFixture,
        questions:
          manyQuestions,
      },
      similarity: {
        ...similarityFixture,
        questions:
          manySimilarityQuestions,
      },
    });

    renderPage();

    await waitForAnalysisToLoad();

    /*
     * The heading proves the exam shell is available, but this regression
     * specifically depends on the enlarged fixtures having rendered before
     * export begins. Wait for both logical data sets explicitly so the test
     * measures pagination rather than React scheduling.
     */
    await waitFor(() => {
      expect(
        screen.getByTestId(
          "difficulty-discrimination-scatter"
        )
      ).toHaveTextContent(
        "Scatter questions: 11"
      );

      expect(
        screen.getByTestId(
          "similarity-overview"
        )
      ).toHaveTextContent(
        "Similarity questions: 8"
      );
    });

    fireEvent.click(
      screen.getByRole("button", {
        name: "Export Analysis",
      })
    );

    await screen.findByRole(
      "dialog",
      {
        name: "Analysis PDF Preview",
      }
    );

    expect(
      jsPDF
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        orientation: "landscape",
        format: "letter",
      })
    );

    /*
     * Overview is now native jsPDF content, so html2canvas is used only
     * for the remaining logical dashboard pages:
     * scores chart 1
     * questions: chart 1 + 2 raster table chunks
     * variants chart 1
     * similarity overview 1 (detail table is native PDF)
     * course trend chart 1 (comparison table is native PDF)
     */
    expect(
      html2canvas
    ).toHaveBeenCalledTimes(7);

    const capturedElements =
      html2canvas.mock.calls.map(
        ([element]) => element
      );

    const questionTableCaptures =
      capturedElements.filter(
        (element) =>
          element?.dataset
            ?.exportSection ===
          "questions"
      );

    const similarityTableCaptures =
      capturedElements.filter(
        (element) =>
          element?.dataset
            ?.exportSection ===
          "similarity"
      );

    expect(
      questionTableCaptures
    ).toHaveLength(2);

    expect(
      similarityTableCaptures
    ).toHaveLength(0);

    questionTableCaptures.forEach(
      (capture) => {
        expect(
          capture
        ).toHaveTextContent(
          "Point Biserial"
        );

        expect(
          capture
        ).toHaveTextContent(
          "Fully Correct"
        );

        expect(
          capture
        ).toHaveTextContent(
          "Responses"
        );

        expect(
          capture
        ).toHaveTextContent(
          "Feedback"
        );

        expect(
          capture
        ).not.toHaveTextContent(
          "Accessible question difficulty and discrimination values"
        );
      }
    );

    const pdf =
      jsPDF.mock.results[0].value;

    const nativePdfText =
      pdf.text.mock.calls.map(
        ([value]) =>
          Array.isArray(value)
            ? value.join(" ")
            : value
      );

    expect(
      nativePdfText
    ).toContain(
      "Standard Deviation"
    );

    expect(
      nativePdfText
    ).toContain(
      "Questions to Review"
    );

    expect(
      pdf.roundedRect.mock.calls.length
    ).toBeGreaterThanOrEqual(7);

    expect(
      nativePdfText
    ).toContain(
      "Taller bars represent score ranges containing more students."
    );

    expect(
      nativePdfText
    ).toContain(
      "Class Average"
    );

    expect(
      nativePdfText
    ).toContain(
      "Accessible course exam performance values"
    );

    expect(
      pdf.addImage
    ).toHaveBeenCalledTimes(7);

    /*
     * Dynamic native-table pagination fits these eight short
     * similarity rows on one table page:
     * overview 1 + scores 1 + questions 3 + variants 1
     * + similarity 2 + course 1 = 9 total pages.
     */
    expect(
      pdf.addPage
    ).toHaveBeenCalledTimes(8);
  });

  it("paginates native tables by rendered height and repeats headers", async () => {
    const manyVariants = Array.from(
      { length: 25 },
      (_, index) => ({
        variant_id: 3000 + index,
        display_label: `Variant Stress ${String(index + 1).padStart(2, "0")}`,
        student_count: 8,
        average_percentage: 60 + (index % 20),
        median_percentage: 61 + (index % 20),
        standard_deviation: 10 + (index % 5),
        min_percentage: 30,
        max_percentage: 95,
      })
    );

    const similarityQuestions = Array.from(
      { length: 7 },
      (_, questionIndex) => ({
        exam_question_id: 5000 + questionIndex,
        question_number: questionIndex + 1,
        similarity_score: 0.8,
        variant_stats: Array.from(
          { length: 8 },
          (_, variantIndex) => ({
            variant_id: 6000 + questionIndex * 100 + variantIndex,
            display_label: `Variant Detail ${variantIndex + 1}`,
            correct_rate: 0.5 + variantIndex * 0.05,
            correct_count: 4 + variantIndex,
            response_count: 12,
          })
        ),
      })
    );

    const manyCourseExams = Array.from(
      { length: 16 },
      (_, index) => ({
        exam_id: 7000 + index,
        exam_title: `Course Exam ${String(index + 1).padStart(2, "0")}`,
        exam_date: `2026-10-${String((index % 28) + 1).padStart(2, "0")}`,
        section: "001",
        term: "Fall",
        year: 2026,
        student_count: 25,
        average_percentage: 60 + index,
        median_percentage: 61 + index,
        standard_deviation: 8,
        min_percentage: 30,
        max_percentage: 95,
      })
    );

    mockSuccessfulAnalysis({
      summary: {
        ...summaryFixture,
        variants: manyVariants,
      },
      similarity: {
        ...similarityFixture,
        questions: similarityQuestions,
      },
      coursePerformance: {
        exams: manyCourseExams,
      },
    });

    renderPage();
    await waitForAnalysisToLoad();

    await waitFor(() => {
      expect(screen.getByTestId("variant-performance-chart")).toHaveTextContent(
        "Variant results: 25"
      );
      expect(screen.getByTestId("similarity-overview")).toHaveTextContent(
        "Similarity questions: 7"
      );
      expect(screen.getByTestId("course-performance-trend")).toHaveTextContent(
        "Course performance exams: 16"
      );
    });

    fireEvent.click(
      screen.getByRole("button", { name: "Export Analysis" })
    );

    await screen.findByRole("dialog", { name: "Analysis PDF Preview" });

    const pdf = jsPDF.mock.results[0].value;
    const nativePdfText = pdf.text.mock.calls.map(([value]) =>
      Array.isArray(value) ? value.join(" ") : value
    );

    manyVariants.forEach((variant) => {
      expect(nativePdfText).toContain(variant.display_label);
    });
    manyCourseExams.forEach((exam) => {
      expect(nativePdfText).toContain(exam.exam_title);
    });
    similarityQuestions.forEach((question) => {
      expect(nativePdfText).toContain(`Q${question.question_number}`);
    });

    expect(nativePdfText.filter((value) => value === "Variant").length).toBe(2);
    expect(nativePdfText.filter((value) => value === "Question").length).toBe(2);
    expect(nativePdfText.filter((value) => value === "Exam").length).toBe(2);

    pdf.roundedRect.mock.calls.forEach(([_x, y, _width, height]) => {
      expect(y + height).toBeLessThanOrEqual(287);
    });

    const pageLabels = nativePdfText.filter((value) =>
      /^Page \d+ of \d+$/.test(value)
    );

    expect(pageLabels).toEqual([
      "Page 1 of 1",
      "Page 1 of 1",
      "Page 1 of 2",
      "Page 2 of 2",
      "Page 1 of 2",
      "Page 2 of 2",
      "Page 1 of 3",
      "Page 2 of 3",
      "Page 3 of 3",
      "Page 1 of 2",
      "Page 2 of 2",
    ]);

    expect(pdf.addPage).toHaveBeenCalledTimes(pageLabels.length - 1);
  });

  it("does not report a phantom similarity table page for empty data", async () => {
    mockSuccessfulAnalysis({ similarity: emptySimilarityFixture });
    renderPage();
    await waitForAnalysisToLoad();

    fireEvent.click(
      screen.getByRole("button", { name: "Export Analysis" })
    );

    await screen.findByRole("dialog", { name: "Analysis PDF Preview" });

    const pdf = jsPDF.mock.results[0].value;
    const nativePdfText = pdf.text.mock.calls.map(([value]) =>
      Array.isArray(value) ? value.join(" ") : value
    );
    const similarityTitle = "Midterm Exam Analysis - Question Similarity";
    const titleIndex = nativePdfText.indexOf(similarityTitle);

    expect(titleIndex).toBeGreaterThanOrEqual(0);
    expect(nativePdfText[titleIndex + 2]).toBe("Page 1 of 1");
  });
});
