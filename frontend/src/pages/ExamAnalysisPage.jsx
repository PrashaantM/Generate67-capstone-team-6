import React, { useEffect, useState } from "react";
import { NavLink, useParams } from "react-router-dom";

import { getExamSimilarity, getExamSummary } from "../api/analysis";
import { fetchExam } from "../api/exams";
import { formatVariantDisplayLabel } from "../api/variants";
import { useSetPageMeta } from "../components/Layout";
import ExamResultsUpload from "../components/results/ExamResultsUpload";
import styles from "./ExamAnalysisPage.module.css";

function formatPercentFromRatio(value) {
  const numericValue = Number(value);

  if (!Number.isFinite(numericValue)) {
    return "N/A";
  }

  return `${Math.round(numericValue * 100)}%`;
}

function formatPercentage(value) {
  const numericValue = Number(value);

  if (!Number.isFinite(numericValue)) {
    return "N/A";
  }

  return `${numericValue.toFixed(1)}%`;
}

function formatCorrelation(value) {
  const numericValue = Number(value);

  if (!Number.isFinite(numericValue)) {
    return "N/A";
  }

  return numericValue.toFixed(3);
}

function getLowestSimilarityQuestion(questions) {
  if (!questions.length) {
    return null;
  }

  return questions.reduce((lowest, question) =>
    question.similarity_score < lowest.similarity_score ? question : lowest
  );
}

function getMaxDistributionCount(buckets) {
  if (!buckets?.length) {
    return 0;
  }

  return Math.max(...buckets.map((bucket) => bucket.count));
}

function clamp(value, minimum, maximum, fallback = minimum) {
  const numericValue = Number(value);

  if (!Number.isFinite(numericValue)) {
    return fallback;
  }

  return Math.min(Math.max(numericValue, minimum), maximum);
}

function getDifficultyLabel(value) {
  if (value < 0.3) {
    return "Difficult";
  }

  if (value > 0.8) {
    return "Easy";
  }

  return "Moderate";
}

function getDiscriminationLabel(value) {
  if (value < 0) {
    return "Negative";
  }

  if (value < 0.2) {
    return "Weak";
  }

  if (value < 0.3) {
    return "Acceptable";
  }

  return "Strong";
}

function ItemAnalysisScatterPlot({ questions }) {
  const width = 760;
  const height = 360;

  const margin = {
    top: 24,
    right: 32,
    bottom: 58,
    left: 62,
  };

  const chartWidth = width - margin.left - margin.right;
  const chartHeight = height - margin.top - margin.bottom;

  const xPosition = (difficulty) =>
    margin.left + clamp(difficulty, 0, 1) * chartWidth;

  const yPosition = (discrimination) => {
    const normalizedValue = (clamp(discrimination, -1, 1) + 1) / 2;
    return margin.top + (1 - normalizedValue) * chartHeight;
  };

  const xTicks = [0, 0.25, 0.5, 0.75, 1];
  const yTicks = [-1, -0.5, 0, 0.5, 1];

  return (
    <div className={styles.scatterContainer}>
      <svg
        className={styles.scatterPlot}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-labelledby="item-scatter-title item-scatter-description"
      >
        <title id="item-scatter-title">
          Question difficulty versus discrimination
        </title>

        <desc id="item-scatter-description">
          Each point represents an exam question. The horizontal axis shows
          difficulty as the proportion of correct answers. The vertical axis
          shows the discrimination index.
        </desc>

        {xTicks.map((tick) => {
          const x = xPosition(tick);

          return (
            <g key={`x-${tick}`}>
              <line
                className={styles.scatterGridLine}
                x1={x}
                y1={margin.top}
                x2={x}
                y2={height - margin.bottom}
              />

              <text
                className={styles.scatterTickLabel}
                x={x}
                y={height - margin.bottom + 24}
                textAnchor="middle"
              >
                {Math.round(tick * 100)}%
              </text>
            </g>
          );
        })}

        {yTicks.map((tick) => {
          const y = yPosition(tick);

          return (
            <g key={`y-${tick}`}>
              <line
                className={styles.scatterGridLine}
                x1={margin.left}
                y1={y}
                x2={width - margin.right}
                y2={y}
              />

              <text
                className={styles.scatterTickLabel}
                x={margin.left - 14}
                y={y + 4}
                textAnchor="end"
              >
                {tick.toFixed(1)}
              </text>
            </g>
          );
        })}

        <line
          className={styles.scatterAxis}
          x1={margin.left}
          y1={height - margin.bottom}
          x2={width - margin.right}
          y2={height - margin.bottom}
        />

        <line
          className={styles.scatterAxis}
          x1={margin.left}
          y1={margin.top}
          x2={margin.left}
          y2={height - margin.bottom}
        />

        <line
          className={styles.scatterReferenceLine}
          x1={margin.left}
          y1={yPosition(0)}
          x2={width - margin.right}
          y2={yPosition(0)}
        />

        {questions.map((question) => {
          const difficulty = clamp(
            question.difficulty ?? question.correct_rate,
            0,
            1,
            0
          );

          const discrimination = clamp(
            question.discrimination_index,
            -1,
            1,
            0
          );

          return (
            <g
              key={question.exam_question_id}
              className={styles.scatterPointGroup}
              tabIndex="0"
              role="img"
              aria-label={`Question ${
                question.question_number
              }: ${Math.round(
                difficulty * 100
              )} percent difficulty, ${discrimination.toFixed(
                3
              )} discrimination`}
            >
              <circle
                className={styles.scatterPoint}
                cx={xPosition(difficulty)}
                cy={yPosition(discrimination)}
                r="7"
              />

              <text
                className={styles.scatterPointLabel}
                x={xPosition(difficulty)}
                y={yPosition(discrimination) - 12}
                textAnchor="middle"
              >
                Q{question.question_number}
              </text>

              <title>
                {`Q${question.question_number}: ${Math.round(
                  difficulty * 100
                )}% difficulty, ${discrimination.toFixed(
                  3
                )} discrimination`}
              </title>
            </g>
          );
        })}

        <text
          className={styles.scatterAxisLabel}
          x={margin.left + chartWidth / 2}
          y={height - 10}
          textAnchor="middle"
        >
          Difficulty — proportion answered correctly
        </text>

        <text
          className={styles.scatterAxisLabel}
          transform={`translate(18 ${
            margin.top + chartHeight / 2
          }) rotate(-90)`}
          textAnchor="middle"
        >
          Discrimination index
        </text>
      </svg>

      <div className={styles.scatterLegend}>
        <span>
          Difficulty: <strong>Difficult</strong> below 30%,{" "}
          <strong>Moderate</strong> from 30–80%, <strong>Easy</strong> above
          80%.
        </span>

        <span>
          Discrimination: <strong>Negative</strong> below 0,{" "}
          <strong>Weak</strong> below 0.20, <strong>Acceptable</strong> from
          0.20–0.29, and <strong>Strong</strong> at 0.30 or higher.
        </span>
      </div>
    </div>
  );
}

export default function ExamAnalysisPage() {
  const { examId } = useParams();

  const [exam, setExam] = useState(null);
  const [similarity, setSimilarity] = useState(null);
  const [summary, setSummary] = useState(null);
  const [variantOptions, setVariantOptions] = useState([]);
  const [selectedVariantId, setSelectedVariantId] = useState("");

  const [isLoading, setIsLoading] = useState(true);
  const [isFiltering, setIsFiltering] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [filterErrorMessage, setFilterErrorMessage] = useState("");
  const [isImportOpen, setIsImportOpen] = useState(false);

  useSetPageMeta({ hideSidebar: true });

  useEffect(() => {
    let isActive = true;

    async function loadAnalysis() {
      try {
        setIsLoading(true);
        setErrorMessage("");

        const numericExamId = Number(examId);

        const [examData, similarityData, summaryData] = await Promise.all([
          fetchExam(examId),
          getExamSimilarity(numericExamId),
          getExamSummary(numericExamId),
        ]);

        if (!isActive) {
          return;
        }

        setExam(examData);
        setSimilarity(similarityData);
        setSummary(summaryData);
        setVariantOptions(summaryData.variants ?? []);
      } catch {
        if (isActive) {
          setErrorMessage("Unable to load exam analysis.");
        }
      } finally {
        if (isActive) {
          setIsLoading(false);
        }
      }
    }

    loadAnalysis();

    return () => {
      isActive = false;
    };
  }, [examId]);

  async function refreshAnalysis() {
    const numericExamId = Number(examId);
    const [similarityData, summaryData] = await Promise.all([
      getExamSimilarity(numericExamId),
      getExamSummary(numericExamId),
    ]);

    setSimilarity(similarityData);
    setSummary(summaryData);
    setVariantOptions(summaryData.variants ?? []);
    setSelectedVariantId("");
  }

  async function handleAnalyzeUploadedResults() {
    setIsImportOpen(false);
    setIsLoading(true);
    setErrorMessage("");

    try {
      await refreshAnalysis();
    } catch {
      setErrorMessage(
        "Results were uploaded, but the refreshed analysis could not be loaded."
      );
    } finally {
      setIsLoading(false);
    }
  }

  async function handleVariantChange(event) {
    const nextVariantId = event.target.value;

    setSelectedVariantId(nextVariantId);
    setFilterErrorMessage("");
    setIsFiltering(true);

    try {
      const summaryData = await getExamSummary(
        Number(examId),
        nextVariantId || null
      );

      setSummary(summaryData);
    } catch {
      setFilterErrorMessage(
        "Unable to update the analysis for the selected variant."
      );
    } finally {
      setIsFiltering(false);
    }
  }

  if (isLoading) {
    return (
      <main className={styles.page}>
        <p className={styles.loading}>Loading exam analysis...</p>
      </main>
    );
  }

  if (errorMessage) {
    return (
      <main className={styles.page}>
        <p className={styles.error}>{errorMessage}</p>
      </main>
    );
  }

  const similarityQuestions = similarity?.questions ?? [];
  const lowestQuestion = getLowestSimilarityQuestion(similarityQuestions);
  const hasResults = (summary?.student_count ?? 0) > 0;
  const itemStatistics = summary?.questions ?? [];
  const scoreDistribution = summary?.score_distribution ?? [];
  const maxDistributionCount = getMaxDistributionCount(scoreDistribution);

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        {exam && (
          <nav className={styles.breadcrumb} aria-label="Breadcrumb">
            <NavLink to="/courses" className={styles.breadcrumbLink}>
              Courses
            </NavLink>

            <span className={styles.breadcrumbSeparator}>{">"}</span>

            <NavLink
              to={`/courses/${exam.course_id}?offering=${exam.offering_id}`}
              className={styles.breadcrumbLink}
            >
              {exam.offering_term} {exam.offering_year} · Section{" "}
              {exam.offering_section}
            </NavLink>

            <span className={styles.breadcrumbSeparator}>{">"}</span>

            <NavLink
              to={`/exams/${examId}`}
              className={styles.breadcrumbLink}
            >
              {exam.exam_title}
            </NavLink>

            <span className={styles.breadcrumbSeparator}>{">"}</span>
            <span className={styles.breadcrumbCurrent}>Analysis</span>
          </nav>
        )}

        <div className={styles.headerRow}>
          <div>
            <h1>Exam Analysis</h1>
            <p>
              Review overall performance, item quality, score distribution,
              variant performance, and cross-variant similarity.
            </p>
          </div>

          <button
            type="button"
            className={styles.importButton}
            onClick={() => setIsImportOpen(true)}
          >
            Import Results
          </button>
        </div>
      </header>

      {isImportOpen && (
        <div
          className={styles.modalBackdrop}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setIsImportOpen(false);
            }
          }}
        >
          <ExamResultsUpload
            examId={examId}
            examTitle={exam?.exam_title}
            onCancel={() => setIsImportOpen(false)}
            onAnalyze={handleAnalyzeUploadedResults}
          />
        </div>
      )}

      <section className={styles.filterCard} aria-labelledby="analysis-filters">
        <div>
          <h2 id="analysis-filters">Analysis Filters</h2>
          <p>
            Select a generated variant to recalculate the statistics using only
            students assigned to that variant.
          </p>
        </div>

        <div className={styles.filterControl}>
          <label htmlFor="variant-filter">Exam variant</label>

          <select
            id="variant-filter"
            value={selectedVariantId}
            onChange={handleVariantChange}
            disabled={isFiltering || variantOptions.length === 0}
          >
            <option value="">All variants</option>

            {variantOptions.map((variant) => (
              <option
                key={variant.variant_id}
                value={String(variant.variant_id)}
              >
                {formatVariantDisplayLabel(variant)}
              </option>
            ))}
          </select>

          {isFiltering && (
            <span className={styles.filterStatus} role="status">
              Updating analysis...
            </span>
          )}
        </div>
      </section>

      {filterErrorMessage && (
        <p className={styles.error} role="alert">
          {filterErrorMessage}
        </p>
      )}

      {!hasResults ? (
        <section className={styles.empty}>
          <h2>No analysis data available</h2>
          <p>
            {selectedVariantId
              ? "No uploaded results are available for the selected variant. Select another variant to view analysis."
              : "No uploaded results are available for this exam yet. Upload a results CSV to view class performance statistics."}
          </p>
        </section>
      ) : (
        <>
          <section
            className={styles.summaryGrid}
            aria-label="Overall exam statistics"
          >
            <div className={styles.summaryCard}>
              <span>Students</span>
              <strong>{summary.student_count}</strong>
            </div>

            <div className={styles.summaryCard}>
              <span>Average Score</span>
              <strong>{formatPercentage(summary.average_percentage)}</strong>
            </div>

            <div className={styles.summaryCard}>
              <span>Median Score</span>
              <strong>{formatPercentage(summary.median_percentage)}</strong>
            </div>

            <div className={styles.summaryCard}>
              <span>Standard Deviation</span>
              <strong>{formatPercentage(summary.standard_deviation)}</strong>
            </div>

            <div className={styles.summaryCard}>
              <span>Lowest Score</span>
              <strong>{formatPercentage(summary.min_percentage)}</strong>
            </div>

            <div className={styles.summaryCard}>
              <span>Highest Score</span>
              <strong>{formatPercentage(summary.max_percentage)}</strong>
            </div>
          </section>

          <section className={styles.tableCard}>
            <div className={styles.sectionHeader}>
              <div>
                <h2>Score Distribution</h2>
                <p>
                  Number of student scores within each percentage range.
                </p>
              </div>
            </div>

            {scoreDistribution.length === 0 ? (
              <p className={styles.sectionEmpty}>
                There is not enough score data to display a distribution.
              </p>
            ) : (
              <div
                className={styles.distributionList}
                aria-label="Exam score distribution"
              >
                {scoreDistribution.map((bucket) => (
                  <div key={bucket.label} className={styles.distributionRow}>
                    <span className={styles.distributionLabel}>
                      {bucket.label}
                    </span>

                    <div className={styles.distributionTrack}>
                      <div
                        className={styles.distributionBar}
                        style={{
                          width:
                            maxDistributionCount > 0
                              ? `${(bucket.count / maxDistributionCount) * 100}%`
                              : "0%",
                        }}
                      />
                    </div>

                    <span className={styles.distributionCount}>
                      {bucket.count}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className={styles.tableCard}>
            <div className={styles.sectionHeader}>
              <div>
                <h2>Question Performance</h2>
                <p>
                  Difficulty is the proportion of correct responses.
                  Point-biserial and discrimination values show how effectively
                  each question distinguishes student performance.
                </p>
              </div>
            </div>

            {itemStatistics.length === 0 ? (
              <p className={styles.sectionEmpty}>
                No question-level responses were found for the selected data.
              </p>
            ) : (
              <div className={styles.tableWrapper}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Question</th>
                      <th>Difficulty</th>
                      <th>Difficulty Rating</th>
                      <th>Point Biserial</th>
                      <th>Discrimination</th>
                      <th>Discrimination Rating</th>
                      <th>Correct</th>
                      <th>Responses</th>
                    </tr>
                  </thead>

                  <tbody>
                    {itemStatistics.map((question) => (
                      <tr key={question.exam_question_id}>
                        <td>Q{question.question_number}</td>

                        <td>
                          {formatPercentFromRatio(
                            question.difficulty ?? question.correct_rate
                          )}
                        </td>

                        <td>
                          <span className={styles.metricBadge}>
                            {getDifficultyLabel(
                              question.difficulty ?? question.correct_rate
                            )}
                          </span>
                        </td>

                        <td>{formatCorrelation(question.point_biserial)}</td>

                        <td>
                          {formatCorrelation(question.discrimination_index)}
                        </td>

                        <td>
                          <span className={styles.metricBadge}>
                            {getDiscriminationLabel(
                              question.discrimination_index
                            )}
                          </span>
                        </td>

                        <td>{question.correct_count}</td>
                        <td>{question.response_count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className={styles.tableCard}>
            <div className={styles.sectionHeader}>
              <div>
                <h2>Difficulty and Discrimination</h2>

                <p>
                  Questions toward the right were answered correctly more often.
                  Questions higher on the chart distinguish stronger-performing
                  students more effectively.
                </p>
              </div>
            </div>

            {itemStatistics.length === 0 ? (
              <p className={styles.sectionEmpty}>
                No question-level data is available for this visualization.
              </p>
            ) : (
              <ItemAnalysisScatterPlot questions={itemStatistics} />
            )}
          </section>

          <section className={styles.tableCard}>
            <div className={styles.sectionHeader}>
              <div>
                <h2>Variant Comparison</h2>
                <p>
                  Compare the overall performance of students across generated
                  exam variants.
                </p>
              </div>
            </div>

            {variantOptions.length === 0 ? (
              <p className={styles.sectionEmpty}>
                No variant performance data was found.
              </p>
            ) : (
              <div className={styles.tableWrapper}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Variant</th>
                      <th>Students</th>
                      <th>Mean</th>
                      <th>Median</th>
                      <th>Standard Deviation</th>
                      <th>Range</th>
                    </tr>
                  </thead>

                  <tbody>
                    {variantOptions.map((variant) => (
                      <tr key={variant.variant_id}>
                        <td>{formatVariantDisplayLabel(variant)}</td>
                        <td>{variant.student_count}</td>

                        <td>
                          {formatPercentage(variant.average_percentage)}
                        </td>

                        <td>
                          {formatPercentage(variant.median_percentage)}
                        </td>

                        <td>
                          {formatPercentage(variant.standard_deviation)}
                        </td>

                        <td>
                          {formatPercentage(variant.min_percentage)}
                          {" – "}
                          {formatPercentage(variant.max_percentage)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      <section className={styles.tableCard}>
        <div className={styles.sectionHeader}>
          <div>
            <h2>Question-Level Similarity</h2>
            <p>
              Similarity measures how consistently each original question
              performs across generated variants.
            </p>
          </div>
        </div>

        {similarityQuestions.length === 0 ? (
          <p className={styles.sectionEmpty}>
            No variant similarity data is available for this exam.
          </p>
        ) : (
          <>
            <section
              className={styles.similarityGrid}
              aria-label="Similarity statistics"
            >
              <div className={styles.summaryCard}>
                <span>Overall Similarity</span>

                <strong>
                  {formatPercentFromRatio(
                    similarity.overall_similarity_score
                  )}
                </strong>
              </div>

              <div className={styles.summaryCard}>
                <span>Variants Compared</span>
                <strong>{similarity.variant_count}</strong>
              </div>

              <div className={styles.summaryCard}>
                <span>Questions Analyzed</span>
                <strong>{similarity.question_count}</strong>
              </div>

              <div className={styles.summaryCard}>
                <span>Lowest Similarity Question</span>

                <strong>
                  {lowestQuestion
                    ? `Q${lowestQuestion.question_number} (${formatPercentFromRatio(
                        lowestQuestion.similarity_score
                      )})`
                    : "N/A"}
                </strong>
              </div>
            </section>

            <div className={styles.tableWrapper}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Question</th>
                    <th>Similarity</th>
                    <th>Variant Performance</th>
                  </tr>
                </thead>

                <tbody>
                  {similarityQuestions.map((question) => (
                    <tr key={question.exam_question_id}>
                      <td>Q{question.question_number}</td>

                      <td>
                        {formatPercentFromRatio(
                          question.similarity_score
                        )}
                      </td>

                      <td>
                        <div className={styles.variantList}>
                          {(question.variant_stats ?? []).map((variant) => (
                            <span key={variant.variant_id}>
                              {formatVariantDisplayLabel(variant)}:{" "}
                              {formatPercentFromRatio(
                                variant.correct_rate
                              )}{" "}
                              correct ({variant.correct_count}/
                              {variant.response_count})
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
