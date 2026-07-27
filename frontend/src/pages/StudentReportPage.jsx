import React, { useEffect, useMemo, useState } from "react";
import {
  NavLink,
  useParams,
  useSearchParams,
} from "react-router-dom";

import {
  downloadStudentReport,
  getOfferingReportAvailability,
  getStudentReport,
} from "../api/reports";
import { getBackendErrorMessage } from "../api/client";
import { useSetPageMeta } from "../components/Layout";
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


export default function StudentReportPage() {
  const { offeringId, studentId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const courseIdFromUrl = searchParams.get("courseId");
  const requestedExamId = searchParams.get("examId");

  const [availability, setAvailability] = useState(null);
  const [selectedExamId, setSelectedExamId] = useState("");
  const [report, setReport] = useState(null);
  const [anonymize, setAnonymize] = useState(false);
  const [includeAnswerKey, setIncludeAnswerKey] = useState(true);
  const [loadingAvailability, setLoadingAvailability] = useState(true);
  const [loadingReport, setLoadingReport] = useState(false);
  const [exporting, setExporting] = useState("");
  const [error, setError] = useState("");

  useSetPageMeta({ hideSidebar: true });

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

        const studentEntry = data.student_results.find(
          (entry) => String(entry.student_id) === String(studentId)
        );
        const examIds = studentEntry?.exam_ids?.map(String) ?? [];
        const requestedExists = examIds.includes(String(requestedExamId));
        const nextExamId = requestedExists
          ? String(requestedExamId)
          : examIds[0] || "";

        setSelectedExamId(nextExamId);
        if (nextExamId && String(requestedExamId) !== nextExamId) {
          const next = new URLSearchParams(searchParams);
          next.set("examId", nextExamId);
          if (!next.get("courseId") && data.course_id) {
            next.set("courseId", String(data.course_id));
          }
          setSearchParams(next, { replace: true });
        }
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offeringId, studentId, requestedExamId, setSearchParams]);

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
          studentId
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
  }, [selectedExamId, studentId]);

  const courseId =
    courseIdFromUrl || availability?.course_id || report?.context?.course_id;
  const reportsUrl = `/offerings/${offeringId}/reports?courseId=${courseId}${
    selectedExamId ? `&examId=${selectedExamId}` : ""
  }`;
  const courseUrl = courseId
    ? `/courses/${courseId}?offering=${offeringId}`
    : "/courses";

  function handleExamChange(event) {
    const examId = event.target.value;
    setSelectedExamId(examId);
    const next = new URLSearchParams(searchParams);
    next.set("examId", examId);
    if (courseId) next.set("courseId", String(courseId));
    setSearchParams(next);
  }

  async function handleExport(format) {
    setExporting(format);
    setError("");
    try {
      await downloadStudentReport({
        examId: selectedExamId,
        studentId,
        format,
        anonymize,
        includeAnswerKey,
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

  return (
    <main className={styles.page}>
      <nav className={styles.breadcrumb} aria-label="Breadcrumb">
        <NavLink to="/courses" className={styles.breadcrumbLink}>
          Courses
        </NavLink>
        <span className={styles.breadcrumbSeparator}>{">"}</span>
        <NavLink to={courseUrl} className={styles.breadcrumbLink}>
          {availability
            ? `${availability.term} ${availability.year} · Section ${availability.section}`
            : "Course offering"}
        </NavLink>
        <span className={styles.breadcrumbSeparator}>{">"}</span>
        <NavLink to={reportsUrl} className={styles.breadcrumbLink}>
          Student Reports
        </NavLink>
        <span className={styles.breadcrumbSeparator}>{">"}</span>
        <span className={styles.breadcrumbCurrent}>
          {report
            ? `${report.student.first_name} ${report.student.last_name}`
            : "Student"}
        </span>
      </nav>

      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Individual report preview</p>
          <h1>
            {report
              ? `${report.student.first_name} ${report.student.last_name}`
              : "Student Report"}
          </h1>
          <p>
            Student information, exam performance, topic breakdown, answers,
            and cohort item statistics.
          </p>
        </div>

        {availableStudentExams.length > 0 && (
          <label className={styles.examField}>
            <span>Exam</span>
            <select value={selectedExamId} onChange={handleExamChange}>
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
          <NavLink className={styles.primaryButton} to={reportsUrl}>
            Return to all reports
          </NavLink>
        </section>
      ) : loadingReport ? (
        <p className={styles.loading}>Building report preview…</p>
      ) : report ? (
        <>
          <section className={styles.identityCard}>
            <div>
              <span>Student number</span>
              <strong>{report.student.student_number}</strong>
            </div>
            <div>
              <span>Email</span>
              <strong>{report.student.email || "Not provided"}</strong>
            </div>
            <div>
              <span>Exam</span>
              <strong>{report.context.exam_title}</strong>
            </div>
            <div>
              <span>Variant</span>
              <strong>
                {report.student.variant_label}
                {report.student.generation_id
                  ? ` · Generation ${report.student.generation_id}`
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
                  onChange={(event) =>
                    setAnonymize(event.target.checked)
                  }
                />
                Anonymize export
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
              <span>Score</span>
              <strong>
                {Number(report.performance.total_score).toFixed(2)} /{" "}
                {Number(report.performance.total_marks).toFixed(2)}
              </strong>
            </article>
            <article className={styles.summaryCard}>
              <span>Percentage</span>
              <strong>{percent(report.performance.percentage)}</strong>
            </article>
            <article className={styles.summaryCard}>
              <span>Percentile</span>
              <strong>{percent(report.performance.percentile)}</strong>
            </article>
            <article className={styles.summaryCard}>
              <span>Cohort mean</span>
              <strong>{percent(report.cohort.mean_percentage)}</strong>
            </article>
            <article className={styles.summaryCard}>
              <span>Cohort median</span>
              <strong>{percent(report.cohort.median_percentage)}</strong>
            </article>
            <article className={styles.summaryCard}>
              <span>Population SD</span>
              <strong>
                {report.cohort.population_sd === null
                  ? "Unavailable"
                  : Number(report.cohort.population_sd).toFixed(2)}
              </strong>
            </article>
          </section>

          <section className={styles.reportCard}>
            <div className={styles.cardHeader}>
              <div>
                <h2>Topic Breakdown</h2>
                <p>
                  Topic values use current question tags and topic metadata.
                </p>
              </div>
            </div>
            {report.topics.length ? (
              <div className={styles.tableScroll}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Topic</th>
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
                No topic metadata is available.
              </p>
            )}
          </section>

          <section className={styles.reportCard}>
            <div className={styles.cardHeader}>
              <div>
                <h2>Question-Level Report</h2>
                <p>
                  Item difficulty is the cohort correct rate. Point-biserial
                  and discrimination are cohort-level item statistics.
                </p>
              </div>
            </div>

            <div className={styles.tableScroll}>
              <table className={styles.questionTable}>
                <thead>
                  <tr>
                    <th>Question</th>
                    <th>Topic</th>
                    <th>Selected answer</th>
                    <th>Correct answer</th>
                    <th>Result</th>
                    <th>Marks</th>
                    <th>Item difficulty</th>
                    <th>Point-biserial</th>
                    <th>Discrimination</th>
                  </tr>
                </thead>
                <tbody>
                  {report.questions.map((question) => (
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
                        {Number(question.marks_awarded).toFixed(2)} /{" "}
                        {Number(question.marks_possible).toFixed(2)}
                      </td>
                      <td>{metric(question.item_difficulty)}</td>
                      <td title={question.point_biserial_unavailable_reason || ""}>
                        {metric(question.point_biserial)}
                      </td>
                      <td
                        title={
                          question.discrimination_unavailable_reason || ""
                        }
                      >
                        {metric(question.discrimination_index)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </main>
  );
}
