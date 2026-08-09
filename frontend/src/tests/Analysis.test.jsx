import React from "react";
import {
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
  standard_deviation: 16.33,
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
      standard_deviation: 10,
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

const COURSE_PERFORMANCE_RESPONSE = {
  exams: [
    {
      exam_id: 9,
      exam_title: "Midterm A",
      exam_date: "2025-10-10",
      section: "A",
      term: "Fall",
      year: 2025,
      student_count: 25,
      average_percentage: 75,
      median_percentage: 76,
      standard_deviation: 9,
      min_percentage: 50,
      max_percentage: 95,
    },
    {
      exam_id: 10,
      exam_title: "Midterm A",
      exam_date: "2026-10-10",
      section: "A",
      term: "Fall",
      year: 2026,
      student_count: 3,
      average_percentage: 80,
      median_percentage: 80,
      standard_deviation: 16.33,
      min_percentage: 60,
      max_percentage: 100,
    },
  ],
};

function renderPage(examId = "10") {
  return render(
    <MemoryRouter
      initialEntries={[
        `/exams/${examId}/analysis`,
      ]}
    >
      <Routes>
        <Route
          path="/exams/:examId/analysis"
          element={<ExamAnalysisPage />}
        />

        <Route
          path="/"
          element={
            <div>
              Course Analytics Page
            </div>
          }
        />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("analysis api", () => {
  it("fetches exam similarity results for an exam", async () => {
    api.get.mockResolvedValueOnce({
      data: SIMILARITY_RESPONSE,
    });

    const result =
      await analysisApi.getExamSimilarity(1);

    expect(api.get).toHaveBeenCalledWith(
      "/analysis/exams/1/similarity"
    );

    expect(result).toEqual(
      SIMILARITY_RESPONSE
    );
  });

  it("fetches exam summary results for an exam", async () => {
    api.get.mockResolvedValueOnce({
      data: SUMMARY_RESPONSE,
    });

    const result =
      await analysisApi.getExamSummary(1);

    expect(api.get).toHaveBeenCalledWith(
      "/analysis/exams/1/summary",
      {
        params: {},
      }
    );

    expect(result).toEqual(
      SUMMARY_RESPONSE
    );
  });
});

describe("ExamAnalysisPage", () => {
  beforeEach(() => {
    examsApi.fetchExam.mockResolvedValue(
      EXAM_RESPONSE
    );

    vi.spyOn(
      analysisApi,
      "getExamSimilarity"
    ).mockResolvedValue(
      SIMILARITY_RESPONSE
    );

    vi.spyOn(
      analysisApi,
      "getExamSummary"
    ).mockResolvedValue(
      SUMMARY_RESPONSE
    );

    vi.spyOn(
      analysisApi,
      "getCoursePerformance"
    ).mockResolvedValue(
      COURSE_PERFORMANCE_RESPONSE
    );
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
      screen.getByText(
        "Loading exam analysis..."
      )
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
        name: "Export Analysis",
      })
    ).toBeDisabled();
  });

  it("renders breadcrumbs back through Course Details and Analytics", async () => {
    renderPage();

    await screen.findByRole("heading", {
      name: "Midterm A Analysis",
    });

    const breadcrumb =
      screen.getByRole("navigation", {
        name: "Breadcrumb",
      });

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
      "/?course=3"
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
      "/?course=3&view=analytics"
    );

    expect(
      within(breadcrumb).getByText(
        "Midterm A Analysis"
      )
    ).toHaveAttribute(
      "aria-current",
      "page"
    );

    expect(
      within(breadcrumb).queryByRole(
        "link",
        {
          name: "Back to Exam Details",
        }
      )
    ).not.toBeInTheDocument();
  });

  it("renders analysis sections when data is available", async () => {
    renderPage();

    expect(
      await screen.findByRole("heading", {
        name: "Midterm A Analysis",
      })
    ).toBeInTheDocument();

    const summary =
      screen.getByRole("region", {
        name: "Overall exam statistics",
      });

    expect(summary).toBeInTheDocument();

    const studentsCard =
      within(summary)
        .getByText("Students")
        .closest("article");

    expect(studentsCard).not.toBeNull();

    expect(
      within(studentsCard).getByText(
        "3"
      )
    ).toBeInTheDocument();

    const averageCard =
      within(summary)
        .getByText("Average")
        .closest("article");

    expect(averageCard).not.toBeNull();

    expect(
      within(averageCard).getByText(
        "80.0%"
      )
    ).toBeInTheDocument();

    const medianCard =
      within(summary)
        .getByText("Median")
        .closest("article");

    expect(medianCard).not.toBeNull();

    expect(
      within(medianCard).getByText(
        "80.0%"
      )
    ).toBeInTheDocument();

    const standardDeviationCard =
      within(summary)
        .getByText(
          "Standard Deviation"
        )
        .closest("article");

    expect(
      standardDeviationCard
    ).not.toBeNull();

    expect(
      within(
        standardDeviationCard
      ).getByText("16.3%")
    ).toBeInTheDocument();

    const lowestCard =
      within(summary)
        .getByText("Lowest")
        .closest("article");

    expect(lowestCard).not.toBeNull();

    expect(
      within(lowestCard).getByText(
        "60.0%"
      )
    ).toBeInTheDocument();

    const highestCard =
      within(summary)
        .getByText("Highest")
        .closest("article");

    expect(highestCard).not.toBeNull();

    expect(
      within(highestCard).getByText(
        "100.0%"
      )
    ).toBeInTheDocument();

    const reviewCard =
      within(summary)
        .getByText(
          "Questions to Review"
        )
        .closest("article");

    expect(reviewCard).not.toBeNull();

    expect(
      within(reviewCard).getByText(
        "0"
      )
    ).toBeInTheDocument();

    expect(
      screen.getByRole("heading", {
        name: "Score Distribution",
      })
    ).toBeInTheDocument();

    expect(
      screen.getByRole("img", {
        name: /score distribution/i,
      })
    ).toBeInTheDocument();

    expect(
      screen.getByRole("heading", {
        name: "Question Analysis",
      })
    ).toBeInTheDocument();

    expect(
      screen.getByRole("img", {
        name: /question difficulty versus discrimination/i,
      })
    ).toBeInTheDocument();

    expect(
      screen.getAllByText("67%")
        .length
    ).toBeGreaterThanOrEqual(1);

    expect(
      screen.getByRole("heading", {
        name: "Variant Performance",
      })
    ).toBeInTheDocument();

    expect(
      screen.getByRole("img", {
        name: /average score by variant/i,
      })
    ).toBeInTheDocument();

    expect(
      screen.getByRole("heading", {
        name: "Question Similarity",
      })
    ).toBeInTheDocument();

    expect(
      screen.getByRole("img", {
        name: /question similarity across variants/i,
      })
    ).toBeInTheDocument();

    expect(
      screen.getAllByText("90%")
        .length
    ).toBeGreaterThanOrEqual(1);

    expect(
      screen.getByRole("heading", {
        name: "Course Performance Trend",
      })
    ).toBeInTheDocument();

    expect(
      screen.getByRole("img", {
        name: /course exam performance over time/i,
      })
    ).toBeInTheDocument();
  });

  it("renders question item statistics in the Question Analysis quadrant", async () => {
    renderPage();

    await screen.findByRole("heading", {
      name: "Midterm A Analysis",
    });

    const questionHeading =
      screen.getByRole("heading", {
        name: "Question Analysis",
      });

    const questionSection =
      questionHeading.closest("section");

    expect(
      questionSection
    ).not.toBeNull();

    const tables =
      within(
        questionSection
      ).getAllByRole("table");

    const itemStatisticsTable =
      tables.find((table) =>
        within(table).queryByRole(
          "columnheader",
          {
            name: "Point Biserial",
          }
        )
      );

    expect(
      itemStatisticsTable
    ).toBeDefined();

    const rows =
      within(
        itemStatisticsTable
      ).getAllByRole("row");

    expect(rows).toHaveLength(2);

    expect(
      within(rows[1]).getByText(
        "Q1"
      )
    ).toBeInTheDocument();

    expect(
      within(rows[1]).getByText(
        "67%"
      )
    ).toBeInTheDocument();

    expect(
      within(rows[1]).getByText(
        "Moderate"
      )
    ).toBeInTheDocument();

    expect(
      within(rows[1]).getByText(
        "0.420"
      )
    ).toBeInTheDocument();

    expect(
      within(rows[1]).getAllByText(
        "Strong"
      )
    ).toHaveLength(2);

    expect(
      within(rows[1]).getByText(
        "0.500"
      )
    ).toBeInTheDocument();

    expect(
      within(rows[1]).getByText(
        "2"
      )
    ).toBeInTheDocument();

    expect(
      within(rows[1]).getByText(
        "3"
      )
    ).toBeInTheDocument();
  });

  it("renders variant statistics in the Variant Performance quadrant", async () => {
    renderPage();

    await screen.findByRole("heading", {
      name: "Midterm A Analysis",
    });

    const variantHeading =
      screen.getByRole("heading", {
        name: "Variant Performance",
      });

    const variantSection =
      variantHeading.closest("section");

    expect(
      variantSection
    ).not.toBeNull();

    const table =
      within(
        variantSection
      ).getByRole("table");

    const rows =
      within(table).getAllByRole(
        "row"
      );

    expect(rows).toHaveLength(2);

    expect(
      within(rows[1]).getByText(
        "Variant 1"
      )
    ).toBeInTheDocument();

    expect(
      within(rows[1]).getByText(
        "2"
      )
    ).toBeInTheDocument();

    expect(
      within(rows[1]).getAllByText(
        "70.0%"
      ).length
    ).toBeGreaterThanOrEqual(2);

    expect(
      within(rows[1]).getByText(
        "10.0%"
      )
    ).toBeInTheDocument();

    expect(
      within(rows[1]).getByText(
        /60\.0%/
      )
    ).toBeInTheDocument();

    expect(
      within(rows[1]).getByText(
        /80\.0%/
      )
    ).toBeInTheDocument();
  });

  it("renders question similarity details in the Question Similarity quadrant", async () => {
    renderPage();

    await screen.findByRole("heading", {
      name: "Midterm A Analysis",
    });

    const similarityHeading =
      screen.getByRole("heading", {
        name: "Question Similarity",
      });

    const similaritySection =
      similarityHeading.closest(
        "section"
      );

    expect(
      similaritySection
    ).not.toBeNull();

    const table =
      within(
        similaritySection
      ).getByRole("table");

    const rows =
      within(table).getAllByRole(
        "row"
      );

    expect(rows).toHaveLength(2);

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
        "Variant 1"
      )
    ).toBeInTheDocument();

    expect(
      within(rows[1]).getByText(
        /90%\s*awarded credit/
      )
    ).toBeInTheDocument();

    expect(
      within(rows[1]).getByText(
        /9\s*\/\s*10\s*fully correct/
      )
    ).toBeInTheDocument();
  });

  it("renders the course performance trend", async () => {
    renderPage();

    await screen.findByRole("heading", {
      name: "Midterm A Analysis",
    });

    expect(
      screen.getByRole("heading", {
        name: "Course Performance Trend",
      })
    ).toBeInTheDocument();

    expect(
      screen.getByRole("img", {
        name: /course exam performance over time/i,
      })
    ).toBeInTheDocument();

    expect(
      analysisApi.getCoursePerformance
    ).toHaveBeenCalledWith(3);
  });

  it("loads analysis for the exam id from the route", async () => {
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