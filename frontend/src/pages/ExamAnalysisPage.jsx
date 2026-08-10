import React, {
  useEffect,
  useState,
  useRef,
  useLayoutEffect,
} from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  getCoursePerformance,
  getExamSimilarity,
  getExamSummary,
} from "../api/analysis";
import { getBackendErrorMessage } from "../api/client";
import { fetchExam } from "../api/exams";
import { removeExamResults } from "../api/results";
import { formatVariantDisplayLabel } from "../api/variants";
import {
  CoursePerformanceTrend,
  DifficultyDiscriminationScatter,
  ScoreHistogram,
  SimilarityOverview,
  VariantPerformanceChart,
} from "../components/analysis/AnalysisCharts";
import { useSetPageMeta } from "../components/Layout";
import Breadcrumbs from "../components/common/Breadcrumbs";
import Tooltip from "../components/common/Tooltip";
import styles from "./ExamAnalysisPage.module.css";
import Modal from "../components/common/Modal";
import StudentReportsPage from "./StudentReportsPage";
import ManualGradingPanel from "../components/exams/ManualGradingPanel";

const ANALYSIS_SECTIONS = [
  {
    id: "overview",
    label: "Overview",
  },
  {
    id: "scores",
    label: "Score Distribution",
  },
  {
    id: "questions",
    label: "Question Analysis",
  },
  {
    id: "variants",
    label: "Variant Performance",
  },
  {
    id: "similarity",
    label: "Question Similarity",
  },
  {
    id: "course-performance",
    label: "Course Performance Trend",
  },
];

function waitForRender() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(resolve);
    });
  });
}


function getSafeFilename(value) {
  return String(value || "exam")
    .trim()
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
}

/**
 * Whether a statistic was calculated at all.
 *
 * A question still being hand-graded comes back with its statistics null, and
 * null cannot be put through Number() to find that out: Number(null) is 0,
 * which is finite, so a question nobody had graded yet read as the hardest and
 * least discriminating one on the paper.
 */
function hasStatistic(value) {
  return (
    value !== null &&
    value !== undefined &&
    Number.isFinite(Number(value))
  );
}

const EXPORT_CAPTURE_WIDTH = 960;
const EXPORT_CAPTURE_SCALE = 1.5;

function getPdfPageLayout(pdf) {
  const pageWidth =
    pdf.internal.pageSize.getWidth();
  const pageHeight =
    pdf.internal.pageSize.getHeight();
  const margin = 10;
  const headerHeight = 20;
  const imageY = margin + headerHeight;

  return {
    pageWidth,
    pageHeight,
    margin,
    imageY,
    availableWidth:
      pageWidth - margin * 2,
    availableHeight:
      pageHeight - imageY - margin,
  };
}

function drawPdfPageChrome(
  pdf,
  {
    title,
    subtitle,
    pageNumber,
    totalPages,
  }
) {
  const {
    pageWidth,
    pageHeight,
    margin,
    availableWidth,
  } = getPdfPageLayout(pdf);

  const titleLines = pdf.splitTextToSize(
    title,
    availableWidth - 35
  );

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(13);
  pdf.setTextColor(15, 23, 42);
  pdf.text(
    titleLines,
    margin,
    margin + 5
  );

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8);
  pdf.setTextColor(100, 116, 139);
  pdf.text(
    subtitle,
    margin,
    margin + 15
  );
  pdf.text(
    `Page ${pageNumber} of ${totalPages}`,
    pageWidth - margin,
    margin + 15,
    {
      align: "right",
    }
  );
  pdf.text(
    "ExamForge analytics export",
    margin,
    pageHeight - 3
  );
}

function addOverviewSummaryPage(
  pdf,
  {
    summary,
    questionsToReview,
    title,
    subtitle,
    addPageBefore,
  }
) {
  if (addPageBefore) {
    pdf.addPage();
  }

  const {
    margin,
    imageY,
    availableWidth,
  } = getPdfPageLayout(pdf);

  const metrics = [
    {
      label: "Students",
      value: String(
        summary.student_count ?? 0
      ),
    },
    {
      label: "Average",
      value: formatScore(
        summary.average_percentage
      ),
    },
    {
      label: "Median",
      value: formatScore(
        summary.median_percentage
      ),
    },
    {
      label: "Standard Deviation",
      value: formatScore(
        summary.standard_deviation
      ),
    },
    {
      label: "Lowest",
      value: formatScore(
        summary.min_percentage
      ),
    },
    {
      label: "Highest",
      value: formatScore(
        summary.max_percentage
      ),
    },
    {
      label: "Questions to Review",
      value: String(
        questionsToReview ?? 0
      ),
    },
  ];

  const columns = 4;
  const gap = 5;
  const rowGap = 5;
  const cardWidth =
    (availableWidth -
      gap * (columns - 1)) /
    columns;
  const cardHeight = 32;
  const startY = imageY + 5;

  metrics.forEach(
    (metric, index) => {
      const column =
        index % columns;
      const row =
        Math.floor(
          index / columns
        );
      const x =
        margin +
        column *
          (cardWidth + gap);
      const y =
        startY +
        row *
          (cardHeight + rowGap);

      pdf.setFillColor(
        238,
        242,
        255
      );
      pdf.setDrawColor(
        99,
        102,
        241
      );
      pdf.setLineWidth(0.5);
      pdf.roundedRect(
        x,
        y,
        cardWidth,
        cardHeight,
        4,
        4,
        "FD"
      );

      pdf.setFont(
        "helvetica",
        "bold"
      );
      pdf.setFontSize(18);
      pdf.setTextColor(
        67,
        56,
        202
      );
      pdf.text(
        metric.value,
        x + cardWidth / 2,
        y + 14,
        {
          align: "center",
        }
      );

      pdf.setFontSize(9.5);
      pdf.setTextColor(
        71,
        85,
        105
      );
      pdf.text(
        metric.label,
        x + cardWidth / 2,
        y + 25,
        {
          align: "center",
        }
      );
    }
  );

  drawPdfPageChrome(
    pdf,
    {
      title,
      subtitle,
      pageNumber: 1,
      totalPages: 1,
    }
  );
}


function normalizePdfText(value) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractSimpleTableData(tableElement) {
  if (!tableElement) {
    return { headers: [], rows: [] };
  }

  const headers = Array.from(
    tableElement.querySelectorAll("thead th")
  ).map((cell) =>
    normalizePdfText(cell.textContent)
  );

  const rows = Array.from(
    tableElement.querySelectorAll("tbody > tr")
  ).map((row) =>
    Array.from(row.children).map((cell) =>
      normalizePdfText(cell.textContent)
    )
  );

  return { headers, rows };
}

function extractSimilarityTableData(tableElement) {
  if (!tableElement) {
    return { headers: [], rows: [] };
  }

  const headers = [
    "Question",
    "Similarity",
    "Variant Performance",
  ];

  const rows = Array.from(
    tableElement.querySelectorAll("tbody > tr")
  ).map((row) => {
    const cells = Array.from(row.children);

    const variantLines = Array.from(
      cells[2]?.querySelectorAll(
        `.${styles.variantList} > span`
      ) ?? []
    ).map((card) => {
      const label = normalizePdfText(
        card.querySelector("strong")?.textContent
      );
      const detail = normalizePdfText(
        card.querySelector(":scope > span")?.textContent
      );
      const count = normalizePdfText(
        card.querySelector("small")?.textContent
      );

      return [label, detail, count]
        .filter(Boolean)
        .join(" — ");
    });

    return [
      normalizePdfText(cells[0]?.textContent),
      normalizePdfText(cells[1]?.textContent),
      variantLines.join("\n"),
    ];
  });

  return { headers, rows };
}

function getPdfColumnWidths(availableWidth, weights) {
  const total = weights.reduce(
    (sum, value) => sum + value,
    0
  );

  return weights.map(
    (weight) =>
      (availableWidth * weight) / total
  );
}

const NATIVE_PDF_LINE_HEIGHT = 4;

function prepareNativePdfTable(
  pdf,
  {
    headers,
    rows,
    columnWeights,
    rowHeight,
    fontSize = 8,
    headerHeight = 10,
  }
) {
  const { availableWidth } =
    getPdfPageLayout(pdf);
  const widths =
    getPdfColumnWidths(
      availableWidth,
      columnWeights
    );
  const headerLines =
    headers.map((header, index) =>
      pdf.splitTextToSize(
        normalizePdfText(header),
        widths[index] - 4
      )
    );
  const maxHeaderLines =
    Math.max(
      1,
      ...headerLines.map((lines) => lines.length)
    );
  const measuredHeaderHeight =
    Math.max(
      headerHeight,
      maxHeaderLines * NATIVE_PDF_LINE_HEIGHT + 4
    );
  const rowLayouts = rows.map((row) => {
    const linesByCell = row.map((value, index) =>
      String(value ?? "")
        .split("\n")
        .flatMap((line) =>
          pdf.splitTextToSize(
            normalizePdfText(line),
            widths[index] - 4
          )
        )
    );
    const maxLines = Math.max(
      1,
      ...linesByCell.map((lines) => lines.length)
    );
    return {
      sourceRow: row,
      linesByCell,
      height: Math.max(
        rowHeight,
        maxLines * NATIVE_PDF_LINE_HEIGHT + 5
      ),
    };
  });
  return {
    headers,
    widths,
    headerLines,
    headerHeight: measuredHeaderHeight,
    fontSize,
    rowLayouts,
  };
}

function paginateNativePdfTable(
  pdf,
  {
    tableData,
    columnWeights,
    firstPageStartY,
    continuationStartY,
    rowHeight,
    fontSize = 8,
    headerHeight = 10,
  }
) {
  const prepared = prepareNativePdfTable(pdf, {
    ...tableData,
    columnWeights,
    rowHeight,
    fontSize,
    headerHeight,
  });
  const { pageHeight, margin } = getPdfPageLayout(pdf);
  const pageBottom = pageHeight - margin;
  const maximumRowHeight =
    pageBottom - continuationStartY - prepared.headerHeight;
  const pages = [
    {
      startY: firstPageStartY,
      rowLayouts: [],
    },
  ];
  let currentPage = pages[0];
  let cursorY = currentPage.startY + prepared.headerHeight;

  prepared.rowLayouts.forEach((rowLayout) => {
    if (rowLayout.height > maximumRowHeight) {
      throw new Error(
        "A PDF table row is too tall to fit within the printable page."
      );
    }
    if (cursorY + rowLayout.height > pageBottom) {
      currentPage = {
        startY: continuationStartY,
        rowLayouts: [],
      };
      pages.push(currentPage);
      cursorY = currentPage.startY + prepared.headerHeight;
    }
    currentPage.rowLayouts.push(rowLayout);
    cursorY += rowLayout.height;
  });

  return { prepared, pages, pageBottom };
}

function drawNativePdfTablePage(
  pdf,
  {
    prepared,
    rowLayouts,
    startY,
  }
) {
  const { margin, availableWidth } = getPdfPageLayout(pdf);
  let x = margin;

  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(226, 232, 240);
  pdf.setLineWidth(0.3);
  pdf.roundedRect(
    margin,
    startY,
    availableWidth,
    prepared.headerHeight,
    1.5,
    1.5,
    "FD"
  );

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(prepared.fontSize);
  pdf.setTextColor(51, 65, 85);
  prepared.headerLines.forEach((lines, index) => {
    pdf.text(lines, x + 2, startY + 5);
    x += prepared.widths[index];
  });

  let y = startY + prepared.headerHeight;
  rowLayouts.forEach((rowLayout) => {
    pdf.setFillColor(255, 255, 255);
    pdf.setDrawColor(226, 232, 240);
    pdf.roundedRect(
      margin,
      y,
      availableWidth,
      rowLayout.height,
      1,
      1,
      "FD"
    );
    x = margin;
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(prepared.fontSize);
    pdf.setTextColor(51, 65, 85);
    rowLayout.linesByCell.forEach((lines, index) => {
      pdf.text(lines, x + 2, y + 5);
      x += prepared.widths[index];
    });
    y += rowLayout.height;
  });
  return y;
}

function addCanvasWithinPage(
  pdf,
  canvas,
  { y, maxHeight }
) {
  const { margin, availableWidth } =
    getPdfPageLayout(pdf);
  const ratio = Math.min(
    availableWidth / canvas.width,
    maxHeight / canvas.height
  );
  const width = canvas.width * ratio;
  const height = canvas.height * ratio;

  pdf.addImage(
    canvas.toDataURL("image/png", 0.95),
    "PNG",
    margin + (availableWidth - width) / 2,
    y,
    width,
    height,
    undefined,
    "FAST"
  );

  return y + height;
}

function addScoreDistributionPage(
  pdf,
  canvas,
  {
    summary,
    title,
    subtitle,
    addPageBefore,
  }
) {
  if (addPageBefore) {
    pdf.addPage();
  }

  const { margin, imageY, availableWidth } =
    getPdfPageLayout(pdf);

  const imageBottom = addCanvasWithinPage(
    pdf,
    canvas,
    { y: imageY, maxHeight: 78 }
  );

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8);
  pdf.setTextColor(71, 85, 105);
  pdf.text(
    "Taller bars represent score ranges containing more students.",
    margin,
    imageBottom + 7
  );

  const metrics = [
    ["Class Average", formatScore(summary.average_percentage)],
    ["Median", formatScore(summary.median_percentage)],
    ["Lowest", formatScore(summary.min_percentage)],
    ["Highest", formatScore(summary.max_percentage)],
    ["Standard Deviation", formatScore(summary.standard_deviation)],
    ["Students", String(summary.student_count ?? 0)],
  ];

  const columnGap = 8;
  const cardWidth =
    (availableWidth - columnGap) / 2;
  const startY = imageBottom + 13;

  metrics.forEach(([label, value], index) => {
    const column = index % 2;
    const row = Math.floor(index / 2);
    const x =
      margin + column * (cardWidth + columnGap);
    const y = startY + row * 14;

    pdf.setFillColor(248, 250, 252);
    pdf.setDrawColor(226, 232, 240);
    pdf.roundedRect(
      x,
      y,
      cardWidth,
      11,
      1.5,
      1.5,
      "FD"
    );

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(8);
    pdf.setTextColor(71, 85, 105);
    pdf.text(label, x + 3, y + 7);
    pdf.setTextColor(15, 23, 42);
    pdf.text(value, x + cardWidth - 3, y + 7, {
      align: "right",
    });
  });

  drawPdfPageChrome(pdf, {
    title,
    subtitle,
    pageNumber: 1,
    totalPages: 1,
  });
}

function addChartAndNativeTablePages(
  pdf,
  canvas,
  {
    tableData,
    columnWeights,
    title,
    subtitle,
    tableLabel,
    chartHeight,
    rowHeight,
    addPageBefore,
  }
) {
  if (addPageBefore) {
    pdf.addPage();
  }

  const { margin, imageY } = getPdfPageLayout(pdf);
  const imageBottom = addCanvasWithinPage(
    pdf,
    canvas,
    { y: imageY, maxHeight: chartHeight }
  );
  const labelHeight = tableLabel ? 4 : 0;
  const firstPageStartY = imageBottom + 6 + labelHeight;
  const continuationStartY = imageY + 2 + labelHeight;

  const { prepared, pages } = paginateNativePdfTable(pdf, {
    tableData,
    columnWeights,
    firstPageStartY,
    continuationStartY,
    rowHeight,
  });
  const totalPages = pages.length;

  pages.forEach((page, pageIndex) => {
    if (pageIndex > 0) {
      pdf.addPage();
    }
    if (tableLabel && page.rowLayouts.length > 0) {
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(8.5);
      pdf.setTextColor(71, 85, 105);
      pdf.text(tableLabel, margin, page.startY - 4);
    }
    if (page.rowLayouts.length > 0) {
      drawNativePdfTablePage(pdf, {
        prepared,
        rowLayouts: page.rowLayouts,
        startY: page.startY,
      });
    }
    drawPdfPageChrome(pdf, {
      title,
      subtitle,
      pageNumber: pageIndex + 1,
      totalPages,
    });
  });
}

function addSimilarityNativePages(
  pdf,
  overviewCanvas,
  {
    tableData,
    title,
    subtitle,
    addPageBefore,
  }
) {
  if (tableData.rows.length === 0) {
    addCanvasPage(pdf, overviewCanvas, {
      title,
      subtitle,
      pageNumber: 1,
      totalPages: 1,
      addPageBefore,
    });
    return;
  }

  const { imageY } = getPdfPageLayout(pdf);
  const { prepared, pages } = paginateNativePdfTable(pdf, {
    tableData,
    columnWeights: [12, 15, 73],
    firstPageStartY: imageY + 2,
    continuationStartY: imageY + 2,
    rowHeight: 21,
    fontSize: 7.5,
  });
  const totalPages = 1 + pages.length;

  addCanvasPage(pdf, overviewCanvas, {
    title,
    subtitle,
    pageNumber: 1,
    totalPages,
    addPageBefore,
  });

  pages.forEach((page, pageIndex) => {
    pdf.addPage();
    drawNativePdfTablePage(pdf, {
      prepared,
      rowLayouts: page.rowLayouts,
      startY: page.startY,
    });
    drawPdfPageChrome(pdf, {
      title,
      subtitle,
      pageNumber: pageIndex + 2,
      totalPages,
    });
  });
}

async function captureSvgOnly(
  svgElement,
  html2canvasImpl
) {
  const host = document.createElement("div");
  host.className = [
    styles.analysisContentExport,
    styles.exportCaptureHost,
  ].join(" ");

  const clone = svgElement.cloneNode(true);
  clone.style.width = "100%";
  clone.style.height = "auto";
  clone.style.display = "block";

  host.appendChild(clone);
  document.body.appendChild(host);

  try {
    await waitForRender();
    return await captureExportElement(
      host,
      html2canvasImpl
    );
  } finally {
    host.remove();
  }
}

function addCanvasPage(
  pdf,
  canvas,
  {
    title,
    subtitle,
    pageNumber,
    totalPages,
    addPageBefore,
  }
) {
  if (addPageBefore) {
    pdf.addPage();
  }

  const {
    margin,
    imageY,
    availableWidth,
    availableHeight,
  } = getPdfPageLayout(pdf);

  const imageRatio = Math.min(
    availableWidth / canvas.width,
    availableHeight / canvas.height
  );

  const renderedWidth =
    canvas.width * imageRatio;
  const renderedHeight =
    canvas.height * imageRatio;

  pdf.addImage(
    canvas.toDataURL(
      "image/png",
      0.95
    ),
    "PNG",
    margin,
    imageY,
    renderedWidth,
    renderedHeight,
    undefined,
    "FAST"
  );

  drawPdfPageChrome(
    pdf,
    {
      title,
      subtitle,
      pageNumber,
      totalPages,
    }
  );
}

async function captureExportElement(
  element,
  html2canvasImpl
) {
  return html2canvasImpl(
    element,
    {
      scale: EXPORT_CAPTURE_SCALE,
      useCORS: true,
      backgroundColor: "#ffffff",
      logging: false,
      windowWidth:
        element.scrollWidth ||
        EXPORT_CAPTURE_WIDTH,
      windowHeight:
        element.scrollHeight,
    }
  );
}

async function captureTableChunks(
  tableElement,
  sectionId,
  html2canvasImpl
) {
  const rows = Array.from(
    tableElement.querySelectorAll(
      "tbody > tr"
    )
  );

  if (rows.length === 0) {
    return [
      await captureExportElement(
        tableElement,
        html2canvasImpl
      ),
    ];
  }

  const rowsPerPage = 10;

  const host =
    document.createElement("div");

  host.className = [
    styles.analysisContentExport,
    styles.exportCaptureHost,
  ].join(" ");

  host.dataset.exportSection =
    sectionId;

  document.body.appendChild(host);

  try {
    const canvases = [];

    for (
      let startIndex = 0;
      startIndex < rows.length;
      startIndex += rowsPerPage
    ) {
      const tableClone =
        tableElement.cloneNode(false);

      if (tableElement.tHead) {
        tableClone.appendChild(
          tableElement.tHead.cloneNode(
            true
          )
        );
      }

      const bodyClone =
        document.createElement("tbody");

      rows
        .slice(
          startIndex,
          startIndex + rowsPerPage
        )
        .forEach((row) => {
          bodyClone.appendChild(
            row.cloneNode(true)
          );
        });

      tableClone.appendChild(
        bodyClone
      );

      host.replaceChildren(
        tableClone
      );

      await waitForRender();

      canvases.push(
        await captureExportElement(
          host,
          html2canvasImpl
        )
      );
    }

    return canvases;
  } finally {
    host.remove();
  }
}

async function captureSectionPages(
  sectionElement,
  sectionId,
  html2canvasImpl
) {
  if (
    sectionId !== "questions"
  ) {
    return [
      await captureExportElement(
        sectionElement,
        html2canvasImpl
      ),
    ];
  }

  const canvases = [];

  const visual =
    sectionElement.querySelector(
      `.${styles.quadrantFixed}`
    );

  if (visual) {
    canvases.push(
      await captureExportElement(
        visual,
        html2canvasImpl
      )
    );
  }

  const table =
    sectionElement.querySelector(
      `.${styles.quadrantScrollable} table.${styles.quadrantTable}`
    );

  if (table) {
    canvases.push(
      ...(
        await captureTableChunks(
          table,
          sectionId,
          html2canvasImpl
        )
      )
    );
  }

  return canvases.length > 0
    ? canvases
    : [
        await captureExportElement(
          sectionElement,
          html2canvasImpl
        ),
      ];
}

const AWAITING_GRADING_LABEL = "Awaiting grading";

function formatPercent(value) {
  if (!hasStatistic(value)) {
    return "N/A";
  }

  return `${Math.round(Number(value) * 100)}%`;
}

function formatScore(value) {
  const numericValue = Number(value);

  if (!Number.isFinite(numericValue)) {
    return "N/A";
  }

  return `${numericValue.toFixed(1)}%`;
}

function formatStatistic(value) {
  if (!hasStatistic(value)) {
    return "N/A";
  }

  return Number(value).toFixed(3);
}

function describeQuestionFeedback(question) {
  const parts = [];

  if (question.general_feedback_correct) {
    parts.push(`Correct: ${question.general_feedback_correct}`);
  }

  if (question.general_feedback_incorrect) {
    parts.push(
      `Incorrect: ${question.general_feedback_incorrect}`
    );
  }

  return parts.length > 0 ? parts.join("\n") : null;
}

function getDifficultyLabel(difficulty) {
  if (!hasStatistic(difficulty)) {
    return AWAITING_GRADING_LABEL;
  }

  const numericDifficulty = Number(difficulty);

  if (numericDifficulty >= 0.8) {
    return "Easy";
  }

  if (numericDifficulty >= 0.5) {
    return "Moderate";
  }

  return "Difficult";
}

function getDifficultyClass(difficulty) {
  if (!hasStatistic(difficulty)) {
    return styles.statusNeutral;
  }

  const numericDifficulty = Number(difficulty);

  if (numericDifficulty >= 0.8) {
    return styles.statusPositive;
  }

  if (numericDifficulty >= 0.5) {
    return styles.statusNeutral;
  }

  return styles.statusWarning;
}

function getDiscriminationLabel(value) {
  if (!hasStatistic(value)) {
    return AWAITING_GRADING_LABEL;
  }

  const numericValue = Number(value);

  if (numericValue >= 0.4) {
    return "Strong";
  }

  if (numericValue >= 0.2) {
    return "Acceptable";
  }

  if (numericValue >= 0) {
    return "Weak";
  }

  return "Review";
}

function getDiscriminationClass(value) {
  if (!hasStatistic(value)) {
    return styles.statusNeutral;
  }

  const numericValue = Number(value);

  if (numericValue >= 0.4) {
    return styles.statusPositive;
  }

  if (numericValue >= 0.2) {
    return styles.statusNeutral;
  }

  return styles.statusWarning;
}

function getPointBiserialLabel(value) {
  if (!hasStatistic(value)) {
    return AWAITING_GRADING_LABEL;
  }

  const numericValue = Number(value);

  if (numericValue >= 0.3) {
    return "Strong";
  }

  if (numericValue >= 0.1) {
    return "Moderate";
  }

  if (numericValue >= 0) {
    return "Weak";
  }

  return "Review";
}

function getPointBiserialClass(value) {
  if (!hasStatistic(value)) {
    return styles.statusNeutral;
  }

  const numericValue = Number(value);

  if (numericValue >= 0.3) {
    return styles.statusPositive;
  }

  if (numericValue >= 0.1) {
    return styles.statusNeutral;
  }

  return styles.statusWarning;
}

export default function ExamAnalysisPage() {
  const { examId } = useParams();
  const navigate = useNavigate();

  const [exam, setExam] = useState(null);
  const [isRemovingAnalytics, setIsRemovingAnalytics] =
    useState(false);
  const [similarity, setSimilarity] = useState(null);
  const [summary, setSummary] = useState(null);
  const [coursePerformance, setCoursePerformance] =
    useState(null);
  const [
    coursePerformanceErrorMessage,
    setCoursePerformanceErrorMessage,
  ] = useState("");

  const [selectedVariantId, setSelectedVariantId] =
    useState("");
  const [variantOptions, setVariantOptions] = useState([]);

  const [activeWorkspace, setActiveWorkspace] =
    useState("overview");
  const [
    selectedReportStudent,
    setSelectedReportStudent,
  ] = useState(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isFiltering, setIsFiltering] = useState(false);

  const [errorMessage, setErrorMessage] = useState("");
  const [filterErrorMessage, setFilterErrorMessage] =
    useState("");

  const [refreshToken, setRefreshToken] = useState(0);

  const analysisContentRef = useRef(null);
  const variantRequestTokenRef = useRef(0);
  const exportRequestTokenRef = useRef(0);
  const currentExamIdRef = useRef(examId);

  currentExamIdRef.current = examId;

  const [isExporting, setIsExporting] = useState(false);
  const [isPdfPreviewOpen, setIsPdfPreviewOpen] =
    useState(false);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState("");
  const [pdfBlob, setPdfBlob] = useState(null);
  const [
    exportErrorMessage,
    setExportErrorMessage,
  ] = useState("");

  useSetPageMeta({ hideSidebar: true });

  useLayoutEffect(() => {
    variantRequestTokenRef.current += 1;
    exportRequestTokenRef.current += 1;

    setExam(null);
    setSimilarity(null);
    setSummary(null);
    setCoursePerformance(null);
    setCoursePerformanceErrorMessage("");

    setSelectedVariantId("");
    setVariantOptions([]);
    setActiveWorkspace("overview");
    setSelectedReportStudent(null);

    setIsLoading(true);
    setIsRefreshing(false);
    setIsFiltering(false);

    setErrorMessage("");
    setFilterErrorMessage("");

    setIsExporting(false);
    setIsPdfPreviewOpen(false);
    setPdfPreviewUrl("");
    setPdfBlob(null);
    setExportErrorMessage("");
  }, [examId]);

  useEffect(() => {
    return () => {
      if (pdfPreviewUrl) {
        URL.revokeObjectURL(pdfPreviewUrl);
      }
    };
  }, [pdfPreviewUrl]);

  useEffect(() => {
    let ignore = false;

    variantRequestTokenRef.current += 1;
    setIsFiltering(false);

    async function loadAnalysis() {
  try {
    if (!exam) {
      setIsLoading(true);
    } else {
      setIsRefreshing(true);
    }

    setErrorMessage("");
    setFilterErrorMessage("");
    setCoursePerformanceErrorMessage("");

    const numericExamId = Number(examId);

    const [examData, similarityData, summaryData] =
      await Promise.all([
        fetchExam(examId),
        getExamSimilarity(numericExamId),
        getExamSummary(numericExamId),
      ]);

    if (ignore) {
      return;
    }

    setExam(examData);
    setSimilarity(similarityData);
    setSummary(summaryData);
    setVariantOptions(summaryData.variants ?? []);
    setSelectedVariantId("");

    try {
      const coursePerformanceData =
        await getCoursePerformance(
          examData.course_id
        );

      if (!ignore) {
        setCoursePerformance(
          coursePerformanceData
        );
      }
    } catch (error) {
      if (!ignore) {
        setCoursePerformance(null);
        setCoursePerformanceErrorMessage(
          getBackendErrorMessage(
            error,
            "Unable to load course performance."
          )
        );
      }
    }
  } catch (error) {
    if (!ignore) {
      setErrorMessage(
        getBackendErrorMessage(
          error,
          "Unable to load exam analysis."
        )
      );
    }
  } finally {
    if (!ignore) {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }
}

    loadAnalysis();

    return () => {
      ignore = true;
    };
  }, [examId, refreshToken]);

  const variants = summary?.variants ?? [];
  const similarityQuestions =
    similarity?.questions ?? [];
  const questions = summary?.questions ?? [];
  const scoreDistribution =
    summary?.score_distribution ?? [];

  // A question still being hand-graded has no statistics to judge it by, so it
  // is not counted here. Left in, its null statistics read as zero and every
  // ungraded question was reported as one needing review.
  const questionsToReview = questions.filter(
    (question) =>
      hasStatistic(question.point_biserial) &&
      hasStatistic(question.discrimination_index) &&
      (Number(question.point_biserial) < 0.1 ||
        Number(question.discrimination_index) < 0.2)
  ).length;

  const hasResults =
    (summary?.student_count ?? 0) > 0;

  const examTitle = exam?.exam_title ?? "Exam";

  function handleRetry() {
    setRefreshToken(
      (currentToken) => currentToken + 1
    );
  }

  async function handleRemoveAnalytics() {
    if (isRemovingAnalytics) return;

    const confirmed = window.confirm(
      `Remove all uploaded results for "${examTitle}"?\n\n` +
        "This will delete student responses, scores, upload history, and the " +
        "current analysis. You will be able to import a new results CSV afterward."
    );

    if (!confirmed) return;

    setIsRemovingAnalytics(true);

    try {
      await removeExamResults(examId);

      navigate(
        `/?course=${exam.course_id}&view=analytics`
      );
    } catch (err) {
      setErrorMessage(
        getBackendErrorMessage(
          err,
          "Unable to remove the uploaded results. Please try again."
        )
      );

      setIsRemovingAnalytics(false);
    }
  }

  async function handleVariantChange(event) {
    const nextVariantId = event.target.value;
    const requestExamId = examId;
    const requestToken =
      variantRequestTokenRef.current + 1;

    variantRequestTokenRef.current = requestToken;

    setFilterErrorMessage("");
    setIsFiltering(true);

    try {
      const summaryData = await getExamSummary(
        Number(requestExamId),
        nextVariantId || null
      );

      const isCurrentRequest =
        variantRequestTokenRef.current ===
          requestToken &&
        currentExamIdRef.current === requestExamId;

      if (!isCurrentRequest) {
        return;
      }

      setSummary(summaryData);
      setSelectedVariantId(nextVariantId);
    } catch {
      const isCurrentRequest =
        variantRequestTokenRef.current ===
          requestToken &&
        currentExamIdRef.current === requestExamId;

      if (!isCurrentRequest) {
        return;
      }

      setFilterErrorMessage(
        "Unable to update the analysis for the selected variant."
      );
    } finally {
      const isCurrentRequest =
        variantRequestTokenRef.current ===
          requestToken &&
        currentExamIdRef.current === requestExamId;

      if (isCurrentRequest) {
        setIsFiltering(false);
      }
    }
  }

  async function handleExport() {
    if (isExporting || !hasResults) {
      return;
    }

    const requestExamId = examId;
    const requestToken =
      exportRequestTokenRef.current + 1;
    const originalWorkspace = activeWorkspace;

    exportRequestTokenRef.current = requestToken;

    const isCurrentExport = () =>
      exportRequestTokenRef.current ===
        requestToken &&
      currentExamIdRef.current === requestExamId;

    setIsExporting(true);
    setExportErrorMessage("");

    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import("html2canvas"),
        import("jspdf"),
      ]);

      if (activeWorkspace !== "overview") {
        setActiveWorkspace("overview");
      }

      /*
       * Export mode expands scrollable dashboard regions and switches
       * the analysis grid to a deterministic single-column layout.
       * Always wait for that layout to paint, even when Overview was
       * already active before the export started.
       */
      await waitForRender();

      if (!isCurrentExport()) {
        return;
      }

      const pdf = new jsPDF({
        orientation: "landscape",
        unit: "mm",
        format: "letter",
        compress: true,
      });

      let hasPdfPage = false;

      for (
        let index = 0;
        index < ANALYSIS_SECTIONS.length;
        index += 1
      ) {
        if (!isCurrentExport()) {
          return;
        }

        const section =
          ANALYSIS_SECTIONS[index];

        const sectionTitle =
          `${examTitle} Analysis - ${section.label}`;

        const sectionSubtitle =
          selectedVariantId
            ? "Filtered by selected exam variant"
            : "All exam variants";

        if (
          section.id ===
          "overview"
        ) {
          addOverviewSummaryPage(
            pdf,
            {
              summary,
              questionsToReview,
              title:
                sectionTitle,
              subtitle:
                sectionSubtitle,
              addPageBefore:
                hasPdfPage,
            }
          );

          hasPdfPage = true;
          continue;
        }

        const sectionElement =
          analysisContentRef.current?.querySelector(
            `[data-analysis-section="${section.id}"]`
          );

        if (!sectionElement) {
          throw new Error(
            `Unable to render the ${section.label} dashboard.`
          );
        }

        if (section.id === "scores") {
          const visual = sectionElement.querySelector(
            `.${styles.quadrantFixed}`
          );
          const canvas = await captureExportElement(
            visual ?? sectionElement,
            html2canvas
          );

          addScoreDistributionPage(pdf, canvas, {
            summary,
            title: sectionTitle,
            subtitle: sectionSubtitle,
            addPageBefore: hasPdfPage,
          });

          hasPdfPage = true;
          continue;
        }

        if (section.id === "variants") {
          const visual = sectionElement.querySelector(
            `.${styles.quadrantFixed}`
          );
          const table = sectionElement.querySelector(
            `.${styles.quadrantScrollable} table.${styles.quadrantTable}`
          );
          const canvas = await captureExportElement(
            visual ?? sectionElement,
            html2canvas
          );

          addChartAndNativeTablePages(pdf, canvas, {
            tableData: extractSimpleTableData(table),
            columnWeights: [14, 14, 18, 18, 18, 18],
            title: sectionTitle,
            subtitle: sectionSubtitle,
            chartHeight: 43,
            rowHeight: 11,
            addPageBefore: hasPdfPage,
          });

          hasPdfPage = true;
          continue;
        }

        if (section.id === "similarity") {
          const visual = sectionElement.querySelector(
            `.${styles.quadrantFixed}`
          );
          const table = sectionElement.querySelector(
            `.${styles.quadrantScrollable} table.${styles.quadrantTable}`
          );
          const canvas = await captureExportElement(
            visual ?? sectionElement,
            html2canvas
          );

          addSimilarityNativePages(pdf, canvas, {
            tableData: extractSimilarityTableData(table),
            title: sectionTitle,
            subtitle: sectionSubtitle,
            addPageBefore: hasPdfPage,
          });

          hasPdfPage = true;
          continue;
        }

        if (section.id === "course-performance") {
          const svg = sectionElement.querySelector("svg");
          const table = sectionElement.querySelector("table");
          const canvas = svg
            ? await captureSvgOnly(svg, html2canvas)
            : await captureExportElement(
                sectionElement,
                html2canvas
              );

          addChartAndNativeTablePages(pdf, canvas, {
            tableData: extractSimpleTableData(table),
            columnWeights: [44, 25, 13, 18],
            title: sectionTitle,
            subtitle: sectionSubtitle,
            tableLabel:
              "Accessible course exam performance values",
            chartHeight: 86,
            rowHeight: 12,
            addPageBefore: hasPdfPage,
          });

          hasPdfPage = true;
          continue;
        }

        const sectionCanvases =
          await captureSectionPages(
            sectionElement,
            section.id,
            html2canvas
          );

        if (!isCurrentExport()) {
          return;
        }

        for (
          let pageIndex = 0;
          pageIndex < sectionCanvases.length;
          pageIndex += 1
        ) {
          addCanvasPage(
            pdf,
            sectionCanvases[pageIndex],
            {
              title: sectionTitle,
              subtitle: sectionSubtitle,
              pageNumber: pageIndex + 1,
              totalPages: sectionCanvases.length,
              addPageBefore: hasPdfPage,
            }
          );

          hasPdfPage = true;
        }
      }

      if (!isCurrentExport()) {
        return;
      }

      const nextPdfBlob =
        pdf.output("blob");

      const nextPreviewUrl =
        URL.createObjectURL(nextPdfBlob);

      if (!isCurrentExport()) {
        URL.revokeObjectURL(
          nextPreviewUrl
        );
        return;
      }

      if (pdfPreviewUrl) {
        URL.revokeObjectURL(pdfPreviewUrl);
      }

      setPdfBlob(nextPdfBlob);
      setPdfPreviewUrl(nextPreviewUrl);
      setIsPdfPreviewOpen(true);
    } catch (error) {
      if (!isCurrentExport()) {
        return;
      }

      setExportErrorMessage(
        error instanceof Error
          ? error.message
          : "Unable to create the analysis PDF."
      );
    } finally {
      if (isCurrentExport()) {
        setActiveWorkspace(
          originalWorkspace
        );
        setIsExporting(false);
      }
    }
  }

  function handleDownloadPdf() {
    if (!pdfBlob) {
      return;
    }

    const downloadUrl =
      URL.createObjectURL(pdfBlob);
    const downloadLink =
      document.createElement("a");

    downloadLink.href = downloadUrl;
    downloadLink.download =
      `${getSafeFilename(examTitle)}-analysis.pdf`;

    document.body.appendChild(downloadLink);
    downloadLink.click();
    downloadLink.remove();

    URL.revokeObjectURL(downloadUrl);
  }

  function handleClosePdfPreview() {
    setIsPdfPreviewOpen(false);
  }

  if (isLoading) {
    return (
      <main className={styles.page}>
        <div className={styles.loadingState}>
          <span
            className={styles.spinner}
            aria-hidden="true"
          />
          Loading exam analysis...
        </div>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div className={styles.topNavigationRow}>
          {exam && (
            <Breadcrumbs
              items={[
                {
                  label:
                    "Back to Course Details",
                  to: `/?course=${exam.course_id}`,
                },
                {
                  label: "Analytics",
                  to: `/?course=${exam.course_id}&view=analytics`,
                },
                {
                  label: `${examTitle} Analysis`,
                },
              ]}
            />
          )}

          <div
            className={
              styles.headerActionsCluster
            }
          >
            <button
              type="button"
              className={
                styles.headerActionButton
              }
              onClick={handleExport}
              disabled={
                isExporting || !hasResults
              }
            >
              <svg
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                aria-hidden="true"
              >
                <path
                  d="M10 13V3m0 0L6.5 6.5M10 3l3.5 3.5M4 11v5h12v-5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>

              {isExporting
                ? "Preparing PDF..."
                : "Export Analysis"}
            </button>

            <button
              type="button"
              className={
                styles.headerDangerButton
              }
              onClick={
                handleRemoveAnalytics
              }
              disabled={
                !exam || isRemovingAnalytics
              }
            >
              {isRemovingAnalytics
                ? "Deleting..."
                : "Delete Analysis"}
            </button>
          </div>
        </div>
      </header>

      <nav
        className={styles.workspaceTabs}
        aria-label="Analysis workspace"
      >
        <button
          type="button"
          className={
            activeWorkspace === "overview"
              ? `${styles.workspaceTab} ${styles.workspaceTabActive}`
              : styles.workspaceTab
          }
          aria-pressed={
            activeWorkspace === "overview"
          }
          onClick={() => {
            setSelectedReportStudent(null);
            setActiveWorkspace("overview");
          }}
        >
          Overview
        </button>

        {summary?.manual_grading_question_count >
          0 && (
          <button
            type="button"
            className={
              activeWorkspace === "grading"
                ? `${styles.workspaceTab} ${styles.workspaceTabActive}`
                : styles.workspaceTab
            }
            aria-pressed={
              activeWorkspace === "grading"
            }
            onClick={() => {
              setSelectedReportStudent(null);
              setActiveWorkspace("grading");
            }}
          >
            Manual Grading
          </button>
        )}

        <button
          type="button"
          className={
            activeWorkspace ===
            "student-report"
              ? `${styles.workspaceTab} ${styles.workspaceTabActive}`
              : styles.workspaceTab
          }
          aria-pressed={
            activeWorkspace ===
            "student-report"
          }
          onClick={() => {
            setSelectedReportStudent(null);
            setActiveWorkspace(
              "student-report"
            );
          }}
        >
          Student Report
        </button>
      </nav>

      {activeWorkspace === "grading" && (
        <section
          className={
            styles.gradingWorkspace
          }
        >
          <div
            className={styles.quadrantHeader}
          >
            <div>
              <h2>Manual Grading</h2>
              <p>
                Short answer and fill in the
                blank responses
              </p>
            </div>
          </div>

          <div
            className={
              styles.gradingWorkspaceBody
            }
          >
            <ManualGradingPanel
              examId={examId}
              onGraded={handleRetry}
            />
          </div>
        </section>
      )}

      {activeWorkspace ===
        "student-report" &&
        exam && (
          <div
            className={
              styles.studentReportWorkspace
            }
          >
            <StudentReportsPage
              embedded
              offeringId={exam.offering_id}
              courseId={exam.course_id}
              examId={examId}
              selectedStudent={
                selectedReportStudent
              }
              onOpenStudent={
                setSelectedReportStudent
              }
              onCloseStudent={() =>
                setSelectedReportStudent(
                  null
                )
              }
            />
          </div>
        )}

      {errorMessage && (
        <div
          className={styles.error}
          role="alert"
        >
          <div>
            <strong>
              Analysis could not be loaded
            </strong>
            <p>{errorMessage}</p>
          </div>

          <button
            type="button"
            onClick={handleRetry}
          >
            Try Again
          </button>
        </div>
      )}

      {!errorMessage &&
        activeWorkspace === "overview" && (
          <>
            <div
              className={
                styles.analysisTitleRow
              }
            >
              <h1>{examTitle} Analysis</h1>

              <div
                className={
                  styles.variantFilter
                }
              >
                <label htmlFor="analysis-variant-filter">
                  Variant
                </label>

                <select
                  id="analysis-variant-filter"
                  value={selectedVariantId}
                  onChange={
                    handleVariantChange
                  }
                  disabled={
                    isFiltering ||
                    variantOptions.length === 0
                  }
                >
                  <option value="">
                    All variants
                  </option>

                  {variantOptions.map(
                    (variant) => (
                      <option
                        key={
                          variant.variant_id
                        }
                        value={String(
                          variant.variant_id
                        )}
                      >
                        {formatVariantDisplayLabel(
                          variant
                        )}
                      </option>
                    )
                  )}
                </select>
              </div>
            </div>

            {filterErrorMessage && (
              <div
                className={styles.error}
                role="alert"
              >
                <div>
                  <strong>
                    Filter could not be
                    applied
                  </strong>
                  <p>
                    {filterErrorMessage}
                  </p>
                </div>
              </div>
            )}

            {exportErrorMessage && (
              <div
                className={styles.error}
                role="alert"
              >
                <div>
                  <strong>
                    PDF could not be created
                  </strong>
                  <p>
                    {exportErrorMessage}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setExportErrorMessage(
                      ""
                    )
                  }
                >
                  Dismiss
                </button>
              </div>
            )}

            {!hasResults ? (
              <section
                className={styles.empty}
              >
                <div
                  className={
                    styles.emptyIcon
                  }
                  aria-hidden="true"
                >
                  ↗
                </div>

                <div>
                  <h2>
                    No results available yet
                  </h2>
                  <p>
                    Import processed exam
                    results to generate this
                    dashboard.
                  </p>
                </div>
              </section>
            ) : (
              <div
                ref={analysisContentRef}
                className={[
                  styles.analysisContent,
                  isRefreshing ||
                  isFiltering
                    ? styles.refreshing
                    : "",
                  isExporting
                    ? styles.analysisContentExport
                    : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                aria-busy={
                  isRefreshing ||
                  isFiltering
                }
              >
                {/* GRADING STILL OUTSTANDING */}
                {summary?.questions_awaiting_grading >
                  0 && (
                  <div
                    className={
                      styles.gradingBanner
                    }
                    role="status"
                  >
                    <div>
                      <p
                        className={
                          styles.gradingBannerCount
                        }
                      >
                        {
                          summary.questions_awaiting_grading
                        }{" "}
                        {summary.questions_awaiting_grading ===
                        1
                          ? "question is"
                          : "questions are"}{" "}
                        waiting to be graded.
                      </p>
                      <p>
                        Questions that are not
                        fully graded are marked
                        below and left out of
                        the totals.
                      </p>
                    </div>
                    <button
                      type="button"
                      className={
                        styles.gradingBannerButton
                      }
                      onClick={() =>
                        setActiveWorkspace(
                          "grading"
                        )
                      }
                    >
                      Go to grading
                    </button>
                  </div>
                )}

                {/* SUMMARY */}
                <section
                  className={
                    styles.analysisOverview
                  }
                  data-analysis-section="overview"
                >
                  <div
                    className={
                      styles.sectionHeading
                    }
                  >
                    <div>
                    </div>
                  </div>

                  <section
                    className={
                      styles.summaryGrid
                    }
                    aria-label="Overall exam statistics"
                  >
                    <article
                      className={`${styles.summaryCard} ${styles.metricBlue}`}
                    >
                      <span>Students</span>
                      <strong>
                        {
                          summary.student_count
                        }
                      </strong>
                    </article>

                    <article
                      className={`${styles.summaryCard} ${styles.metricPurple}`}
                    >
                      <span>Average</span>
                      <strong>
                        {formatScore(
                          summary.average_percentage
                        )}
                      </strong>
                    </article>

                    <article
                      className={`${styles.summaryCard} ${styles.metricTeal}`}
                    >
                      <span>Median</span>
                      <strong>
                        {formatScore(
                          summary.median_percentage
                        )}
                      </strong>
                    </article>

                    <article
                      className={`${styles.summaryCard} ${styles.metricOrange}`}
                    >
                      <span>
                        Standard Deviation
                      </span>
                      <strong>
                        {formatScore(
                          summary.standard_deviation
                        )}
                      </strong>
                    </article>

                    <article
                      className={`${styles.summaryCard} ${styles.metricRed}`}
                    >
                      <span>Lowest</span>
                      <strong>
                        {formatScore(
                          summary.min_percentage
                        )}
                      </strong>
                    </article>

                    <article
                      className={`${styles.summaryCard} ${styles.metricGreen}`}
                    >
                      <span>Highest</span>
                      <strong>
                        {formatScore(
                          summary.max_percentage
                        )}
                      </strong>
                    </article>

                    <article
                      className={`${styles.summaryCard} ${styles.metricReview}`}
                    >
                      <span>
                        Questions to Review
                      </span>
                      <strong>
                        {questionsToReview}
                      </strong>
                    </article>
                  </section>
                </section>

                {/* QUADRANTS */}
                <div
                  className={
                    styles.analyticsQuadrantGrid
                  }
                >
                  {/* SCORE DISTRIBUTION */}
                  <section
                    className={
                      styles.analyticsQuadrant
                    }
                    data-analysis-section="scores"
                  >
                    <div
                      className={
                        styles.quadrantHeader
                      }
                    >
                      <div>
                        <h2>
                          Score Distribution
                        </h2>
                        <p>
                          Overall score spread
                          across processed
                          students
                        </p>
                      </div>
                    </div>

                    <div
                      className={
                        styles.quadrantFixed
                      }
                    >
                      {scoreDistribution.length ===
                      0 ? (
                        <p
                          className={
                            styles.sectionEmpty
                          }
                        >
                          No
                          score-distribution
                          data is available.
                        </p>
                      ) : (
                        <ScoreHistogram
                          buckets={
                            scoreDistribution
                          }
                        />
                      )}
                    </div>

                    <div
                      className={
                        styles.quadrantScrollable
                      }
                    >
                      <div
                        className={
                          styles.quadrantMetricList
                        }
                      >
                        <div>
                          <span>
                            Class Average
                          </span>
                          <strong>
                            {formatScore(
                              summary.average_percentage
                            )}
                          </strong>
                        </div>

                        <div>
                          <span>
                            Median
                          </span>
                          <strong>
                            {formatScore(
                              summary.median_percentage
                            )}
                          </strong>
                        </div>

                        <div>
                          <span>
                            Lowest
                          </span>
                          <strong>
                            {formatScore(
                              summary.min_percentage
                            )}
                          </strong>
                        </div>

                        <div>
                          <span>
                            Highest
                          </span>
                          <strong>
                            {formatScore(
                              summary.max_percentage
                            )}
                          </strong>
                        </div>

                        <div>
                          <span>
                            Standard
                            Deviation
                          </span>
                          <strong>
                            {formatScore(
                              summary.standard_deviation
                            )}
                          </strong>
                        </div>

                        <div>
                          <span>
                            Students
                          </span>
                          <strong>
                            {
                              summary.student_count
                            }
                          </strong>
                        </div>
                      </div>
                    </div>
                  </section>

                  {/* QUESTION ANALYSIS */}
                  <section
                    className={
                      styles.analyticsQuadrant
                    }
                    data-analysis-section="questions"
                  >
                    <div
                      className={
                        styles.quadrantHeader
                      }
                    >
                      <div>
                        <h2>
                          Question Analysis
                        </h2>
                        <p>
                          Difficulty,
                          discrimination, and
                          item-level
                          performance
                        </p>
                      </div>
                    </div>

                    <div
                      className={
                        styles.quadrantFixed
                      }
                    >
                      {questions.length ===
                      0 ? (
                        <p
                          className={
                            styles.sectionEmpty
                          }
                        >
                          No question-level
                          responses were found.
                        </p>
                      ) : (
                        <DifficultyDiscriminationScatter
                          questions={
                            questions
                          }
                          hidePointLabels={
                            isExporting
                          }
                          referenceLabelAtStart={
                            isExporting
                          }
                        />
                      )}
                    </div>

                    <div
                      className={
                        styles.quadrantScrollable
                      }
                    >
                      {questions.length ===
                      0 ? (
                        <p
                          className={
                            styles.sectionEmpty
                          }
                        >
                          No question-level
                          responses were found.
                        </p>
                      ) : (
                        <table
                          className={
                            styles.quadrantTable
                          }
                        >
                          <thead>
                            <tr>
                              <th>
                                Question
                              </th>
                              <th>
                                Difficulty
                              </th>
                              <th>
                                Point Biserial
                              </th>
                              <th>
                                Discrimination
                              </th>
                              <th>
                                Fully Correct
                              </th>
                              <th>
                                Responses
                              </th>
                              <th>
                                Feedback
                              </th>
                            </tr>
                          </thead>

                          <tbody>
                            {questions.map(
                              (
                                question
                              ) => {
                                const feedbackSummary =
                                  describeQuestionFeedback(
                                    question
                                  );

                                return (
                                  <tr
                                    key={
                                      question.exam_question_id ??
                                      question.question_number
                                    }
                                  >
                                    <td>
                                      <strong>
                                        Q
                                        {
                                          question.question_number
                                        }
                                      </strong>
                                    </td>

                                    <td>
                                      <div
                                        className={
                                          styles.statisticCell
                                        }
                                      >
                                        <strong>
                                          {formatPercent(
                                            question.difficulty
                                          )}
                                        </strong>

                                        <span
                                          className={`${styles.statusBadge} ${getDifficultyClass(
                                            question.difficulty
                                          )}`}
                                        >
                                          {getDifficultyLabel(
                                            question.difficulty
                                          )}
                                        </span>
                                      </div>
                                    </td>

                                    <td>
                                      <div
                                        className={
                                          styles.statisticCell
                                        }
                                      >
                                        <strong>
                                          {formatStatistic(
                                            question.point_biserial
                                          )}
                                        </strong>

                                        <span
                                          className={`${styles.statusBadge} ${getPointBiserialClass(
                                            question.point_biserial
                                          )}`}
                                        >
                                          {getPointBiserialLabel(
                                            question.point_biserial
                                          )}
                                        </span>
                                      </div>
                                    </td>

                                    <td>
                                      <div
                                        className={
                                          styles.statisticCell
                                        }
                                      >
                                        <strong>
                                          {formatStatistic(
                                            question.discrimination_index
                                          )}
                                        </strong>

                                        <span
                                          className={`${styles.statusBadge} ${getDiscriminationClass(
                                            question.discrimination_index
                                          )}`}
                                        >
                                          {getDiscriminationLabel(
                                            question.discrimination_index
                                          )}
                                        </span>
                                      </div>
                                    </td>

                                    <td>
                                      {
                                        question.correct_count
                                      }
                                    </td>

                                    <td>
                                      {
                                        question.response_count
                                      }
                                    </td>

                                    <td>
                                      {feedbackSummary ? (
                                        <Tooltip
                                          content={
                                            feedbackSummary
                                          }
                                        >
                                          <span
                                            className={
                                              styles.feedbackBadge
                                            }
                                            aria-label="Has feedback"
                                          >
                                            💬
                                          </span>
                                        </Tooltip>
                                      ) : (
                                        "—"
                                      )}
                                    </td>
                                  </tr>
                                );
                              }
                            )}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </section>

                  {/* VARIANT PERFORMANCE */}
                  <section
                    className={
                      styles.analyticsQuadrant
                    }
                    data-analysis-section="variants"
                  >
                    <div
                      className={
                        styles.quadrantHeader
                      }
                    >
                      <div>
                        <h2>
                          Variant Performance
                        </h2>
                        <p>
                          Compare performance
                          across generated exam
                          versions
                        </p>
                      </div>
                    </div>

                    <div
                      className={
                        styles.quadrantFixed
                      }
                    >
                      {variants.length ===
                      0 ? (
                        <p
                          className={
                            styles.sectionEmpty
                          }
                        >
                          No variant
                          performance data is
                          available.
                        </p>
                      ) : (
                        <VariantPerformanceChart
                          variants={variants}
                        />
                      )}
                    </div>

                    <div
                      className={
                        styles.quadrantScrollable
                      }
                    >
                      {variants.length ===
                      0 ? (
                        <p
                          className={
                            styles.sectionEmpty
                          }
                        >
                          No variant
                          performance data is
                          available.
                        </p>
                      ) : (
                        <table
                          className={
                            styles.quadrantTable
                          }
                        >
                          <thead>
                            <tr>
                              <th>
                                Variant
                              </th>
                              <th>
                                Students
                              </th>
                              <th>
                                Average
                              </th>
                              <th>
                                Median
                              </th>
                              <th>
                                Std. Dev.
                              </th>
                              <th>
                                Range
                              </th>
                            </tr>
                          </thead>

                          <tbody>
                            {variants.map(
                              (variant) => (
                                <tr
                                  key={
                                    variant.variant_id
                                  }
                                >
                                  <td>
                                    <strong>
                                      {formatVariantDisplayLabel(
                                        variant
                                      )}
                                    </strong>
                                  </td>

                                  <td>
                                    {
                                      variant.student_count
                                    }
                                  </td>

                                  <td>
                                    {formatScore(
                                      variant.average_percentage
                                    )}
                                  </td>

                                  <td>
                                    {formatScore(
                                      variant.median_percentage
                                    )}
                                  </td>

                                  <td>
                                    {formatScore(
                                      variant.standard_deviation
                                    )}
                                  </td>

                                  <td>
                                    {formatScore(
                                      variant.min_percentage
                                    )}
                                    {" – "}
                                    {formatScore(
                                      variant.max_percentage
                                    )}
                                  </td>
                                </tr>
                              )
                            )}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </section>

                  {/* QUESTION SIMILARITY */}
                  <section
                    className={
                      styles.analyticsQuadrant
                    }
                    data-analysis-section="similarity"
                  >
                    <div
                      className={
                        styles.quadrantHeader
                      }
                    >
                      <div>
                        <h2>
                          Question Similarity
                        </h2>
                        <p>
                          Cross-variant
                          consistency by
                          question
                        </p>
                      </div>
                    </div>

                    <div
                      className={
                        styles.quadrantFixed
                      }
                    >
                      {similarityQuestions.length ===
                      0 ? (
                        <p
                          className={
                            styles.sectionEmpty
                          }
                        >
                          No cross-variant
                          similarity data is
                          available.
                        </p>
                      ) : (
                        <SimilarityOverview
                          questions={
                            similarityQuestions
                          }
                        />
                      )}
                    </div>

                    <div
                      className={
                        styles.quadrantScrollable
                      }
                    >
                      {similarityQuestions.length ===
                      0 ? (
                        <p
                          className={
                            styles.sectionEmpty
                          }
                        >
                          No cross-variant
                          similarity data is
                          available.
                        </p>
                      ) : (
                        <table
                          className={
                            styles.quadrantTable
                          }
                        >
                          <thead>
                            <tr>
                              <th>
                                Question
                              </th>
                              <th>
                                Similarity
                              </th>
                              <th>
                                Variant
                                Performance
                              </th>
                            </tr>
                          </thead>

                          <tbody>
                            {similarityQuestions.map(
                              (
                                question
                              ) => (
                                <tr
                                  key={
                                    question.exam_question_id ??
                                    question.question_number
                                  }
                                >
                                  <td>
                                    <strong>
                                      Q
                                      {
                                        question.question_number
                                      }
                                    </strong>
                                  </td>

                                  <td>
                                    <span
                                      className={
                                        Number(
                                          question.similarity_score
                                        ) >=
                                        0.8
                                          ? `${styles.similarityValue} ${styles.similarityHigh}`
                                          : `${styles.similarityValue} ${styles.similarityLow}`
                                      }
                                    >
                                      {formatPercent(
                                        question.similarity_score
                                      )}
                                    </span>
                                  </td>

                                  <td>
                                    <div
                                      className={
                                        styles.variantList
                                      }
                                    >
                                      {(
                                        question.variant_stats ??
                                        []
                                      ).map(
                                        (
                                          variant
                                        ) => (
                                          <span
                                            key={
                                              variant.variant_id
                                            }
                                          >
                                            <strong>
                                              {formatVariantDisplayLabel(
                                                variant
                                              )}
                                            </strong>

                                            <span>
                                              {formatPercent(
                                                variant.correct_rate
                                              )}{" "}
                                              awarded
                                              credit
                                            </span>

                                            <small>
                                              {
                                                variant.correct_count
                                              }
                                              /
                                              {
                                                variant.response_count
                                              }{" "}
                                              fully
                                              correct
                                            </small>
                                          </span>
                                        )
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              )
                            )}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </section>

                  {/* COURSE PERFORMANCE TREND */}
                  <section
                    className={`${styles.analyticsQuadrant} ${styles.analyticsQuadrantWide}`}
                    data-analysis-section="course-performance"
                  >
                    <div
                      className={
                        styles.quadrantHeader
                      }
                    >
                      <div>
                        <h2>
                          Course Performance
                          Trend
                        </h2>
                        <p>
                          Compare this exam
                          across course
                          offerings and years
                        </p>
                      </div>
                    </div>

                    <div
                      className={
                        styles.courseTrendContent
                      }
                    >
                      {coursePerformanceErrorMessage ? (
                        <p
                          className={
                            styles.sectionEmpty
                          }
                        >
                          {
                            coursePerformanceErrorMessage
                          }
                        </p>
                      ) : (
                        <CoursePerformanceTrend
                          exams={
                            coursePerformance?.exams ??
                            []
                          }
                          hidePointMarkers={
                            isExporting
                          }
                        />
                      )}
                    </div>
                  </section>
                </div>
              </div>
            )}
          </>
        )}

      {isExporting && (
        <div
          className={styles.exportOverlay}
          role="status"
          aria-live="polite"
        >
          <div
            className={
              styles.exportProgress
            }
          >
            <span
              className={styles.spinner}
              aria-hidden="true"
            />
            <strong>
              Preparing analysis export...
            </strong>
            <p>
              This may take a few seconds.
            </p>
          </div>
        </div>
      )}

      <Modal
        open={isPdfPreviewOpen}
        onClose={handleClosePdfPreview}
        title="Analysis PDF Preview"
        wide
        footer={
          <>
            <button
              type="button"
              className={
                styles.secondaryButton
              }
              onClick={
                handleClosePdfPreview
              }
            >
              Close
            </button>

            <button
              type="button"
              className={
                styles.downloadButton
              }
              onClick={handleDownloadPdf}
            >
              Download
            </button>
          </>
        }
      >
        <div
          className={
            styles.pdfModalContent
          }
        >
          <p
            className={
              styles.pdfPreviewDescription
            }
          >
            Review the complete analysis
            before downloading.
          </p>

          <div
            className={styles.pdfPreview}
          >
            <iframe
              src={pdfPreviewUrl}
              title={`${examTitle} analysis PDF preview`}
            />
          </div>
        </div>
      </Modal>
    </main>
  );
}
