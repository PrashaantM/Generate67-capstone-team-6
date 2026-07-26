import React, {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react"
import { Link, useParams } from "react-router-dom"

import { getCoursePerformance } from "../api/analysis"
import { fetchCourse } from "../api/courses"
import ExamResultsUpload from "../components/results/ExamResultsUpload"
import { useSetPageMeta } from "../components/Layout"
import styles from "./CoursePerformancePage.module.css"

const CHART_WIDTH = 900
const CHART_HEIGHT = 360
const CHART_PADDING = {
  top: 28,
  right: 34,
  bottom: 72,
  left: 56,
}

function formatPercentage(value, digits = 1) {
  const numericValue = Number(value)

  if (!Number.isFinite(numericValue)) {
    return "—"
  }

  return `${numericValue.toFixed(digits)}%`
}

function formatNumber(value, digits = 1) {
  const numericValue = Number(value)

  if (!Number.isFinite(numericValue)) {
    return "—"
  }

  return numericValue.toFixed(digits)
}

function formatDate(value) {
  if (!value) {
    return "No exam date"
  }

  const date = new Date(`${value}T00:00:00`)

  if (Number.isNaN(date.getTime())) {
    return value
  }

  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date)
}

function getErrorMessage(error) {
  const detail = error?.response?.data?.detail

  if (typeof detail === "string" && detail.trim()) {
    return detail
  }

  return "We could not load course performance data. Please try again."
}

function getCourseName(course) {
  if (!course) {
    return "Course Details"
  }

  const code = course.course_code ?? course.code
  const name = course.course_name ?? course.name

  if (code && name) {
    return `${code} - ${name}`
  }

  return code || name || "Course Details"
}

function getExamTitle(exam) {
  return exam.exam_title || `Exam ${exam.exam_id}`
}

function getOfferingLabel(exam) {
  const termAndYear = [exam.term, exam.year]
    .filter(
      (value) =>
        value !== null &&
        value !== undefined &&
        String(value).trim()
    )
    .join(" ")

  return [
    exam.section
      ? `Section ${exam.section}`
      : null,
    termAndYear || null,
  ]
    .filter(Boolean)
    .join(" · ")
}

function getExamSortValue(exam) {
  if (exam.exam_date) {
    const timestamp = new Date(
      `${exam.exam_date}T00:00:00`
    ).getTime()

    if (!Number.isNaN(timestamp)) {
      return timestamp
    }
  }

  return Number(exam.year) || 0
}

function getAverage(values) {
  if (values.length === 0) {
    return null
  }

  return (
    values.reduce(
      (total, value) => total + value,
      0
    ) / values.length
  )
}

function getTrendDifference(exams) {
  if (exams.length < 2) {
    return null
  }

  const first = Number(
    exams[0].average_percentage
  )
  const last = Number(
    exams[exams.length - 1].average_percentage
  )

  if (
    !Number.isFinite(first) ||
    !Number.isFinite(last)
  ) {
    return null
  }

  return last - first
}

function TrendChart({ exams }) {
  const chartData = useMemo(() => {
    const validExams = exams.filter((exam) =>
      Number.isFinite(
        Number(exam.average_percentage)
      )
    )

    if (validExams.length === 0) {
      return null
    }

    const innerWidth =
      CHART_WIDTH -
      CHART_PADDING.left -
      CHART_PADDING.right

    const innerHeight =
      CHART_HEIGHT -
      CHART_PADDING.top -
      CHART_PADDING.bottom

    const xStep =
      validExams.length > 1
        ? innerWidth / (validExams.length - 1)
        : innerWidth / 2

    const points = validExams.map(
      (exam, index) => {
        const average = Number(
          exam.average_percentage
        )

        const x =
          validExams.length > 1
            ? CHART_PADDING.left +
              index * xStep
            : CHART_PADDING.left +
              innerWidth / 2

        const clampedAverage = Math.max(
          0,
          Math.min(100, average)
        )

        const y =
          CHART_PADDING.top +
          innerHeight -
          (clampedAverage / 100) *
            innerHeight

        return {
          exam,
          average,
          x,
          y,
        }
      }
    )

    const linePath = points
      .map((point, index) => {
        const command =
          index === 0 ? "M" : "L"

        return `${command} ${point.x} ${point.y}`
      })
      .join(" ")

    const areaPath = [
      `M ${points[0].x} ${
        CHART_PADDING.top + innerHeight
      }`,
      ...points.map(
        (point) =>
          `L ${point.x} ${point.y}`
      ),
      `L ${
        points[points.length - 1].x
      } ${
        CHART_PADDING.top + innerHeight
      }`,
      "Z",
    ].join(" ")

    const gridValues = [
      100,
      75,
      50,
      25,
      0,
    ].map((value) => ({
      value,
      y:
        CHART_PADDING.top +
        innerHeight -
        (value / 100) * innerHeight,
    }))

    return {
      points,
      linePath,
      areaPath,
      gridValues,
      innerHeight,
    }
  }, [exams])

  if (!chartData) {
    return (
      <div className={styles.emptyState}>
        <h2>No trend data available</h2>

        <p>
          Upload and process exam results to
          display course performance trends.
        </p>
      </div>
    )
  }

  return (
    <div className={styles.chart}>
      <svg
        className={styles.chartSvg}
        viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
        role="img"
        aria-labelledby="course-performance-chart-title course-performance-chart-description"
      >
        <title id="course-performance-chart-title">
          Course performance trend
        </title>

        <desc id="course-performance-chart-description">
          Average exam percentages displayed
          chronologically across course offerings.
        </desc>

        <defs>
          <linearGradient
            id="performance-gradient"
            x1="0"
            x2="0"
            y1="0"
            y2="1"
          >
            <stop
              offset="0%"
              stopColor="#5265df"
              stopOpacity="0.28"
            />

            <stop
              offset="100%"
              stopColor="#5265df"
              stopOpacity="0"
            />
          </linearGradient>
        </defs>

        {chartData.gridValues.map(
          ({ value, y }) => (
            <g key={value}>
              <line
                className={styles.gridLine}
                x1={CHART_PADDING.left}
                x2={
                  CHART_WIDTH -
                  CHART_PADDING.right
                }
                y1={y}
                y2={y}
              />

              <text
                className={styles.axisText}
                x={CHART_PADDING.left - 12}
                y={y + 4}
                textAnchor="end"
              >
                {value}%
              </text>
            </g>
          )
        )}

        <line
          className={styles.axisLine}
          x1={CHART_PADDING.left}
          x2={CHART_PADDING.left}
          y1={CHART_PADDING.top}
          y2={
            CHART_PADDING.top +
            chartData.innerHeight
          }
        />

        <line
          className={styles.axisLine}
          x1={CHART_PADDING.left}
          x2={
            CHART_WIDTH -
            CHART_PADDING.right
          }
          y1={
            CHART_PADDING.top +
            chartData.innerHeight
          }
          y2={
            CHART_PADDING.top +
            chartData.innerHeight
          }
        />

        <path
          className={styles.trendArea}
          d={chartData.areaPath}
        />

        <path
          className={styles.trendLine}
          d={chartData.linePath}
        />

        {chartData.points.map((point) => {
          const label = getExamTitle(
            point.exam
          )

          return (
            <g key={point.exam.exam_id}>
              <circle
                className={styles.dataPoint}
                cx={point.x}
                cy={point.y}
                r="6"
              >
                <title>
                  {label}:{" "}
                  {formatPercentage(
                    point.average
                  )}
                </title>
              </circle>

              <text
                className={styles.pointLabel}
                x={point.x}
                y={point.y - 14}
                textAnchor="middle"
              >
                {formatPercentage(
                  point.average,
                  0
                )}
              </text>

              <text
                className={styles.axisText}
                x={point.x}
                y={
                  CHART_PADDING.top +
                  chartData.innerHeight +
                  25
                }
                textAnchor="middle"
              >
                {point.exam.year}
              </text>

              <text
                className={styles.axisText}
                x={point.x}
                y={
                  CHART_PADDING.top +
                  chartData.innerHeight +
                  43
                }
                textAnchor="middle"
              >
                {point.exam.term}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

export default function CoursePerformancePage() {
  const { courseId } = useParams()

  const [course, setCourse] =
    useState(null)

  const [performance, setPerformance] =
    useState(null)

  const [section, setSection] =
    useState("")

  const [term, setTerm] = useState("")

  const [year, setYear] = useState("")

  const [loading, setLoading] =
    useState(true)

  const [error, setError] =
    useState("")

  const [selectedUploadExam, setSelectedUploadExam] =
    useState(null)

  const [uploadSuccessMessage, setUploadSuccessMessage] =
    useState("")

  const pageMeta = useMemo(
    () => ({
      title: "Course Performance",
      breadcrumb: [
        {
          label: "Courses",
          to: "/courses",
        },
        {
          label: getCourseName(course),
          to: `/courses/${courseId}`,
        },
        {
          label: "Course Performance",
        },
      ],
    }),
    [course, courseId]
  )

  useSetPageMeta(pageMeta)

  const loadPerformance = useCallback(
    async ({
      showLoading = true,
    } = {}) => {
      if (!courseId) {
        setError(
          "Course information is unavailable."
        )
        setLoading(false)
        return
      }

      if (showLoading) {
        setLoading(true)
      }

      setError("")

      try {
        const [
          courseResponse,
          performanceResponse,
        ] = await Promise.all([
          fetchCourse(courseId),
          getCoursePerformance(courseId, {
            section,
            term,
            year,
          }),
        ])

        setCourse(
          courseResponse?.data ??
            courseResponse
        )

        setPerformance(
          performanceResponse
        )
      } catch (requestError) {
        setError(
          getErrorMessage(requestError)
        )
      } finally {
        if (showLoading) {
          setLoading(false)
        }
      }
    },
    [courseId, section, term, year]
  )

  useEffect(() => {
    loadPerformance()
  }, [loadPerformance])

  const exams = useMemo(() => {
    const values = Array.isArray(
      performance?.exams
    )
      ? performance.exams
      : []

    return [...values].sort(
      (firstExam, secondExam) =>
        getExamSortValue(firstExam) -
        getExamSortValue(secondExam)
    )
  }, [performance])

  const filterOptions = useMemo(() => {
    const allExams = Array.isArray(
      performance?.exams
    )
      ? performance.exams
      : []

    const sections = [
      ...new Set(
        allExams
          .map((exam) => exam.section)
          .filter(Boolean)
      ),
    ].sort()

    const terms = [
      ...new Set(
        allExams
          .map((exam) => exam.term)
          .filter(Boolean)
      ),
    ].sort()

    const years = [
      ...new Set(
        allExams
          .map((exam) => exam.year)
          .filter(
            (value) =>
              value !== null &&
              value !== undefined
          )
      ),
    ].sort(
      (firstYear, secondYear) =>
        secondYear - firstYear
    )

    return {
      sections,
      terms,
      years,
    }
  }, [performance])

  const summary = useMemo(() => {
    if (exams.length === 0) {
      return {
        examCount: 0,
        studentCount: 0,
        average: null,
        median: null,
        standardDeviation: null,
      }
    }

    const averages = exams
      .map((exam) =>
        Number(
          exam.average_percentage
        )
      )
      .filter(Number.isFinite)

    const medians = exams
      .map((exam) =>
        Number(
          exam.median_percentage
        )
      )
      .filter(Number.isFinite)

    const deviations = exams
      .map((exam) =>
        Number(
          exam.standard_deviation
        )
      )
      .filter(Number.isFinite)

    const studentCount =
      exams.reduce((total, exam) => {
        const count = Number(
          exam.student_count
        )

        return (
          total +
          (Number.isFinite(count)
            ? count
            : 0)
        )
      }, 0)

    return {
      examCount: exams.length,
      studentCount,
      average: getAverage(averages),
      median: getAverage(medians),
      standardDeviation:
        getAverage(deviations),
    }
  }, [exams])

  const insights = useMemo(() => {
    if (exams.length === 0) {
      return null
    }

    const bestExam = exams.reduce(
      (best, exam) => {
        if (!best) {
          return exam
        }

        return Number(
          exam.average_percentage
        ) >
          Number(
            best.average_percentage
          )
          ? exam
          : best
      },
      null
    )

    const mostConsistentExam =
      exams.reduce((best, exam) => {
        if (!best) {
          return exam
        }

        return Number(
          exam.standard_deviation
        ) <
          Number(
            best.standard_deviation
          )
          ? exam
          : best
      }, null)

    return {
      bestExam,
      mostConsistentExam,
      trendDifference:
        getTrendDifference(exams),
    }
  }, [exams])

  const hasFilters = Boolean(
    section || term || year
  )

  function clearFilters() {
    setSection("")
    setTerm("")
    setYear("")
    setSelectedUploadExam(null)
    setUploadSuccessMessage("")
  }

  function toggleResultsUpload(exam) {
    setUploadSuccessMessage("")

    setSelectedUploadExam(
      (currentExam) =>
        String(
          currentExam?.exam_id
        ) === String(exam.exam_id)
          ? null
          : exam
    )
  }

  async function handleUploadSuccess(result, exam) {
    await loadPerformance({
        showLoading: false,
    })

    const importDetails =
        result?.students_imported !== undefined &&
        result?.responses_imported !== undefined
        ? ` ${result.students_imported} students and ${result.responses_imported} responses were imported.`
        : ""

    setUploadSuccessMessage(
        `Results for ${getExamTitle(
        exam
        )} were processed successfully.${importDetails} The course performance dashboard has been refreshed.`
    )

    setSelectedUploadExam(null)
  }

  if (loading) {
    return (
      <main className={styles.page}>
        <div
          className={
            styles.loadingState
          }
          role="status"
          aria-live="polite"
        >
          <div
            className={
              styles.loadingSpinner
            }
            aria-hidden="true"
          />

          <h2>
            Loading course performance
          </h2>

          <p>
            Gathering exam results and
            performance trends across
            offerings.
          </p>
        </div>
      </main>
    )
  }

  if (error) {
    return (
      <main className={styles.page}>
        <div
          className={styles.errorState}
          role="alert"
        >
          <h2>
            Course performance could not
            be loaded
          </h2>

          <p>{error}</p>

          <button
            className={
              styles.retryButton
            }
            type="button"
            onClick={() =>
              loadPerformance()
            }
          >
            Try again
          </button>
        </div>
      </main>
    )
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div
          className={
            styles.headerContent
          }
        >
          <h1 className={styles.title}>
            Analyze Performance
          </h1>

          <p
            className={
              styles.description
            }
          >
            Compare exam results across
            offerings, sections, terms,
            and academic years to
            identify long-term
            performance patterns.
          </p>
        </div>
      </header>

      <section className={styles.hero}>
        <div
          className={
            styles.heroContent
          }
        >
          <div>
            <h2
              className={
                styles.heroTitle
              }
            >
              {getCourseName(course)}
            </h2>

            <p
              className={
                styles.heroText
              }
            >
              This dashboard combines
              processed exam results from
              the selected course. Use
              the filters to compare a
              specific section, term, or
              academic year.
            </p>
          </div>

          <div
            className={
              styles.heroStats
            }
          >
            <div
              className={
                styles.heroStat
              }
            >
              <span>
                Compared exams
              </span>

              <strong>
                {summary.examCount}
              </strong>
            </div>

            <div
              className={
                styles.heroStat
              }
            >
              <span>
                Student results
              </span>

              <strong>
                {summary.studentCount}
              </strong>
            </div>
          </div>
        </div>
      </section>

      {uploadSuccessMessage && (
        <div
          className={
            styles.successMessage
          }
          role="status"
          aria-live="polite"
        >
          {uploadSuccessMessage}
        </div>
      )}

      <section
        className={styles.filterCard}
        aria-labelledby="performance-filters-heading"
      >
        <div
          className={
            styles.filterHeader
          }
        >
          <div>
            <h2 id="performance-filters-heading">
              Filter comparison
            </h2>

            <p>
              Narrow the dashboard to a
              specific course delivery.
            </p>
          </div>

          <button
            className={
              styles.clearButton
            }
            type="button"
            disabled={!hasFilters}
            onClick={clearFilters}
          >
            Clear filters
          </button>
        </div>

        <div
          className={styles.filters}
        >
          <div
            className={
              styles.filterControl
            }
          >
            <label htmlFor="performance-section">
              Section
            </label>

            <select
              id="performance-section"
              value={section}
              onChange={(event) =>
                setSection(
                  event.target.value
                )
              }
            >
              <option value="">
                All sections
              </option>

              {filterOptions.sections.map(
                (option) => (
                  <option
                    key={option}
                    value={option}
                  >
                    {option}
                  </option>
                )
              )}
            </select>
          </div>

          <div
            className={
              styles.filterControl
            }
          >
            <label htmlFor="performance-term">
              Term
            </label>

            <select
              id="performance-term"
              value={term}
              onChange={(event) =>
                setTerm(
                  event.target.value
                )
              }
            >
              <option value="">
                All terms
              </option>

              {filterOptions.terms.map(
                (option) => (
                  <option
                    key={option}
                    value={option}
                  >
                    {option}
                  </option>
                )
              )}
            </select>
          </div>

          <div
            className={
              styles.filterControl
            }
          >
            <label htmlFor="performance-year">
              Year
            </label>

            <select
              id="performance-year"
              value={year}
              onChange={(event) =>
                setYear(
                  event.target.value
                )
              }
            >
              <option value="">
                All years
              </option>

              {filterOptions.years.map(
                (option) => (
                  <option
                    key={option}
                    value={option}
                  >
                    {option}
                  </option>
                )
              )}
            </select>
          </div>
        </div>
      </section>

      {exams.length === 0 ? (
        <section
          className={styles.emptyState}
        >
          <h2>
            No matching exam results
          </h2>

          <p>
            No processed exam results
            match the selected course
            filters. Clear the filters or
            upload results for an exam in
            this course.
          </p>

          {hasFilters && (
            <button
              className={
                styles.retryButton
              }
              type="button"
              onClick={clearFilters}
            >
              Clear filters
            </button>
          )}
        </section>
      ) : (
        <>
          <section
            className={
              styles.summaryGrid
            }
            aria-label="Course performance summary"
          >
            <article
              className={
                styles.summaryCard
              }
            >
              <span
                className={
                  styles.summaryLabel
                }
              >
                Average score
              </span>

              <strong
                className={
                  styles.summaryValue
                }
              >
                {formatPercentage(
                  summary.average
                )}
              </strong>

              <span
                className={
                  styles.summaryHint
                }
              >
                Mean of compared exam
                averages
              </span>
            </article>

            <article
              className={
                styles.summaryCard
              }
            >
              <span
                className={
                  styles.summaryLabel
                }
              >
                Average median
              </span>

              <strong
                className={
                  styles.summaryValue
                }
              >
                {formatPercentage(
                  summary.median
                )}
              </strong>

              <span
                className={
                  styles.summaryHint
                }
              >
                Typical midpoint across
                exams
              </span>
            </article>

            <article
              className={
                styles.summaryCard
              }
            >
              <span
                className={
                  styles.summaryLabel
                }
              >
                Average deviation
              </span>

              <strong
                className={
                  styles.summaryValue
                }
              >
                {formatNumber(
                  summary.standardDeviation
                )}
              </strong>

              <span
                className={
                  styles.summaryHint
                }
              >
                Overall score variability
              </span>
            </article>

            <article
              className={
                styles.summaryCard
              }
            >
              <span
                className={
                  styles.summaryLabel
                }
              >
                Exams compared
              </span>

              <strong
                className={
                  styles.summaryValue
                }
              >
                {summary.examCount}
              </strong>

              <span
                className={
                  styles.summaryHint
                }
              >
                Exams matching current
                filters
              </span>
            </article>

            <article
              className={
                styles.summaryCard
              }
            >
              <span
                className={
                  styles.summaryLabel
                }
              >
                Student results
              </span>

              <strong
                className={
                  styles.summaryValue
                }
              >
                {summary.studentCount}
              </strong>

              <span
                className={
                  styles.summaryHint
                }
              >
                Combined result records
              </span>
            </article>
          </section>

          <section
            className={
              styles.contentGrid
            }
          >
            <article
              className={styles.card}
            >
              <div
                className={
                  styles.cardHeader
                }
              >
                <div>
                  <h2>
                    Performance trend
                  </h2>

                  <p>
                    Average exam
                    percentage shown in
                    chronological order.
                  </p>
                </div>

                <div
                  className={
                    styles.chartLegend
                  }
                  aria-label="Chart legend"
                >
                  <span
                    className={
                      styles.legendItem
                    }
                  >
                    <span
                      className={
                        styles.legendLine
                      }
                      aria-hidden="true"
                    />

                    Average score
                  </span>

                  <span
                    className={
                      styles.legendItem
                    }
                  >
                    <span
                      className={
                        styles.legendDot
                      }
                      aria-hidden="true"
                    />

                    Exam
                  </span>
                </div>
              </div>

              <TrendChart
                exams={exams}
              />
            </article>

            <aside
              className={styles.card}
            >
              <div
                className={
                  styles.cardHeader
                }
              >
                <div>
                  <h2>
                    Comparison insights
                  </h2>

                  <p>
                    Quick observations
                    from the selected
                    exams.
                  </p>
                </div>
              </div>

              <div
                className={
                  styles.insights
                }
              >
                <div
                  className={
                    styles.insight
                  }
                >
                  <span
                    className={
                      styles.insightLabel
                    }
                  >
                    Highest average
                  </span>

                  <strong
                    className={
                      styles.insightValue
                    }
                  >
                    {insights
                      ?.bestExam
                      ?.exam_title ||
                      "Unavailable"}
                  </strong>

                  <span
                    className={`${styles.insightValue} ${styles.positive}`}
                  >
                    {formatPercentage(
                      insights?.bestExam
                        ?.average_percentage
                    )}
                  </span>
                </div>

                <div
                  className={
                    styles.insight
                  }
                >
                  <span
                    className={
                      styles.insightLabel
                    }
                  >
                    Most consistent
                  </span>

                  <strong
                    className={
                      styles.insightValue
                    }
                  >
                    {insights
                      ?.mostConsistentExam
                      ?.exam_title ||
                      "Unavailable"}
                  </strong>

                  <span
                    className={
                      styles.insightValue
                    }
                  >
                    SD{" "}
                    {formatNumber(
                      insights
                        ?.mostConsistentExam
                        ?.standard_deviation
                    )}
                  </span>
                </div>

                <div
                  className={
                    styles.insight
                  }
                >
                  <span
                    className={
                      styles.insightLabel
                    }
                  >
                    Overall change
                  </span>

                  {insights?.trendDifference ===
                  null ? (
                    <strong
                      className={`${styles.insightValue} ${styles.neutral}`}
                    >
                      More exams needed
                    </strong>
                  ) : (
                    <strong
                      className={`${styles.insightValue} ${
                        insights.trendDifference >
                        0
                          ? styles.positive
                          : insights.trendDifference <
                              0
                            ? styles.negative
                            : styles.neutral
                      }`}
                    >
                      {insights.trendDifference >
                      0
                        ? "+"
                        : ""}

                      {formatPercentage(
                        insights.trendDifference
                      )}
                    </strong>
                  )}
                </div>
              </div>
            </aside>
          </section>

          <section
            className={
              styles.tableCard
            }
            aria-labelledby="exam-comparison-heading"
          >
            <div
              className={
                styles.cardHeader
              }
            >
              <div>
                <h2 id="exam-comparison-heading">
                  Exam comparison
                </h2>

                <p>
                  Detailed results for
                  each exam included in
                  the current comparison.
                </p>
              </div>
            </div>

            <div
              className={
                styles.tableWrapper
              }
            >
              <table
                className={styles.table}
              >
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
                      Average
                    </th>

                    <th scope="col">
                      Median
                    </th>

                    <th scope="col">
                      Deviation
                    </th>

                    <th scope="col">
                      Range
                    </th>

                    <th scope="col">
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {exams.map((exam) => {
                    const isUploadOpen =
                      String(
                        selectedUploadExam?.exam_id
                      ) ===
                      String(exam.exam_id)

                    return (
                      <Fragment
                        key={exam.exam_id}
                      >
                        <tr>
                          <td>
                            <div
                              className={
                                styles.examCell
                              }
                            >
                              <Link
                                className={
                                  styles.examLink
                                }
                                to={`/exams/${exam.exam_id}/analysis`}
                              >
                                {getExamTitle(
                                  exam
                                )}
                              </Link>

                              <span
                                className={
                                  styles.examMeta
                                }
                              >
                                {formatDate(
                                  exam.exam_date
                                )}
                              </span>
                            </div>
                          </td>

                          <td>
                            <div
                              className={
                                styles.examCell
                              }
                            >
                              <span
                                className={
                                  styles.termBadge
                                }
                              >
                                {exam.term}{" "}
                                {exam.year}
                              </span>

                              <span
                                className={
                                  styles.examMeta
                                }
                              >
                                Section{" "}
                                {exam.section}
                              </span>
                            </div>
                          </td>

                          <td
                            className={
                              styles.metric
                            }
                          >
                            {exam.student_count}
                          </td>

                          <td
                            className={
                              styles.metric
                            }
                          >
                            {formatPercentage(
                              exam.average_percentage
                            )}
                          </td>

                          <td
                            className={
                              styles.metric
                            }
                          >
                            {formatPercentage(
                              exam.median_percentage
                            )}
                          </td>

                          <td
                            className={
                              styles.metric
                            }
                          >
                            {formatNumber(
                              exam.standard_deviation
                            )}
                          </td>

                          <td
                            className={
                              styles.metric
                            }
                          >
                            {formatPercentage(
                              exam.min_percentage
                            )}

                            {" – "}

                            {formatPercentage(
                              exam.max_percentage
                            )}
                          </td>

                          <td>
                            <div
                              className={
                                styles.tableActions
                              }
                            >
                              <button
                                className={
                                  styles.uploadButton
                                }
                                type="button"
                                aria-expanded={
                                  isUploadOpen
                                }
                                aria-controls={`exam-results-upload-${exam.exam_id}`}
                                onClick={() =>
                                  toggleResultsUpload(
                                    exam
                                  )
                                }
                              >
                                {isUploadOpen
                                  ? "Close Upload"
                                  : "Upload Results"}
                              </button>

                              <Link
                                className={
                                  styles.analysisButton
                                }
                                to={`/exams/${exam.exam_id}/analysis`}
                              >
                                View Analysis
                              </Link>
                            </div>
                          </td>
                        </tr>

                        {isUploadOpen && (
                          <tr
                            id={`exam-results-upload-${exam.exam_id}`}
                            className={
                              styles.uploadRow
                            }
                          >
                            <td colSpan={8}>
                              <div
                                className={
                                  styles.inlineUpload
                                }
                              >
                                <ExamResultsUpload
                                  examId={
                                    exam.exam_id
                                  }
                                  examTitle={getExamTitle(
                                    exam
                                  )}
                                  offeringLabel={getOfferingLabel(
                                    exam
                                  )}
                                  onCancel={() =>
                                    setSelectedUploadExam(
                                      null
                                    )
                                  }
                                  onSuccess={(
                                    result
                                  ) =>
                                    handleUploadSuccess(
                                      result,
                                      exam
                                    )
                                  }
                                />
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </main>
  )
}