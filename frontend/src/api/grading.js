import api from "./client";

export async function getGradingQueue(examId) {
  const response = await api.get(`/grading/exams/${examId}/questions`);
  return response.data;
}

/**
 * Reserve ungraded responses to work on.
 *
 * scope "question" takes every remaining response at once, which is how one
 * grader normally handles a whole question. scope "batch" takes batchSize at a
 * time, for when several people split one question.
 */
export async function claimGradingBatch(examId, examQuestionId, { scope, batchSize } = {}) {
  const response = await api.post(
    `/grading/exams/${examId}/questions/${examQuestionId}/claims`,
    { scope: scope ?? "batch", batch_size: batchSize ?? null }
  );
  return response.data;
}

/**
 * Record marks for a reserved batch.
 *
 * Every reserved response is settled, not only the ones in `entries`: an
 * omitted response is a deliberate zero, since a grader enters marks for the
 * answers that earned some and leaves the rest.
 */
export async function confirmGradingBatch(sessionId, entries, { endSession = true } = {}) {
  const response = await api.put(`/grading/sessions/${sessionId}/marks`, {
    entries,
    end_session: endSession
  });
  return response.data;
}

export async function releaseGradingBatch(sessionId) {
  await api.delete(`/grading/sessions/${sessionId}`);
}

export async function recordRemainingAsZero(examId, examQuestionId) {
  const response = await api.post(
    `/grading/exams/${examId}/questions/${examQuestionId}/record-remaining`,
    { confirm: true }
  );
  return response.data;
}

export async function searchGradingResponses(examId, search) {
  const response = await api.get(`/grading/exams/${examId}/responses`, {
    params: { search }
  });
  return response.data;
}

export async function regradeResponse(responseId, payload) {
  const response = await api.patch(`/grading/responses/${responseId}`, payload);
  return response.data;
}

export async function getResponseGradeHistory(responseId) {
  const response = await api.get(`/grading/responses/${responseId}/history`);
  return response.data;
}
