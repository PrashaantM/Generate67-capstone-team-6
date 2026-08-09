import React from "react";
import {
  render,
  screen,
  within,
} from "@testing-library/react";
import {
  describe,
  expect,
  it,
} from "vitest";

import {
  AnalysisInsights,
  CoursePerformanceTrend,
  DifficultyDiscriminationScatter,
  ScoreHistogram,
  SimilarityOverview,
  VariantPerformanceChart,
} from "../components/analysis/AnalysisCharts";

describe("AnalysisCharts", () => {
  describe("ScoreHistogram", () => {
    it("renders score-distribution buckets and student counts", () => {
      render(
        <ScoreHistogram
          buckets={[
            {
              label: "0–49%",
              count: 2,
            },
            {
              label: "50–69%",
              count: 4,
            },
            {
              label: "70–84%",
              count: 7,
            },
            {
              label: "85–100%",
              count: 3,
            },
          ]}
        />
      );

      const chart = screen.getByRole("img", {
        name: /score distribution/i,
      });

      expect(chart).toHaveAccessibleName(
        "Score distribution. 0–49%: 2 students, 50–69%: 4 students, 70–84%: 7 students, 85–100%: 3 students"
      );

      expect(
        screen.getByText("0–49%")
      ).toBeInTheDocument();

      expect(
        screen.getByText("50–69%")
      ).toBeInTheDocument();

      expect(
        screen.getByText("70–84%")
      ).toBeInTheDocument();

      expect(
        screen.getByText("85–100%")
      ).toBeInTheDocument();

      expect(
        screen.getByText(
          /taller bars represent score ranges containing more students/i
        )
      ).toBeInTheDocument();
    });

    it("renders safely when no histogram buckets are provided", () => {
      render(
        <ScoreHistogram buckets={[]} />
      );

      expect(
        screen.getByRole("img", {
          name: "Score distribution.",
        })
      ).toBeInTheDocument();

      expect(
        screen.getByText(
          /taller bars represent score ranges containing more students/i
        )
      ).toBeInTheDocument();
    });

    it("treats invalid bucket counts as zero", () => {
      render(
        <ScoreHistogram
          buckets={[
            {
              label: "0–49%",
              count: "invalid",
            },
          ]}
        />
      );

      expect(
        screen.getByRole("img", {
          name: "Score distribution. 0–49%: 0 students",
        })
      ).toBeInTheDocument();

      expect(
        screen.getByTitle(
          "0–49%: 0 students"
        )
      ).toHaveStyle({
        height: "0%",
      });
    });
  });

  describe("VariantPerformanceChart", () => {
    it("renders average performance for every variant", () => {
      render(
        <VariantPerformanceChart
          variants={[
            {
              variant_id: 1,
              variant_label: "1",
              version_number: 1,
              average_percentage: 76.25,
              student_count: 18,
            },
            {
              variant_id: 2,
              variant_label: "2",
              version_number: 1,
              average_percentage: 82.75,
              student_count: 21,
            },
          ]}
        />
      );

      const chart = screen.getByRole(
        "img",
        {
          name: /average score by variant/i,
        }
      );

      expect(
        chart
      ).toHaveAccessibleName(
        expect.stringContaining(
          "76.3%"
        )
      );

      expect(
        chart
      ).toHaveAccessibleName(
        expect.stringContaining(
          "82.8%"
        )
      );

      expect(
        screen.getByText("76.3%")
      ).toBeInTheDocument();

      expect(
        screen.getByText("82.8%")
      ).toBeInTheDocument();

      expect(
        screen.getByText("18 students")
      ).toBeInTheDocument();

      expect(
        screen.getByText("21 students")
      ).toBeInTheDocument();

      expect(
        screen.getByText(
          "70% reference"
        )
      ).toBeInTheDocument();
    });

    it("clamps displayed averages to the supported percentage range", () => {
      render(
        <VariantPerformanceChart
          variants={[
            {
              variant_id: 1,
              variant_label: "1",
              average_percentage: 130,
              student_count: 1,
            },
            {
              variant_id: 2,
              variant_label: "2",
              average_percentage: -20,
              student_count: 1,
            },
          ]}
        />
      );

      expect(
        screen.getByText("100.0%")
      ).toBeInTheDocument();

      expect(
        screen.getByText("0.0%")
      ).toBeInTheDocument();
    });

    it("renders safely when no variants are provided", () => {
      render(
        <VariantPerformanceChart
          variants={[]}
        />
      );

      expect(
        screen.getByRole("img", {
          name: "Average score by variant.",
        })
      ).toBeInTheDocument();

      expect(
        screen.getByText(
          "70% reference"
        )
      ).toBeInTheDocument();
    });
  });

  describe("DifficultyDiscriminationScatter", () => {
    it("renders an empty state when question statistics are unavailable", () => {
      render(
        <DifficultyDiscriminationScatter
          questions={[]}
        />
      );

      expect(
        screen.getByText(
          "No question statistics available"
        )
      ).toBeInTheDocument();

      expect(
        screen.getByText(
          /difficulty and discrimination data will appear after student results have been processed/i
        )
      ).toBeInTheDocument();

      expect(
        screen.queryByRole("img", {
          name: /question difficulty versus discrimination/i,
        })
      ).not.toBeInTheDocument();
    });

    it("ignores questions without numeric difficulty and discrimination values", () => {
      render(
        <DifficultyDiscriminationScatter
          questions={[
            {
              exam_question_id: 1,
              question_number: 1,
              difficulty: null,
              discrimination_index:
                undefined,
            },
            {
              exam_question_id: 2,
              question_number: 2,
              difficulty: "invalid",
              discrimination_index:
                "invalid",
            },
          ]}
        />
      );

      expect(
        screen.getByText(
          "No question statistics available"
        )
      ).toBeInTheDocument();

      expect(
        screen.queryByRole("img", {
          name: /question difficulty versus discrimination/i,
        })
      ).not.toBeInTheDocument();
    });

    it("renders question points using difficulty and discrimination statistics", () => {
      render(
        <DifficultyDiscriminationScatter
          questions={[
            {
              exam_question_id: 101,
              question_number: 1,
              difficulty: 0.75,
              discrimination_index: 0.42,
            },
            {
              exam_question_id: 102,
              question_number: 2,
              difficulty: 0.4,
              discrimination_index: 0.15,
            },
          ]}
        />
      );

      expect(
        screen.getByRole("img", {
          name: /question difficulty versus discrimination/i,
        })
      ).toBeInTheDocument();

      expect(
        screen.getByTestId(
          "scatter-point-Q1"
        )
      ).toHaveAccessibleName(
        "Q1: 75% difficulty, 0.420 discrimination index"
      );

      expect(
        screen.getByTestId(
          "scatter-point-Q2"
        )
      ).toHaveAccessibleName(
        "Q2: 40% difficulty, 0.150 discrimination index"
      );

      expect(
        screen.getByText(
          "Question difficulty versus discrimination"
        )
      ).toBeInTheDocument();

      expect(
        screen.getByText(
          "0.20 acceptable discrimination"
        )
      ).toBeInTheDocument();

      expect(
        screen.getByText(
          /questions higher on the chart distinguish more effectively/i
        )
      ).toBeInTheDocument();
    });

    it("can hide visual point labels while preserving accessible point names", () => {
      render(
        <DifficultyDiscriminationScatter
          hidePointLabels
          questions={[
            {
              exam_question_id: 101,
              question_number: 1,
              difficulty: 0.75,
              discrimination_index: 0.42,
            },
          ]}
        />
      );

      expect(
        screen.getByTestId(
          "scatter-point-Q1"
        )
      ).toHaveAccessibleName(
        "Q1: 75% difficulty, 0.420 discrimination index"
      );

      const point =
        screen.getByTestId(
          "scatter-point-Q1"
        );

      expect(
        point.querySelector("text")
      ).toBeNull();
    });

    it("can move the discrimination reference label to the left for export", () => {
      render(
        <DifficultyDiscriminationScatter
          referenceLabelAtStart
          questions={[
            {
              exam_question_id: 101,
              question_number: 1,
              difficulty: 0.75,
              discrimination_index: 0.42,
            },
          ]}
        />
      );

      expect(
        screen.getByText(
          "0.20 acceptable discrimination"
        )
      ).toHaveAttribute(
        "text-anchor",
        "start"
      );
    });

    it("uses correct_rate when difficulty is not present", () => {
      render(
        <DifficultyDiscriminationScatter
          questions={[
            {
              exam_question_id: 101,
              question_number: 3,
              correct_rate: 0.65,
              discrimination_index: 0.3,
            },
          ]}
        />
      );

      expect(
        screen.getByTestId(
          "scatter-point-Q3"
        )
      ).toHaveAccessibleName(
        "Q3: 65% difficulty, 0.300 discrimination index"
      );
    });

    it("renders an accessible table containing the plotted values", () => {
      render(
        <DifficultyDiscriminationScatter
          questions={[
            {
              exam_question_id: 101,
              question_number: 1,
              difficulty: 0.75,
              discrimination_index: 0.42,
            },
            {
              exam_question_id: 102,
              question_number: 2,
              difficulty: 0.4,
              discrimination_index: 0.15,
            },
          ]}
        />
      );

      const table = screen.getByRole(
        "table",
        {
          name: /accessible question difficulty and discrimination values/i,
        }
      );

      const rows =
        within(table).getAllByRole(
          "row"
        );

      expect(rows).toHaveLength(3);

      expect(
        within(rows[1]).getByRole(
          "rowheader",
          {
            name: "Q1",
          }
        )
      ).toBeInTheDocument();

      expect(
        within(rows[1]).getByText(
          "75%"
        )
      ).toBeInTheDocument();

      expect(
        within(rows[1]).getByText(
          "0.420"
        )
      ).toBeInTheDocument();

      expect(
        within(rows[2]).getByRole(
          "rowheader",
          {
            name: "Q2",
          }
        )
      ).toBeInTheDocument();

      expect(
        within(rows[2]).getByText(
          "40%"
        )
      ).toBeInTheDocument();

      expect(
        within(rows[2]).getByText(
          "0.150"
        )
      ).toBeInTheDocument();
    });
  });

  describe("SimilarityOverview", () => {
    it("renders similarity percentages for every question", () => {
      render(
        <SimilarityOverview
          questions={[
            {
              exam_question_id: 101,
              question_number: 1,
              similarity_score: 0.95,
            },
            {
              exam_question_id: 102,
              question_number: 2,
              similarity_score: 0.8,
            },
            {
              exam_question_id: 103,
              question_number: 3,
              similarity_score: 0.6,
            },
          ]}
        />
      );

      expect(
        screen.getByRole("img", {
          name:
            "Question similarity across variants. Question 1: 95%, Question 2: 80%, Question 3: 60%",
        })
      ).toBeInTheDocument();

      expect(
        screen.getByText("Q1")
      ).toBeInTheDocument();

      expect(
        screen.getByText("Q2")
      ).toBeInTheDocument();

      expect(
        screen.getByText("Q3")
      ).toBeInTheDocument();

      expect(
        screen.getByText("95%")
      ).toBeInTheDocument();

      expect(
        screen.getByText("80%")
      ).toBeInTheDocument();

      expect(
        screen.getByText("60%")
      ).toBeInTheDocument();

      expect(
        screen.getByText("Review")
      ).toBeInTheDocument();

      expect(
        screen.getByText("Watch")
      ).toBeInTheDocument();

      expect(
        screen.getByText("Consistent")
      ).toBeInTheDocument();
    });

    it("renders safely when no similarity questions are provided", () => {
      render(
        <SimilarityOverview
          questions={[]}
        />
      );

      expect(
        screen.getByRole("img", {
          name:
            "Question similarity across variants.",
        })
      ).toBeInTheDocument();

      expect(
        screen.getByText(
          /lower similarity can reveal a variant-specific wording/i
        )
      ).toBeInTheDocument();
    });
  });

  describe("AnalysisInsights", () => {
    it("calculates difficult, weak, and inconsistent question counts", () => {
      render(
        <AnalysisInsights
          questions={[
            {
              exam_question_id: 101,
              difficulty: 0.45,
              point_biserial: 0.2,
              discrimination_index: 0.3,
            },
            {
              exam_question_id: 102,
              difficulty: 0.8,
              point_biserial: 0.05,
              discrimination_index: 0.35,
            },
            {
              exam_question_id: 103,
              difficulty: 0.7,
              point_biserial: 0.25,
              discrimination_index: 0.1,
            },
            {
              exam_question_id: 104,
              difficulty: 0.9,
              point_biserial: 0.3,
              discrimination_index: 0.4,
            },
          ]}
          similarityQuestions={[
            {
              exam_question_id: 101,
              similarity_score: 0.7,
            },
            {
              exam_question_id: 102,
              similarity_score: 0.9,
            },
          ]}
        />
      );

      const insights =
        screen.getByRole("region", {
          name:
            "Automatic analysis insights",
        });

      const difficultCard =
        within(insights)
          .getByText(
            "Difficult questions"
          )
          .closest("article");

      const reviewCard =
        within(insights)
          .getByText(
            "Questions to review"
          )
          .closest("article");

      const similarityCard =
        within(insights)
          .getByText(
            "Variant inconsistencies"
          )
          .closest("article");

      expect(
        within(
          difficultCard
        ).getByText("1")
      ).toBeInTheDocument();

      expect(
        within(
          reviewCard
        ).getByText("2")
      ).toBeInTheDocument();

      expect(
        within(
          similarityCard
        ).getByText("1")
      ).toBeInTheDocument();
    });

    it("renders zero counts when there are no analysis concerns", () => {
      render(
        <AnalysisInsights
          questions={[
            {
              exam_question_id: 101,
              difficulty: 0.8,
              point_biserial: 0.3,
              discrimination_index: 0.4,
            },
          ]}
          similarityQuestions={[
            {
              exam_question_id: 101,
              similarity_score: 0.95,
            },
          ]}
        />
      );

      const insights =
        screen.getByRole("region", {
          name:
            "Automatic analysis insights",
        });

      const values =
        within(
          insights
        ).getAllByText("0");

      expect(values).toHaveLength(3);
    });

    it("renders safely when analysis collections are omitted", () => {
      render(<AnalysisInsights />);

      const insights =
        screen.getByRole("region", {
          name:
            "Automatic analysis insights",
        });

      expect(
        within(
          insights
        ).getAllByText("0")
      ).toHaveLength(3);
    });
  });

  describe("CoursePerformanceTrend", () => {
    const exams = [
      {
        exam_id: 3,
        exam_title: "Final Exam",
        exam_date: "2026-12-15",
        section: "A",
        term: "Fall",
        year: 2026,
        student_count: 31,
        average_percentage: 84.25,
      },
      {
        exam_id: 1,
        exam_title: "Final Exam",
        exam_date: "2024-12-15",
        section: "A",
        term: "Fall",
        year: 2024,
        student_count: 28,
        average_percentage: 72.5,
      },
      {
        exam_id: 2,
        exam_title: "Final Exam",
        exam_date: "2025-12-15",
        section: "B",
        term: "Fall",
        year: 2025,
        student_count: 29,
        average_percentage: 78.75,
      },
    ];

    it("renders an insufficient-data state when no exams are provided", () => {
      render(
        <CoursePerformanceTrend
          exams={[]}
        />
      );

      expect(
        screen.getByText(
          "Not enough data for a trend"
        )
      ).toBeInTheDocument();

      expect(
        screen.getByText(
          /at least two exams with processed results are needed/i
        )
      ).toBeInTheDocument();

      expect(
        screen.queryByRole("img", {
          name:
            /course exam performance over time/i,
        })
      ).not.toBeInTheDocument();
    });

    it("renders an insufficient-data state when only one valid exam exists", () => {
      render(
        <CoursePerformanceTrend
          exams={[
            exams[0],
            {
              exam_id: 4,
              exam_title:
                "Exam Without Results",
              exam_date: "2027-12-15",
              student_count: 0,
              average_percentage: null,
            },
          ]}
        />
      );

      expect(
        screen.getByText(
          "Not enough data for a trend"
        )
      ).toBeInTheDocument();

      expect(
        screen.queryByRole("img", {
          name:
            /course exam performance over time/i,
        })
      ).not.toBeInTheDocument();
    });

    it("renders a chronological course-performance trend", () => {
      render(
        <CoursePerformanceTrend
          exams={exams}
        />
      );

      expect(
        screen.getByRole("img", {
          name:
            /course exam performance over time/i,
        })
      ).toBeInTheDocument();

      expect(
        screen.getByText(
          "Course exam performance over time"
        )
      ).toBeInTheDocument();

      expect(
        screen.getByTestId(
          "trend-point-1"
        )
      ).toHaveAccessibleName(
        "Final Exam — Fall · 2024 · Section A: 72.5% average score"
      );

      expect(
        screen.getByTestId(
          "trend-point-2"
        )
      ).toHaveAccessibleName(
        "Final Exam — Fall · 2025 · Section B: 78.8% average score"
      );

      expect(
        screen.getByTestId(
          "trend-point-3"
        )
      ).toHaveAccessibleName(
        "Final Exam — Fall · 2026 · Section A: 84.3% average score"
      );

      expect(
        screen.getByText(
          "70% reference"
        )
      ).toBeInTheDocument();

      expect(
        screen.getByText(
          /the trend compares average performance across course offerings and years/i
        )
      ).toBeInTheDocument();
    });

    it("includes offering section in short chart labels", () => {
      render(
        <CoursePerformanceTrend
          exams={exams}
        />
      );

      expect(
        screen.getByText(
          "Fall 2024 Sec. A"
        )
      ).toBeInTheDocument();

      expect(
        screen.getByText(
          "Fall 2025 Sec. B"
        )
      ).toBeInTheDocument();

      const firstLabel =
        screen.getByText(
          "Fall 2024 Sec. A"
        );

      const lastLabel =
        screen.getByText(
          "Fall 2026 Sec. A"
        );

      expect(
        lastLabel
      ).toBeInTheDocument();

      expect(
        firstLabel
      ).toHaveAttribute(
        "text-anchor",
        "start"
      );

      expect(
        lastLabel
      ).toHaveAttribute(
        "text-anchor",
        "end"
      );

      expect(
        screen.getByText(
          "70% reference"
        )
      ).toHaveAttribute(
        "text-anchor",
        "start"
      );
    });

    it("can hide trend circle markers for export while keeping labels and accessibility", () => {
      render(
        <CoursePerformanceTrend
          exams={exams}
          hidePointMarkers
        />
      );

      const firstPoint =
        screen.getByTestId(
          "trend-point-1"
        );

      /*
       * The concrete exam bound to trend-point-1 can change as shared
       * fixtures evolve. The export contract is that accessibility/text
       * remain while only the rasterization-problematic circle is hidden.
       */
      expect(
        firstPoint
      ).toHaveAccessibleName(
        /average score$/
      );

      expect(
        firstPoint.querySelector(
          "circle"
        )
      ).toBeNull();

      expect(
        firstPoint.querySelectorAll(
          "text"
        ).length
      ).toBeGreaterThan(0);
    });

    it("sorts the accessible comparison table chronologically", () => {
      render(
        <CoursePerformanceTrend
          exams={exams}
        />
      );

      const table = screen.getByRole(
        "table",
        {
          name:
            "Accessible course exam performance values",
        }
      );

      const rows =
        within(table).getAllByRole(
          "row"
        );

      expect(rows).toHaveLength(4);

      expect(
        rows[1]
      ).toHaveTextContent(
        "Fall · 2024 · Section A"
      );

      expect(
        rows[1]
      ).toHaveTextContent("28");

      expect(
        rows[1]
      ).toHaveTextContent("72.5%");

      expect(
        rows[2]
      ).toHaveTextContent(
        "Fall · 2025 · Section B"
      );

      expect(
        rows[2]
      ).toHaveTextContent("29");

      expect(
        rows[2]
      ).toHaveTextContent("78.8%");

      expect(
        rows[3]
      ).toHaveTextContent(
        "Fall · 2026 · Section A"
      );

      expect(
        rows[3]
      ).toHaveTextContent("31");

      expect(
        rows[3]
      ).toHaveTextContent("84.3%");
    });

    it("supports average_percentage values", () => {
      render(
        <CoursePerformanceTrend
          exams={[
            {
              exam_id: 1,
              exam_title: "Midterm",
              exam_date: "2025-03-01",
              term: "Winter",
              year: 2025,
              section: "A",
              student_count: 20,
              average_percentage: 68.25,
            },
            {
              exam_id: 2,
              exam_title: "Midterm",
              exam_date: "2026-03-01",
              term: "Winter",
              year: 2026,
              section: "A",
              student_count: 22,
              average_percentage: 74.75,
            },
          ]}
        />
      );

      expect(
        screen.getByTestId(
          "trend-point-1"
        )
      ).toHaveAccessibleName(
        "Midterm — Winter · 2025 · Section A: 68.3% average score"
      );

      expect(
        screen.getByTestId(
          "trend-point-2"
        )
      ).toHaveAccessibleName(
        "Midterm — Winter · 2026 · Section A: 74.8% average score"
      );
    });

    it("filters exams without numeric average values", () => {
      render(
        <CoursePerformanceTrend
          exams={[
            exams[0],
            exams[1],
            {
              exam_id: 4,
              exam_title: "Invalid Exam",
              exam_date: "2027-12-15",
              student_count: 20,
              average_percentage:
                "not-a-number",
            },
          ]}
        />
      );

      expect(
        screen.getByRole("img", {
          name:
            /course exam performance over time/i,
        })
      ).toBeInTheDocument();

      expect(
        screen.queryByText(
          "Invalid Exam"
        )
      ).not.toBeInTheDocument();

      expect(
        screen.queryByTestId(
          "trend-point-4"
        )
      ).not.toBeInTheDocument();

      expect(
        screen.getByTestId(
          "trend-point-1"
        )
      ).toBeInTheDocument();

      expect(
        screen.getByTestId(
          "trend-point-3"
        )
      ).toBeInTheDocument();

      const table = screen.getByRole(
        "table",
        {
          name:
            "Accessible course exam performance values",
        }
      );

      expect(
        within(table).getAllByRole(
          "row"
        )
      ).toHaveLength(3);
    });

    it("filters exams with zero students from the trend", () => {
      render(
        <CoursePerformanceTrend
          exams={[
            exams[0],
            exams[1],
            {
              exam_id: 4,
              exam_title:
                "Exam Without Results",
              exam_date: "2025-06-15",
              section: "C",
              term: "Summer",
              year: 2025,
              student_count: 0,
              average_percentage: 0,
            },
          ]}
        />
      );

      expect(
        screen.getByRole("img", {
          name:
            /course exam performance over time/i,
        })
      ).toBeInTheDocument();

      expect(
        screen.queryByTestId(
          "trend-point-4"
        )
      ).not.toBeInTheDocument();

      expect(
        screen.queryByText(
          "Exam Without Results"
        )
      ).not.toBeInTheDocument();

      expect(
        screen.getByTestId(
          "trend-point-1"
        )
      ).toBeInTheDocument();

      expect(
        screen.getByTestId(
          "trend-point-3"
        )
      ).toBeInTheDocument();

      const table = screen.getByRole(
        "table",
        {
          name:
            "Accessible course exam performance values",
        }
      );

      expect(
        within(table).getAllByRole(
          "row"
        )
      ).toHaveLength(3);
    });

    it("clamps trend averages to the supported percentage range", () => {
      render(
        <CoursePerformanceTrend
          exams={[
            {
              exam_id: 1,
              exam_title: "Low Exam",
              exam_date: "2025-01-01",
              average_percentage: -10,
              student_count: 1,
            },
            {
              exam_id: 2,
              exam_title: "High Exam",
              exam_date: "2026-01-01",
              average_percentage: 120,
              student_count: 1,
            },
          ]}
        />
      );

      expect(
        screen.getByTestId(
          "trend-point-1"
        )
      ).toHaveAccessibleName(
        "Low Exam: 0.0% average score"
      );

      expect(
        screen.getByTestId(
          "trend-point-2"
        )
      ).toHaveAccessibleName(
        "High Exam: 100.0% average score"
      );
    });
  });
});