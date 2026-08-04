import { useState } from 'react'
import { updateExam } from '../api/client'

// Shared "mark a finalized exam complete" flow (PATCH /exams/{id} with
// status: 'completed') -- used by both the Manage Exams list and the Course
// Details exam cards, so the backend call and the zero-variant guard can
// never drift between the two entry points.
export default function useExamCompletion () {
  const [completionBlockedExam, setCompletionBlockedExam] = useState(null)

  async function completeExam (exam) {
    if (exam.variant_count === 0) {
      setCompletionBlockedExam(exam)
      return null
    }
    if (!window.confirm('Mark this exam as complete?')) return null

    const response = await updateExam(exam.exam_id, { status: 'completed' })
    return response.data
  }

  function closeCompletionBlocked () {
    setCompletionBlockedExam(null)
  }

  return { completeExam, completionBlockedExam, closeCompletionBlocked }
}
