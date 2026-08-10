// Whether an archived exam can be restored, kept in one place so the exam
// list and Exam Detail can't drift apart on the rule the unarchive endpoint
// actually enforces.
//
// An archived *offering* is deliberately not a blocker: those exams stay
// reachable through "Other Offerings -> Archived Offerings" so work can be
// pulled back. Only an archived course blocks outright, and inside a still
// active offering only the creating instructor may restore their own exam.
//
// Returns the reason it is blocked, or '' when unarchiving is allowed.
export function unarchiveBlockedReason (exam, currentUserId) {
  if (exam.course_status === 'archived') {
    return 'Course is archived — unarchive the course first'
  }

  const isOtherInstructorsExam =
    currentUserId != null &&
    exam.created_by_user_id != null &&
    Number(exam.created_by_user_id) !== currentUserId

  if (isOtherInstructorsExam && exam.offering_status !== 'archived') {
    return 'Only the creating instructor can unarchive this exam'
  }

  return ''
}
