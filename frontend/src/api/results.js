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