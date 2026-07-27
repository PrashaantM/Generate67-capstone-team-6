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
  DifficultyDiscriminationScatter,
  ScoreHistogram,
  SimilarityOverview,
  VariantPerformanceChart,
} from "../components/analysis/AnalysisCharts";
import { useSetPageMeta } from "../components/Layout";
import styles from "./ExamAnalysisPage.module.css";

const ANALYSIS_SECTIONS = [
  {
    id: "overview",
    label: "Overview",
    description: "Overall exam performance",
  },
  {
    id: "scores",
    label: "Scores",
    description: "Score distribution",
  },
  {
    id: "questions",
    label: "Questions",
    description: "Item quality",
  },
  {
    id: "variants",
    label: "Variants",
    description: "Variant performance",
  },
  {
    id: "similarity",
    label: "Similarity",
    description: "Cross-variant consistency",
  },
];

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

function DashboardCard({
  title,
  subtitle,
  tone = "blue",
  children,
  className = "",
}) {
  return (
    <section
      className={`${styles.dashboardCard} ${
        styles[`cardTone${tone}`] ?? ""
      } ${className}`}
    >
      <div className={styles.cardHeader}>
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
      </div>

      <div className={styles.cardContent}>{children}</div>
    </section>
  );
}

export default function ExamAnalysisPage() {
  const { examId } = useParams();

  const [exam, setExam] = useState(null);
  const [similarity, setSimilarity] = useState(null);
  const [summary, setSummary] = useState(null);
  const [selectedVariantId, setSelectedVariantId] = useState("");
  const [activeSection, setActiveSection] = useState("overview");
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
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

  function handleRetry() {
    setRefreshToken((currentToken) => currentToken + 1);
  }

  if (isLoading) {
    return (
      <main className={styles.page}>
        <div className={styles.loadingState} aria-live="polite">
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

        <div className={styles.headerRow}>
          <div>
            <span className={styles.eyebrow}>Exam analytics</span>
            <h1>{examTitle} Analysis</h1>
            <p className={styles.headerDescription}>
              Review performance, question quality, and consistency.
            </p>
          </div>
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
            <div className={styles.filterControl}>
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
                  ? "Selected variant"
                  : "All variants"}
            </p>
          </section>

          {!hasResults ? (
            <section className={styles.empty}>
              <div className={styles.emptyIcon} aria-hidden="true">
                ↗
              </div>

              <div>
                <h2>No results available yet</h2>
                <p>
                  Import processed exam results to generate this
                  dashboard.
                </p>
              </div>
            </section>
          ) : (
            <div
              className={
                isRefreshing
                  ? `${styles.analysisContent} ${styles.refreshing}`
                  : styles.analysisContent
              }
              aria-busy={isRefreshing}
            >
              <nav
                className={styles.sectionNavigation}
                aria-label="Analysis sections"
              >
                {ANALYSIS_SECTIONS.map((section) => (
                  <button
                    key={section.id}
                    type="button"
                    className={
                      activeSection === section.id
                        ? `${styles.sectionTab} ${styles.sectionTabActive}`
                        : styles.sectionTab
                    }
                    onClick={() => setActiveSection(section.id)}
                    aria-pressed={activeSection === section.id}
                  >
                    <strong>{section.label}</strong>
                    <span>{section.description}</span>
                  </button>
                ))}
              </nav>

              {activeSection === "overview" && (
                <div className={styles.sectionPanel}>
                  <div className={styles.sectionHeading}>
                    <div>
                      <span className={styles.sectionEyebrow}>
                        At a glance
                      </span>
                      <h2>Performance Overview</h2>
                      <p>
                        Key results and automatically identified
                        insights.
                      </p>
                    </div>
                  </div>

                  <section
                    className={styles.summaryGrid}
                    aria-label="Overall exam statistics"
                  >
                    <article
                      className={`${styles.summaryCard} ${styles.metricBlue}`}
                    >
                      <span>Students</span>
                      <strong>{summary.student_count}</strong>
                      <small>Processed results</small>
                    </article>

                    <article
                      className={`${styles.summaryCard} ${styles.metricPurple}`}
                    >
                      <span>Average</span>
                      <strong>
                        {formatScore(summary.average_percentage)}
                      </strong>
                      <small>Class mean</small>
                    </article>

                    <article
                      className={`${styles.summaryCard} ${styles.metricTeal}`}
                    >
                      <span>Median</span>
                      <strong>
                        {formatScore(summary.median_percentage)}
                      </strong>
                      <small>Middle score</small>
                    </article>

                    <article
                      className={`${styles.summaryCard} ${styles.metricOrange}`}
                    >
                      <span>Score Spread</span>
                      <strong>
                        {formatScore(summary.standard_deviation)}
                      </strong>
                      <small>Standard deviation</small>
                    </article>

                    <article
                      className={`${styles.summaryCard} ${styles.metricRed}`}
                    >
                      <span>Lowest</span>
                      <strong>
                        {formatScore(summary.min_percentage)}
                      </strong>
                      <small>Minimum score</small>
                    </article>

                    <article
                      className={`${styles.summaryCard} ${styles.metricGreen}`}
                    >
                      <span>Highest</span>
                      <strong>
                        {formatScore(summary.max_percentage)}
                      </strong>
                      <small>Maximum score</small>
                    </article>
                  </section>

                  <AnalysisInsights
                    questions={questions}
                    similarityQuestions={similarityQuestions}
                  />

                  <section className={styles.insightGrid}>
                    <article
                      className={`${styles.insightCard} ${styles.insightSimilarity}`}
                    >
                      <div className={styles.insightIcon} aria-hidden="true">
                        ≋
                      </div>

                      <div>
                        <span>Overall Similarity</span>
                        <strong>
                          {similarityQuestions.length > 0
                            ? formatPercent(
                                similarity?.overall_similarity_score
                              )
                            : "N/A"}
                        </strong>
                        <p>Consistency across exam variants</p>
                      </div>
                    </article>

                    <article
                      className={`${styles.insightCard} ${styles.insightReview}`}
                    >
                      <div className={styles.insightIcon} aria-hidden="true">
                        !
                      </div>

                      <div>
                        <span>Question to Review</span>
                        <strong>
                          {lowestSimilarityQuestion
                            ? `Q${lowestSimilarityQuestion.question_number}`
                            : "N/A"}
                        </strong>
                        <p>
                          {lowestSimilarityQuestion
                            ? `${formatPercent(
                                lowestSimilarityQuestion.similarity_score
                              )} cross-variant similarity`
                            : "No comparison available"}
                        </p>
                      </div>
                    </article>
                  </section>
                </div>
              )}

              {activeSection === "scores" && (
                <div className={styles.sectionPanel}>
                  <div className={styles.sectionHeading}>
                    <div>
                      <span className={styles.sectionEyebrow}>
                        Class results
                      </span>
                      <h2>Score Distribution</h2>
                      <p>
                        See where student scores are concentrated.
                      </p>
                    </div>
                  </div>

                  <DashboardCard
                    title="Student Score Ranges"
                    subtitle="Number of students in each percentage range"
                    tone="Blue"
                  >
                    {scoreDistribution.length === 0 ? (
                      <p className={styles.sectionEmpty}>
                        No score-distribution data is available.
                      </p>
                    ) : (
                      <ScoreHistogram buckets={scoreDistribution} />
                    )}
                  </DashboardCard>

                  <section className={styles.compactMetricGrid}>
                    <article className={styles.compactMetric}>
                      <span>Class Average</span>
                      <strong>
                        {formatScore(summary.average_percentage)}
                      </strong>
                    </article>

                    <article className={styles.compactMetric}>
                      <span>Middle Score</span>
                      <strong>
                        {formatScore(summary.median_percentage)}
                      </strong>
                    </article>

                    <article className={styles.compactMetric}>
                      <span>Score Range</span>
                      <strong>
                        {formatScore(summary.min_percentage)}
                        {" – "}
                        {formatScore(summary.max_percentage)}
                      </strong>
                    </article>

                    <article className={styles.compactMetric}>
                      <span>Score Spread</span>
                      <strong>
                        {formatScore(summary.standard_deviation)}
                      </strong>
                    </article>
                  </section>
                </div>
              )}

              {activeSection === "questions" && (
                <div className={styles.sectionPanel}>
                  <div className={styles.sectionHeading}>
                    <div>
                      <span className={styles.sectionEyebrow}>
                        Item quality
                      </span>
                      <h2>Question Analysis</h2>
                      <p>
                        Identify questions that may require review.
                      </p>
                    </div>
                  </div>

                  <DashboardCard
                    title="Difficulty and Discrimination"
                    subtitle="Each point represents one exam question"
                    tone="Teal"
                  >
                    {questions.length === 0 ? (
                      <p className={styles.sectionEmpty}>
                        No question-level responses were found.
                      </p>
                    ) : (
                      <DifficultyDiscriminationScatter
                        questions={questions}
                      />
                    )}
                  </DashboardCard>

                  <DashboardCard
                    title="Item Statistics"
                    subtitle="Detailed question-level performance"
                    tone="Purple"
                  >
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
                                <td>
                                  <strong>
                                    Q{question.question_number}
                                  </strong>
                                </td>

                                <td>
                                  <div className={styles.statisticCell}>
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
                                  <div className={styles.statisticCell}>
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
                                  <div className={styles.statisticCell}>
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
                  </DashboardCard>
                </div>
              )}

              {activeSection === "variants" && (
                <div className={styles.sectionPanel}>
                  <div className={styles.sectionHeading}>
                    <div>
                      <span className={styles.sectionEyebrow}>
                        Version comparison
                      </span>
                      <h2>Variant Performance</h2>
                      <p>
                        Compare results across generated exam variants.
                      </p>
                    </div>
                  </div>

                  <DashboardCard
                    title="Average Score by Variant"
                    subtitle="Compare overall performance between versions"
                    tone="Purple"
                  >
                    {variants.length === 0 ? (
                      <p className={styles.sectionEmpty}>
                        No variant performance data is available.
                      </p>
                    ) : (
                      <VariantPerformanceChart variants={variants} />
                    )}
                  </DashboardCard>

                  <DashboardCard
                    title="Variant Statistics"
                    subtitle="Exact performance values for each version"
                    tone="Blue"
                  >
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
                                  <strong>
                                    {formatVariantDisplayLabel(variant)}
                                  </strong>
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
                  </DashboardCard>
                </div>
              )}

              {activeSection === "similarity" && (
                <div className={styles.sectionPanel}>
                  <div className={styles.sectionHeading}>
                    <div>
                      <span className={styles.sectionEyebrow}>
                        Cross-variant consistency
                      </span>
                      <h2>Question Similarity</h2>
                      <p>
                        Find questions that performed differently
                        between variants.
                      </p>
                    </div>
                  </div>

                  <DashboardCard
                    title="Similarity Overview"
                    subtitle="Lower values may indicate a variant-specific issue"
                    tone="Orange"
                  >
                    {similarityQuestions.length === 0 ? (
                      <p className={styles.sectionEmpty}>
                        No cross-variant similarity data is available.
                      </p>
                    ) : (
                      <SimilarityOverview
                        questions={similarityQuestions}
                      />
                    )}
                  </DashboardCard>

                  <DashboardCard
                    title="Question Details"
                    subtitle="Awarded credit across each exam variant"
                    tone="Orange"
                  >
                    {similarityQuestions.length === 0 ? (
                      <p className={styles.sectionEmpty}>
                        No cross-variant similarity data is available.
                      </p>
                    ) : (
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
                                <td>
                                  <strong>
                                    Q{question.question_number}
                                  </strong>
                                </td>

                                <td>
                                  <span
                                    className={
                                      Number(
                                        question.similarity_score
                                      ) >= 0.8
                                        ? `${styles.similarityValue} ${styles.similarityHigh}`
                                        : `${styles.similarityValue} ${styles.similarityLow}`
                                    }
                                  >
                                    {formatPercent(
                                      question.similarity_score
                                    )}
                                  </span>
                                </td>

                                <td>
                                  <div className={styles.variantList}>
                                    {(
                                      question.variant_stats ?? []
                                    ).map((variant) => (
                                      <span key={variant.variant_id}>
                                        <strong>
                                          {formatVariantDisplayLabel(
                                            variant
                                          )}
                                        </strong>

                                        <span>
                                          {formatPercent(
                                            variant.correct_rate
                                          )}{" "}
                                          awarded credit
                                        </span>

                                        <small>
                                          {variant.correct_count}/
                                          {variant.response_count} fully
                                          correct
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
                    )}
                  </DashboardCard>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </main>
  );
}
