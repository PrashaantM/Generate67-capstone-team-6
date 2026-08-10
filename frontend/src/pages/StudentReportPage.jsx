import React, { useEffect, useMemo, useState } from "react";
import {
  NavLink,
  useParams,
  useSearchParams,
} from "react-router-dom";

import {
  fetchStudentReportExport,
  getOfferingReportAvailability,
  getStudentReport,
} from "../api/reports";
import { getBackendErrorMessage } from "../api/client";
import { useSetPageMeta } from "../components/Layout";
import Breadcrumbs from "../components/common/Breadcrumbs";
import ReportExportPreviewModal from "../components/reports/ReportExportPreviewModal";
import styles from "./StudentReportPage.module.css";


function percent(value) {
  if (value === null || value === undefined) return "Unavailable";
  return `${Number(value).toFixed(2)}%`;
}


function metric(value) {
  if (value === null || value === undefined) return "Unavailable";
  return Number(value).toFixed(4);
}


function answerText(answer) {
  if (!answer) return "No response";
  return `${answer.label} — ${answer.text}`;
}


function studentIdentity(student, anonymize = false) {
  if (anonymize) {
    return student.anonymous_id || "Anonymous student";
  }

  const name = `${student.first_name || ""} ${student.last_name || ""}`.trim();
  return name || student.anonymous_id || "Student";
}


function feedbackParts(question) {
  const parts = [];
  if (question.selected_answer?.feedback) {
    parts.push(question.selected_answer.feedback);
  }
  const general = question.is_correct
    ? question.general_feedback_correct
    : question.general_feedback_incorrect;
  if (general) {
    parts.push(general);
  }
  return parts;
}


function clampPercentage(value) {
  return Math.min(100, Math.max(0, Number(value) || 0));
}


function HelpPopover({ label, children }) {
  return (
    <details className={styles.helpPopover}>
      <summary aria-label={label} title={label}>
        ?
      </summary>
      <div className={styles.helpPopoverPanel} role="note">
        {children || label}
      </div>
    </details>
  );
}


function MetricValue({ value, unavailableReason }) {
  if (value === null || value === undefined) {
    return (
      <span
        className={styles.unavailableMetric}
        title={unavailableReason || "Metric unavailable"}
      >
        Unavailable
      </span>
    );
  }

  return metric(value);
}


function ComparisonBar({ label, value, emphasized = false }) {
  const safeValue = clampPercentage(value);

  return (
    <div className={styles.comparisonRow}>
      <div className={styles.comparisonLabel}>
        <span>{label}</span>
        <strong>{percent(value)}</strong>
      </div>
      <div className={styles.comparisonTrack}>
        <span
          className={`${styles.comparisonFill} ${
            emphasized ? styles.comparisonFillEmphasized : ""
          }`}
          style={{ width: `${safeValue}%` }}
        />
      </div>
    </div>
  );
}

function average(values) {
  if (!values.length) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}


function scalePosition(value, minimum, maximum) {
  if (value === null || value === undefined || maximum === minimum) return 0;
  return Math.min(
    100,
    Math.max(0, ((Number(value) - minimum) / (maximum - minimum)) * 100)
  );
}


function ItemMetricVisual({
  label,
  value,
  values,
  scaleMinimum,
  scaleMaximum,
  displayValue,
  scaleLabels,
  totalQuestions,
}) {
  const available = values.length;
  const rangeMinimum = available ? Math.min(...values) : null;
  const rangeMaximum = available ? Math.max(...values) : null;
  const rangeStart = scalePosition(
    rangeMinimum,
    scaleMinimum,
    scaleMaximum
  );
  const rangeEnd = scalePosition(
    rangeMaximum,
    scaleMinimum,
    scaleMaximum
  );
  const markerPosition = scalePosition(
    value,
    scaleMinimum,
    scaleMaximum
  );

  return (
    <article className={styles.itemMetricCard}>
      <span className={styles.itemMetricLabel}>{label}</span>
      <strong>
        {value === null || value === undefined
          ? "Unavailable"
          : displayValue(value)}
      </strong>
      <div className={styles.itemMetricScale} aria-hidden="true">
        {available > 0 && (
          <>
            <span
              className={styles.itemMetricRange}
              style={{
                left: `${rangeStart}%`,
                width: `${Math.max(2, rangeEnd - rangeStart)}%`,
              }}
            />
            <span
              className={styles.itemMetricMarker}
              style={{ left: `${markerPosition}%` }}
            />
          </>
        )}
      </div>
      <div className={styles.itemMetricScaleLabels}>
        <span>{scaleLabels[0]}</span>
        <span>{scaleLabels[1]}</span>
        <span>{scaleLabels[2]}</span>
      </div>
      <small>
        {available} of {totalQuestions} questions
      </small>
    </article>
  );
}



export default function StudentReportPage({
  offeringId: offeringIdProp,
  studentId: studentIdProp,
  courseId: courseIdProp,
  examId: examIdProp,
  embedded = false,
  initialAnonymize = false,
  onExamChange,
  onReturn,
} = {}) {
  const params = useParams();
  const offeringId = offeringIdProp ?? params.offeringId;
  const studentId = studentIdProp ?? params.studentId;
  const [searchParams, setSearchParams] = useSearchParams();
  const courseIdFromUrl = courseIdProp ?? searchParams.get("courseId");
  const requestedExamId = examIdProp ?? searchParams.get("examId");

  const [availability, setAvailability] = useState(null);
  const [selectedExamId, setSelectedExamId] = useState("");
  const [report, setReport] = useState(null);
  const [anonymize, setAnonymize] = useState(Boolean(initialAnonymize));
  const [includeAnswerKey, setIncludeAnswerKey] = useState(true);
  const [loadingAvailability, setLoadingAvailability] = useState(true);
  const [loadingReport, setLoadingReport] = useState(false);
  const [exporting, setExporting] = useState("");
  const [exportPreview, setExportPreview] = useState(null);
  const [error, setError] = useState("");

  useSetPageMeta({ hideSidebar: true }, !embedded);

  const studentExamIds = useMemo(() => {
    const mapping = availability?.student_results?.find(
      (entry) => String(entry.student_id) === String(studentId)
    );
    return mapping?.exam_ids?.map(String) ?? [];
  }, [availability, studentId]);

  const availableStudentExams = useMemo(
    () =>
      (availability?.exams ?? []).filter((exam) =>
        studentExamIds.includes(String(exam.exam_id))
      ),
    [availability, studentExamIds]
  );

  useEffect(() => {
    let active = true;

    async function loadAvailability() {
      setLoadingAvailability(true);
      setError("");
      try {
        const data = await getOfferingReportAvailability(offeringId);
        if (!active) return;
        setAvailability(data);
      } catch (err) {
        if (!active) return;
        setAvailability(null);
        setSelectedExamId("");
        setError(
          getBackendErrorMessage(
            err,
            "Unable to load this student's report availability."
          )
        );
      } finally {
        if (active) setLoadingAvailability(false);
      }
    }

    loadAvailability();
    return () => {
      active = false;
    };
  }, [offeringId, studentId]);

  useEffect(() => {
    if (!availability) return;

    const studentEntry = availability.student_results.find(
      (entry) => String(entry.student_id) === String(studentId)
    );
    const examIds = studentEntry?.exam_ids?.map(String) ?? [];
    const requestedExists = examIds.includes(String(requestedExamId));
    const nextExamId = requestedExists
      ? String(requestedExamId)
      : examIds[0] || "";

    setSelectedExamId((current) =>
      current === nextExamId ? current : nextExamId
    );

    if (
      !embedded &&
      nextExamId &&
      String(requestedExamId) !== nextExamId
    ) {
      const next = new URLSearchParams(searchParams);
      next.set("examId", nextExamId);
      if (!next.get("courseId") && availability.course_id) {
        next.set("courseId", String(availability.course_id));
      }
      setSearchParams(next, { replace: true });
    }
  }, [
    availability,
    requestedExamId,
    searchParams,
    setSearchParams,
    studentId,
    embedded,
  ]);

  useEffect(() => {
    let active = true;

    if (!selectedExamId) {
      setReport(null);
      return () => {
        active = false;
      };
    }

    async function loadReport() {
      setLoadingReport(true);
      setError("");
      try {
        const data = await getStudentReport(
          selectedExamId,
          studentId,
          { anonymize }
        );
        if (active) setReport(data);
      } catch (err) {
        if (!active) return;
        setReport(null);
        setError(
          getBackendErrorMessage(err, "Unable to load the student report.")
        );
      } finally {
        if (active) setLoadingReport(false);
      }
    }

    loadReport();
    return () => {
      active = false;
    };
  }, [selectedExamId, studentId, anonymize]);

  const correctQuestionCount =
    report?.questions?.filter((question) => question.is_correct).length ?? 0;
  const questionCount = report?.questions?.length ?? 0;
  const questionAccuracy =
    questionCount > 0 ? (correctQuestionCount / questionCount) * 100 : 0;
  const incorrectQuestionCount = questionCount - correctQuestionCount;
  const incorrectOutcomePercentage =
    questionCount > 0 ? 100 - questionAccuracy : 0;
  const itemDifficultyValues = (report?.questions ?? [])
    .map((question) => question.item_difficulty)
    .filter((value) => value !== null && value !== undefined)
    .map(Number);
  const pointBiserialValues = (report?.questions ?? [])
    .map((question) => question.point_biserial)
    .filter((value) => value !== null && value !== undefined)
    .map(Number);
  const discriminationValues = (report?.questions ?? [])
    .map((question) => question.discrimination_index)
    .filter((value) => value !== null && value !== undefined)
    .map(Number);
  const averageItemDifficulty = average(itemDifficultyValues);
  const averagePointBiserial = average(pointBiserialValues);
  const averageDiscrimination = average(discriminationValues);

  const courseId =
    courseIdFromUrl || availability?.course_id || report?.context?.course_id;
  const reportsUrl = `/offerings/${offeringId}/reports?courseId=${courseId}${
    selectedExamId ? `&examId=${selectedExamId}` : ""
  }`;
  const courseUrl = courseId ? `/?course=${courseId}` : "/";

  function handleExamChange(event) {
    const examId = event.target.value;
    setSelectedExamId(examId);

    if (embedded) {
      onExamChange?.(examId);
      return;
    }

    const next = new URLSearchParams(searchParams);
    next.set("examId", examId);
    if (courseId) next.set("courseId", String(courseId));
    setSearchParams(next);
  }

  async function handleExport(format) {
    setExporting(format);
    setError("");
    try {
      const file = await fetchStudentReportExport({
        examId: selectedExamId,
        studentId,
        format,
        anonymize,
        includeAnswerKey,
      });
      setExportPreview({
        ...file,
        details: [
          { label: "Student", value: report?.student
            ? studentIdentity(report.student, anonymize)
            : studentId },
          { label: "Exam", value: report?.context?.exam_title || selectedExamId },
          { label: "Anonymized", value: anonymize ? "Yes" : "No" },
          { label: "Answer key", value: includeAnswerKey ? "Included" : "Excluded" },
        ],
      });
    } catch (err) {
      setError(
        getBackendErrorMessage(err, "Unable to export the student report.")
      );
    } finally {
      setExporting("");
    }
  }

  if (loadingAvailability) {
    return <p className={styles.loading}>Loading student report…</p>;
  }

  const PageElement = embedded ? "section" : "main";

  return (
    <PageElement
      className={`${styles.page} ${embedded ? styles.embeddedPage : ""}`}
      aria-label={embedded ? "Individual student report" : undefined}
    >
      {!embedded && (
        <Breadcrumbs
        items={[
          { label: 'Courses', to: '/' },
          {
            label: availability
              ? `${availability.term} ${availability.year} · Section ${availability.section}`
              : 'Course offering',
            to: courseUrl,
          },
          { label: 'Student Reports', to: reportsUrl },
          {
            label: report
              ? studentIdentity(report.student, anonymize)
              : 'Student',
          },
          ]}
        />
      )}

      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Individual report preview</p>
          <h1>
            {report
              ? studentIdentity(report.student, anonymize)
              : "Student Report"}
          </h1>
        </div>

        {availableStudentExams.length > 0 &&
          !(embedded && examIdProp != null) && (
            <label className={styles.examField}>
              <span>Exam</span>
              <select
                value={selectedExamId}
                onChange={handleExamChange}
              >
                {availableStudentExams.map((exam) => (
                  <option key={exam.exam_id} value={exam.exam_id}>
                    {exam.exam_title}
                  </option>
                ))}
              </select>
            </label>
          )}
      </header>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      {availableStudentExams.length === 0 ? (
        <section className={styles.emptyCard}>
          <h2>No processed result for this student</h2>
          <p>
            This roster student does not currently have a reportable result
            for any exam in the selected offering.
          </p>
          {embedded ? (
            <button
              type="button"
              className={styles.primaryButton}
              onClick={onReturn}
            >
              Return to all reports
            </button>
          ) : (
            <NavLink className={styles.primaryButton} to={reportsUrl}>
              Return to all reports
            </NavLink>
          )}
        </section>
      ) : loadingReport ? (
        <p className={styles.loading}>Building report preview…</p>
      ) : report ? (
        <>
          <section className={styles.identityCard}>
            {anonymize ? (
              <div>
                <span>Anonymous ID</span>
                <strong>{report.student.anonymous_id}</strong>
              </div>
            ) : (
              <>
                <div>
                  <span>Student number</span>
                  <strong>{report.student.student_number || "Unavailable"}</strong>
                </div>
                <div>
                  <span>Email</span>
                  <strong>{report.student.email || "Not provided"}</strong>
                </div>
              </>
            )}
            <div>
              <span>Exam</span>
              <strong>{report.context.exam_title}</strong>
            </div>
            <div>
              <span>Exam version</span>
              <strong>
                Version {report.student.variant_label}
                {report.student.generation_id
                  ? ` · Batch ${report.student.generation_id}`
                  : ""}
              </strong>
            </div>
          </section>

          <section className={styles.exportCard}>
            <div className={styles.exportOptions}>
              <label>
                <input
                  type="checkbox"
                  checked={anonymize}
                  onChange={(event) => {
                    setReport(null);
                    setExportPreview(null);
                    setError("");
                    setAnonymize(event.target.checked);
                  }}
                />
                Anonymize report & export
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={includeAnswerKey}
                  onChange={(event) =>
                    setIncludeAnswerKey(event.target.checked)
                  }
                />
                Include answer key
              </label>
            </div>
            <div className={styles.exportButtons}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => handleExport("csv")}
                disabled={Boolean(exporting)}
              >
                {exporting === "csv" ? "Exporting…" : "Export CSV"}
              </button>
              <button
                type="button"
                className={styles.primaryButton}
                onClick={() => handleExport("pdf")}
                disabled={Boolean(exporting)}
              >
                {exporting === "pdf" ? "Exporting…" : "Export PDF"}
              </button>
            </div>
          </section>

          <section
            className={styles.summaryGrid}
            aria-label="Student performance summary"
          >
            <article className={styles.summaryCard}>
              <div className={styles.metricLabel}>
                <span>Score</span>
              </div>
              <strong>
                {Number(report.performance.total_score).toFixed(2)} /{" "}
                {Number(report.performance.total_marks).toFixed(2)}
              </strong>
            </article>
            <article className={styles.summaryCard}>
              <div className={styles.metricLabel}>
                <span>Percentage</span>
              </div>
              <strong>{percent(report.performance.percentage)}</strong>
            </article>
            <article className={styles.summaryCard}>
              <div className={styles.metricLabel}>
                <span>Percentile</span>
              </div>
              <strong>{percent(report.performance.percentile)}</strong>
            </article>
            <article className={styles.summaryCard}>
              <div className={styles.metricLabel}>
                <span>Cohort mean</span>
              </div>
              <strong>{percent(report.cohort.mean_percentage)}</strong>
            </article>
            <article className={styles.summaryCard}>
              <div className={styles.metricLabel}>
                <span>Cohort median</span>
              </div>
              <strong>{percent(report.cohort.median_percentage)}</strong>
            </article>
            <article className={styles.summaryCard}>
              <div className={styles.metricLabel}>
                <span>Population SD</span>
              </div>
              <strong>
                {report.cohort.population_sd === null
                  ? "Unavailable"
                  : Number(report.cohort.population_sd).toFixed(2)}
              </strong>
            </article>
          </section>

          <section className={styles.visualGrid}>
            <article className={styles.insightCard}>
              <div className={styles.visualHeader}>
                <h2>Performance Position</h2>
                <span className={styles.outcomeBadge}>
                  {correctQuestionCount} / {questionCount} correct
                </span>
              </div>

              <div className={styles.performanceVisual}>
                <div
                  className={styles.percentileDial}
                  style={{
                    "--progress": `${clampPercentage(
                      report.performance.percentile
                    ) * 3.6}deg`,
                  }}
                  role="img"
                  aria-label={`Percentile position ${percent(
                    report.performance.percentile
                  )}`}
                >
                  <div className={styles.percentileDialInner}>
                    <strong>{percent(report.performance.percentile)}</strong>
                    <span>Percentile</span>
                  </div>
                </div>

                <div className={styles.comparisonList}>
                  <ComparisonBar
                    label="Student"
                    value={report.performance.percentage}
                    emphasized
                  />
                  <ComparisonBar
                    label="Cohort mean"
                    value={report.cohort.mean_percentage}
                  />
                  <ComparisonBar
                    label="Cohort median"
                    value={report.cohort.median_percentage}
                  />
                  <div className={styles.accuracySummary}>
                    <span>Question accuracy</span>
                    <strong>{percent(questionAccuracy)}</strong>
                  </div>
                </div>
              </div>
            </article>

            <article className={styles.insightCard}>
              <div className={styles.visualHeader}>
                <h2>Label Performance</h2>
              </div>

              {report.topics.length ? (
                <div
                  className={styles.topicBars}
                  role="img"
                  aria-label="Label performance"
                >
                  {report.topics.map((topic) => (
                    <div className={styles.topicBarRow} key={topic.topic}>
                      <div className={styles.topicBarLabel}>
                        <span>{topic.topic}</span>
                        <strong>{percent(topic.percentage)}</strong>
                      </div>
                      <div className={styles.topicBarTrack}>
                        <span
                          className={styles.topicBarFill}
                          style={{
                            width: `${clampPercentage(topic.percentage)}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className={styles.compactEmpty}>
                  No label metadata is available.
                </p>
              )}
            </article>
          </section>

          <section
            className={styles.itemAnalysisCard}
            aria-labelledby="item-analysis-title"
          >
            <div className={styles.itemAnalysisHeader}>
              <div>
                <div className={styles.headingWithHelp}>
                  <h2 id="item-analysis-title">Item-Level Analysis</h2>
                  <HelpPopover label="About item-level analysis">
                    Item difficulty is the cohort correct rate for each
                    question. Point-biserial measures the relationship
                    between item correctness and total score.
                    Discrimination compares the upper and lower 27 percent
                    groups. The visual markers show the average and observed
                    range; the detailed table below shows every question.
                  </HelpPopover>
                </div>
              </div>
              <div className={styles.itemOutcomeSummary}>
                <strong>{correctQuestionCount}</strong>
                <span>correct</span>
                <strong>{incorrectQuestionCount}</strong>
                <span>incorrect</span>
              </div>
            </div>

            <div
              className={styles.outcomeTrack}
              role="img"
              aria-label={`${correctQuestionCount} correct and ${incorrectQuestionCount} incorrect answers`}
            >
              <span
                className={styles.outcomeCorrect}
                style={{ width: `${questionAccuracy}%` }}
              />
              <span
                className={styles.outcomeIncorrect}
                style={{ width: `${incorrectOutcomePercentage}%` }}
              />
            </div>

            <div className={styles.itemMetricGrid}>
              <ItemMetricVisual
                label="Average item difficulty"
                value={averageItemDifficulty}
                values={itemDifficultyValues}
                scaleMinimum={0}
                scaleMaximum={1}
                displayValue={(value) => percent(value * 100)}
                scaleLabels={["0%", "50%", "100%"]}
                totalQuestions={questionCount}
              />
              <ItemMetricVisual
                label="Average point-biserial"
                value={averagePointBiserial}
                values={pointBiserialValues}
                scaleMinimum={-1}
                scaleMaximum={1}
                displayValue={metric}
                scaleLabels={["-1", "0", "1"]}
                totalQuestions={questionCount}
              />
              <ItemMetricVisual
                label="Average discrimination"
                value={averageDiscrimination}
                values={discriminationValues}
                scaleMinimum={-1}
                scaleMaximum={1}
                displayValue={metric}
                scaleLabels={["-1", "0", "1"]}
                totalQuestions={questionCount}
              />
            </div>
          </section>

          <section className={styles.reportCard}>
            <div className={styles.cardHeader}>
              <h2>Detailed Item-Level Analysis</h2>
            </div>

            <div className={styles.tableScroll}>
              <table className={styles.questionTable}>
                <thead>
                  <tr>
                    <th>Question</th>
                    <th>Labels</th>
                    <th>Selected answer</th>
                    <th>Correct answer</th>
                    <th>Result</th>
                    <th>Feedback</th>
                    <th>Marks</th>
                    <th>
                      Item difficulty
                    </th>
                    <th>
                      Point-biserial
                    </th>
                    <th>
                      Discrimination
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {report.questions.map((question) => {
                    const feedback = feedbackParts(question);
                    return (
                    <tr key={question.exam_question_id}>
                      <td>
                        <strong>Q{question.question_number}</strong>
                        <span className={styles.questionText}>
                          {question.question_text}
                        </span>
                      </td>
                      <td>{question.topics.join(", ")}</td>
                      <td>{answerText(question.selected_answer)}</td>
                      <td>
                        {question.correct_answers
                          .map(answerText)
                          .join(" | ") || "Unavailable"}
                      </td>
                      <td>
                        <span
                          className={
                            question.is_correct
                              ? styles.correctBadge
                              : styles.incorrectBadge
                          }
                        >
                          {question.is_correct ? "Correct" : "Incorrect"}
                        </span>
                      </td>
                      <td>
                        {feedback.length > 0 ? (
                          feedback.map((text, index) => (
                            <span key={index} className={styles.feedbackLine}>
                              {text}
                            </span>
                          ))
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        {Number(question.marks_awarded).toFixed(2)} /{" "}
                        {Number(question.marks_possible).toFixed(2)}
                      </td>
                      <td>
                        <MetricValue value={question.item_difficulty} />
                      </td>
                      <td>
                        <MetricValue
                          value={question.point_biserial}
                          unavailableReason={
                            question.point_biserial_unavailable_reason
                          }
                        />
                      </td>
                      <td>
                        <MetricValue
                          value={question.discrimination_index}
                          unavailableReason={
                            question.discrimination_unavailable_reason
                          }
                        />
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className={styles.reportCard}>
            <div className={styles.cardHeader}>
              <h2>Label Breakdown</h2>
            </div>
            {report.topics.length ? (
              <div className={styles.tableScroll}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Labels</th>
                      <th>Correct</th>
                      <th>Questions</th>
                      <th>Marks</th>
                      <th>Percentage</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.topics.map((topic) => (
                      <tr key={topic.topic}>
                        <td>{topic.topic}</td>
                        <td>{topic.correct_count}</td>
                        <td>{topic.question_count}</td>
                        <td>
                          {Number(topic.marks_awarded).toFixed(2)} /{" "}
                          {Number(topic.marks_possible).toFixed(2)}
                        </td>
                        <td>{percent(topic.percentage)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className={styles.tableEmpty}>
                No label metadata is available.
              </p>
            )}
          </section>
        </>
      ) : null}

      <ReportExportPreviewModal
        preview={exportPreview}
        onClose={() => setExportPreview(null)}
      />
    </PageElement>
  );
}
