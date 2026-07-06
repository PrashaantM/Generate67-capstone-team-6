import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { getExamSimilarity } from "../api/analysis";
import styles from "./ExamAnalysisPage.module.css";

function formatPercent(score) {
  return `${Math.round(score * 100)}%`;
}

function getLowestSimilarityQuestion(questions) {
  if (!questions.length) {
    return null;
  }

  return questions.reduce((lowest, question) =>
    question.similarity_score < lowest.similarity_score ? question : lowest
  );
}

export default function ExamAnalysisPage() {
  const { examId } = useParams();

  const [similarity, setSimilarity] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    async function loadSimilarity() {
      try {
        setIsLoading(true);
        setErrorMessage("");

        const data = await getExamSimilarity(Number(examId));
        setSimilarity(data);
      } catch {
        setErrorMessage("Unable to load exam similarity analysis.");
      } finally {
        setIsLoading(false);
      }
    }

    loadSimilarity();
  }, [examId]);

  if (isLoading) {
    return <p>Loading exam similarity analysis...</p>;
  }

  if (errorMessage) {
    return <p className={styles.error}>{errorMessage}</p>;
  }

  const questions = similarity?.questions ?? [];
  const lowestQuestion = getLowestSimilarityQuestion(questions);

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1>Exam Similarity Analysis</h1>
        <p>
          Compares correctness rates for the same original exam questions across
          generated variants.
        </p>
      </header>

      {questions.length === 0 ? (
        <p className={styles.empty}>
          No variant similarity data is available for this exam yet.
        </p>
      ) : (
        <>
          <section className={styles.summaryGrid}>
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
          </section>

          <section className={styles.tableCard}>
            <h2>Question-Level Similarity</h2>

            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Question</th>
                  <th>Similarity</th>
                  <th>Variant Performance</th>
                </tr>
              </thead>
              <tbody>
                {questions.map((question) => (
                  <tr key={question.exam_question_id ?? question.question_number}>
                    <td>Q{question.question_number}</td>
                    <td>{formatPercent(question.similarity_score)}</td>
                    <td>
                      <div className={styles.variantList}>
                        {(question.variant_stats ?? []).map((variant) => (
                          <span key={variant.variant_id}>
                            Variant {variant.variant_label}:{" "}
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
          </section>
        </>
      )}
    </main>
  );
}