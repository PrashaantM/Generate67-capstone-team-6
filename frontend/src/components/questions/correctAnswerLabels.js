/**
 * Build a human-readable correct-answer summary from selected option indexes.
 * Indexes map to A, B, C… labels used in the question form.
 */
export function formatCorrectAnswerLabel(correctIndexes = []) {
  const labels = [...correctIndexes]
    .filter((index) => Number.isInteger(index) && index >= 0)
    .sort((a, b) => a - b)
    .map((index) => String.fromCharCode(65 + index))

  if (labels.length === 0) {
    return 'Correct answer: none selected'
  }

  if (labels.length === 1) {
    return `Correct answer: ${labels[0]}`
  }

  return `Correct answers: ${labels.join(', ')}`
}
