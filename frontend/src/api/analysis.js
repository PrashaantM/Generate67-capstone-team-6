import api from "./client";

export async function getExamSimilarity(examId) {
  const response = await api.get(`/analysis/exams/${examId}/similarity`);
  return response.data;
}

export async function getExamSummary(examId) {
  const response = await api.get(`/analysis/exams/${examId}/summary`);
  return response.data;
}