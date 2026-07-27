import React, { useEffect, useMemo, useState } from "react";
import { NavLink, useParams } from "react-router-dom";
import {
  getExamSimilarity,
  getExamSummary,
} from "../api/analysis";
import { getBackendErrorMessage } from "../api/client";
import { fetchExam } from "../api/exams";
import { formatVariantDisplayLabel } from "../api/variants";
import {
  AnalysisInsights,
  ScoreHistogram,
  SimilarityOverview,
  VariantPerformanceChart,
} from "../components/analysis/AnalysisCharts";
import ResultsImportModal from "../components/analysis/ResultsImportModal";
import { useSetPageMeta } from "../components/Layout";
import styles from "./ExamAnalysisPage.module.css";

function formatPercent(value) {
  const numericValue = Number(value);

  if (!Number.isFinite(numericValue)) {
    return "N/A";
  }

  return `${Math.round(numericValue * 100)}%`;
}

function formatScore(value) {
  const numericValue = Number(value);

  if (!Number.isFinite(numericValue)) {
    return "N/A";
  }

  return `${numericValue.toFixed(1)}%`;
}

function formatStatistic(value) {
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
    Number(question.similarity_score) <
    Number(lowest.similarity_score)
      ? question
      : lowest
  );
}

function getDifficultyLabel(difficulty) {
  const numericDifficulty = Number(difficulty);

  if (numericDifficulty >= 0.8) {
    return "Easy";
  }

  if (numericDifficulty >= 0.5) {
    return "Moderate";
  }

  return "Difficult";
}

function getDifficultyClass(difficulty) {
  const numericDifficulty = Number(difficulty);

  if (numericDifficulty >= 0.8) {
    return styles.statusPositive;
  }

  if (numericDifficulty >= 0.5) {
    return styles.statusNeutral;
  }

  return styles.statusWarning;
}

function getDiscriminationLabel(value) {
  const numericValue = Number(value);

  if (numericValue >= 0.4) {
    return "Strong";
  }

  if (numericValue >= 0.2) {
    return "Acceptable";
  }

  if (numericValue >= 0) {
    return "Weak";
  }

  return "Review";
}

function getDiscriminationClass(value) {
  const numericValue = Number(value);

  if (numericValue >= 0.4) {
    return styles.statusPositive;
  }

  if (numericValue >= 0.2) {
    return styles.statusNeutral;
  }

  return styles.statusWarning;
}

function getPointBiserialLabel(value) {
  const numericValue = Number(value);

  if (numericValue >= 0.3) {
    return "Strong";
  }

  if (numericValue >= 0.1) {
    return "Moderate";
  }

  if (numericValue >= 0) {
    return "Weak";
  }

  return "Review";
}

function getPointBiserialClass(value) {
  const numericValue = Number(value);

  if (numericValue >= 0.3) {
    return styles.statusPositive;
  }

  if (numericValue >= 0.1) {
    return styles.statusNeutral;
  }

  return styles.statusWarning;
}

function getVariantOptionLabel(variant) {
  return formatVariantDisplayLabel(variant);
}

export default function ExamAnalysisPage() {
  const { examId } = useParams();

  const [exam, setExam] = useState(null);
  const [similarity, setSimilarity] = useState(null);
  const [summary, setSummary] = useState(null);
  const [selectedVariantId, setSelectedVariantId] =
    useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] =
    useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [refreshToken, setRefreshToken] = useState(0);

  useSetPageMeta({ hideSidebar: true });

  useEffect(() => {
    let ignore = false;

    async function loadAnalysis() {
      try {
        if (!exam) {
          setIsLoading(true);
        } else {
          setIsRefreshing(true);
        }

        setErrorMessage("");

        const numericExamId = Number(examId);
        const variantId = selectedVariantId
          ? Number(selectedVariantId)
          : null;

        const [examData, similarityData, summaryData] =
          await Promise.all([
            fetchExam(examId),
            getExamSimilarity(numericExamId),
            getExamSummary(numericExamId, variantId),
          ]);

        if (ignore) {
          return;
        }

        setExam(examData);
        setSimilarity(similarityData);
        setSummary(summaryData);
      } catch (error) {
        if (!ignore) {
          setErrorMessage(
            getBackendErrorMessage(
              error,
              "Unable to load exam analysis."
            )
          );
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    }

    loadAnalysis();

    return () => {
      ignore = true;
    };
  }, [examId, selectedVariantId, refreshToken]);

  const variants = summary?.variants ?? [];
  const similarityQuestions = similarity?.questions ?? [];
  const questions = summary?.questions ?? [];
  const scoreDistribution = summary?.score_distribution ?? [];

  const lowestSimilarityQuestion = useMemo(
    () => getLowestSimilarityQuestion(similarityQuestions),
    [similarityQuestions]
  );

  const hasResults = (summary?.student_count ?? 0) > 0;
  const examTitle = exam?.exam_title ?? "Exam";

  function handleAnalysisReady() {
    setSelectedVariantId("");
    setRefreshToken((currentToken) => currentToken + 1);
  }

  function handleRetry() {
    setRefreshToken((currentToken) => currentToken + 1);
  }

  if (isLoading) {
    return (
      <main className={styles.page}>
        <div
          className={styles.loadingState}
          aria-live="polite"
        >
          <span className={styles.spinner} aria-hidden="true" />
          <p>Loading exam analysis...</p>
        </div>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        {exam && (
          <nav
            className={styles.breadcrumb}
            aria-label="Breadcrumb"
          >
            <NavLink
              to="/courses"
              className={styles.breadcrumbLink}
            >
              Courses
            </NavLink>

            <span
              className={styles.breadcrumbSeparator}
              aria-hidden="true"
            >
              &gt;
            </span>

            <NavLink
              to={`/courses/${exam.course_id}?offering=${exam.offering_id}`}
              className={styles.breadcrumbLink}
            >
              {exam.offering_term} {exam.offering_year} · Section{" "}
              {exam.offering_section}
            </NavLink>

            <span
              className={styles.breadcrumbSeparator}
              aria-hidden="true"
            >
              &gt;
            </span>

            <NavLink
              to={`/exams/${examId}`}
              className={styles.breadcrumbLink}
            >
              {examTitle}
            </NavLink>

            <span
              className={styles.breadcrumbSeparator}
              aria-hidden="true"
            >
              &gt;
            </span>

            <span
              className={styles.breadcrumbCurrent}
              aria-current="page"
            >
              Analysis
            </span>
          </nav>
        )}

        <NavLink
          to={
            exam
              ? `/courses/${exam.course_id}?offering=${exam.offering_id}`
              : "/courses"
          }
          className={styles.backLink}
        >
          ← Back to Course Offering
        </NavLink>

        <div className={styles.headerRow}>
          <div>
            <p className={styles.eyebrow}>
              Exam performance
            </p>

            <h1>{examTitle} Analysis</h1>

            <p className={styles.headerDescription}>
              Review overall performance, score distribution,
              question quality, variant results, and
              cross-variant similarity.
            </p>
          </div>

          <button
            type="button"
            className={styles.importButton}
            onClick={() => setIsImportModalOpen(true)}
          >
            Import Results
          </button>
        </div>
      </header>

      {errorMessage && (
        <div className={styles.error} role="alert">
          <div>
            <strong>Analysis could not be loaded</strong>
            <p>{errorMessage}</p>
          </div>

          <button type="button" onClick={handleRetry}>
            Try Again
          </button>
        </div>
      )}

      {!errorMessage && (
        <>
          <section
            className={styles.filterBar}
            aria-label="Analysis filters"
          >
            <div>
              <label htmlFor="analysis-variant-filter">
                Variant
              </label>

              <select
                id="analysis-variant-filter"
                value={selectedVariantId}
                onChange={(event) =>
                  setSelectedVariantId(event.target.value)
                }
                disabled={isRefreshing || variants.length === 0}
              >
                <option value="">All variants</option>

                {variants.map((variant) => (
                  <option
                    key={variant.variant_id}
                    value={variant.variant_id}
                  >
                    {getVariantOptionLabel(variant)}
                  </option>
                ))}
              </select>
            </div>

            <p
              className={styles.filterStatus}
              aria-live="polite"
            >
              {isRefreshing
                ? "Updating analysis..."
                : selectedVariantId
                  ? "Showing the selected variant."
                  : "Showing results across all variants."}
            </p>
          </section>

          {!hasResults ? (
            <section className={styles.empty}>
              <div
                className={styles.emptyIcon}
                aria-hidden="true"
              >
                ↗
              </div>

              <div>
                <h2>No results available yet</h2>

                <p>
                  Import a processed results CSV to generate exam
                  statistics, item analysis, and visual insights.
                </p>
              </div>

              <button
                type="button"
                className={styles.importButton}
                onClick={() => setIsImportModalOpen(true)}
              >
                Import Results
              </button>
            </section>
          ) : (
            <div
              className={
                isRefreshing ? styles.refreshing : undefined
              }
              aria-busy={isRefreshing}
            >
              <section
                className={styles.summaryGrid}
                aria-label="Overall exam statistics"
              >
                <article className={styles.summaryCard}>
                  <span>Students</span>
                  <strong>{summary.student_count}</strong>
                  <small>Processed results</small>
                </article>

                <article className={styles.summaryCard}>
                  <span>Average Score</span>
                  <strong>
                    {formatScore(summary.average_percentage)}
                  </strong>
                  <small>Class mean</small>
                </article>

                <article className={styles.summaryCard}>
                  <span>Median Score</span>
                  <strong>
                    {formatScore(summary.median_percentage)}
                  </strong>
                  <small>Middle score</small>
                </article>

                <article className={styles.summaryCard}>
                  <span>Standard Deviation</span>
                  <strong>
                    {formatScore(summary.standard_deviation)}
                  </strong>
                  <small>Score spread</small>
                </article>

                <article className={styles.summaryCard}>
                  <span>Lowest Score</span>
                  <strong>
                    {formatScore(summary.min_percentage)}
                  </strong>
                  <small>Minimum result</small>
                </article>

                <article className={styles.summaryCard}>
                  <span>Highest Score</span>
                  <strong>
                    {formatScore(summary.max_percentage)}
                  </strong>
                  <small>Maximum result</small>
                </article>
              </section>

              <AnalysisInsights
                questions={questions}
                similarityQuestions={similarityQuestions}
              />

              <section className={styles.insightGrid}>
                <article className={styles.insightCard}>
                  <span>Overall Similarity</span>

                  <strong>
                    {similarityQuestions.length > 0
                      ? formatPercent(
                          similarity?.overall_similarity_score
                        )
                      : "N/A"}
                  </strong>

                  <p>
                    Consistency in question performance across
                    variants.
                  </p>
                </article>

                <article className={styles.insightCard}>
                  <span>Lowest Similarity</span>

                  <strong>
                    {lowestSimilarityQuestion
                      ? `Q${lowestSimilarityQuestion.question_number}`
                      : "N/A"}
                  </strong>

                  <p>
                    {lowestSimilarityQuestion
                      ? `${formatPercent(
                          lowestSimilarityQuestion.similarity_score
                        )} similarity across variants.`
                      : "No cross-variant comparison is available."}
                  </p>
                </article>
              </section>

              <div className={styles.dashboardGrid}>
                <section className={styles.card}>
                  <div className={styles.cardHeader}>
                    <div>
                      <h2>Score Distribution</h2>

                      <p>
                        See how student scores are distributed
                        across percentage ranges.
                      </p>
                    </div>
                  </div>

                  {scoreDistribution.length === 0 ? (
                    <p className={styles.sectionEmpty}>
                      No score-distribution data is available.
                    </p>
                  ) : (
                    <ScoreHistogram buckets={scoreDistribution} />
                  )}
                </section>

                <section className={styles.card}>
                  <div className={styles.cardHeader}>
                    <div>
                      <h2>Variant Performance</h2>

                      <p>
                        Compare average performance across generated
                        exam variants.
                      </p>
                    </div>
                  </div>

                  {variants.length === 0 ? (
                    <p className={styles.sectionEmpty}>
                      No variant performance data is available.
                    </p>
                  ) : (
                    <VariantPerformanceChart
                      variants={variants}
                    />
                  )}
                </section>
              </div>

              <section className={styles.card}>
                <div className={styles.cardHeader}>
                  <div>
                    <h2>Variant Comparison</h2>

                    <p>
                      Review the exact summary statistics for each
                      generated exam variant.
                    </p>
                  </div>
                </div>

                {variants.length === 0 ? (
                  <p className={styles.sectionEmpty}>
                    No variant performance data is available.
                  </p>
                ) : (
                  <div className={styles.tableWrapper}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th>Variant</th>
                          <th>Students</th>
                          <th>Average</th>
                          <th>Median</th>
                          <th>Std. Dev.</th>
                          <th>Range</th>
                        </tr>
                      </thead>

                      <tbody>
                        {variants.map((variant) => (
                          <tr key={variant.variant_id}>
                            <td>
                              {formatVariantDisplayLabel(variant)}
                            </td>

                            <td>{variant.student_count}</td>

                            <td>
                              {formatScore(
                                variant.average_percentage
                              )}
                            </td>

                            <td>
                              {formatScore(
                                variant.median_percentage
                              )}
                            </td>

                            <td>
                              {formatScore(
                                variant.standard_deviation
                              )}
                            </td>

                            <td>
                              {formatScore(
                                variant.min_percentage
                              )}
                              {" – "}
                              {formatScore(
                                variant.max_percentage
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className={styles.card}>
                <div className={styles.cardHeader}>
                  <div>
                    <h2>Item Analysis</h2>

                    <p>
                      Difficulty reflects average awarded credit,
                      including partial credit. Correlation and
                      discrimination indicate how effectively each
                      question distinguishes student performance.
                    </p>
                  </div>
                </div>

                {questions.length === 0 ? (
                  <p className={styles.sectionEmpty}>
                    No question-level responses were found.
                  </p>
                ) : (
                  <div className={styles.tableWrapper}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th>Question</th>
                          <th>Difficulty</th>
                          <th>Point Biserial</th>
                          <th>Discrimination</th>
                          <th>Fully Correct</th>
                          <th>Responses</th>
                        </tr>
                      </thead>

                      <tbody>
                        {questions.map((question) => (
                          <tr
                            key={
                              question.exam_question_id ??
                              question.question_number
                            }
                          >
                            <td>Q{question.question_number}</td>

                            <td>
                              <div
                                className={styles.statisticCell}
                              >
                                <strong>
                                  {formatPercent(
                                    question.difficulty
                                  )}
                                </strong>

                                <span
                                  className={`${styles.statusBadge} ${getDifficultyClass(
                                    question.difficulty
                                  )}`}
                                >
                                  {getDifficultyLabel(
                                    question.difficulty
                                  )}
                                </span>
                              </div>
                            </td>

                            <td>
                              <div
                                className={styles.statisticCell}
                              >
                                <strong>
                                  {formatStatistic(
                                    question.point_biserial
                                  )}
                                </strong>

                                <span
                                  className={`${styles.statusBadge} ${getPointBiserialClass(
                                    question.point_biserial
                                  )}`}
                                >
                                  {getPointBiserialLabel(
                                    question.point_biserial
                                  )}
                                </span>
                              </div>
                            </td>

                            <td>
                              <div
                                className={styles.statisticCell}
                              >
                                <strong>
                                  {formatStatistic(
                                    question.discrimination_index
                                  )}
                                </strong>

                                <span
                                  className={`${styles.statusBadge} ${getDiscriminationClass(
                                    question.discrimination_index
                                  )}`}
                                >
                                  {getDiscriminationLabel(
                                    question.discrimination_index
                                  )}
                                </span>
                              </div>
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

              <section className={styles.card}>
                <div className={styles.cardHeader}>
                  <div>
                    <h2>Question-Level Similarity</h2>

                    <p>
                      Compare average awarded credit for each
                      question across exam variants. Lower
                      similarity can indicate a variant-specific
                      issue that requires review.
                    </p>
                  </div>
                </div>

                {similarityQuestions.length === 0 ? (
                  <p className={styles.sectionEmpty}>
                    No cross-variant similarity data is available.
                  </p>
                ) : (
                  <>
                    <SimilarityOverview
                      questions={similarityQuestions}
                    />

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
                            <tr
                              key={
                                question.exam_question_id ??
                                question.question_number
                              }
                            >
                              <td>Q{question.question_number}</td>

                              <td>
                                <strong>
                                  {formatPercent(
                                    question.similarity_score
                                  )}
                                </strong>
                              </td>

                              <td>
                                <div
                                  className={styles.variantList}
                                >
                                  {(
                                    question.variant_stats ?? []
                                  ).map((variant) => (
                                    <span
                                      key={variant.variant_id}
                                    >
                                      {formatVariantDisplayLabel(
                                        variant
                                      )}
                                      :{" "}
                                      {formatPercent(
                                        variant.correct_rate
                                      )}{" "}
                                      awarded credit
                                      <small>
                                        {variant.correct_count}/
                                        {variant.response_count}{" "}
                                        fully correct
                                      </small>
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
            </div>
          )}
        </>
      )}

      <ResultsImportModal
        isOpen={isImportModalOpen}
        examId={Number(examId)}
        examTitle={examTitle}
        onClose={() => setIsImportModalOpen(false)}
        onAnalysisReady={handleAnalysisReady}
      />
    </main>
  );
}
