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

// Whether the instructor asked for a specific per-difficulty split at all.
// Difficulty targeting is an Advanced option: the ordinary flow is "give me N
// questions from this pool", stored as an empty/all-zero distribution. Mirrors
// the backend's is_difficulty_targeted in services/exam_auto_generation.py.
export function isDifficultyTargeted(distribution) {
  return distributionTotal(distribution) > 0
}

export function validateDistribution(questionsPerExam, distribution) {
  const errors = []
  const total = distributionTotal(distribution)

  // Nothing to reconcile against when no split was asked for -- the count is
  // the whole target. Deliberately silent about a count of 0 (a fresh exam
  // before anything is configured): that is computeParameterValidationError's
  // rule, and raising it here would replace the Question Availability card
  // with an error the instructor has not had a chance to cause yet.
  if (!isDifficultyTargeted(distribution)) return errors

  if (total !== Number(questionsPerExam)) {
    errors.push(
      `Question counts must add up to ${questionsPerExam} (currently ${total}).`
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
// A positive questions_per_exam is the whole signal: with difficulty targeting
// off (the ordinary case) there is no distribution to look at, so requiring one
// here would report every plain "10 questions" config as unsaved.
export function hasSavedConstructionConfig(config) {
  return Number(config?.questions_per_exam) > 0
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
  // Difficulty targeting off -- the backend reports a plain shortfall, so the
  // guidance must not send the instructor to difficulty counts that aren't on
  // screen. Mirrors InsufficientQuestionsError's untargeted branch.
  const plainShortage = message.match(
    /^Insufficient questions in the linked pools: need (\d+) more question/
  )
  if (plainShortage) {
    return `Not enough questions: need ${plainShortage[1]} more. Lower Questions per exam in Generation Configuration, or link banks with more questions.`
  }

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
  // With difficulty targeting off the backend emits the same sentence without
  // a level in it, so the untargeted case is matched first.
  if (warnings.some((message) => /^Using all \d+ available questions/.test(message))) {
    return 'No spare questions — variants will reuse the same ones.'
  }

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
  const untargeted = Number(shortfall?.any || 0)
  if (untargeted > 0) {
    return `Insufficient questions in the linked pools: need ${untargeted} more question${untargeted === 1 ? '' : 's'}`
  }

  const parts = DIFFICULTY_LEVELS
    .filter((level) => Number(shortfall?.[level] || 0) > 0)
    .map((level) => `need ${shortfall[level]} more ${level}`)
  const base = 'Insufficient questions for difficulty distribution'
  return parts.length ? `${base}: ${parts.join(', ')}` : base
}

// How many currently-included, currently-mandatory questions there are per
// difficulty — the hard floor a difficulty count can never be edited below,
// since reconciliation is never allowed to exclude a mandatory question.
export function mandatoryCountsByDifficulty(attachedQuestions = []) {
  const counts = emptyDistribution()
  attachedQuestions.filter(isIncludedQuestion).forEach((question) => {
    if (question.is_mandatory && counts[question.difficulty] !== undefined) {
      counts[question.difficulty] += 1
    }
  })
  return counts
}

// Single source of truth for whether a { difficulty_distribution,
// questions_per_exam } pair is actually save-able: used both for the live
// parameter-editing form and for deciding whether a saved preset is
// "compatible" with the exam's current mandatory questions and linked-bank
// capacity. Returns a human-readable message, or null when everything is
// fine.
export function computeParameterValidationError(
  distribution,
  questionsPerExam,
  { capacity = {}, mandatoryCounts = {}, capacityTotal = null } = {}
) {
  const total = distributionTotal(distribution)
  const target = Number(questionsPerExam) || 0

  // Difficulty targeting off: the only rules are the doc's two blocking
  // cases -- the pool must be able to supply the count, and the mandatory
  // questions must fit inside it.
  if (!isDifficultyTargeted(distribution)) {
    // Mandatory first: when the count is too low *because* questions are
    // pinned, saying so is more use than "must be at least 1", and it is the
    // message that tells the instructor which of the two things to change.
    const mandatoryTotal = distributionTotal(mandatoryCounts)
    if (mandatoryTotal > target) {
      const plural = mandatoryTotal === 1 ? '' : 's'
      const verb = mandatoryTotal === 1 ? 'is' : 'are'
      return `Cannot set Questions per exam to ${target} — ${mandatoryTotal} question${plural} ${verb} marked mandatory. Unmark one, or raise the count.`
    }

    if (target < 1) return 'Questions per exam must be at least 1.'

    const available = capacityTotal == null
      ? distributionTotal(capacity)
      : Number(capacityTotal) || 0
    if (target > available) {
      const plural = available === 1 ? '' : 's'
      return `Only ${available} question${plural} available across linked banks.`
    }

    return null
  }

  if (total !== target) {
    return `Difficulty distribution totals ${total}; expected ${target}.`
  }

  const capViolation = DIFFICULTY_LEVELS
    .map((level) => ({ level, requested: Number(distribution?.[level] || 0), cap: capacity[level] ?? 0 }))
    .find(({ requested, cap }) => requested > cap)
  if (capViolation) {
    return `Only ${capViolation.cap} ${capViolation.level} questions available across linked banks.`
  }

  const mandatoryViolation = DIFFICULTY_LEVELS
    .map((level) => ({ level, requested: Number(distribution?.[level] || 0), floor: mandatoryCounts[level] ?? 0 }))
    .find(({ requested, floor }) => requested < floor)
  if (mandatoryViolation) {
    const { level, requested, floor } = mandatoryViolation
    const isVerb = floor === 1 ? 'is' : 'are'
    const plural = floor === 1 ? '' : 's'
    return `Cannot reduce ${level} to ${requested} — ${floor} mandatory ${level} question${plural} ${isVerb} already selected. Unmark a mandatory question first, or keep the count higher.`
  }

  return null
}

// Shared largest-remainder scaling used by rebalanceDistributionForTotal for
// both shrinking and any growth left over after restoring reincludable
// questions (see below) — never drops a level below its mandatory floor.
function proportionalScale(distribution, mandatoryCounts, target) {
  const totalMandatory = distributionTotal(mandatoryCounts)
  const reducibleNewTotal = target - totalMandatory
  const weights = DIFFICULTY_LEVELS.map((level) => ({
    level,
    weight: Math.max(0, Number(distribution?.[level] || 0) - Number(mandatoryCounts?.[level] || 0)),
  }))
  const reducibleOldTotal = weights.reduce((sum, { weight }) => sum + weight, 0)

  const counts = {}
  if (reducibleOldTotal <= 0) {
    DIFFICULTY_LEVELS.forEach((level) => { counts[level] = Number(mandatoryCounts?.[level] || 0) })
    if (reducibleNewTotal > 0) counts[DIFFICULTY_LEVELS[0]] += reducibleNewTotal
    return counts
  }

  const exact = weights.map(({ level, weight }) => {
    const raw = (weight / reducibleOldTotal) * reducibleNewTotal
    return { level, floor: Math.floor(raw), remainder: raw - Math.floor(raw) }
  })
  let extra = reducibleNewTotal - exact.reduce((sum, item) => sum + item.floor, 0)
  exact.forEach((item) => { counts[item.level] = item.floor })
  for (const item of [...exact].sort((a, b) => b.remainder - a.remainder)) {
    if (extra <= 0) break
    counts[item.level] += 1
    extra -= 1
  }
  DIFFICULTY_LEVELS.forEach((level) => {
    counts[level] = (counts[level] || 0) + Number(mandatoryCounts?.[level] || 0)
  })
  return counts
}

// Rescales a difficulty distribution to a new total, preserving each level's
// current share as closely as possible (largest remainder method, same
// technique as the count/percentage conversion in ExamParametersPanel) while
// never dropping a level below its mandatory floor. Returns `{ counts }` on
// success or `{ error }` when the new total can't fit the mandatory
// questions already selected.
//
// `reincludableCounts` (per-difficulty counts of already-attached, softly-
// excluded questions that reconciliation can restore for free — see
// attachedStats.reincludableByDifficulty in ExamParametersPanel) matters
// only when growing: a prior decrease excludes a specific question at a
// specific difficulty, and once that's applied, the baseline distribution
// this function scales from no longer reflects that difficulty at all.
// Without this, growing the total back up falls through to proportional
// scaling, which has no memory of which difficulty was excluded and can
// request one that's already at capacity instead of restoring the question
// that's sitting there reincludable. So on growth, first return slots to
// levels with reincludable questions, then proportionally scale any
// remaining growth.
export function rebalanceDistributionForTotal(distribution, mandatoryCounts, newTotal, reincludableCounts = {}) {
  const target = Math.max(0, Number(newTotal) || 0)
  const totalMandatory = distributionTotal(mandatoryCounts)

  if (target < totalMandatory) {
    const plural = totalMandatory === 1 ? '' : 's'
    const verb = totalMandatory === 1 ? 'requires' : 'require'
    return {
      error: `Cannot reduce Questions per exam to ${target} — ${totalMandatory} mandatory question${plural} ${verb} at least ${totalMandatory} slot${plural}.`,
    }
  }

  const currentTotal = distributionTotal(distribution)
  if (target > currentTotal) {
    const restored = {}
    DIFFICULTY_LEVELS.forEach((level) => { restored[level] = Number(distribution?.[level] || 0) })
    let remaining = target - currentTotal
    for (const level of DIFFICULTY_LEVELS) {
      if (remaining <= 0) break
      const take = Math.min(remaining, Math.max(0, Number(reincludableCounts?.[level] || 0)))
      restored[level] += take
      remaining -= take
    }
    return { counts: remaining > 0 ? proportionalScale(restored, mandatoryCounts, target) : restored }
  }

  return { counts: proportionalScale(distribution, mandatoryCounts, target) }
}

// Formats the backend's `mandatory_conflict` map (returned by the
// reconcile-preview/apply endpoints) into the same sentence style as
// computeParameterValidationError's mandatory-floor message — used as a
// defense-in-depth fallback if the client-side check above somehow missed a
// conflict (e.g. stale attached-question data).
export function getMandatoryConflictGuidance(conflict = {}) {
  const untargeted = Number(conflict?.any || 0)
  const guidance = 'Unmark them as mandatory first, or keep the count higher.'
  if (untargeted > 0) {
    return `Cannot reduce Questions per exam: would need to exclude ${untargeted} mandatory question${untargeted === 1 ? '' : 's'}. ${guidance}`
  }

  const parts = DIFFICULTY_LEVELS
    .filter((level) => Number(conflict[level] || 0) > 0)
    .map((level) => `${conflict[level]} more ${level}`)
  if (parts.length === 0) {
    return `Cannot reduce difficulty distribution: it would exclude mandatory question(s). ${guidance}`
  }
  return `Cannot reduce difficulty distribution: would need to exclude ${formatDifficultyList(parts)} mandatory question(s). ${guidance}`
}
