import React from "react";
import { formatVariantDisplayLabel } from "../../api/variants";
import styles from "./AnalysisCharts.module.css";

function numeric(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function percent(value, digits = 0) {
  return `${(numeric(value) * 100).toFixed(digits)}%`;
}

function score(value) {
  return `${numeric(value).toFixed(1)}%`;
}

function toneForSimilarity(value) {
  const similarity = numeric(value);

  if (similarity >= 0.9) {
    return styles.positive;
  }

  if (similarity >= 0.75) {
    return styles.neutral;
  }

  return styles.warning;
}

export function ScoreHistogram({ buckets }) {
  const values = buckets ?? [];
  const maximum = Math.max(
    1,
    ...values.map((bucket) => numeric(bucket.count))
  );

  const description = values
    .map(
      (bucket) =>
        `${bucket.label}: ${numeric(bucket.count)} students`
    )
    .join(", ");

  return (
    <div className={styles.chartShell}>
      <div
        className={styles.histogram}
        role="img"
        aria-label={`Score distribution. ${description}`}
      >
        <div className={styles.yAxis} aria-hidden="true">
          <span>{maximum}</span>
          <span>{Math.round(maximum / 2)}</span>
          <span>0</span>
        </div>

        <div className={styles.plot}>
          <div className={styles.gridLines} aria-hidden="true">
            <span />
            <span />
            <span />
          </div>

          <div className={styles.bars}>
            {values.map((bucket) => {
              const count = numeric(bucket.count);
              const height =
                count > 0
                  ? Math.max(8, (count / maximum) * 100)
                  : 0;

              return (
                <div
                  className={styles.barColumn}
                  key={bucket.label}
                >
                  <span className={styles.barValue}>
                    {count}
                  </span>

                  <div className={styles.barTrack}>
                    <div
                      className={styles.histogramBar}
                      style={{ height: `${height}%` }}
                      title={`${bucket.label}: ${count} students`}
                    />
                  </div>

                  <span className={styles.axisLabel}>
                    {bucket.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <p className={styles.chartCaption}>
        Taller bars represent score ranges containing more students.
      </p>
    </div>
  );
}

export function VariantPerformanceChart({ variants }) {
  const values = variants ?? [];

  const description = values
    .map(
      (variant) =>
        `${formatVariantDisplayLabel(variant)}: ${score(
          variant.average_percentage
        )}`
    )
    .join(", ");

  return (
    <div
      className={styles.variantChart}
      role="img"
      aria-label={`Average score by variant. ${description}`}
    >
      {values.map((variant) => {
        const average = Math.min(
          100,
          Math.max(0, numeric(variant.average_percentage))
        );

        return (
          <div
            className={styles.variantRow}
            key={variant.variant_id}
          >
            <span className={styles.variantName}>
              {formatVariantDisplayLabel(variant)}
            </span>

            <div
              className={styles.variantTrack}
              aria-hidden="true"
            >
              <div
                className={styles.variantBar}
                style={{ width: `${average}%` }}
              />

              <span
                className={styles.benchmark}
                title="70% reference"
              />
            </div>

            <strong>{score(average)}</strong>

            <small>
              {numeric(variant.student_count)} students
            </small>
          </div>
        );
      })}

      <div className={styles.benchmarkLegend}>
        <span aria-hidden="true" />
        70% reference
      </div>
    </div>
  );
}

export function SimilarityOverview({ questions }) {
  const values = questions ?? [];

  const description = values
    .map(
      (question) =>
        `Question ${question.question_number}: ${percent(
          question.similarity_score
        )}`
    )
    .join(", ");

  return (
    <div className={styles.similarityChart}>
      <div
        className={styles.similarityLegend}
        aria-hidden="true"
      >
        <span className={styles.warning}>Review</span>
        <span className={styles.neutral}>Watch</span>
        <span className={styles.positive}>Consistent</span>
      </div>

      <div
        className={styles.similarityTiles}
        role="img"
        aria-label={`Question similarity across variants. ${description}`}
      >
        {values.map((question) => (
          <div
            className={`${styles.similarityTile} ${toneForSimilarity(
              question.similarity_score
            )}`}
            key={
              question.exam_question_id ??
              question.question_number
            }
            title={`Question ${
              question.question_number
            }: ${percent(
              question.similarity_score
            )} similarity`}
          >
            <span>Q{question.question_number}</span>
            <strong>
              {percent(question.similarity_score)}
            </strong>
          </div>
        ))}
      </div>

      <p className={styles.chartCaption}>
        Lower similarity can reveal a variant-specific wording,
        ordering, or answer-mapping issue that deserves review.
      </p>
    </div>
  );
}

export function AnalysisInsights({
  questions,
  similarityQuestions,
}) {
  const items = questions ?? [];
  const similarities = similarityQuestions ?? [];

  const difficult = items.filter(
    (question) =>
      numeric(
        question.difficulty ?? question.correct_rate
      ) < 0.5
  ).length;

  const weak = items.filter(
    (question) =>
      numeric(question.point_biserial) < 0.1 ||
      numeric(question.discrimination_index) < 0.2
  ).length;

  const inconsistent = similarities.filter(
    (question) =>
      numeric(question.similarity_score) < 0.75
  ).length;

  const insights = [
    {
      label: "Difficult questions",
      value: difficult,
      detail: "Below 50% average awarded credit",
      tone: difficult
        ? styles.warningAccent
        : styles.positiveAccent,
    },
    {
      label: "Questions to review",
      value: weak,
      detail: "Weak correlation or discrimination",
      tone: weak
        ? styles.warningAccent
        : styles.positiveAccent,
    },
    {
      label: "Variant inconsistencies",
      value: inconsistent,
      detail: "Below 75% cross-variant similarity",
      tone: inconsistent
        ? styles.warningAccent
        : styles.positiveAccent,
    },
  ];

  return (
    <section
      className={styles.insights}
      aria-label="Automatic analysis insights"
    >
      {insights.map((insight) => (
        <article
          className={`${styles.insight} ${insight.tone}`}
          key={insight.label}
        >
          <div>
            <span>{insight.label}</span>
            <small>{insight.detail}</small>
          </div>

          <strong>{insight.value}</strong>
        </article>
      ))}
    </section>
  );
}