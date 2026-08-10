import api from "./client";


export async function getReportFilterOptions() {
  const response = await api.get("/reports/filters");
  return response.data;
}


export async function getOfferingReportAvailability(offeringId) {
  const response = await api.get(
    `/reports/offerings/${offeringId}/availability`
  );
  return response.data;
}


export async function getExamReportOverview(examId, { anonymize = false } = {}) {
  const response = await api.get(`/reports/exams/${examId}`, {
    params: { anonymize },
  });
  return response.data;
}


export async function getStudentReport(
  examId,
  studentId,
  { anonymize = false } = {}
) {
  const response = await api.get(
    `/reports/exams/${examId}/students/${studentId}`,
    {
      params: { anonymize },
    }
  );
  return response.data;
}


function filenameFromDisposition(disposition, fallbackName) {
  if (!disposition) return fallbackName;
  const utf8Match = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match) return decodeURIComponent(utf8Match[1]);
  const quotedMatch = disposition.match(/filename="([^"]+)"/i);
  if (quotedMatch) return quotedMatch[1];
  const plainMatch = disposition.match(/filename=([^;]+)/i);
  return plainMatch ? plainMatch[1].trim() : fallbackName;
}


function exportFileFromResponse(response, fallbackName, format) {
  return {
    blob: response.data,
    filename: filenameFromDisposition(
      response.headers?.["content-disposition"],
      fallbackName
    ),
    format,
  };
}


export async function fetchStudentReportExport({
  examId,
  studentId,
  format,
  anonymize = false,
  includeAnswerKey = true,
}) {
  const response = await api.get(
    `/reports/exams/${examId}/students/${studentId}/${format}`,
    {
      params: {
        anonymize,
        include_answer_key: includeAnswerKey,
      },
      responseType: "blob",
    }
  );
  return exportFileFromResponse(response, `student-report.${format}`, format);
}


export async function fetchBulkStudentReportsExport({
  examId,
  studentIds,
  format,
  anonymize = false,
  includeAnswerKey = true,
}) {
  const response = await api.post(
    `/reports/exams/${examId}/bulk/${format}`,
    {
      student_ids: studentIds,
      anonymize,
      include_answer_key: includeAnswerKey,
    },
    {
      responseType: "blob",
    }
  );
  return exportFileFromResponse(response, `student-reports.${format}`, format);
}
