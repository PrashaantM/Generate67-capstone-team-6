import React, { useEffect, useMemo, useState } from "react";
import {
  NavLink,
  useParams,
  useSearchParams,
} from "react-router-dom";

import {
  downloadBulkStudentReports,
  downloadStudentReport,
  getExamReportOverview,
  getOfferingReportAvailability,
} from "../api/reports";
import { getBackendErrorMessage } from "../api/client";
import { useSetPageMeta } from "../components/Layout";
import styles from "./StudentReportsPage.module.css";


function formatPercentage(value) {
  if (value === null || value === undefined) return "Unavailable";
  return `${Number(value).toFixed(2)}%`;
}


function formatMetric(value) {
  if (value === null || value === undefined) return "Unavailable";
  return Number(value).toFixed(2);
}


function fullName(student) {
  return `${student.first_name} ${student.last_name}`.trim();
}


export default function StudentReportsPage() {
  const { offeringId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const courseIdFromUrl = searchParams.get("courseId");
  const requestedExamId = searchParams.get("examId");

  const [availability, setAvailability] = useState(null);
  const [overview, setOverview] = useState(null);
  const [selectedExamId, setSelectedExamId] = useState("");
  const [selectedStudentIds, setSelectedStudentIds] = useState(
    () => new Set()
  );
  const [anonymize, setAnonymize] = useState(false);
  const [includeAnswerKey, setIncludeAnswerKey] = useState(true);
  const [loadingAvailability, setLoadingAvailability] = useState(true);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [exportingKey, setExportingKey] = useState("");
  const [error, setError] = useState("");

  useSetPageMeta({ hideSidebar: true });

  useEffect(() => {
    let active = true;

    async function loadAvailability() {
      setLoadingAvailability(true);
      setError("");
      try {
        const data = await getOfferingReportAvailability(offeringId);
        if (!active) return;
        setAvailability(data);

        const requestedExists = data.exams.some(
          (exam) => String(exam.exam_id) === String(requestedExamId)
        );
        const nextExamId = requestedExists
          ? String(requestedExamId)
          : data.exams[0]
            ? String(data.exams[0].exam_id)
            : "";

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
            "Unable to load student report availability."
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
    // searchParams is intentionally read only for initial context.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offeringId, requestedExamId, setSearchParams]);

  useEffect(() => {
    let active = true;
    if (!selectedExamId) {
      setOverview(null);
      return () => {
        active = false;
      };
    }

    async function loadOverview() {
      setLoadingOverview(true);
      setError("");
      setSelectedStudentIds(new Set());
      try {
        const data = await getExamReportOverview(selectedExamId);
        if (active) setOverview(data);
      } catch (err) {
        if (!active) return;
        setOverview(null);
        setError(
          getBackendErrorMessage(err, "Unable to load the exam report.")
        );
      } finally {
        if (active) setLoadingOverview(false);
      }
    }

    loadOverview();
    return () => {
      active = false;
    };
  }, [selectedExamId]);

  const students = overview?.students ?? [];
  const allSelected =
    students.length > 0 && selectedStudentIds.size === students.length;

  const selectedIds = useMemo(
    () => [...selectedStudentIds],
    [selectedStudentIds]
  );

  const courseId =
    courseIdFromUrl || availability?.course_id || overview?.context?.course_id;
  const courseReturnUrl = courseId
    ? `/courses/${courseId}?offering=${offeringId}`
    : "/courses";

  function handleExamChange(event) {
    const examId = event.target.value;
    setSelectedExamId(examId);
    const next = new URLSearchParams(searchParams);
    if (examId) next.set("examId", examId);
    else next.delete("examId");
    if (courseId) next.set("courseId", String(courseId));
    setSearchParams(next);
  }

  function toggleStudent(studentId) {
    setSelectedStudentIds((previous) => {
      const next = new Set(previous);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  }

  function toggleAll() {
    setSelectedStudentIds(
      allSelected
        ? new Set()
        : new Set(students.map((student) => student.student_id))
    );
  }

  async function exportOne(student, format) {
    const key = `${student.student_id}-${format}`;
    setExportingKey(key);
    setError("");
    try {
      await downloadStudentReport({
        examId: selectedExamId,
        studentId: student.student_id,
        format,
        anonymize,
        includeAnswerKey,
      });
    } catch (err) {
      setError(
        getBackendErrorMessage(
          err,
          `Unable to export ${fullName(student)}'s report.`
        )
      );
    } finally {
      setExportingKey("");
    }
  }

  async function exportBulk(format) {
    const key = `bulk-${format}`;
    setExportingKey(key);
    setError("");
    try {
      await downloadBulkStudentReports({
        examId: selectedExamId,
        studentIds:
          selectedIds.length > 0
            ? selectedIds
            : students.map((student) => student.student_id),
        format,
        anonymize,
        includeAnswerKey,
      });
    } catch (err) {
      setError(
        getBackendErrorMessage(err, "Unable to export student reports.")
      );
    } finally {
      setExportingKey("");
    }
  }

  if (loadingAvailability) {
    return <p className={styles.loading}>Loading student reports…</p>;
  }

  return (
    <main className={styles.page}>
      <nav className={styles.breadcrumb} aria-label="Breadcrumb">
        <NavLink to="/courses" className={styles.breadcrumbLink}>
          Courses
        </NavLink>
        <span className={styles.breadcrumbSeparator}>{">"}</span>
        <NavLink to={courseReturnUrl} className={styles.breadcrumbLink}>
          {availability
            ? `${availability.term} ${availability.year} · Section ${availability.section}`
            : "Course offering"}
        </NavLink>
        <span className={styles.breadcrumbSeparator}>{">"}</span>
        <span className={styles.breadcrumbCurrent}>Student Reports</span>
      </nav>

      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Student-level reporting</p>
          <h1>Student Reports & Export</h1>
          <p>
            Preview individual performance, compare it with the selected exam
            cohort, and export one or several reports.
          </p>
        </div>

        {availability?.exams?.length > 0 && (
          <label className={styles.examField}>
            <span>Exam</span>
            <select value={selectedExamId} onChange={handleExamChange}>
              {availability.exams.map((exam) => (
                <option key={exam.exam_id} value={exam.exam_id}>
                  {exam.exam_title} · {exam.result_count} result
                  {exam.result_count === 1 ? "" : "s"}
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

      {!availability?.exams?.length ? (
        <section className={styles.emptyCard}>
          <h2>No processed results yet</h2>
          <p>
            Upload and process results for an exam in this offering before
            opening student reports.
          </p>
        </section>
      ) : loadingOverview ? (
        <p className={styles.loading}>Loading report preview…</p>
      ) : overview ? (
        <>
          <section className={styles.summaryGrid} aria-label="Cohort summary">
            <article className={styles.summaryCard}>
              <span>Students</span>
              <strong>{overview.cohort.student_count}</strong>
            </article>
            <article className={styles.summaryCard}>
              <span>Mean</span>
              <strong>
                {formatPercentage(overview.cohort.mean_percentage)}
              </strong>
            </article>
            <article className={styles.summaryCard}>
              <span>Median</span>
              <strong>
                {formatPercentage(overview.cohort.median_percentage)}
              </strong>
            </article>
            <article className={styles.summaryCard}>
              <span>Population SD</span>
              <strong>{formatMetric(overview.cohort.population_sd)}</strong>
            </article>
            <article className={styles.summaryCard}>
              <span>Range</span>
              <strong>
                {overview.cohort.min_percentage === null
                  ? "Unavailable"
                  : `${formatPercentage(
                      overview.cohort.min_percentage
                    )} – ${formatPercentage(
                      overview.cohort.max_percentage
                    )}`}
              </strong>
            </article>
          </section>

          <section className={styles.reportCard}>
            <div className={styles.cardHeader}>
              <div>
                <h2>Student Roster</h2>
                <p>
                  {overview.context.course_code} · {overview.context.term}{" "}
                  {overview.context.year} · Section{" "}
                  {overview.context.section}
                </p>
              </div>

              <div className={styles.exportOptions}>
                <label>
                  <input
                    type="checkbox"
                    checked={anonymize}
                    onChange={(event) =>
                      setAnonymize(event.target.checked)
                    }
                  />
                  Anonymize exports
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
            </div>

            <div className={styles.bulkBar}>
              <span>
                {selectedIds.length > 0
                  ? `${selectedIds.length} selected`
                  : "No selection — export buttons include all students"}
              </span>
              <div className={styles.bulkButtons}>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => exportBulk("csv")}
                  disabled={
                    students.length === 0 || Boolean(exportingKey)
                  }
                >
                  {exportingKey === "bulk-csv"
                    ? "Exporting…"
                    : selectedIds.length
                      ? "Export selected CSV"
                      : "Export all CSV"}
                </button>
                <button
                  type="button"
                  className={styles.primaryButton}
                  onClick={() => exportBulk("pdf")}
                  disabled={
                    students.length === 0 || Boolean(exportingKey)
                  }
                >
                  {exportingKey === "bulk-pdf"
                    ? "Exporting…"
                    : selectedIds.length
                      ? "Export selected PDF"
                      : "Export all PDF"}
                </button>
              </div>
            </div>

            <div className={styles.tableScroll}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th className={styles.checkboxCell}>
                      <input
                        type="checkbox"
                        aria-label="Select all student reports"
                        checked={allSelected}
                        ref={(element) => {
                          if (element) {
                            element.indeterminate =
                              selectedStudentIds.size > 0 && !allSelected;
                          }
                        }}
                        onChange={toggleAll}
                      />
                    </th>
                    <th>Student</th>
                    <th>Student #</th>
                    <th>Score</th>
                    <th>Percentage</th>
                    <th>Percentile</th>
                    <th>Variant</th>
                    <th className={styles.actionsHeader}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((student) => (
                    <tr key={student.student_exam_result_id}>
                      <td className={styles.checkboxCell}>
                        <input
                          type="checkbox"
                          aria-label={`Select report for ${fullName(student)}`}
                          checked={selectedStudentIds.has(
                            student.student_id
                          )}
                          onChange={() =>
                            toggleStudent(student.student_id)
                          }
                        />
                      </td>
                      <td>
                        <strong>{fullName(student)}</strong>
                        <span className={styles.studentEmail}>
                          {student.email || "No email"}
                        </span>
                      </td>
                      <td>{student.student_number}</td>
                      <td>
                        {Number(student.total_score).toFixed(2)} /{" "}
                        {Number(overview.context.total_marks).toFixed(2)}
                      </td>
                      <td>{formatPercentage(student.percentage)}</td>
                      <td>{formatPercentage(student.percentile)}</td>
                      <td>
                        {student.variant_label}
                        {student.generation_id
                          ? ` · Gen ${student.generation_id}`
                          : ""}
                      </td>
                      <td>
                        <div className={styles.rowActions}>
                          <NavLink
                            className={styles.viewButton}
                            to={`/offerings/${offeringId}/reports/students/${student.student_id}?courseId=${courseId}&examId=${selectedExamId}`}
                          >
                            View report
                          </NavLink>
                          <button
                            type="button"
                            className={styles.exportButton}
                            onClick={() => exportOne(student, "pdf")}
                            disabled={Boolean(exportingKey)}
                          >
                            {exportingKey ===
                            `${student.student_id}-pdf`
                              ? "Exporting…"
                              : "Export PDF"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {students.length === 0 && (
              <p className={styles.tableEmpty}>
                No processed student results are available for this exam.
              </p>
            )}
          </section>
        </>
      ) : null}
    </main>
  );
}
