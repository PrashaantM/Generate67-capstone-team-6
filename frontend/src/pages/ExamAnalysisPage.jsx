import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { getExamSimilarity } from "../api/analysis";
import styles from "./ExamAnalysisPage.module.css";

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

  return (
    <main className={styles.page}>
      <header>
        <h1>Exam Similarity Analysis</h1>
        <p>
          Compares correctness rates for the same original exam questions across
          generated variants.
        </p>
      </header>

      {similarity?.questions.length === 0 ? (
        <p className={styles.empty}>
          No variant similarity data is available for this exam yet.
        </p>
      ) : (
        <pre>{JSON.stringify(similarity, null, 2)}</pre>
      )}
    </main>
  );
}
