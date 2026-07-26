import api from "./client";

export async function getExamSimilarity(examId) {
  const response = await api.get(`/analysis/exams/${examId}/similarity`);
  return response.data;
}

export async function getExamSummary(examId, variantId = null) {
  if (variantId === null || variantId === undefined || variantId === "") {
    const response = await api.get(`/analysis/exams/${examId}/summary`);
    return response.data;
  }

  const response = await api.get(`/analysis/exams/${examId}/summary`, {
    params: {
      variant_id: Number(variantId),
    },
  });

  return response.data;
}

export async function getCoursePerformance(courseId, filters = {}) {
  const params = {};

  if (filters.section) {
    params.section = filters.section;
  }

  if (filters.term) {
    params.term = filters.term;
  }

  if (filters.year !== null && filters.year !== undefined && filters.year !== "") {
    params.year = Number(filters.year);
  }

  if (filters.examTitle) {
    params.exam_title = filters.examTitle;
  }

  const response = await api.get(
    `/analysis/courses/${courseId}/performance`,
    { params }
  );

  return response.data;
}

export async function getCoursePerformance(
  courseId,
  { section = "", term = "", year = "" } = {}
) {
  const params = {}

  if (section) {
    params.section = section
  }

  if (term) {
    params.term = term
  }

  if (year !== "") {
    params.year = Number(year)
  }

  const response = await api.get(
    `/analysis/courses/${courseId}/performance`,
    Object.keys(params).length > 0 ? { params } : undefined
  )

  return response.data
}