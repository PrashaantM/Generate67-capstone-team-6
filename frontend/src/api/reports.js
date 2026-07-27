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


export async function getExamReportOverview(examId) {
  const response = await api.get(`/reports/exams/${examId}`);
  return response.data;
}


export async function getStudentReport(examId, studentId) {
  const response = await api.get(
    `/reports/exams/${examId}/students/${studentId}`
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


function saveBlobResponse(response, fallbackName) {
  const filename = filenameFromDisposition(
    response.headers?.["content-disposition"],
    fallbackName
  );
  const url = window.URL.createObjectURL(response.data);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}


export async function downloadStudentReport({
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
  saveBlobResponse(
    response,
    `student-report.${format}`
  );
}


export async function downloadBulkStudentReports({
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
  saveBlobResponse(
    response,
    `student-reports.${format}`
  );
}
