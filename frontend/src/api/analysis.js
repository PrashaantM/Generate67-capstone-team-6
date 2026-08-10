import api from "./client";

function removeEmptyParams(params) {
  return Object.fromEntries(
    Object.entries(params).filter(
      ([, value]) =>
        value !== undefined &&
        value !== null &&
        value !== ""
    )
  );
}

export async function getExamSimilarity(examId) {
  const response = await api.get(
    `/analysis/exams/${examId}/similarity`
  );

  return response.data;
}

export async function getExamSummary(examId, variantId = null) {
  const params = removeEmptyParams({
    variant_id: variantId,
  });

  const response = await api.get(
    `/analysis/exams/${examId}/summary`,
    { params }
  );

  return response.data;
}

export async function getCoursePerformance(
  courseId,
  filters = {}
) {
  const params = removeEmptyParams({
    section: filters.section,
    term: filters.term,
    year: filters.year,
    exam_title: filters.examTitle,
  });

  const response = await api.get(
    `/analysis/courses/${courseId}/performance`,
    { params }
  );

  return response.data;
}