import React from "react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  getExamSimilarity,
  getExamSummary,
} from "../api/analysis";
import { getBackendErrorMessage } from "../api/client";
import { fetchExam } from "../api/exams";
import ExamAnalysisPage from '../pages/ExamAnalysisPage'

vi.mock("../api/analysis", () => ({
  getExamSimilarity: vi.fn(),
  getExamSummary: vi.fn(),
}));

vi.mock("../api/client", () => ({
  getBackendErrorMessage: vi.fn(),
}));

vi.mock("../api/exams", () => ({
  fetchExam: vi.fn(),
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
    AnalysisInsights: ({
      questions,
      similarityQuestions,
    }) => (
      <div data-testid="analysis-insights">
        Insights: {questions.length} questions,{" "}
        {similarityQuestions.length} similarity questions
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

vi.mock(
  "../components/analysis/ResultsImportModal",
  () => ({
    default: ({
      isOpen,
      examId,
      examTitle,
      onClose,
      onAnalysisReady,
    }) =>
      isOpen ? (
        <div role="dialog" aria-label="Import Results">
          <p>
            Importing results for {examTitle} ({examId})
          </p>

          <button type="button" onClick={onAnalysisReady}>
            Complete Import
          </button>

          <button type="button" onClick={onClose}>
            Close Import
          </button>
        </div>
      ) : null,
  })
);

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

function renderPage(initialEntry = "/exams/42/analysis") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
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
} = {}) {
  fetchExam.mockResolvedValue(exam);
  getExamSimilarity.mockResolvedValue(similarity);
  getExamSummary.mockResolvedValue(summary);
}

async function waitForAnalysisToLoad() {
  await screen.findByRole("heading", {
    name: "Midterm Exam Analysis",
  });
}

describe("ExamAnalysisPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    getBackendErrorMessage.mockImplementation(
      (_error, fallbackMessage) => fallbackMessage
    );
  });

  it("shows a loading state while the analysis requests are pending", () => {
    fetchExam.mockReturnValue(new Promise(() => {}));
    getExamSimilarity.mockReturnValue(new Promise(() => {}));
    getExamSummary.mockReturnValue(new Promise(() => {}));

    renderPage();

    expect(
      screen.getByText("Loading exam analysis...")
    ).toBeInTheDocument();
  });

  it("loads the exam, similarity, and summary for all variants", async () => {
    mockSuccessfulAnalysis();

    renderPage();

    await waitForAnalysisToLoad();

    expect(fetchExam).toHaveBeenCalledWith("42");
    expect(getExamSimilarity).toHaveBeenCalledWith(42);
    expect(getExamSummary).toHaveBeenCalledWith(42, null);
  });

  it("renders the exam header, breadcrumb, and navigation links", async () => {
    mockSuccessfulAnalysis();

    renderPage();

    await waitForAnalysisToLoad();

    const breadcrumb = screen.getByRole("navigation", {
      name: "Breadcrumb",
    });

    expect(
      within(breadcrumb).getByRole("link", {
        name: "Courses",
      })
    ).toHaveAttribute("href", "/courses");

    expect(
      within(breadcrumb).getByRole("link", {
        name: "Fall 2026 · Section 001",
      })
    ).toHaveAttribute(
      "href",
      "/courses/7?offering=12"
    );

    expect(
      within(breadcrumb).getByRole("link", {
        name: "Midterm Exam",
      })
    ).toHaveAttribute("href", "/exams/42");

    expect(
      within(breadcrumb).getByText("Analysis")
    ).toHaveAttribute("aria-current", "page");

    expect(
      screen.getByRole("link", {
        name: "← Back to Course Offering",
      })
    ).toHaveAttribute(
      "href",
      "/courses/7?offering=12"
    );
  });

  it("renders the overall exam summary statistics", async () => {
    mockSuccessfulAnalysis();

    renderPage();

    await waitForAnalysisToLoad();

    const summarySection = screen.getByRole("region", {
      name: "Overall exam statistics",
    });

    expect(
      within(summarySection).getByText("Students")
    ).toBeInTheDocument();
    expect(
      within(summarySection).getByText("20")
    ).toBeInTheDocument();
    expect(
      within(summarySection).getByText("75.3%")
    ).toBeInTheDocument();
    expect(
      within(summarySection).getByText("77.5%")
    ).toBeInTheDocument();
    expect(
      within(summarySection).getByText("8.4%")
    ).toBeInTheDocument();
    expect(
      within(summarySection).getByText("50.0%")
    ).toBeInTheDocument();
    expect(
      within(summarySection).getByText("95.0%")
    ).toBeInTheDocument();
  });

  it("renders the dashboard charts and automatic insights", async () => {
    mockSuccessfulAnalysis();

    renderPage();

    await waitForAnalysisToLoad();

    expect(
      screen.getByTestId("analysis-insights")
    ).toHaveTextContent(
      "Insights: 3 questions, 2 similarity questions"
    );

    expect(
      screen.getByTestId("score-histogram")
    ).toHaveTextContent("Histogram buckets: 6");

    expect(
      screen.getByTestId("variant-performance-chart")
    ).toHaveTextContent("Variant results: 2");

    expect(
      screen.getByTestId("similarity-overview")
    ).toHaveTextContent("Similarity questions: 2");
  });

  it("renders the overall and lowest question similarity", async () => {
    mockSuccessfulAnalysis();

    renderPage();

    await waitForAnalysisToLoad();

    expect(
      screen.getByText("Overall Similarity")
    ).toBeInTheDocument();
    expect(screen.getByText("80%")).toBeInTheDocument();

    expect(
      screen.getByText("Lowest Similarity")
    ).toBeInTheDocument();
    const lowestSimilarityCard = screen
    .getByText("Lowest Similarity")
    .closest("article");

    expect(within(lowestSimilarityCard).getByText("Q2"))
    .toBeInTheDocument();

    expect(
      screen.getByText(
        "60% similarity across variants."
      )
    ).toBeInTheDocument();
  });

  it("renders the exact variant comparison values", async () => {
    mockSuccessfulAnalysis();

    renderPage();

    await waitForAnalysisToLoad();

    const heading = screen.getByRole("heading", {
      name: "Variant Comparison",
    });
    const section = heading.closest("section");
    const table = within(section).getByRole("table");
    const rows = within(table).getAllByRole("row");

    expect(rows).toHaveLength(3);

    expect(within(rows[1]).getByText("Variant A"))
      .toBeInTheDocument();
    expect(within(rows[1]).getByText("10"))
      .toBeInTheDocument();
    expect(within(rows[1]).getByText("78.0%"))
      .toBeInTheDocument();
    expect(within(rows[1]).getByText("80.0%"))
      .toBeInTheDocument();
    expect(within(rows[1]).getByText("7.5%"))
      .toBeInTheDocument();
    expect(within(rows[1]).getByText(/60\.0%/))
      .toBeInTheDocument();
    expect(within(rows[1]).getByText(/95\.0%/))
      .toBeInTheDocument();
  });

  it("renders item statistics and their interpretation labels", async () => {
    mockSuccessfulAnalysis();

    renderPage();

    await waitForAnalysisToLoad();

    const heading = screen.getByRole("heading", {
      name: "Item Analysis",
    });
    const section = heading.closest("section");
    const table = within(section).getByRole("table");
    const rows = within(table).getAllByRole("row");

    expect(rows).toHaveLength(4);

    expect(within(rows[1]).getByText("Q1"))
      .toBeInTheDocument();
    expect(within(rows[1]).getByText("85%"))
      .toBeInTheDocument();
    expect(within(rows[1]).getByText("Easy"))
      .toBeInTheDocument();
    expect(within(rows[1]).getByText("0.350"))
      .toBeInTheDocument();
    expect(
      within(rows[1]).getAllByText("Strong")
    ).toHaveLength(2);

    expect(within(rows[2]).getAllByText("Moderate"))
    .toHaveLength(2);
    expect(
      within(rows[2]).getAllByText("Acceptable")
    ).toHaveLength(1);

    expect(within(rows[3]).getByText("Difficult"))
      .toBeInTheDocument();
    expect(
      within(rows[3]).getAllByText("Review")
    ).toHaveLength(2);
  });

  it("renders question-level variant performance", async () => {
    mockSuccessfulAnalysis();

    renderPage();

    await waitForAnalysisToLoad();

    const heading = screen.getByRole("heading", {
      name: "Question-Level Similarity",
    });
    const section = heading.closest("section");

    expect(
      within(section).getByText(
        /Variant A:\s*80%\s*awarded credit/
      )
    ).toBeInTheDocument();

    expect(
      within(section).getByText(
        /8\/\s*10\s*fully correct/
      )
    ).toBeInTheDocument();

    expect(
      within(section).getByText(
        /Variant B:\s*40%\s*awarded credit/
      )
    ).toBeInTheDocument();
  });

  it("requests a filtered summary when a variant is selected", async () => {
    mockSuccessfulAnalysis();

    renderPage();

    await waitForAnalysisToLoad();

    const variantFilter = screen.getByLabelText("Variant");

    expect(variantFilter).toHaveValue("");
    expect(
      screen.getByText(
        "Showing results across all variants."
      )
    ).toBeInTheDocument();

    fireEvent.change(variantFilter, {
      target: {
        value: "202",
      },
    });

    await waitFor(() => {
      expect(getExamSummary).toHaveBeenLastCalledWith(
        42,
        202
      );
    });

    expect(variantFilter).toHaveValue("202");

    expect(
      screen.getByText(
        "Showing the selected variant."
      )
    ).toBeInTheDocument();
  });

  it("shows the no-results state and disables variant filtering", async () => {
    mockSuccessfulAnalysis({
      similarity: emptySimilarityFixture,
      summary: emptySummaryFixture,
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
        /Import a processed results CSV to generate exam statistics/
      )
    ).toBeInTheDocument();

    expect(
      screen.getByLabelText("Variant")
    ).toBeDisabled();

    expect(
      screen.queryByRole("heading", {
        name: "Item Analysis",
      })
    ).not.toBeInTheDocument();
  });

  it("shows section-level empty states when results exist but chart data is missing", async () => {
    mockSuccessfulAnalysis({
      similarity: emptySimilarityFixture,
      summary: {
        ...summaryFixture,
        student_count: 1,
        score_distribution: [],
        variants: [],
        questions: [],
      },
    });

    renderPage();

    await waitForAnalysisToLoad();

    expect(
      screen.getByText(
        "No score-distribution data is available."
      )
    ).toBeInTheDocument();

    expect(
      screen.getAllByText(
        "No variant performance data is available."
      )
    ).toHaveLength(2);

    expect(
      screen.getByText(
        "No question-level responses were found."
      )
    ).toBeInTheDocument();

    expect(
      screen.getByText(
        "No cross-variant similarity data is available."
      )
    ).toBeInTheDocument();

    expect(
      screen.getByText(
        "No cross-variant comparison is available."
      )
    ).toBeInTheDocument();

    expect(screen.getAllByText("N/A").length)
      .toBeGreaterThanOrEqual(2);
  });

  it("displays a backend error message when loading fails", async () => {
    const requestError = new Error("Request failed");

    fetchExam.mockRejectedValue(requestError);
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

    expect(getBackendErrorMessage).toHaveBeenCalledWith(
      requestError,
      "Unable to load exam analysis."
    );

    expect(
      screen.queryByLabelText("Analysis filters")
    ).not.toBeInTheDocument();
  });

  it("retries all analysis requests after a loading error", async () => {
    fetchExam
      .mockRejectedValueOnce(new Error("Temporary error"))
      .mockResolvedValueOnce(examFixture);

    getExamSimilarity.mockResolvedValue(
      similarityFixture
    );
    getExamSummary.mockResolvedValue(summaryFixture);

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

    expect(fetchExam).toHaveBeenCalledTimes(2);
    expect(getExamSimilarity).toHaveBeenCalledTimes(2);
    expect(getExamSummary).toHaveBeenCalledTimes(2);
  });

  it("opens and closes the results import modal", async () => {
    mockSuccessfulAnalysis();

    renderPage();

    await waitForAnalysisToLoad();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Import Results",
      })
    );

    const dialog = screen.getByRole("dialog", {
      name: "Import Results",
    });

    expect(
      within(dialog).getByText(
        "Importing results for Midterm Exam (42)"
      )
    ).toBeInTheDocument();

    fireEvent.click(
      within(dialog).getByRole("button", {
        name: "Close Import",
      })
    );

    expect(
      screen.queryByRole("dialog", {
        name: "Import Results",
      })
    ).not.toBeInTheDocument();
  });

  it("refreshes all analysis data after a successful results import", async () => {
    mockSuccessfulAnalysis();

    renderPage();

    await waitForAnalysisToLoad();

    fireEvent.change(screen.getByLabelText("Variant"), {
      target: {
        value: "202",
      },
    });

    await waitFor(() => {
      expect(getExamSummary).toHaveBeenLastCalledWith(
        42,
        202
      );
    });

    fireEvent.click(
      screen.getByRole("button", {
        name: "Import Results",
      })
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Complete Import",
      })
    );

    await waitFor(() => {
      expect(screen.getByLabelText("Variant")).toHaveValue(
        ""
      );
    });

    await waitFor(() => {
      expect(getExamSummary).toHaveBeenLastCalledWith(
        42,
        null
      );
    });

    expect(fetchExam.mock.calls.length)
      .toBeGreaterThanOrEqual(3);
    expect(getExamSimilarity.mock.calls.length)
      .toBeGreaterThanOrEqual(3);
  });
});