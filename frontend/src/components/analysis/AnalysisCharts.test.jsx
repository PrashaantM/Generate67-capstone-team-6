import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  AnalysisInsights,
  ScoreHistogram,
  SimilarityOverview,
  VariantPerformanceChart,
} from "./AnalysisCharts";

const variants = [
  {
    variant_id: 1,
    version_number: 1,
    variant_label: "1",
    average_percentage: 82.5,
    student_count: 12,
  },
  {
    variant_id: 2,
    version_number: 1,
    variant_label: "2",
    average_percentage: 68,
    student_count: 9,
  },
];

const questions = [
  {
    exam_question_id: 10,
    question_number: 1,
    difficulty: 0.42,
    point_biserial: 0.08,
    discrimination_index: 0.15,
  },
  {
    exam_question_id: 11,
    question_number: 2,
    difficulty: 0.81,
    point_biserial: 0.35,
    discrimination_index: 0.44,
  },
];

const similarityQuestions = [
  {
    exam_question_id: 10,
    question_number: 1,
    similarity_score: 0.71,
  },
  {
    exam_question_id: 11,
    question_number: 2,
    similarity_score: 0.94,
  },
];

describe("AnalysisCharts", () => {
  it("renders an accessible score histogram with bucket values", () => {
    render(
      <ScoreHistogram
        buckets={[
          { label: "60–69", count: 4 },
          { label: "70–79", count: 7 },
        ]}
      />
    );

    expect(
      screen.getByRole("img", {
        name: /score distribution.*60–69: 4 students.*70–79: 7 students/i,
      })
    ).toBeInTheDocument();
    expect(screen.getByText("7")).toBeInTheDocument();
  });

  it("compares variant averages and exposes values to assistive technology", () => {
    render(<VariantPerformanceChart variants={variants} />);

    expect(
      screen.getByRole("img", { name: /average score by variant/i })
    ).toHaveAccessibleName(/82\.5%.*68\.0%/i);
    expect(screen.getByText("70% reference")).toBeInTheDocument();
  });

  it("renders question similarity as labelled status tiles", () => {
    render(<SimilarityOverview questions={similarityQuestions} />);

    expect(
      screen.getByRole("img", { name: /question 1: 71%.*question 2: 94%/i })
    ).toBeInTheDocument();
    expect(screen.getByTitle("Question 1: 71% similarity")).toBeInTheDocument();
    expect(screen.getByTitle("Question 2: 94% similarity")).toBeInTheDocument();
  });

  it("summarizes difficult, weak, and inconsistent questions", () => {
    render(
      <AnalysisInsights
        questions={questions}
        similarityQuestions={similarityQuestions}
      />
    );

    const insights = screen.getByRole("region", {
      name: "Automatic analysis insights",
    });

    expect(insights).toHaveTextContent("Difficult questions");
    expect(insights).toHaveTextContent("Questions to review");
    expect(insights).toHaveTextContent("Variant inconsistencies");
    expect(screen.getAllByText("1")).toHaveLength(3);
  });
});
