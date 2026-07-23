export const DIFFICULTY_LEVELS = ['easy', 'medium', 'hard']

export function isIncludedQuestion(question) {
  return !question.is_excluded
}

export const DEFAULT_MARKS_BY_DIFFICULTY = {
  easy: 1,
  medium: 2,
  hard: 3,
}

export function emptyDistribution() {
  return { easy: 0, medium: 0, hard: 0 }
}

export function distributionTotal(distribution) {
  return DIFFICULTY_LEVELS.reduce(
    (sum, level) => sum + Number(distribution?.[level] || 0),
    0
  )
}

export function validateDistribution(questionsPerExam, distribution) {
  const errors = []
  const total = distributionTotal(distribution)

  if (total !== Number(questionsPerExam)) {
    errors.push(
      `Difficulty counts must add up to ${questionsPerExam} (currently ${total}).`
    )
  }

  for (const level of DIFFICULTY_LEVELS) {
    const count = Number(distribution?.[level] || 0)
    if (count < 0 || Number.isNaN(count)) {
      errors.push(`${level} count must be zero or greater.`)
    }
  }

  return errors
}

export function validateMarksByDifficulty(marksByDifficulty) {
  const errors = []

  for (const level of DIFFICULTY_LEVELS) {
    const value = Number(marksByDifficulty?.[level])
    if (!value || value <= 0 || Number.isNaN(value)) {
      errors.push(`${level} marks must be greater than zero.`)
    }
  }

  return errors
}
