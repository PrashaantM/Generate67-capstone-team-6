import React, { useEffect, useMemo, useState, useRef, useLayoutEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  getCoursePerformance,
  getExamSimilarity,
  getExamSummary,
} from "../api/analysis";
import { getBackendErrorMessage } from "../api/client";
import { fetchExam } from "../api/exams";
import { removeExamResults } from "../api/results";
import { formatVariantDisplayLabel } from "../api/variants";
import {
  AnalysisInsights,
  CoursePerformanceTrend,
  DifficultyDiscriminationScatter,
  ScoreHistogram,
  SimilarityOverview,
  VariantPerformanceChart,
} from "../components/analysis/AnalysisCharts";
import { useSetPageMeta } from "../components/Layout";
import Breadcrumbs from "../components/common/Breadcrumbs";
import Tooltip from "../components/common/Tooltip";
import styles from "./ExamAnalysisPage.module.css";
import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";
import Modal from "../components/common/Modal";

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

function waitForRender() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(resolve);
    });
  });
}

function getSafeFilename(value) {
  return String(value || "exam")
    .trim()
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
}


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

// Reference-only summary of a question's configured feedback text (no
// per-option/distractor detail, just the general correct/incorrect
// feedback), shown as a tooltip badge. Returns null when the question has
// neither, so the cell can fall back to a plain dash.
function describeQuestionFeedback(question) {
  const parts = [];
  if (question.general_feedback_correct) {
    parts.push(`Correct: ${question.general_feedback_correct}`);
  }
  if (question.general_feedback_incorrect) {
    parts.push(`Incorrect: ${question.general_feedback_incorrect}`);
  }
  return parts.length > 0 ? parts.join("\n") : null;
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
  const navigate = useNavigate();

  const [exam, setExam] = useState(null);
  const [isRemovingAnalytics, setIsRemovingAnalytics] = useState(false);
  const [similarity, setSimilarity] = useState(null);
  const [summary, setSummary] = useState(null);
  const [coursePerformance, setCoursePerformance] = useState(null);
  const [
    coursePerformanceErrorMessage,
    setCoursePerformanceErrorMessage,
  ] = useState("");
  const [selectedVariantId, setSelectedVariantId] = useState("");
  const [variantOptions, setVariantOptions] = useState([]);
  const [activeSection, setActiveSection] = useState("overview");

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isFiltering, setIsFiltering] = useState(false);

  const [errorMessage, setErrorMessage] = useState("");
  const [filterErrorMessage, setFilterErrorMessage] = useState("");

  const [refreshToken, setRefreshToken] = useState(0);
  const analysisContentRef = useRef(null);
  const variantRequestTokenRef = useRef(0);
  const exportRequestTokenRef = useRef(0);
  const currentExamIdRef = useRef(examId);

  currentExamIdRef.current = examId;

  const [isExporting, setIsExporting] = useState(false);
  const [isPdfPreviewOpen, setIsPdfPreviewOpen] = useState(false);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState("");
  const [pdfBlob, setPdfBlob] = useState(null);
  const [exportErrorMessage, setExportErrorMessage] = useState("");

  useSetPageMeta({ hideSidebar: true });

  useLayoutEffect(() => {
    variantRequestTokenRef.current += 1;
    exportRequestTokenRef.current += 1;

    setExam(null);
    setSimilarity(null);
    setSummary(null);
    setCoursePerformance(null);
    setCoursePerformanceErrorMessage("");

    setSelectedVariantId("");
    setVariantOptions([]);
    setActiveSection("overview");

    setIsLoading(true);
    setIsRefreshing(false);
    setIsFiltering(false);

    setErrorMessage("");
    setFilterErrorMessage("");

    setIsExporting(false);
    setIsPdfPreviewOpen(false);
    setPdfPreviewUrl("");
    setPdfBlob(null);
    setExportErrorMessage("");
  }, [examId]);

  useEffect(() => {
    return () => {
      if (pdfPreviewUrl) {
        URL.revokeObjectURL(pdfPreviewUrl);
      }
    };
  }, [pdfPreviewUrl]);

  useEffect(() => {
    let ignore = false;
    variantRequestTokenRef.current += 1;
    setIsFiltering(false);

    async function loadAnalysis() {
      try {
        if (!exam) {
          setIsLoading(true);
        } else {
          setIsRefreshing(true);
        }

        setErrorMessage("");
        setFilterErrorMessage("");
        setCoursePerformanceErrorMessage("");

        const numericExamId = Number(examId);

        const [examData, similarityData, summaryData] =
          await Promise.all([
            fetchExam(examId),
            getExamSimilarity(numericExamId),
            getExamSummary(numericExamId),
          ]);

        if (ignore) {
          return;
        }

        setExam(examData);
        setSimilarity(similarityData);
        setSummary(summaryData);
        setVariantOptions(summaryData.variants ?? []);
        setSelectedVariantId("");

        try {
          const coursePerformanceData =
            await getCoursePerformance(examData.course_id, {
              examTitle: examData.exam_title,
            });

          if (!ignore) {
            setCoursePerformance(coursePerformanceData);
          }
        } catch (error) {
          if (!ignore) {
            setCoursePerformance(null);
            setCoursePerformanceErrorMessage(
              getBackendErrorMessage(
                error,
                "Unable to load course performance."
              )
            );
          }
        }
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
  }, [examId, refreshToken]);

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

  // Same backend action and confirm copy as Manage Exams' "Remove Results"
  // (handleRemoveResults in ExamListView) so the two entry points can't
  // drift. Once removed, this exam is no longer analytics_available, so
  // there's nothing left to show here -- send the instructor back to Exam
  // Details rather than leaving them on a page whose data just vanished.
  async function handleRemoveAnalytics() {
    if (isRemovingAnalytics) return;

    const confirmed = window.confirm(
      `Remove all uploaded results for "${examTitle}"?\n\n` +
        "This will delete student responses, scores, upload history, and the " +
        "current analysis. You will be able to import a new results CSV afterward."
    );
    if (!confirmed) return;

    setIsRemovingAnalytics(true);
    try {
      await removeExamResults(examId);
      navigate(`/exams/${examId}`);
    } catch (err) {
      setErrorMessage(
        getBackendErrorMessage(
          err,
          "Unable to remove the uploaded results. Please try again."
        )
      );
      setIsRemovingAnalytics(false);
    }
  }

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

  async function handleVariantChange(event) {
    const nextVariantId = event.target.value;
    const requestExamId = examId;
    const requestToken = variantRequestTokenRef.current + 1;

    variantRequestTokenRef.current = requestToken;

    setFilterErrorMessage("");
    setIsFiltering(true);

    try {
      const summaryData = await getExamSummary(
        Number(requestExamId),
        nextVariantId || null
      );

      const isCurrentRequest =
        variantRequestTokenRef.current === requestToken &&
        currentExamIdRef.current === requestExamId;

      if (!isCurrentRequest) {
        return;
      }

      setSummary(summaryData);
      setSelectedVariantId(nextVariantId);
    } catch {
      const isCurrentRequest =
        variantRequestTokenRef.current === requestToken &&
        currentExamIdRef.current === requestExamId;

      if (!isCurrentRequest) {
        return;
      }

      setFilterErrorMessage(
        "Unable to update the analysis for the selected variant."
      );
    } finally {
      const isCurrentRequest =
        variantRequestTokenRef.current === requestToken &&
        currentExamIdRef.current === requestExamId;

      if (isCurrentRequest) {
        setIsFiltering(false);
      }
    }
  }

async function handleExport() {
  if (isExporting || !hasResults) {
    return;
  }

  const requestExamId = examId;
  const requestToken = exportRequestTokenRef.current + 1;
  const originalSection = activeSection;

  exportRequestTokenRef.current = requestToken;

  const isCurrentExport = () =>
    exportRequestTokenRef.current === requestToken &&
    currentExamIdRef.current === requestExamId;

  setIsExporting(true);
  setExportErrorMessage("");

  try {
    const pdf = new jsPDF({
      orientation: "landscape",
      unit: "mm",
      format: "a4",
      compress: true,
    });

    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 10;
    const headerHeight = 13;
    const availableWidth = pageWidth - margin * 2;
    const availableHeight =
      pageHeight - margin * 2 - headerHeight;

    for (
      let index = 0;
      index < ANALYSIS_SECTIONS.length;
      index += 1
    ) {
      if (!isCurrentExport()) {
        return;
      }

      const section = ANALYSIS_SECTIONS[index];

      setActiveSection(section.id);
      await waitForRender();

      if (!isCurrentExport()) {
        return;
      }

      const sectionElement =
        analysisContentRef.current?.querySelector(
          `.${styles.sectionPanel}`
        );

      if (!sectionElement) {
        throw new Error(
          `Unable to render the ${section.label} dashboard.`
        );
      }

      const canvas = await html2canvas(sectionElement, {
        scale: 1.5,
        useCORS: true,
        backgroundColor: "#f8fafc",
        logging: false,
        windowWidth: sectionElement.scrollWidth,
        windowHeight: sectionElement.scrollHeight,
      });

      if (!isCurrentExport()) {
        return;
      }

      if (index > 0) {
        pdf.addPage();
      }

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(15);
      pdf.setTextColor(15, 23, 42);
      pdf.text(
        `${examTitle} Analysis - ${section.label}`,
        margin,
        margin + 5
      );

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8);
      pdf.setTextColor(100, 116, 139);
      pdf.text(
        selectedVariantId
          ? "Filtered by selected exam variant"
          : "All exam variants",
        margin,
        margin + 10
      );

      const imageData = canvas.toDataURL("image/png", 0.95);

      const imageRatio = Math.min(
        availableWidth / canvas.width,
        availableHeight / canvas.height
      );

      const renderedWidth = canvas.width * imageRatio;
      const renderedHeight = canvas.height * imageRatio;
      const imageX =
        margin + (availableWidth - renderedWidth) / 2;
      const imageY = margin + headerHeight;

      pdf.addImage(
        imageData,
        "PNG",
        imageX,
        imageY,
        renderedWidth,
        renderedHeight,
        undefined,
        "FAST"
      );
    }

    if (!isCurrentExport()) {
      return;
    }

    setActiveSection(originalSection);
    await waitForRender();

    if (!isCurrentExport()) {
      return;
    }

    const nextPdfBlob = pdf.output("blob");
    const nextPreviewUrl = URL.createObjectURL(nextPdfBlob);

    if (!isCurrentExport()) {
      URL.revokeObjectURL(nextPreviewUrl);
      return;
    }

    if (pdfPreviewUrl) {
      URL.revokeObjectURL(pdfPreviewUrl);
    }

    setPdfBlob(nextPdfBlob);
    setPdfPreviewUrl(nextPreviewUrl);
    setIsPdfPreviewOpen(true);
  } catch (error) {
    if (!isCurrentExport()) {
      return;
    }

    setActiveSection(originalSection);
    setExportErrorMessage(
      error instanceof Error
        ? error.message
        : "Unable to create the analysis PDF."
    );
  } finally {
    if (isCurrentExport()) {
      setIsExporting(false);
    }
  }
}

  function handleDownloadPdf() {
    if (!pdfBlob) {
      return;
    }

    const downloadUrl = URL.createObjectURL(pdfBlob);
    const downloadLink = document.createElement("a");

    downloadLink.href = downloadUrl;
    downloadLink.download =
      `${getSafeFilename(examTitle)}-analysis.pdf`;

    document.body.appendChild(downloadLink);
    downloadLink.click();
    downloadLink.remove();

    URL.revokeObjectURL(downloadUrl);
  }

  function handleClosePdfPreview() {
    setIsPdfPreviewOpen(false);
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
          <Breadcrumbs
            items={[
              { label: 'Back to Exam Details', to: `/exams/${examId}` },
              { label: 'Analysis' },
            ]}
          />
        )}

        <div className={styles.headerRow}>
          <div>
            <h1>{examTitle} Analysis</h1>
          </div>

          <div className={styles.headerActionsColumn}>
            <button
              type="button"
              className={styles.removeAnalyticsButton}
              onClick={handleRemoveAnalytics}
              disabled={isRemovingAnalytics}
            >
              {isRemovingAnalytics ? "Removing..." : "Remove Analytics"}
            </button>

            <button
              type="button"
              className={styles.exportButton}
              onClick={handleExport}
              disabled={isExporting || !hasResults}
            >
              {isExporting ? "Preparing PDF..." : "Export"}
            </button>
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
                onChange={handleVariantChange}
                disabled={
                  isFiltering || variantOptions.length === 0
                }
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
            </div>

            <p
              className={styles.filterStatus}
              aria-live="polite"
            >
              {isFiltering
                ? "Updating analysis..."
                : selectedVariantId
                  ? "Selected variant"
                  : "All variants"}
            </p>
          </section>

          {filterErrorMessage && (
            <div className={styles.error} role="alert">
              <div>
                <strong>Filter could not be applied</strong>
                <p>{filterErrorMessage}</p>
              </div>
            </div>
          )}

          {exportErrorMessage && (
            <div className={styles.error} role="alert">
              <div>
                <strong>PDF could not be created</strong>
                <p>{exportErrorMessage}</p>
              </div>

              <button
                type="button"
                onClick={() => setExportErrorMessage("")}
              >
                Dismiss
              </button>
            </div>
          )}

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
              ref={analysisContentRef}
              className={
                isRefreshing || isFiltering
                  ? `${styles.analysisContent} ${styles.refreshing}`
                  : styles.analysisContent
              }
              aria-busy={isRefreshing || isFiltering}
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
                      <h2>Performance Overview</h2>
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
                      <div
                        className={styles.insightIcon}
                        aria-hidden="true"
                      >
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
                      <div
                        className={styles.insightIcon}
                        aria-hidden="true"
                      >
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

                  <DashboardCard
                    title="Course Performance Trend"
                    subtitle="Compare this exam across course offerings and years"
                    tone="Blue"
                  >
                    {coursePerformanceErrorMessage ? (
                      <p className={styles.sectionEmpty}>
                        {coursePerformanceErrorMessage}
                      </p>
                    ) : (
                      <CoursePerformanceTrend
                        exams={coursePerformance?.exams ?? []}
                      />
                    )}
                  </DashboardCard>
                </div>
              )}

              {activeSection === "scores" && (
                <div className={styles.sectionPanel}>
                  <div className={styles.sectionHeading}>
                    <div>
                      <h2>Score Distribution</h2>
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
                      <h2>Question Analysis</h2>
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
                              <th>Feedback</th>
                            </tr>
                          </thead>

                          <tbody>
                            {questions.map((question) => {
                              const feedbackSummary =
                                describeQuestionFeedback(question);
                              return (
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
                                <td>
                                  {feedbackSummary ? (
                                    <Tooltip content={feedbackSummary}>
                                      <span
                                        className={styles.feedbackBadge}
                                        aria-label="Has feedback"
                                      >
                                        💬
                                      </span>
                                    </Tooltip>
                                  ) : (
                                    "—"
                                  )}
                                </td>
                              </tr>
                              );
                            })}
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
                      <h2>Variant Performance</h2>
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
                                    {formatVariantDisplayLabel(
                                      variant
                                    )}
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
                      <h2>Question Similarity</h2>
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
                                  <div
                                    className={styles.variantList}
                                  >
                                    {(
                                      question.variant_stats ?? []
                                    ).map((variant) => (
                                      <span
                                        key={variant.variant_id}
                                      >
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

      {isExporting && (
        <div
          className={styles.exportOverlay}
          role="status"
          aria-live="polite"
        >
          <div className={styles.exportProgress}>
            <span className={styles.spinner} aria-hidden="true" />
            <strong>Preparing all five dashboards...</strong>
            <p>This may take a few seconds.</p>
          </div>
        </div>
      )}

      <Modal
        open={isPdfPreviewOpen}
        onClose={handleClosePdfPreview}
        title="Analysis PDF Preview"
        wide
        footer={
          <>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={handleClosePdfPreview}
            >
              Close
            </button>

            <button
              type="button"
              className={styles.downloadButton}
              onClick={handleDownloadPdf}
            >
              Download
            </button>
          </>
        }
      >
        <div className={styles.pdfModalContent}>
          <p className={styles.pdfPreviewDescription}>
            Review all five dashboards before downloading.
          </p>

          <div className={styles.pdfPreview}>
            <iframe
              src={pdfPreviewUrl}
              title={`${examTitle} analysis PDF preview`}
            />
          </div>
        </div>
      </Modal>
    </main>
  );
}
