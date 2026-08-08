import React from "react";
import {
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import {
  MemoryRouter,
  Route,
  Routes,
} from "react-router-dom";
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import api from "../api/client";
import * as analysisApi from "../api/analysis";
import * as examsApi from "../api/exams";
import ExamAnalysisPage from "../pages/ExamAnalysisPage";

vi.mock("../api/client", () => ({
  default: {
    get: vi.fn(),
  },
  getBackendErrorMessage: vi.fn(
    (_error, fallbackMessage) => fallbackMessage
  ),
}));

vi.mock("../api/exams", () => ({
  fetchExam: vi.fn(),
}));

const EXAM_RESPONSE = {
  exam_id: 10,
  exam_title: "Midterm A",
  course_id: 3,
  course_name: "Intro to CS",
  offering_id: 1,
  offering_section: "A",
  offering_term: "Fall",
  offering_year: 2026,
};

const SUMMARY_RESPONSE = {
  exam_id: 10,
  student_count: 3,
  average_percentage: 80,
  median_percentage: 80,
  standard_deviation_percentage: 16.33,
  min_percentage: 60,
  max_percentage: 100,
  score_distribution: [
    {
      label: "60-69%",
      count: 1,
    },
    {
      label: "80-89%",
      count: 1,
    },
    {
      label: "90-100%",
      count: 1,
    },
  ],
  questions: [
    {
      exam_question_id: 1,
      question_number: 1,
      response_count: 3,
      correct_count: 2,
      difficulty: 0.6667,
      point_biserial: 0.42,
      discrimination_index: 0.5,
    },
  ],
  variants: [
    {
      variant_id: 1,
      variant_label: "1",
      student_count: 2,
      average_percentage: 70,
      median_percentage: 70,
      standard_deviation_percentage: 10,
      min_percentage: 60,
      max_percentage: 80,
    },
  ],
};

const SIMILARITY_RESPONSE = {
  exam_id: 10,
  variant_count: 2,
  question_count: 1,
  overall_similarity_score: 0.85,
  questions: [
    {
      exam_question_id: 1,
      question_number: 1,
      similarity_score: 0.9,
      variant_stats: [
        {
          variant_id: 1,
          variant_label: "1",
          response_count: 10,
          correct_count: 9,
          correct_rate: 0.9,
        },
      ],
    },
  ],
};

function renderPage(examId = "10") {
  return render(
    <MemoryRouter
      initialEntries={[`/exams/${examId}/analysis`]}
    >
      <Routes>
        <Route
          path="/exams/:examId/analysis"
          element={<ExamAnalysisPage />}
        />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("analysis api", () => {
  it("fetches exam similarity results for an exam", async () => {
    api.get.mockResolvedValueOnce({
      data: SIMILARITY_RESPONSE,
    });

    const result = await analysisApi.getExamSimilarity(1);

    expect(api.get).toHaveBeenCalledWith(
      "/analysis/exams/1/similarity"
    );
    expect(result).toEqual(SIMILARITY_RESPONSE);
  });

  it("fetches exam summary results for an exam", async () => {
    api.get.mockResolvedValueOnce({
      data: SUMMARY_RESPONSE,
    });

    const result = await analysisApi.getExamSummary(1);

    expect(api.get).toHaveBeenCalledWith(
      "/analysis/exams/1/summary",
      {
        params: {},
      }
    );
    expect(result).toEqual(SUMMARY_RESPONSE);
  });
});

describe("ExamAnalysisPage", () => {
  beforeEach(() => {
    vi.spyOn(analysisApi, "getExamSimilarity");
    vi.spyOn(analysisApi, "getExamSummary");

    examsApi.fetchExam.mockResolvedValue(EXAM_RESPONSE);
  });

  it("shows loading state while analysis data is fetched", () => {
    analysisApi.getExamSimilarity.mockImplementation(
      () => new Promise(() => {})
    );
    analysisApi.getExamSummary.mockImplementation(
      () => new Promise(() => {})
    );

    renderPage();

    expect(
      screen.getByText("Loading exam analysis...")
    ).toBeInTheDocument();
  });

  it("shows error message when the API call fails", async () => {
    analysisApi.getExamSimilarity.mockRejectedValue(
      new Error("network error")
    );
    analysisApi.getExamSummary.mockRejectedValue(
      new Error("network error")
    );

    renderPage();

    expect(
      await screen.findByText(
        "Unable to load exam analysis."
      )
    ).toBeInTheDocument();
  });

  it("shows empty state when no uploaded results exist", async () => {
    analysisApi.getExamSimilarity.mockResolvedValue({
      ...SIMILARITY_RESPONSE,
      questions: [],
      question_count: 0,
      overall_similarity_score: null,
    });

    analysisApi.getExamSummary.mockResolvedValue({
      ...SUMMARY_RESPONSE,
      student_count: 0,
      questions: [],
      variants: [],
      score_distribution:
        SUMMARY_RESPONSE.score_distribution.map(
          (bucket) => ({
            ...bucket,
            count: 0,
          })
        ),
    });

    renderPage();

    expect(
      await screen.findByRole("heading", {
        name: "Midterm A Analysis",
      })
    ).toBeInTheDocument();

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
      screen.getByRole("combobox", {
        name: "Variant",
      })
    ).toBeDisabled();

    expect(
      screen.getByRole("button", {
        name: "Export",
      })
    ).toBeDisabled();
  });

  it("renders breadcrumbs back through Course Details and Analytics", async () => {
    analysisApi.getExamSimilarity.mockResolvedValue(
      SIMILARITY_RESPONSE
    );
    analysisApi.getExamSummary.mockResolvedValue(
      SUMMARY_RESPONSE
    );

    renderPage();

    await screen.findByRole("heading", {
      name: "Midterm A Analysis",
    });

    const breadcrumb = screen.getByRole("navigation", {
      name: "Breadcrumb",
    });

    const courseDetailsLink = within(breadcrumb).getByRole("link", {
      name: "Back to Course Details",
    });

    expect(courseDetailsLink).toBeInTheDocument();
    expect(courseDetailsLink).toHaveAttribute(
      "href",
      "/?course=3"
    );

    const analyticsLink = within(breadcrumb).getByRole("link", {
      name: "Analytics",
    });

    expect(analyticsLink).toBeInTheDocument();
    expect(analyticsLink).toHaveAttribute(
      "href",
      "/?course=3&view=analytics"
    );

    expect(
      within(breadcrumb).getByText("Midterm A Analysis")
    ).toHaveAttribute("aria-current", "page");

    expect(
      within(breadcrumb).queryByRole("link", {
        name: "Back to Exam Details",
      })
    ).not.toBeInTheDocument();
  });

  it("renders analysis sections when data is available", async () => {
    analysisApi.getExamSimilarity.mockResolvedValue(
      SIMILARITY_RESPONSE
    );
    analysisApi.getExamSummary.mockResolvedValue(
      SUMMARY_RESPONSE
    );

    renderPage();

    expect(
      await screen.findByRole("heading", {
        name: "Midterm A Analysis",
      })
    ).toBeInTheDocument();

    expect(
      screen.getByRole("region", {
        name: "Overall exam statistics",
      })
    ).toBeInTheDocument();

    expect(
      screen.getByText("Performance Overview")
    ).toBeInTheDocument();

    expect(
      screen.getByText("Average")
    ).toBeInTheDocument();

    expect(
      screen.getAllByText("80.0%").length
    ).toBeGreaterThanOrEqual(1);

    expect(
      screen.getByText("Overall Similarity")
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", {
        name: /Scores Score distribution/i,
      })
    );

    expect(
      screen.getByRole("heading", {
        name: "Score Distribution",
      })
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", {
        name: /Questions Item quality/i,
      })
    );

    expect(
      screen.getByRole("heading", {
        name: "Question Analysis",
      })
    ).toBeInTheDocument();

    expect(
      screen.getByRole("heading", {
        name: "Difficulty and Discrimination",
      })
    ).toBeInTheDocument();

    expect(
      screen.getByRole("heading", {
        name: "Item Statistics",
      })
    ).toBeInTheDocument();

    expect(
      screen.getAllByText("67%").length
    ).toBeGreaterThanOrEqual(1);

    fireEvent.click(
      screen.getByRole("button", {
        name: /Variants Variant performance/i,
      })
    );

    expect(
      screen.getByRole("heading", {
        name: "Variant Performance",
      })
    ).toBeInTheDocument();

    expect(
      screen.getByRole("heading", {
        name: "Variant Statistics",
      })
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", {
        name: /Similarity Cross-variant consistency/i,
      })
    );

    expect(
      screen.getByRole("heading", {
        name: "Question Similarity",
      })
    ).toBeInTheDocument();

    expect(
      screen.getByRole("heading", {
        name: "Question Details",
      })
    ).toBeInTheDocument();

    expect(
      screen.getAllByText("90%").length
    ).toBeGreaterThanOrEqual(1);
  });

  it("loads analysis for the exam id from the route", async () => {
    analysisApi.getExamSimilarity.mockResolvedValue(
      SIMILARITY_RESPONSE
    );
    analysisApi.getExamSummary.mockResolvedValue(
      SUMMARY_RESPONSE
    );

    renderPage("42");

    await screen.findByRole("heading", {
      name: "Midterm A Analysis",
    });

    expect(
      analysisApi.getExamSimilarity
    ).toHaveBeenCalledWith(42);

    expect(
      analysisApi.getExamSummary
    ).toHaveBeenCalledWith(42);
  });
});