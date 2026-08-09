// Display names for question types, shared so a question reads the same way
// wherever it appears: the question form's type picker, the import preview,
// and the exam question lists.

const QUESTION_TYPE_LABELS = {
  mc: 'Multiple choice',
  ma: 'Multi-select',
  tf: 'True / False',
  short_answer: 'Short answer',
  cloze: 'Fill in the blank'
}

// Types whose marks cannot come from a scanned answer sheet, because the
// student writes free text rather than filling in a choice. These are printed
// with a write-in area, imported unscored, and graded by hand through
// analytics. Mirrors MANUALLY_GRADED_QUESTION_TYPES in the backend's
// app/schemas/questions.py.
const MANUALLY_GRADED_QUESTION_TYPES = new Set(['short_answer', 'cloze'])

export function questionTypeLabel (questionType) {
  return QUESTION_TYPE_LABELS[questionType] ?? '—'
}

export function isManuallyGradedQuestion (questionType) {
  return MANUALLY_GRADED_QUESTION_TYPES.has(questionType)
}

export { QUESTION_TYPE_LABELS }
