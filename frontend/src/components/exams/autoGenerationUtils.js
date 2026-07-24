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

// Whether an exam_construction_config response reflects an instructor's
// actual saved choices, vs. the all-zero/empty sentinel both the
// construction-config GET endpoint and the pool-availability endpoint
// return when nothing has been saved yet.
export function hasSavedConstructionConfig(config) {
  return Number(config?.questions_per_exam) > 0 &&
    distributionTotal(config?.difficulty_distribution || {}) > 0
}

// Joins a list of strings the way spoken English would ("a", "a and b",
// "a, b, and c") — shared by any shortage/shortfall messaging that lists
// difficulty levels.
export function formatDifficultyList(levels) {
  if (levels.length === 1) return levels[0]
  if (levels.length === 2) return `${levels[0]} and ${levels[1]}`
  return `${levels.slice(0, -1).join(', ')}, and ${levels.at(-1)}`
}

// Rewrites the backend's raw InsufficientQuestionsError message ("need N
// more <level>") into an actionable sentence, leaving any other backend
// error message untouched.
export function getAvailabilityErrorGuidance(message) {
  if (!message.startsWith('Insufficient questions for difficulty distribution')) {
    return message
  }

  const shortages = [...message.matchAll(/need (\d+) more (easy|medium|hard)/g)]
    .map(match => ({ count: Number(match[1]), level: match[2] }))
  if (shortages.length === 0) return message

  const shortageList = formatDifficultyList(
    shortages.map(({ count, level }) => `${count} more ${level}`)
  )
  const levels = shortages.map(({ level }) => level)
  const difficultyList = formatDifficultyList(levels)
  const countLabel = levels.length === 1 ? 'this count' : 'these counts'
  return `Not enough questions: need ${shortageList}. Reduce ${countLabel} in Generation Configuration or link banks with more ${difficultyList} questions.`
}

export function getNoSpareQuestionWarning(warnings = []) {
  const levels = warnings.flatMap((message) => {
    const match = message.match(/^Using all \d+ available (easy|medium|hard) questions/)
    return match ? [match[1]] : []
  })

  if (levels.length === 0) return null
  return `No spare ${formatDifficultyList(levels)} questions — variants will reuse the same ones.`
}

// Turns a { easy: N, medium: N, hard: N } shortfall map (as returned by the
// reconcile-preview endpoint) into the same "Insufficient questions for
// difficulty distribution: need N more <level>, ..." shape the backend's
// InsufficientQuestionsError produces, so getAvailabilityErrorGuidance can
// render both cases with identical phrasing.
export function shortfallToErrorMessage(shortfall) {
  const parts = DIFFICULTY_LEVELS
    .filter((level) => Number(shortfall?.[level] || 0) > 0)
    .map((level) => `need ${shortfall[level]} more ${level}`)
  const base = 'Insufficient questions for difficulty distribution'
  return parts.length ? `${base}: ${parts.join(', ')}` : base
}
