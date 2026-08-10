import api from "./client";

export async function getGradingQueue(examId) {
  const response = await api.get(`/grading/exams/${examId}/questions`);
  return response.data;
}

/**
 * A question and every response to it, for the grading grid.
 *
 * Reserves nothing, so two graders may hold the same list and neither is
 * turned away. Responses another grader has already settled come back graded,
 * with their name on them.
 */
export async function getQuestionResponses(examId, examQuestionId) {
  const response = await api.get(
    `/grading/exams/${examId}/questions/${examQuestionId}/responses`
  );
  return response.data;
}

/**
 * Record one response's marks, as soon as the grader has settled it.
 *
 * Omitting both marks and blanks records zero, which is what an answer graded
 * Incorrect comes to. Refused with 409 when someone else has already graded
 * the response: changing that is a regrade, which states a reason.
 */
export async function saveResponseMarks(responseId, { marks, blanks, graderComment } = {}) {
  const response = await api.put(`/grading/responses/${responseId}/marks`, {
    marks: marks ?? null,
    blanks: blanks ?? null,
    grader_comment: graderComment ?? null
  });
  return response.data;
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

/**
 * Every mark change across one exam, newest first.
 *
 * Pass examQuestionId to narrow it to one question. Only regrades appear: a
 * first grade is not a change to anything.
 */
export async function getExamGradeHistory(
  examId,
  { examQuestionId = null, limit = 50, offset = 0 } = {}
) {
  const response = await api.get(`/grading/exams/${examId}/grade-history`, {
    params: {
      exam_question_id: examQuestionId ?? undefined,
      limit,
      offset
    }
  });
  return response.data;
}
