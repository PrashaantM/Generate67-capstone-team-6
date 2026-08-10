import React, { useMemo } from "react";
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

function questionIdentifier(question, index) {
  return (
    question.exam_question_id ??
    question.question_id ??
    question.question_number ??
    index
  );
}

function questionLabel(question, index) {
  return `Q${question.question_number ?? index + 1}`;
}

/* ------------------------------------------------------------------ */
/* Score distribution                                                 */
/* ------------------------------------------------------------------ */

export function ScoreHistogram({ buckets }) {
  const values = useMemo(() => buckets ?? [], [buckets]);

  const maximum = useMemo(
    () => Math.max(1, ...values.map((bucket) => numeric(bucket.count))),
    [values]
  );

  const description = useMemo(
    () =>
      values
        .map(
          (bucket) =>
            `${bucket.label}: ${numeric(bucket.count)} students`
        )
        .join(", "),
    [values]
  );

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
          <div
            className={styles.gridLines}
            aria-hidden="true"
          >
            <span />
            <span />
            <span />
          </div>

          <div className={styles.bars}>
            {values.map((bucket) => {
              const count = numeric(bucket.count);

              const height =
                count > 0
                  ? Math.max(
                      8,
                      (count / maximum) * 100
                    )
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
                      style={{
                        height: `${height}%`,
                      }}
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
        Taller bars represent score ranges containing more
        students.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Variant performance                                                */
/* ------------------------------------------------------------------ */

export function VariantPerformanceChart({ variants }) {
  const values = useMemo(() => variants ?? [], [variants]);

  const description = useMemo(
    () =>
      values
        .map(
          (variant) =>
            `${formatVariantDisplayLabel(variant)}: ${score(
              variant.average_percentage
            )}`
        )
        .join(", "),
    [values]
  );

  return (
    <div
      className={styles.variantChart}
      role="img"
      aria-label={`Average score by variant. ${description}`}
    >
      {values.map((variant) => {
        const average = Math.min(
          100,
          Math.max(
            0,
            numeric(variant.average_percentage)
          )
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
                style={{
                  width: `${average}%`,
                }}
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

/* ------------------------------------------------------------------ */
/* Difficulty / discrimination                                       */
/* ------------------------------------------------------------------ */

export function DifficultyDiscriminationScatter({
  questions,
  hidePointLabels = false,
  referenceLabelAtStart = false,
}) {
  const values = useMemo(
    () =>
      (questions ?? []).filter((question) => {
        const difficulty = Number(
          question.difficulty ??
            question.correct_rate
        );

        const discrimination = Number(
          question.discrimination_index
        );

        return (
          Number.isFinite(difficulty) &&
          Number.isFinite(discrimination)
        );
      }),
    [questions]
  );

  // Computed here (ahead of the empty-state early return below) rather than
  // next to its original call site further down, so this useMemo call still
  // runs unconditionally on every render per the Rules of Hooks.
  const description = useMemo(
    () =>
      values
        .map((question, index) => {
          const difficulty = numeric(
            question.difficulty ??
              question.correct_rate
          );

          const discrimination = numeric(
            question.discrimination_index
          );

          return `${questionLabel(
            question,
            index
          )}: ${percent(
            difficulty
          )} difficulty and ${discrimination.toFixed(
            3
          )} discrimination`;
        })
        .join("; "),
    [values]
  );

  if (values.length === 0) {
    return (
      <div
        className={styles.scatterEmpty}
        data-testid="difficulty-discrimination-empty"
      >
        <strong>
          No question statistics available
        </strong>

        <p>
          Difficulty and discrimination data will appear
          after student results have been processed.
        </p>
      </div>
    );
  }

  const chartWidth = 720;
  const chartHeight = 380;

  const margin = {
    top: 28,
    right: 36,
    bottom: 58,
    left: 66,
  };

  const plotWidth =
    chartWidth -
    margin.left -
    margin.right;

  const plotHeight =
    chartHeight -
    margin.top -
    margin.bottom;

  const xPosition = (difficulty) =>
    margin.left +
    Math.min(
      1,
      Math.max(0, difficulty)
    ) *
      plotWidth;

  const yPosition = (discrimination) => {
    const bounded = Math.min(
      1,
      Math.max(-1, discrimination)
    );

    return (
      margin.top +
      ((1 - bounded) / 2) *
        plotHeight
    );
  };

  const xTicks = [
    0,
    0.25,
    0.5,
    0.75,
    1,
  ];

  const yTicks = [
    -1,
    -0.5,
    0,
    0.5,
    1,
  ];

  return (
    <div className={styles.scatterShell}>
      <div className={styles.scatterChart}>
        <svg
          className={styles.scatterSvg}
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          role="img"
          aria-labelledby="difficulty-discrimination-title difficulty-discrimination-description"
        >
          <title id="difficulty-discrimination-title">
            Question difficulty versus discrimination
          </title>

          <desc id="difficulty-discrimination-description">
            {description}
          </desc>

          <g aria-hidden="true">
            {xTicks.map((tick) => {
              const x =
                xPosition(tick);

              return (
                <g key={`x-${tick}`}>
                  <line
                    className={
                      styles.scatterGridLine
                    }
                    x1={x}
                    x2={x}
                    y1={margin.top}
                    y2={
                      margin.top +
                      plotHeight
                    }
                  />

                  <text
                    className={
                      styles.scatterTick
                    }
                    x={x}
                    y={
                      margin.top +
                      plotHeight +
                      24
                    }
                    textAnchor="middle"
                  >
                    {Math.round(
                      tick * 100
                    )}
                    %
                  </text>
                </g>
              );
            })}

            {yTicks.map((tick) => {
              const y =
                yPosition(tick);

              return (
                <g key={`y-${tick}`}>
                  <line
                    className={
                      styles.scatterGridLine
                    }
                    x1={margin.left}
                    x2={
                      margin.left +
                      plotWidth
                    }
                    y1={y}
                    y2={y}
                  />

                  <text
                    className={
                      styles.scatterTick
                    }
                    x={
                      margin.left -
                      14
                    }
                    y={y + 4}
                    textAnchor="end"
                  >
                    {tick.toFixed(
                      1
                    )}
                  </text>
                </g>
              );
            })}

            <line
              className={
                styles.scatterAxis
              }
              x1={margin.left}
              x2={
                margin.left +
                plotWidth
              }
              y1={
                margin.top +
                plotHeight
              }
              y2={
                margin.top +
                plotHeight
              }
            />

            <line
              className={
                styles.scatterAxis
              }
              x1={margin.left}
              x2={margin.left}
              y1={margin.top}
              y2={
                margin.top +
                plotHeight
              }
            />

            <line
              className={
                styles.scatterReferenceLine
              }
              x1={margin.left}
              x2={
                margin.left +
                plotWidth
              }
              y1={yPosition(0.2)}
              y2={yPosition(0.2)}
            />

            <text
              className={
                styles.scatterReferenceLabel
              }
              x={
                referenceLabelAtStart
                  ? margin.left + 4
                  : margin.left +
                    plotWidth -
                    4
              }
              y={
                yPosition(0.2) -
                8
              }
              textAnchor={
                referenceLabelAtStart
                  ? "start"
                  : "end"
              }
            >
              0.20 acceptable discrimination
            </text>

            <text
              className={
                styles.scatterAxisLabel
              }
              x={
                margin.left +
                plotWidth / 2
              }
              y={chartHeight - 10}
              textAnchor="middle"
            >
              Question difficulty (average awarded credit)
            </text>

            <text
              className={
                styles.scatterAxisLabel
              }
              x={18}
              y={
                margin.top +
                plotHeight / 2
              }
              textAnchor="middle"
              transform={`rotate(-90 18 ${
                margin.top +
                plotHeight / 2
              })`}
            >
              Discrimination index
            </text>
          </g>

          {values.map(
            (question, index) => {
              const difficulty =
                numeric(
                  question.difficulty ??
                    question.correct_rate
                );

              const discrimination =
                numeric(
                  question.discrimination_index
                );

              const label =
                questionLabel(
                  question,
                  index
                );

              const x =
                xPosition(
                  difficulty
                );

              const y =
                yPosition(
                  discrimination
                );

              return (
                <g
                  className={
                    styles.scatterPoint
                  }
                  key={questionIdentifier(
                    question,
                    index
                  )}
                  data-testid={`scatter-point-${label}`}
                  tabIndex="0"
                  role="graphics-symbol"
                  aria-label={`${label}: ${percent(
                    difficulty
                  )} difficulty, ${discrimination.toFixed(
                    3
                  )} discrimination index`}
                >
                  <circle
                    cx={x}
                    cy={y}
                    r="9"
                  >
                    <title>
                      {`${label}: ${percent(
                        difficulty
                      )} difficulty, ${discrimination.toFixed(
                        3
                      )} discrimination`}
                    </title>
                  </circle>

                  {!hidePointLabels && (
                    <text
                      x={x}
                      y={y - 15}
                      textAnchor="middle"
                    >
                      {label}
                    </text>
                  )}
                </g>
              );
            }
          )}
        </svg>
      </div>

      <p className={styles.chartCaption}>
        Questions higher on the chart distinguish more
        effectively between stronger and weaker overall exam
        performance. Points below the reference line may
        require review.
      </p>

      {/*
       * Keep the semantic table for accessibility.
       * AnalysisCharts.module.css can visually hide this in
       * the quadrant because ExamAnalysisPage already renders
       * the visible scrollable item-statistics table.
       */}
      <div
        className={
          styles.scatterDataWrapper
        }
        aria-label="Difficulty and discrimination data"
      >
        <table
          className={
            styles.scatterDataTable
          }
        >
          <caption>
            Accessible question difficulty and discrimination
            values
          </caption>

          <thead>
            <tr>
              <th scope="col">
                Question
              </th>

              <th scope="col">
                Difficulty
              </th>

              <th scope="col">
                Discrimination index
              </th>
            </tr>
          </thead>

          <tbody>
            {values.map(
              (question, index) => {
                const difficulty =
                  numeric(
                    question.difficulty ??
                      question.correct_rate
                  );

                const discrimination =
                  numeric(
                    question.discrimination_index
                  );

                return (
                  <tr
                    key={`data-${questionIdentifier(
                      question,
                      index
                    )}`}
                  >
                    <th scope="row">
                      {questionLabel(
                        question,
                        index
                      )}
                    </th>

                    <td>
                      {percent(
                        difficulty
                      )}
                    </td>

                    <td>
                      {discrimination.toFixed(
                        3
                      )}
                    </td>
                  </tr>
                );
              }
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Similarity                                                         */
/* ------------------------------------------------------------------ */

export function SimilarityOverview({
  questions,
}) {
  const values = useMemo(() => questions ?? [], [questions]);

  const description = useMemo(
    () =>
      values
        .map(
          (question) =>
            `Question ${question.question_number}: ${percent(
              question.similarity_score
            )}`
        )
        .join(", "),
    [values]
  );

  return (
    <div className={styles.similarityChart}>
      <div
        className={
          styles.similarityLegend
        }
        aria-hidden="true"
      >
        <span
          className={
            styles.warning
          }
        >
          Review
        </span>

        <span
          className={
            styles.neutral
          }
        >
          Watch
        </span>

        <span
          className={
            styles.positive
          }
        >
          Consistent
        </span>
      </div>

      <div
        className={
          styles.similarityTiles
        }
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
            <span>
              Q
              {
                question.question_number
              }
            </span>

            <strong>
              {percent(
                question.similarity_score
              )}
            </strong>
          </div>
        ))}
      </div>

      <p
        className={
          styles.chartCaption
        }
      >
        Lower similarity can reveal a variant-specific
        wording, ordering, or answer-mapping issue that
        deserves review.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Automatic analysis insights                                       */
/* ------------------------------------------------------------------ */

export function AnalysisInsights({
  questions,
  similarityQuestions,
}) {
  const items = useMemo(() => questions ?? [], [questions]);
  const similarities = useMemo(
    () => similarityQuestions ?? [],
    [similarityQuestions]
  );

  const difficult = useMemo(
    () =>
      items.filter(
        (question) =>
          numeric(
            question.difficulty ??
              question.correct_rate
          ) < 0.5
      ).length,
    [items]
  );

  const weak = useMemo(
    () =>
      items.filter(
        (question) =>
          numeric(
            question.point_biserial
          ) < 0.1 ||
          numeric(
            question.discrimination_index
          ) < 0.2
      ).length,
    [items]
  );

  const inconsistent = useMemo(
    () =>
      similarities.filter(
        (question) =>
          numeric(
            question.similarity_score
          ) < 0.75
      ).length,
    [similarities]
  );

  const insights = useMemo(
    () => [
      {
        label:
          "Difficult questions",
        value: difficult,
        detail:
          "Below 50% average awarded credit",
        tone: difficult
          ? styles.warningAccent
          : styles.positiveAccent,
      },
      {
        label:
          "Questions to review",
        value: weak,
        detail:
          "Weak correlation or discrimination",
        tone: weak
          ? styles.warningAccent
          : styles.positiveAccent,
      },
      {
        label:
          "Variant inconsistencies",
        value: inconsistent,
        detail:
          "Below 75% cross-variant similarity",
        tone: inconsistent
          ? styles.warningAccent
          : styles.positiveAccent,
      },
    ],
    [difficult, weak, inconsistent]
  );

  return (
    <section
      className={styles.insights}
      aria-label="Automatic analysis insights"
    >
      {insights.map(
        (insight) => (
          <article
            className={`${styles.insight} ${insight.tone}`}
            key={insight.label}
          >
            <div>
              <span>
                {insight.label}
              </span>

              <small>
                {insight.detail}
              </small>
            </div>

            <strong>
              {insight.value}
            </strong>
          </article>
        )
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Course performance trend                                           */
/* ------------------------------------------------------------------ */

export function CoursePerformanceTrend({
  exams,
  hidePointMarkers = false,
}) {
  const values = useMemo(
    () =>
      (exams ?? [])
        .filter((exam) => {
          const average = Number(
            exam.average_percentage
          );

          const studentCount = Number(
            exam.student_count
          );

          return (
            Number.isFinite(average) &&
            Number.isFinite(
              studentCount
            ) &&
            studentCount > 0
          );
        })
        .sort(
          (first, second) => {
            const firstDate =
              new Date(
                first.exam_date ??
                  `${first.year ?? 0}-01-01`
              ).getTime();

            const secondDate =
              new Date(
                second.exam_date ??
                  `${second.year ?? 0}-01-01`
              ).getTime();

            return (
              firstDate -
              secondDate
            );
          }
        ),
    [exams]
  );

  if (values.length < 2) {
    return (
      <div
        className={styles.trendEmpty}
        data-testid="course-performance-trend-insufficient"
      >
        <strong>
          Not enough data for a trend
        </strong>

        <p>
          At least two exams with processed results are
          needed to compare performance over time.
        </p>
      </div>
    );
  }

  const chartWidth = 760;
  const chartHeight = 380;

  const margin = {
    top: 34,
    right: 34,
    bottom: 88,
    left: 66,
  };

  const plotWidth =
    chartWidth -
    margin.left -
    margin.right;

  const plotHeight =
    chartHeight -
    margin.top -
    margin.bottom;

  const averageFor = (exam) =>
    Math.min(
      100,
      Math.max(
        0,
        numeric(exam.average_percentage)
      )
    );

  const xPosition = (index) => {
    if (values.length === 1) {
      return (
        margin.left +
        plotWidth / 2
      );
    }

    return (
      margin.left +
      (index /
        (values.length - 1)) *
        plotWidth
    );
  };

  const yPosition = (average) =>
    margin.top +
    ((100 - average) / 100) *
      plotHeight;

  const labelFor = (exam) => {
    const title =
      exam.exam_title ??
      exam.title ??
      "Exam";

    const offering = [
      exam.term,
      exam.year,
      exam.section
        ? `Section ${exam.section}`
        : null,
    ]
      .filter(Boolean)
      .join(" · ");

    return offering
      ? `${title} — ${offering}`
      : title;
  };

  const shortLabelFor = (exam) =>
    [
      exam.term,
      exam.year,
      exam.section
        ? `Sec. ${exam.section}`
        : null,
    ]
      .filter(Boolean)
      .join(" ") ||
    exam.exam_title ||
    exam.title ||
    "Exam";

  const points = values
    .map((exam, index) => {
      const average =
        averageFor(exam);

      return `${xPosition(
        index
      )},${yPosition(average)}`;
    })
    .join(" ");

  const yTicks = [
    0,
    25,
    50,
    75,
    100,
  ];

  const description = values
    .map(
      (exam) =>
        `${labelFor(
          exam
        )}: ${score(
          averageFor(exam)
        )}`
    )
    .join("; ");

  return (
    <div className={styles.trendShell}>
      <div
        className={
          styles.trendChart
        }
      >
        <svg
          className={styles.trendSvg}
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          role="img"
          aria-labelledby="course-performance-trend-title course-performance-trend-description"
        >
          <title id="course-performance-trend-title">
            Course exam performance over time
          </title>

          <desc id="course-performance-trend-description">
            {description}
          </desc>

          <g aria-hidden="true">
            {yTicks.map((tick) => {
              const y =
                yPosition(tick);

              return (
                <g key={tick}>
                  <line
                    className={
                      styles.trendGridLine
                    }
                    x1={margin.left}
                    x2={
                      margin.left +
                      plotWidth
                    }
                    y1={y}
                    y2={y}
                  />

                  <text
                    className={
                      styles.trendTick
                    }
                    x={
                      margin.left -
                      14
                    }
                    y={y + 4}
                    textAnchor="end"
                  >
                    {tick}%
                  </text>
                </g>
              );
            })}

            <line
              className={
                styles.trendAxis
              }
              x1={margin.left}
              x2={
                margin.left +
                plotWidth
              }
              y1={
                margin.top +
                plotHeight
              }
              y2={
                margin.top +
                plotHeight
              }
            />

            <line
              className={
                styles.trendAxis
              }
              x1={margin.left}
              x2={margin.left}
              y1={margin.top}
              y2={
                margin.top +
                plotHeight
              }
            />

            <line
              className={
                styles.trendReferenceLine
              }
              x1={margin.left}
              x2={
                margin.left +
                plotWidth
              }
              y1={
                yPosition(70)
              }
              y2={
                yPosition(70)
              }
            />

            <text
              className={
                styles.trendReferenceLabel
              }
              x={
                margin.left +
                4
              }
              y={
                yPosition(70) -
                8
              }
              textAnchor="start"
            >
              70% reference
            </text>

            <text
              className={
                styles.trendAxisLabel
              }
              x={18}
              y={
                margin.top +
                plotHeight / 2
              }
              textAnchor="middle"
              transform={`rotate(-90 18 ${
                margin.top +
                plotHeight / 2
              })`}
            >
              Average score
            </text>
          </g>

          <polyline
            className={
              styles.trendLine
            }
            points={points}
            fill="none"
          />

          {values.map(
            (exam, index) => {
              const average =
                averageFor(exam);

              const x =
                xPosition(index);

              const y =
                yPosition(average);

              const label =
                labelFor(exam);

              return (
                <g
                  className={
                    styles.trendPoint
                  }
                  key={
                    exam.exam_id ??
                    `${label}-${index}`
                  }
                  data-testid={`trend-point-${
                    exam.exam_id ??
                    index
                  }`}
                  tabIndex="0"
                  role="graphics-symbol"
                  aria-label={`${label}: ${score(
                    average
                  )} average score`}
                >
                  {!hidePointMarkers && (
                    <circle
                      cx={x}
                      cy={y}
                      r="8"
                    >
                      <title>
                        {`${label}: ${score(
                          average
                        )} average score`}
                      </title>
                    </circle>
                  )}

                  <text
                    className={
                      styles.trendValue
                    }
                    x={x}
                    y={y - 16}
                    textAnchor="middle"
                  >
                    {score(
                      average
                    )}
                  </text>

                  <text
                    className={
                      styles.trendExamLabel
                    }
                    x={x}
                    y={
                      margin.top +
                      plotHeight +
                      26
                    }
                    textAnchor={
                      index === 0
                        ? "start"
                        : index ===
                            values.length -
                              1
                          ? "end"
                          : "middle"
                    }
                  >
                    {shortLabelFor(
                      exam
                    )}
                  </text>
                </g>
              );
            }
          )}
        </svg>
      </div>

      <p
        className={
          styles.chartCaption
        }
      >
        The trend compares average performance across course
        offerings and years. Use the filters to narrow the
        comparison.
      </p>

      <div
        className={
          styles.trendDataWrapper
        }
        aria-label="Course performance comparison data"
      >
        <table
          className={
            styles.trendDataTable
          }
        >
          <caption>
            Accessible course exam performance values
          </caption>

          <thead>
            <tr>
              <th scope="col">
                Exam
              </th>

              <th scope="col">
                Offering
              </th>

              <th scope="col">
                Students
              </th>

              <th scope="col">
                Average score
              </th>
            </tr>
          </thead>

          <tbody>
            {values.map(
              (exam, index) => (
                <tr
                  key={`trend-data-${
                    exam.exam_id ??
                    index
                  }`}
                >
                  <th scope="row">
                    {exam.exam_title ??
                      exam.title ??
                      "Exam"}
                  </th>

                  <td>
                    {[
                      exam.term,
                      exam.year,
                      exam.section
                        ? `Section ${exam.section}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") ||
                      "Not specified"}
                  </td>

                  <td>
                    {numeric(
                      exam.student_count
                    )}
                  </td>

                  <td>
                    {score(
                      averageFor(
                        exam
                      )
                    )}
                  </td>
                </tr>
              )
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}