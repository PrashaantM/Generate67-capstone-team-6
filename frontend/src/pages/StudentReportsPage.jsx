import React, { useEffect, useMemo, useState } from "react";
import {
  NavLink,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";

import {
  fetchBulkStudentReportsExport,
  fetchStudentReportExport,
  getExamReportOverview,
  getOfferingReportAvailability,
  getReportFilterOptions,
} from "../api/reports";
import { getBackendErrorMessage } from "../api/client";
import { useSetPageMeta } from "../components/Layout";
import Breadcrumbs from "../components/common/Breadcrumbs";
import ReportExportPreviewModal from "../components/reports/ReportExportPreviewModal";
import StudentReportPage from "./StudentReportPage";
import styles from "./StudentReportsPage.module.css";
import analysisStyles from "./ExamAnalysisPage.module.css";

function formatPercentage(value) {
  if (value === null || value === undefined) return "Unavailable";
  return `${Number(value).toFixed(2)}%`;
}

function formatMetric(value) {
  if (value === null || value === undefined) return "Unavailable";
  return Number(value).toFixed(2);
}

function studentIdentity(student, anonymize = false) {
  if (anonymize) {
    return student.anonymous_id || "Anonymous student";
  }

  const name = `${student.first_name || ""} ${student.last_name || ""}`.trim();
  return name || student.anonymous_id || "Student";
}

function clampPercentage(value) {
  return Math.min(100, Math.max(0, Number(value) || 0));
}

function getDistributionAxis(largestBand) {
  const safeMaximum = Math.max(1, Number(largestBand) || 0);
  const roughStep = safeMaximum / 5;
  const magnitude = 10 ** Math.floor(Math.log10(roughStep));
  const normalizedStep = roughStep / magnitude;
  const stepMultiplier =
    normalizedStep > 5
      ? 10
      : normalizedStep > 2
        ? 5
        : normalizedStep > 1
          ? 2
          : 1;

  const step = Math.max(1, stepMultiplier * magnitude);
  const axisMaximum = Math.max(
    step,
    Math.ceil(safeMaximum / step) * step
  );
  const ticks = [];

  for (let value = 0; value <= axisMaximum; value += step) {
    ticks.push(Number(value.toFixed(6)));
  }

  return { axisMaximum, ticks };
}

function HelpPopover({ label, children }) {
  return (
    <span className={styles.helpPopover}>
      <button
        type="button"
        className={styles.helpButton}
        aria-label={label}
      >
        ?
      </button>

      <span className={styles.helpContent}>
        {children || label}
      </span>
    </span>
  );
}

function isPercentageInScoreBand(value, band) {
  const percentage = clampPercentage(value);

  return (
    percentage >= band.lower &&
    percentage < band.upperExclusive
  );
}

function buildScoreDistribution(students) {
  const bands = Array.from(
    { length: 10 },
    (_, index) => ({
      lower: index * 10,
      upper: index === 9 ? 100 : index * 10 + 9,
      upperExclusive: index === 9 ? 101 : (index + 1) * 10,
      count: 0,
    })
  );

  students.forEach((student) => {
    const band = bands.find((candidate) =>
      isPercentageInScoreBand(student.percentage, candidate)
    );

    if (band) {
      band.count += 1;
    }
  });

  return bands;
}

function compareText(left, right) {
  return String(left ?? "").localeCompare(
    String(right ?? ""),
    undefined,
    {
      numeric: true,
      sensitivity: "base",
    }
  );
}

function compareNumber(left, right) {
  const leftNumber = Number(left);
  const rightNumber = Number(right);

  if (
    Number.isFinite(leftNumber) &&
    Number.isFinite(rightNumber)
  ) {
    return leftNumber - rightNumber;
  }

  return compareText(left, right);
}

function SortableHeader({
  label,
  sortKey,
  activeSortKey,
  direction,
  onSort,
}) {
  const isActive = activeSortKey === sortKey;

  const nextDirection =
    isActive && direction === "asc"
      ? "descending"
      : "ascending";

  const indicator = isActive
    ? direction === "asc"
      ? "↑"
      : "↓"
    : "↕";

  return (
    <th
      aria-sort={
        isActive
          ? direction === "asc"
            ? "ascending"
            : "descending"
          : "none"
      }
    >
      <button
        type="button"
        className={styles.sortButton}
        onClick={() => onSort(sortKey)}
        aria-label={`Sort by ${label} ${nextDirection}`}
      >
        {label}
        <span aria-hidden="true">{indicator}</span>
      </button>
    </th>
  );
}

// `offeringId`/`courseId` props let this page be embedded directly inside
// the Courses Dashboard workspace (Section 2), where it isn't mounted at
// its own /offerings/:offeringId/reports route so useParams() has nothing
// to read. Standalone route usage is unaffected — the props simply fall
// back to the route/search params it already relied on.
export default function StudentReportsPage({
  offeringId: offeringIdProp,
  courseId: courseIdProp,
  examId: examIdProp,
  embedded = false,
  onContextChange,
  selectedStudent = null,
  onOpenStudent,
  onCloseStudent,
} = {}) {
  const params = useParams();

  const offeringId =
    offeringIdProp ?? params.offeringId;

  const navigate = useNavigate();

  const [searchParams, setSearchParams] = useSearchParams();

  const courseIdFromUrl =
    courseIdProp ?? searchParams.get("courseId");

  const requestedExamId =
    examIdProp ??
    (embedded ? null : searchParams.get("examId"));

  const [availability, setAvailability] = useState(null);
  const [filterOptions, setFilterOptions] = useState(null);
  const [overview, setOverview] = useState(null);
  const [selectedExamId, setSelectedExamId] = useState("");
  const [selectedStudentIds, setSelectedStudentIds] = useState(
    () => new Set()
  );
  const [anonymize, setAnonymize] = useState(false);
  const [includeAnswerKey, setIncludeAnswerKey] = useState(true);
  const [studentGroupMode, setStudentGroupMode] = useState("all");
  const [selectedScoreBand, setSelectedScoreBand] = useState(null);
  const [hoveredScoreBand, setHoveredScoreBand] = useState(null);
  const [sortConfig, setSortConfig] = useState({
    key: null,
    direction: "asc",
  });
  const [loadingAvailability, setLoadingAvailability] = useState(true);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [exportingKey, setExportingKey] = useState("");
  const [exportPreview, setExportPreview] = useState(null);
  const [error, setError] = useState("");

  useSetPageMeta(
    { hideSidebar: true },
    !embedded
  );

  useEffect(() => {
    let active = true;

    async function loadAvailability() {
      setLoadingAvailability(true);
      setError("");

      try {
        const [data, filters] = await Promise.all([
          getOfferingReportAvailability(offeringId),
          getReportFilterOptions(),
        ]);

        if (!active) return;

        setAvailability(data);
        setFilterOptions(filters);
      } catch (err) {
        if (!active) return;

        setAvailability(null);
        setFilterOptions(null);
        setSelectedExamId("");

        setError(
          getBackendErrorMessage(
            err,
            "Unable to load student report availability."
          )
        );
      } finally {
        if (active) {
          setLoadingAvailability(false);
        }
      }
    }

    loadAvailability();

    return () => {
      active = false;
    };
  }, [offeringId]);

  useEffect(() => {
    if (!availability) return;

    const requestedExists = availability.exams.some(
      (exam) =>
        String(exam.exam_id) ===
        String(requestedExamId)
    );

    const nextExamId = requestedExists
      ? String(requestedExamId)
      : availability.exams[0]
        ? String(availability.exams[0].exam_id)
        : "";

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

      if (
        !next.get("courseId") &&
        availability.course_id
      ) {
        next.set(
          "courseId",
          String(availability.course_id)
        );
      }

      setSearchParams(next, { replace: true });
    }
  }, [
    availability,
    requestedExamId,
    searchParams,
    setSearchParams,
    embedded,
  ]);

  useEffect(() => {
    setSelectedStudentIds(new Set());
    setStudentGroupMode("all");
    setSelectedScoreBand(null);
    setSortConfig({
      key: null,
      direction: "asc",
    });
  }, [selectedExamId]);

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
      setOverview(null);

      try {
        const data = await getExamReportOverview(
          selectedExamId,
          { anonymize }
        );

        if (active) {
          setOverview(data);
        }
      } catch (err) {
        if (!active) return;

        setOverview(null);

        setError(
          getBackendErrorMessage(
            err,
            "Unable to load the exam report."
          )
        );
      } finally {
        if (active) {
          setLoadingOverview(false);
        }
      }
    }

    loadOverview();

    return () => {
      active = false;
    };
  }, [selectedExamId, anonymize]);

  const students = overview?.students ?? [];

  const selectedIds = useMemo(
    () => [...selectedStudentIds],
    [selectedStudentIds]
  );

  const reportableOfferings = useMemo(() => {
    const options = [
      ...(filterOptions?.offerings ?? []),
    ];

    if (
      availability &&
      !options.some(
        (offering) =>
          String(offering.offering_id) ===
          String(availability.offering_id)
      )
    ) {
      options.unshift({
        offering_id: availability.offering_id,
        course_id: availability.course_id,
        course_code: availability.course_code,
        course_name: availability.course_name,
        term: availability.term,
        year: availability.year,
        section: availability.section,
        exams: availability.exams ?? [],
      });
    }

    return options;
  }, [
    availability,
    filterOptions,
  ]);

  const courseOptions = useMemo(() => {
    const unique = new Map();

    reportableOfferings.forEach((offering) => {
      unique.set(
        String(offering.course_id),
        {
          course_id: offering.course_id,
          course_code: offering.course_code,
          course_name: offering.course_name,
        }
      );
    });

    return [...unique.values()];
  }, [reportableOfferings]);

  const selectedCourseId = String(
    availability?.course_id ?? ""
  );

  const yearOptions = useMemo(
    () =>
      [
        ...new Set(
          reportableOfferings
            .filter(
              (offering) =>
                String(offering.course_id) ===
                selectedCourseId
            )
            .map((offering) =>
              Number(offering.year)
            )
        ),
      ].sort((left, right) => right - left),
    [
      reportableOfferings,
      selectedCourseId,
    ]
  );

  const selectedYear = String(
    availability?.year ?? ""
  );

  const offeringOptions = useMemo(
    () =>
      reportableOfferings.filter(
        (offering) =>
          String(offering.course_id) ===
            selectedCourseId &&
          String(offering.year) === selectedYear
      ),
    [
      reportableOfferings,
      selectedCourseId,
      selectedYear,
    ]
  );

  const groupedStudents = useMemo(
    () =>
      studentGroupMode === "selected"
        ? students.filter((student) =>
            selectedStudentIds.has(student.student_id)
          )
        : students,
    [
      studentGroupMode,
      students,
      selectedStudentIds,
    ]
  );

  const visibleStudents = useMemo(
    () =>
      selectedScoreBand
        ? groupedStudents.filter((student) =>
            isPercentageInScoreBand(
              student.percentage,
              selectedScoreBand
            )
          )
        : groupedStudents,
    [
      groupedStudents,
      selectedScoreBand,
    ]
  );

  const sortedVisibleStudents = useMemo(() => {
    const next = [...visibleStudents];

    if (!sortConfig.key) {
      return next;
    }

    const direction =
      sortConfig.direction === "asc" ? 1 : -1;

    next.sort((left, right) => {
      let comparison = 0;

      switch (sortConfig.key) {
        case "student":
          comparison = compareText(
            studentIdentity(left, anonymize),
            studentIdentity(right, anonymize)
          );
          break;

        case "student_number":
          comparison = compareNumber(
            left.student_number,
            right.student_number
          );
          break;

        case "score":
          comparison = compareNumber(
            left.total_score,
            right.total_score
          );
          break;

        case "percentage":
          comparison = compareNumber(
            left.percentage,
            right.percentage
          );
          break;

        case "percentile":
          comparison = compareNumber(
            left.percentile,
            right.percentile
          );
          break;

        case "variant":
          comparison = compareText(
            left.variant_label,
            right.variant_label
          );

          if (comparison === 0) {
            comparison = compareNumber(
              left.generation_id,
              right.generation_id
            );
          }

          break;

        default:
          comparison = 0;
      }

      if (comparison === 0) {
        comparison = compareNumber(
          left.student_id,
          right.student_id
        );
      }

      return comparison * direction;
    });

    return next;
  }, [
    anonymize,
    sortConfig,
    visibleStudents,
  ]);

  const visibleStudentIds = useMemo(
    () =>
      visibleStudents.map(
        (student) => student.student_id
      ),
    [visibleStudents]
  );

  const allSelected =
    visibleStudentIds.length > 0 &&
    visibleStudentIds.every((studentId) =>
      selectedStudentIds.has(studentId)
    );

  const scoreDistribution = useMemo(
    () => buildScoreDistribution(students),
    [students]
  );

  const distributionSummary = useMemo(() => {
    const largestBand = Math.max(
      1,
      ...scoreDistribution.map((band) => band.count)
    );

    const meanValue =
      overview?.cohort?.mean_percentage;

    const medianValue =
      overview?.cohort?.median_percentage;

    const hasMean =
      meanValue !== null &&
      meanValue !== undefined &&
      Number.isFinite(Number(meanValue));

    const hasMedian =
      medianValue !== null &&
      medianValue !== undefined &&
      Number.isFinite(Number(medianValue));

    const atOrAboveMean = hasMean
      ? students.filter(
          (student) =>
            Number(student.percentage) >=
            Number(meanValue)
        ).length
      : null;

    return {
      largestBand,
      meanPosition: hasMean
        ? clampPercentage(meanValue)
        : null,
      medianPosition: hasMedian
        ? clampPercentage(medianValue)
        : null,
      atOrAboveMean,
      belowMean:
        atOrAboveMean === null
          ? null
          : students.length - atOrAboveMean,
      mostPopulatedBand: scoreDistribution.reduce(
        (current, band) =>
          band.count > current.count ? band : current,
        scoreDistribution[0]
      ),
    };
  }, [
    overview?.cohort?.mean_percentage,
    overview?.cohort?.median_percentage,
    scoreDistribution,
    students,
  ]);

  const {
    largestBand: largestDistributionBand,
    meanPosition,
    medianPosition,
    atOrAboveMean: atOrAboveMeanCount,
    belowMean: belowMeanCount,
    mostPopulatedBand,
  } = distributionSummary;

  const distributionChart = {
    width: 1600,
    height: 420,
    plotLeft: 116,
    plotRight: 34,
    plotTop: 54,
    plotBottom: 94,
  };

  const distributionPlotWidth =
    distributionChart.width -
    distributionChart.plotLeft -
    distributionChart.plotRight;

  const distributionPlotHeight =
    distributionChart.height -
    distributionChart.plotTop -
    distributionChart.plotBottom;

  const {
    axisMaximum: distributionAxisMaximum,
    ticks: distributionTicks,
  } = getDistributionAxis(
    largestDistributionBand
  );

  const courseId =
    courseIdFromUrl ||
    availability?.course_id ||
    overview?.context?.course_id;

  const courseReturnUrl =
    courseId
      ? `/?course=${courseId}`
      : "/";

  useEffect(() => {
    if (
      studentGroupMode === "selected" &&
      selectedIds.length === 0
    ) {
      setStudentGroupMode("all");
    }
  }, [
    selectedIds.length,
    studentGroupMode,
  ]);

  function activateOffering(nextOffering) {
    if (!nextOffering) return;

    const nextExamId =
      nextOffering.exams?.[0]?.exam_id ?? null;

    if (
      embedded &&
      onContextChange
    ) {
      setAvailability(null);
      setOverview(null);
      setSelectedExamId("");

      onContextChange({
        courseId: nextOffering.course_id,
        offeringId: nextOffering.offering_id,
        examId: nextExamId,
      });

      return;
    }

    const next = new URLSearchParams();

    next.set(
      "courseId",
      String(nextOffering.course_id)
    );

    if (nextExamId) {
      next.set(
        "examId",
        String(nextExamId)
      );
    }

    navigate(
      `/offerings/${nextOffering.offering_id}/reports?${next.toString()}`
    );
  }

  function handleCourseChange(event) {
    const nextCourseId = event.target.value;

    const candidates = reportableOfferings.filter(
      (offering) =>
        String(offering.course_id) === nextCourseId &&
        (offering.exams?.length ?? 0) > 0
    );

    const preferred =
      candidates.find(
        (offering) =>
          String(offering.year) === selectedYear
      ) ?? candidates[0];

    activateOffering(preferred);
  }

  function handleYearChange(event) {
    const nextYear = event.target.value;

    const preferred = reportableOfferings.find(
      (offering) =>
        String(offering.course_id) === selectedCourseId &&
        String(offering.year) === nextYear &&
        (offering.exams?.length ?? 0) > 0
    );

    activateOffering(preferred);
  }

  function handleOfferingChange(event) {
    const preferred = reportableOfferings.find(
      (offering) =>
        String(offering.offering_id) ===
        event.target.value
    );

    activateOffering(preferred);
  }

  function handleExamChange(event) {
    const examId = event.target.value;

    setSelectedExamId(examId);

    if (!embedded) {
      const next = new URLSearchParams(searchParams);

      if (examId) {
        next.set("examId", examId);
      } else {
        next.delete("examId");
      }

      if (courseId) {
        next.set(
          "courseId",
          String(courseId)
        );
      }

      setSearchParams(next);
    }
  }

  function handleScoreBandClick(band) {
    if (band.count === 0) {
      return;
    }

    setSelectedScoreBand((current) =>
      current?.lower === band.lower
        ? null
        : band
    );
  }

  function handleSort(sortKey) {
    setSortConfig((current) => ({
      key: sortKey,
      direction:
        current.key === sortKey &&
        current.direction === "asc"
          ? "desc"
          : "asc",
    }));
  }

  function toggleStudent(studentId) {
    setSelectedStudentIds((previous) => {
      const next = new Set(previous);

      if (next.has(studentId)) {
        next.delete(studentId);
      } else {
        next.add(studentId);
      }

      return next;
    });
  }

  function toggleAll() {
    setSelectedStudentIds((previous) => {
      const next = new Set(previous);

      if (allSelected) {
        visibleStudentIds.forEach((studentId) =>
          next.delete(studentId)
        );
      } else {
        visibleStudentIds.forEach((studentId) =>
          next.add(studentId)
        );
      }

      return next;
    });
  }

  async function exportOne(student, format) {
    const key =
      `${student.student_id}-${format}`;

    setExportingKey(key);
    setError("");

    try {
      const file = await fetchStudentReportExport({
        examId: selectedExamId,
        studentId: student.student_id,
        format,
        anonymize,
        includeAnswerKey,
      });

      setExportPreview({
        ...file,
        details: [
          {
            label: "Scope",
            value: "Individual report",
          },
          {
            label: "Student",
            value: studentIdentity(student, anonymize),
          },
          {
            label: "Exam",
            value:
              overview?.context?.exam_title ||
              selectedExamId,
          },
          {
            label: "Anonymized",
            value: anonymize ? "Yes" : "No",
          },
          {
            label: "Answer key",
            value: includeAnswerKey
              ? "Included"
              : "Excluded",
          },
        ],
      });
    } catch (err) {
      setError(
        getBackendErrorMessage(
          err,
          `Unable to export ${studentIdentity(student, anonymize)}'s report.`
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
      const studentIds =
        selectedIds.length > 0
          ? selectedIds
          : visibleStudents.map(
              (student) => student.student_id
            );

      const file =
        await fetchBulkStudentReportsExport({
          examId: selectedExamId,
          studentIds,
          format,
          anonymize,
          includeAnswerKey,
        });

      setExportPreview({
        ...file,
        details: [
          {
            label: "Scope",
            value:
              selectedIds.length > 0
                ? "Selected students"
                : selectedScoreBand
                  ? "Filtered students"
                  : "All students",
          },
          {
            label: "Students",
            value: studentIds.length,
          },
          {
            label: "Exam",
            value:
              overview?.context?.exam_title ||
              selectedExamId,
          },
          {
            label: "Anonymized",
            value: anonymize ? "Yes" : "No",
          },
          {
            label: "Answer key",
            value: includeAnswerKey
              ? "Included"
              : "Excluded",
          },
        ],
      });
    } catch (err) {
      setError(
        getBackendErrorMessage(
          err,
          "Unable to export student reports."
        )
      );
    } finally {
      setExportingKey("");
    }
  }

  if (loadingAvailability) {
    return (
      <p className={styles.loading}>
        Loading student reports…
      </p>
    );
  }

  if (
    embedded &&
    selectedStudent?.studentId
  ) {
    return (
      <StudentReportPage
        embedded
        offeringId={offeringId}
        studentId={selectedStudent.studentId}
        courseId={courseId}
        examId={
          examIdProp ?? selectedExamId
        }
        initialAnonymize={anonymize}
        onExamChange={
          examIdProp == null
            ? setSelectedExamId
            : undefined
        }
        onReturn={onCloseStudent}
      />
    );
  }

  return (
    <main className={styles.page}>
      {!embedded && (
        <Breadcrumbs
          items={[
            {
              label: "Courses",
              to: "/",
            },
            {
              label: availability
                ? `${availability.term} ${availability.year} · Section ${availability.section}`
                : "Course offering",
              to: courseReturnUrl,
            },
            {
              label: "Student Reports",
            },
          ]}
        />
      )}

      {!embedded && (
        <header className={styles.header}>
          <div>
            <p className={styles.eyebrow}>
              Student-level reporting
            </p>

            <h1>
              Student Reports & Export
            </h1>
          </div>
        </header>
      )}

      {availability &&
        !(
          embedded &&
          examIdProp != null
        ) && (
          <section
            className={styles.contextToolbar}
            aria-label="Report filters"
          >
            <label className={styles.contextField}>
              <span>Course</span>

              <select
                aria-label="Course"
                value={selectedCourseId}
                onChange={handleCourseChange}
              >
                {courseOptions.map((course) => (
                  <option
                    key={course.course_id}
                    value={course.course_id}
                    title={`${course.course_code} · ${course.course_name}`}
                  >
                    {course.course_code}
                  </option>
                ))}
              </select>
            </label>

            <label className={styles.contextField}>
              <span>Year</span>

              <select
                aria-label="Year"
                value={selectedYear}
                onChange={handleYearChange}
              >
                {yearOptions.map((year) => (
                  <option
                    key={year}
                    value={year}
                  >
                    {year}
                  </option>
                ))}
              </select>
            </label>

            <label className={styles.contextField}>
              <span>Offering</span>

              <select
                aria-label="Offering"
                value={String(
                  availability.offering_id
                )}
                onChange={handleOfferingChange}
              >
                {offeringOptions.map((offering) => (
                  <option
                    key={offering.offering_id}
                    value={offering.offering_id}
                  >
                    {offering.term} · {offering.section}
                  </option>
                ))}
              </select>
            </label>

            <label className={styles.contextField}>
              <span>Exam</span>

              <select
                aria-label="Exam"
                value={selectedExamId}
                onChange={handleExamChange}
                disabled={
                  !availability.exams?.length
                }
              >
                {!availability.exams?.length && (
                  <option value="">
                    No processed exams
                  </option>
                )}

                {availability.exams.map((exam) => (
                  <option
                    key={exam.exam_id}
                    value={exam.exam_id}
                  >
                    {exam.exam_title} · {exam.result_count}
                  </option>
                ))}
              </select>
            </label>

            <label className={styles.contextField}>
              <span>Student group</span>

              <select
                aria-label="Student group"
                value={studentGroupMode}
                onChange={(event) =>
                  setStudentGroupMode(
                    event.target.value
                  )
                }
              >
                <option value="all">
                  All processed
                </option>

                <option
                  value="selected"
                  disabled={
                    selectedIds.length === 0
                  }
                >
                  Selected ({selectedIds.length})
                </option>
              </select>
            </label>
          </section>
        )}

      {error && (
        <p
          className={styles.error}
          role="alert"
        >
          {error}
        </p>
      )}

      {!availability?.exams?.length ? (
        <section className={styles.emptyCard}>
          <h2>
            No processed results yet
          </h2>

          <p>
            Upload and process results for an exam in this offering before
            opening student reports.
          </p>
        </section>
      ) : loadingOverview ? (
        <p className={styles.loading}>
          Loading report preview…
        </p>
      ) : overview ? (
        <>
          <section
            className={styles.summaryGrid}
            aria-label="Cohort summary"
          >
            <article className={styles.summaryCard}>
              <strong>
                {overview.cohort.student_count}
              </strong>
              <span>Students</span>
            </article>

            <article className={styles.summaryCard}>
              <strong>
                {formatPercentage(
                  overview.cohort.mean_percentage
                )}
              </strong>
              <span>Mean</span>
            </article>

            <article className={styles.summaryCard}>
              <strong>
                {formatPercentage(
                  overview.cohort.median_percentage
                )}
              </strong>
              <span>Median</span>
            </article>

            <article className={styles.summaryCard}>
              <strong>
                {formatMetric(
                  overview.cohort.population_sd
                )}
              </strong>
              <span>Population SD</span>
            </article>

            <article
              className={`${styles.summaryCard} ${styles.rangeSummaryCard}`}
            >
              <strong>
                {overview.cohort.min_percentage === null
                  ? "Unavailable"
                  : `${formatPercentage(
                      overview.cohort.min_percentage
                    )} – ${formatPercentage(
                      overview.cohort.max_percentage
                    )}`}
              </strong>
              <span>Range</span>
            </article>
          </section>

          <section
            className={
              embedded
                ? `${styles.visualCard} ${analysisStyles.analyticsQuadrant} ${analysisStyles.analyticsQuadrantWide}`
                : styles.visualCard
            }
            aria-labelledby="cohort-distribution-title"
          >
            <div className={styles.visualHeader}>
              <div>
                <div className={styles.headingWithHelp}>
                  <h2 id="cohort-distribution-title">
                    Cohort Score Distribution
                  </h2>

                  <HelpPopover label="About the cohort score distribution">
                    The vertical axis shows the number of students in each
                    ten-point percentage band. Select a bar to filter the
                    roster to that score range. A Show all scores button
                    appears above the chart to remove the filter. Mean and
                    median always use the complete processed cohort.
                  </HelpPopover>
                </div>

                <p className={styles.visualDescription}>
                  Select a score band to focus the roster while cohort
                  statistics remain based on all processed results.
                </p>
              </div>

              <div className={styles.visualActions}>
                {selectedScoreBand && (
                  <>
                    <span className={styles.activeScoreBand}>
                      Showing {selectedScoreBand.lower}–
                      {selectedScoreBand.upper}%
                    </span>

                    <button
                      type="button"
                      className={styles.clearScoreFilter}
                      onClick={() =>
                        setSelectedScoreBand(null)
                      }
                    >
                      ← Show all scores
                    </button>
                  </>
                )}

                <span className={styles.cohortSize}>
                  {overview.cohort.student_count} students
                </span>
              </div>
            </div>

            <div className={styles.chartSurface}>
              <div className={styles.chartMeta}>
                <span className={styles.chartMetaLabel}>
                  Student count by score band
                </span>

                <div
                  className={styles.chartLegend}
                  aria-label="Cohort reference values"
                >
                  {meanPosition !== null && (
                    <span className={styles.legendItem}>
                      <span
                        className={`${styles.legendLine} ${styles.legendMean}`}
                        aria-hidden="true"
                      />
                      Mean{" "}
                      {formatPercentage(
                        overview.cohort.mean_percentage
                      )}
                    </span>
                  )}

                  {medianPosition !== null && (
                    <span className={styles.legendItem}>
                      <span
                        className={`${styles.legendLine} ${styles.legendMedian}`}
                        aria-hidden="true"
                      />
                      Median{" "}
                      {formatPercentage(
                        overview.cohort.median_percentage
                      )}
                    </span>
                  )}
                </div>
              </div>

              <div className={styles.chartViewport}>
                <svg
                  className={styles.distributionSvg}
                  viewBox={`0 0 ${distributionChart.width} ${distributionChart.height}`}
                  role="img"
                  aria-label={`Cohort score distribution chart for ${overview.cohort.student_count} students`}
                >
                  <text
                    className={styles.svgYAxisTitle}
                    x={28}
                    y={
                      distributionChart.plotTop +
                      distributionPlotHeight / 2
                    }
                    textAnchor="middle"
                    transform={`rotate(-90 28 ${
                      distributionChart.plotTop +
                      distributionPlotHeight / 2
                    })`}
                  >
                    Students
                  </text>

                  {scoreDistribution.map((band, index) => {
                    const bandWidth =
                      distributionPlotWidth /
                      scoreDistribution.length;

                    const isActive =
                      selectedScoreBand?.lower ===
                      band.lower;

                    const isHovered =
                      hoveredScoreBand ===
                      band.lower;

                    const highlightState =
                      isActive
                        ? "active"
                        : isHovered
                          ? "hover"
                          : null;

                    if (!highlightState) {
                      return null;
                    }

                    return (
                      <rect
                        key={`highlight-${band.lower}`}
                        className={`${styles.svgBandHighlight} ${
                          isActive
                            ? styles.svgBandHighlightActive
                            : styles.svgBandHighlightHover
                        }`}
                        x={
                          distributionChart.plotLeft +
                          index * bandWidth +
                          6
                        }
                        y={distributionChart.plotTop}
                        width={bandWidth - 12}
                        height={distributionPlotHeight}
                        rx={10}
                        data-testid={`score-band-highlight-${band.lower}`}
                        data-state={highlightState}
                        aria-hidden="true"
                      />
                    );
                  })}

                  {distributionTicks.map((tick) => {
                    const y =
                      distributionChart.plotTop +
                      distributionPlotHeight -
                      (tick /
                        distributionAxisMaximum) *
                        distributionPlotHeight;

                    return (
                      <g key={tick}>
                        <line
                          className={styles.svgGridLine}
                          x1={distributionChart.plotLeft}
                          x2={
                            distributionChart.width -
                            distributionChart.plotRight
                          }
                          y1={y}
                          y2={y}
                        />

                        <text
                          className={styles.svgYAxisTick}
                          x={
                            distributionChart.plotLeft -
                            22
                          }
                          y={y + 6}
                          textAnchor="end"
                        >
                          {tick}
                        </text>
                      </g>
                    );
                  })}

                  {Array.from({
                    length:
                      scoreDistribution.length + 1,
                  }).map((_, boundaryIndex) => {
                    const bandWidth =
                      distributionPlotWidth /
                      scoreDistribution.length;

                    const x =
                      distributionChart.plotLeft +
                      boundaryIndex * bandWidth;

                    return (
                      <line
                        key={`vertical-grid-${boundaryIndex}`}
                        className={
                          styles.svgVerticalGridLine
                        }
                        x1={x}
                        x2={x}
                        y1={distributionChart.plotTop}
                        y2={
                          distributionChart.plotTop +
                          distributionPlotHeight
                        }
                      />
                    );
                  })}

                  <line
                    className={styles.svgAxisLine}
                    x1={distributionChart.plotLeft}
                    x2={
                      distributionChart.width -
                      distributionChart.plotRight
                    }
                    y1={
                      distributionChart.plotTop +
                      distributionPlotHeight
                    }
                    y2={
                      distributionChart.plotTop +
                      distributionPlotHeight
                    }
                  />

                  {scoreDistribution.map((band, index) => {
                    const label =
                      `${band.lower}–${band.upper}%`;

                    const bandWidth =
                      distributionPlotWidth /
                      scoreDistribution.length;

                    const isActive =
                      selectedScoreBand?.lower ===
                      band.lower;

                    const selectedBandInset = 6;

                    const barWidth =
                      isActive
                        ? bandWidth -
                          selectedBandInset * 2
                        : Math.max(
                            42,
                            bandWidth - 48
                          );

                    const barX =
                      distributionChart.plotLeft +
                      index * bandWidth +
                      (isActive
                        ? selectedBandInset
                        : (bandWidth - barWidth) / 2);

                    const barHeight =
                      band.count === 0
                        ? 0
                        : Math.max(
                            14,
                            (band.count /
                              distributionAxisMaximum) *
                              distributionPlotHeight
                          );

                    const barY =
                      distributionChart.plotTop +
                      distributionPlotHeight -
                      barHeight;

                    const labelX =
                      distributionChart.plotLeft +
                      index * bandWidth +
                      bandWidth / 2;

                    return (
                      <g key={band.lower}>
                        {band.count > 0 && (
                          <>
                            <rect
                              className={`${styles.svgBar} ${
                                isActive
                                  ? styles.svgBarActive
                                  : ""
                              }`}
                              x={barX}
                              y={barY}
                              width={barWidth}
                              height={barHeight}
                              rx={8}
                              data-testid={
                                isActive
                                  ? "active-score-band-bar"
                                  : undefined
                              }
                            />

                            <text
                              className={styles.svgBarValue}
                              x={labelX}
                              y={barY - 12}
                              textAnchor="middle"
                            >
                              {band.count}
                            </text>
                          </>
                        )}

                        <text
                          className={`${styles.svgXAxisLabel} ${
                            isActive
                              ? styles.svgXAxisLabelActive
                              : ""
                          }`}
                          x={labelX}
                          y={
                            distributionChart.height -
                            48
                          }
                          textAnchor="middle"
                        >
                          {label}
                        </text>
                      </g>
                    );
                  })}

                  {meanPosition !== null && (
                    <>
                      <line
                        className={
                          styles.svgReferenceHalo
                        }
                        x1={
                          distributionChart.plotLeft +
                          (meanPosition / 100) *
                            distributionPlotWidth
                        }
                        x2={
                          distributionChart.plotLeft +
                          (meanPosition / 100) *
                            distributionPlotWidth
                        }
                        y1={distributionChart.plotTop}
                        y2={
                          distributionChart.plotTop +
                          distributionPlotHeight
                        }
                        aria-hidden="true"
                      />

                      <line
                        className={`${styles.svgReferenceLine} ${styles.svgMeanLine}`}
                        x1={
                          distributionChart.plotLeft +
                          (meanPosition / 100) *
                            distributionPlotWidth
                        }
                        x2={
                          distributionChart.plotLeft +
                          (meanPosition / 100) *
                            distributionPlotWidth
                        }
                        y1={distributionChart.plotTop}
                        y2={
                          distributionChart.plotTop +
                          distributionPlotHeight
                        }
                        data-testid="mean-reference-marker"
                        data-position={meanPosition}
                      />
                    </>
                  )}

                  {medianPosition !== null && (
                    <>
                      <line
                        className={`${styles.svgReferenceHalo} ${styles.svgMedianHalo}`}
                        x1={
                          distributionChart.plotLeft +
                          (medianPosition / 100) *
                            distributionPlotWidth
                        }
                        x2={
                          distributionChart.plotLeft +
                          (medianPosition / 100) *
                            distributionPlotWidth
                        }
                        y1={distributionChart.plotTop}
                        y2={
                          distributionChart.plotTop +
                          distributionPlotHeight
                        }
                        aria-hidden="true"
                      />

                      <line
                        className={`${styles.svgReferenceLine} ${styles.svgMedianLine}`}
                        x1={
                          distributionChart.plotLeft +
                          (medianPosition / 100) *
                            distributionPlotWidth
                        }
                        x2={
                          distributionChart.plotLeft +
                          (medianPosition / 100) *
                            distributionPlotWidth
                        }
                        y1={distributionChart.plotTop}
                        y2={
                          distributionChart.plotTop +
                          distributionPlotHeight
                        }
                        data-testid="median-reference-marker"
                        data-position={medianPosition}
                      />
                    </>
                  )}

                  <text
                    className={styles.svgXAxisTitle}
                    x={distributionChart.width / 2}
                    y={distributionChart.height - 14}
                    textAnchor="middle"
                  >
                    Score band (%)
                  </text>
                </svg>

                <div
                  className={styles.histogramHitGrid}
                  role="group"
                  aria-label={`Cohort score distribution for ${overview.cohort.student_count} students. Mean ${formatPercentage(overview.cohort.mean_percentage)} and median ${formatPercentage(overview.cohort.median_percentage)}.`}
                  style={{
                    left: `${
                      (distributionChart.plotLeft /
                        distributionChart.width) *
                      100
                    }%`,
                    right: `${
                      (distributionChart.plotRight /
                        distributionChart.width) *
                      100
                    }%`,
                    top: `${
                      (distributionChart.plotTop /
                        distributionChart.height) *
                      100
                    }%`,
                    bottom: `${
                      (distributionChart.plotBottom /
                        distributionChart.height) *
                      100
                    }%`,
                  }}
                >
                  {scoreDistribution.map((band) => {
                    const label =
                      `${band.lower}–${band.upper}%`;

                    const studentLabel =
                      band.count === 1
                        ? "1 student"
                        : `${band.count} students`;

                    const isActive =
                      selectedScoreBand?.lower ===
                      band.lower;

                    return (
                      <button
                        type="button"
                        className={
                          styles.histogramHitButton
                        }
                        key={band.lower}
                        onClick={() =>
                          handleScoreBandClick(band)
                        }
                        onMouseEnter={() =>
                          setHoveredScoreBand(
                            band.lower
                          )
                        }
                        onMouseLeave={() =>
                          setHoveredScoreBand(null)
                        }
                        onFocus={() =>
                          setHoveredScoreBand(
                            band.lower
                          )
                        }
                        onBlur={() =>
                          setHoveredScoreBand(null)
                        }
                        disabled={band.count === 0}
                        aria-pressed={isActive}
                        aria-label={`${label}: ${studentLabel}. ${
                          isActive
                            ? "Remove this score filter"
                            : "Filter roster to this score band"
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            <div className={styles.distributionInsights}>
              {atOrAboveMeanCount !== null && (
                <div>
                  <span>
                    At or above mean
                  </span>
                  <strong>
                    {atOrAboveMeanCount}
                  </strong>
                </div>
              )}

              {belowMeanCount !== null && (
                <div>
                  <span>
                    Below mean
                  </span>
                  <strong>
                    {belowMeanCount}
                  </strong>
                </div>
              )}

              <div>
                <span>
                  Most populated band
                </span>
                <strong>
                  {mostPopulatedBand.lower}–
                  {mostPopulatedBand.upper}%
                </strong>
              </div>
            </div>
          </section>

          <section
            className={
              embedded
                ? `${styles.reportCard} ${analysisStyles.analyticsQuadrant} ${analysisStyles.analyticsQuadrantWide}`
                : styles.reportCard
            }
          >
            <div className={styles.cardHeader}>
              <div>
                <h2>
                  Student Roster
                </h2>

                <p>
                  {overview.context.course_code} ·{" "}
                  {overview.context.term}{" "}
                  {overview.context.year} · Section{" "}
                  {overview.context.section}
                </p>
              </div>

              <div className={styles.exportOptions}>
                <label>
                  <input
                    type="checkbox"
                    checked={anonymize}
                    onChange={(event) => {
                      setOverview(null);
                      setExportPreview(null);
                      setError("");
                      setSortConfig({
                        key: null,
                        direction: "asc",
                      });
                      setAnonymize(event.target.checked);
                    }}
                  />
                  Anonymize reports & exports
                </label>

                <label>
                  <input
                    type="checkbox"
                    checked={includeAnswerKey}
                    onChange={(event) =>
                      setIncludeAnswerKey(
                        event.target.checked
                      )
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
                  : selectedScoreBand
                    ? `${visibleStudents.length} students in the selected score band`
                    : "No selection — export buttons include all students"}
              </span>

              <div className={styles.bulkButtons}>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() =>
                    exportBulk("csv")
                  }
                  disabled={
                    students.length === 0 ||
                    Boolean(exportingKey)
                  }
                >
                  {exportingKey === "bulk-csv"
                    ? "Exporting…"
                    : selectedIds.length
                      ? "Export selected CSV"
                      : selectedScoreBand
                        ? "Export filtered CSV"
                        : "Export all CSV"}
                </button>

                <button
                  type="button"
                  className={styles.primaryButton}
                  onClick={() =>
                    exportBulk("pdf")
                  }
                  disabled={
                    students.length === 0 ||
                    Boolean(exportingKey)
                  }
                >
                  {exportingKey === "bulk-pdf"
                    ? "Exporting…"
                    : selectedIds.length
                      ? "Export selected PDF"
                      : selectedScoreBand
                        ? "Export filtered PDF"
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
                              selectedStudentIds.size >
                                0 &&
                              !allSelected;
                          }
                        }}
                        onChange={toggleAll}
                      />
                    </th>

                    <SortableHeader
                      label={anonymize ? "Anonymous ID" : "Student"}
                      sortKey="student"
                      activeSortKey={sortConfig.key}
                      direction={sortConfig.direction}
                      onSort={handleSort}
                    />

                    {!anonymize && (
                      <SortableHeader
                        label="Student #"
                        sortKey="student_number"
                        activeSortKey={sortConfig.key}
                        direction={sortConfig.direction}
                        onSort={handleSort}
                      />
                    )}

                    <SortableHeader
                      label="Score"
                      sortKey="score"
                      activeSortKey={sortConfig.key}
                      direction={sortConfig.direction}
                      onSort={handleSort}
                    />

                    <SortableHeader
                      label="Percentage"
                      sortKey="percentage"
                      activeSortKey={sortConfig.key}
                      direction={sortConfig.direction}
                      onSort={handleSort}
                    />

                    <SortableHeader
                      label="Percentile"
                      sortKey="percentile"
                      activeSortKey={sortConfig.key}
                      direction={sortConfig.direction}
                      onSort={handleSort}
                    />

                    <SortableHeader
                      label="Exam version"
                      sortKey="variant"
                      activeSortKey={sortConfig.key}
                      direction={sortConfig.direction}
                      onSort={handleSort}
                    />

                    <th className={styles.actionsHeader}>
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {sortedVisibleStudents.map((student) => (
                    <tr
                      key={
                        student.student_exam_result_id
                      }
                    >
                      <td className={styles.checkboxCell}>
                        <input
                          type="checkbox"
                          aria-label={`Select report for ${studentIdentity(
                            student,
                            anonymize
                          )}`}
                          checked={selectedStudentIds.has(
                            student.student_id
                          )}
                          onChange={() =>
                            toggleStudent(
                              student.student_id
                            )
                          }
                        />
                      </td>

                      <td>
                        <strong>
                          {studentIdentity(student, anonymize)}
                        </strong>

                        {!anonymize && (
                          <span className={styles.studentEmail}>
                            {student.email || "No email"}
                          </span>
                        )}
                      </td>

                      {!anonymize && (
                        <td>
                          {student.student_number}
                        </td>
                      )}

                      <td>
                        {Number(
                          student.total_score
                        ).toFixed(2)}{" "}
                        /{" "}
                        {Number(
                          overview.context.total_marks
                        ).toFixed(2)}
                      </td>

                      <td>
                        {formatPercentage(
                          student.percentage
                        )}
                      </td>

                      <td>
                        {formatPercentage(
                          student.percentile
                        )}
                      </td>

                      <td>
                        Version {student.variant_label}
                        {student.generation_id
                          ? ` · Batch ${student.generation_id}`
                          : ""}
                      </td>

                      <td>
                        <div className={styles.rowActions}>
                          {embedded ? (
                            <button
                              type="button"
                              className={styles.viewButton}
                              onClick={() =>
                                onOpenStudent?.({
                                  studentId:
                                    student.student_id,
                                  name: studentIdentity(student, anonymize),
                                })
                              }
                            >
                              View report
                            </button>
                          ) : (
                            <NavLink
                              className={styles.viewButton}
                              to={`/offerings/${offeringId}/reports/students/${student.student_id}?courseId=${courseId}&examId=${selectedExamId}`}
                            >
                              View report
                            </NavLink>
                          )}

                          <button
                            type="button"
                            className={styles.exportButton}
                            onClick={() =>
                              exportOne(
                                student,
                                "pdf"
                              )
                            }
                            disabled={Boolean(
                              exportingKey
                            )}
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

            {visibleStudents.length === 0 && (
              <p className={styles.tableEmpty}>
                {students.length === 0
                  ? "No processed student results are available for this exam."
                  : selectedScoreBand
                    ? "No students match the selected score band and student group."
                    : "No students are in the selected report group."}
              </p>
            )}
          </section>
        </>
      ) : null}

      <ReportExportPreviewModal
        preview={exportPreview}
        onClose={() =>
          setExportPreview(null)
        }
      />
    </main>
  );
}
