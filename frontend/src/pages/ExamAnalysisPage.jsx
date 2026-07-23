import React, { useEffect, useState } from "react";
import { NavLink, useParams } from "react-router-dom";
import { getExamSimilarity, getExamSummary } from "../api/analysis";
import { fetchExam } from "../api/exams";
import { formatVariantDisplayLabel } from "../api/variants";
import { useSetPageMeta } from "../components/Layout";
import styles from "./ExamAnalysisPage.module.css";

function formatPercent(score) {
  return `${Math.round(score * 100)}%`;
}

function formatScore(score) {
  return `${Number(score).toFixed(1)}%`;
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

export default function ExamAnalysisPage() {
  const { examId } = useParams();

  const [exam, setExam] = useState(null);
  const [similarity, setSimilarity] = useState(null);
  const [summary, setSummary] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  useSetPageMeta({ hideSidebar: true });

  useEffect(() => {
    async function loadAnalysis() {
      try {
        setIsLoading(true);
        setErrorMessage("");

        const [examData, similarityData, summaryData] = await Promise.all([
          fetchExam(examId),
          getExamSimilarity(Number(examId)),
          getExamSummary(Number(examId)),
        ]);

        setExam(examData);
        setSimilarity(similarityData);
        setSummary(summaryData);
      } catch {
        setErrorMessage("Unable to load exam analysis.");
      } finally {
        setIsLoading(false);
      }
    }

    loadAnalysis();
  }, [examId]);

  if (isLoading) {
    return <p>Loading exam analysis...</p>;
  }

  if (errorMessage) {
    return <p className={styles.error}>{errorMessage}</p>;
  }

  const similarityQuestions = similarity?.questions ?? [];
  const lowestQuestion = getLowestSimilarityQuestion(similarityQuestions);
  const hasResults = (summary?.student_count ?? 0) > 0;
  const maxDistributionCount = getMaxDistributionCount(summary?.score_distribution);

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        {exam && (
          <nav className={styles.breadcrumb} aria-label="Breadcrumb">
            <NavLink to="/courses" className={styles.breadcrumbLink}>
              Courses
            </NavLink>
            <span className={styles.breadcrumbSeparator}>{'>'}</span>
            <NavLink
              to={`/courses/${exam.course_id}?offering=${exam.offering_id}`}
              className={styles.breadcrumbLink}
            >
              {exam.offering_term} {exam.offering_year} · Section {exam.offering_section}
            </NavLink>
            <span className={styles.breadcrumbSeparator}>{'>'}</span>
            <NavLink to={`/exams/${examId}`} className={styles.breadcrumbLink}>
              {exam.exam_title}
            </NavLink>
            <span className={styles.breadcrumbSeparator}>{'>'}</span>
            <span className={styles.breadcrumbCurrent}>Analysis</span>
          </nav>
        )}
        <h1>Exam Analysis</h1>
        <p>
          Review class performance, score distribution, question difficulty,
          variant comparison, and cross-variant similarity.
        </p>
      </header>

      {!hasResults ? (
        <p className={styles.empty}>
          No uploaded results are available for this exam yet. Upload a results
          CSV to view class performance statistics.
        </p>
      ) : (
        <>
          <section className={styles.summaryGrid}>
            <div className={styles.summaryCard}>
              <span>Average Score</span>
              <strong>{formatScore(summary.average_percentage)}</strong>
            </div>

            <div className={styles.summaryCard}>
              <span>Median Score</span>
              <strong>{formatScore(summary.median_percentage)}</strong>
            </div>

            <div className={styles.summaryCard}>
              <span>Lowest Score</span>
              <strong>{formatScore(summary.min_percentage)}</strong>
            </div>

            <div className={styles.summaryCard}>
              <span>Highest Score</span>
              <strong>{formatScore(summary.max_percentage)}</strong>
            </div>
          </section>

          <section className={styles.tableCard}>
            <h2>Score Distribution</h2>
            <div className={styles.distributionList}>
              {(summary.score_distribution ?? []).map((bucket) => (
                <div key={bucket.label} className={styles.distributionRow}>
                  <span className={styles.distributionLabel}>{bucket.label}</span>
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
                  <span className={styles.distributionCount}>{bucket.count}</span>
                </div>
              ))}
            </div>
          </section>

          <section className={styles.tableCard}>
            <h2>Question Performance</h2>
            {(summary.questions ?? []).length === 0 ? (
              <p className={styles.sectionEmpty}>No question-level responses found.</p>
            ) : (
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Question</th>
                    <th>Correct Rate</th>
                    <th>Responses</th>
                  </tr>
                </thead>
                <tbody>
                  {(summary.questions ?? []).map((question) => (
                    <tr key={question.exam_question_id ?? question.question_number}>
                      <td>Q{question.question_number}</td>
                      <td>{formatPercent(question.correct_rate)}</td>
                      <td>
                        {question.correct_count}/{question.response_count}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className={styles.tableCard}>
            <h2>Variant Comparison</h2>
            {(summary.variants ?? []).length === 0 ? (
              <p className={styles.sectionEmpty}>No variant performance data found.</p>
            ) : (
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Variant</th>
                    <th>Students</th>
                    <th>Average</th>
                    <th>Range</th>
                  </tr>
                </thead>
                <tbody>
                  {(summary.variants ?? []).map((variant) => (
                    <tr key={variant.variant_id}>
                      <td>{formatVariantDisplayLabel(variant)}</td>
                      <td>{variant.student_count}</td>
                      <td>{formatScore(variant.average_percentage)}</td>
                      <td>
                        {formatScore(variant.min_percentage)} -{" "}
                        {formatScore(variant.max_percentage)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}

      <section className={styles.tableCard}>
        <h2>Question-Level Similarity</h2>
        {similarityQuestions.length === 0 ? (
          <p className={styles.sectionEmpty}>
            No variant similarity data is available for this exam yet.
          </p>
        ) : (
          <>
            <div className={styles.summaryGrid}>
              <div className={styles.summaryCard}>
                <span>Overall Similarity</span>
                <strong>{formatPercent(similarity.overall_similarity_score)}</strong>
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
                    ? `Q${lowestQuestion.question_number} (${formatPercent(
                        lowestQuestion.similarity_score
                      )})`
                    : "N/A"}
                </strong>
              </div>
            </div>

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
                  <tr key={question.exam_question_id ?? question.question_number}>
                    <td>Q{question.question_number}</td>
                    <td>{formatPercent(question.similarity_score)}</td>
                    <td>
                      <div className={styles.variantList}>
                        {(question.variant_stats ?? []).map((variant) => (
                          <span key={variant.variant_id}>
                            {formatVariantDisplayLabel(variant)}:{" "}
                            {formatPercent(variant.correct_rate)} correct (
                            {variant.correct_count}/{variant.response_count})
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>
    </main>
  );
}
