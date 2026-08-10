import api from "./client";

export async function uploadExamResults(examId, file) {
  const formData = new FormData();
  formData.append("file", file);

  const response = await api.post(
    `/results/exams/${examId}/upload`,
    formData,
    {
      headers: {
        "Content-Type": "multipart/form-data",
      },
    }
  );

  return response.data;
}

export async function getResultUploadHistory(examId) {
  const response = await api.get(`/results/exams/${examId}/uploads`);
  return response.data;
}

export async function removeExamResults(examId) {
  const response = await api.delete(`/results/exams/${examId}`);
  return response.data;
}