import { describe, expect, it } from 'vitest'
import {
  computeParameterValidationError,
  getMandatoryConflictGuidance,
  mandatoryCountsByDifficulty,
  rebalanceDistributionForTotal,
  shortfallToErrorMessage,
} from '../components/exams/autoGenerationUtils'

describe('mandatoryCountsByDifficulty', () => {
  it('counts only included, mandatory questions per difficulty', () => {
    const attached = [
      { difficulty: 'easy', is_mandatory: true, is_excluded: false },
      { difficulty: 'easy', is_mandatory: false, is_excluded: false },
      { difficulty: 'medium', is_mandatory: true, is_excluded: false },
      // Excluded mandatory questions no longer count toward the floor.
      { difficulty: 'medium', is_mandatory: true, is_excluded: true },
      { difficulty: 'hard', is_mandatory: false, is_excluded: false },
    ]

    expect(mandatoryCountsByDifficulty(attached)).toEqual({ easy: 1, medium: 1, hard: 0 })
  })

  it('returns all zeros for an empty list', () => {
    expect(mandatoryCountsByDifficulty([])).toEqual({ easy: 0, medium: 0, hard: 0 })
  })
})

describe('computeParameterValidationError', () => {
  const capacity = { easy: 10, medium: 10, hard: 10 }

  it('returns null when the distribution matches the total and stays within capacity and mandatory floors', () => {
    const result = computeParameterValidationError(
      { easy: 2, medium: 1, hard: 0 },
      3,
      { capacity, mandatoryCounts: { easy: 1, medium: 0, hard: 0 } }
    )
    expect(result).toBeNull()
  })

  it('flags a mismatch between the distribution total and questions_per_exam', () => {
    const result = computeParameterValidationError(
      { easy: 2, medium: 1, hard: 0 },
      5,
      { capacity, mandatoryCounts: {} }
    )
    expect(result).toBe('Difficulty distribution totals 3; expected 5.')
  })

  it('flags a count that exceeds bank capacity', () => {
    const result = computeParameterValidationError(
      { easy: 12, medium: 0, hard: 0 },
      12,
      { capacity: { easy: 5, medium: 10, hard: 10 }, mandatoryCounts: {} }
    )
    expect(result).toBe('Only 5 easy questions available across linked banks.')
  })

  it('flags a count reduced below its mandatory floor, with correct singular/plural wording', () => {
    const single = computeParameterValidationError(
      { easy: 1, medium: 0, hard: 0 },
      1,
      { capacity, mandatoryCounts: { easy: 2, medium: 0, hard: 0 } }
    )
    expect(single).toBe(
      'Cannot reduce easy to 1 — 2 mandatory easy questions are already selected. Unmark a mandatory question first, or keep the count higher.'
    )

    // Singular wording. The split must stay non-empty to be a *split* at all:
    // an all-zero distribution is the "no difficulty targeting" state now, not
    // a difficulty split that happens to ask for zero of everything.
    const plural = computeParameterValidationError(
      { easy: 0, medium: 1, hard: 0 },
      1,
      { capacity, mandatoryCounts: { easy: 1, medium: 0, hard: 0 } }
    )
    expect(plural).toBe(
      'Cannot reduce easy to 0 — 1 mandatory easy question is already selected. Unmark a mandatory question first, or keep the count higher.'
    )
  })

  describe('with difficulty targeting off', () => {
    it('blocks a count the linked banks cannot supply', () => {
      expect(
        computeParameterValidationError({ easy: 0, medium: 0, hard: 0 }, 30, {
          capacity, capacityTotal: 12, mandatoryCounts: {},
        })
      ).toBe('Only 12 questions available across linked banks.')
    })

    it('blocks a count smaller than the mandatory questions already marked', () => {
      // The doc's "6 mandatory but the exam only allows 5" rule.
      expect(
        computeParameterValidationError({ easy: 0, medium: 0, hard: 0 }, 5, {
          capacity, capacityTotal: 40, mandatoryCounts: { easy: 4, medium: 2, hard: 0 },
        })
      ).toBe('Cannot set Questions per exam to 5 — 6 questions are marked mandatory. Unmark one, or raise the count.')
    })

    it('accepts a plain count the pool can satisfy, with no difficulty rules applied', () => {
      expect(
        computeParameterValidationError({ easy: 0, medium: 0, hard: 0 }, 10, {
          capacity: { easy: 0, medium: 0, hard: 0 }, capacityTotal: 20, mandatoryCounts: { easy: 2 },
        })
      ).toBeNull()
    })
  })
})

describe('rebalanceDistributionForTotal', () => {
  it('scales counts down proportionally using the largest-remainder method', () => {
    const result = rebalanceDistributionForTotal({ easy: 2, medium: 2, hard: 2 }, { easy: 0, medium: 0, hard: 0 }, 3)
    expect(result).toEqual({ counts: { easy: 1, medium: 1, hard: 1 } })
  })

  it('never drops a level below its mandatory floor', () => {
    const result = rebalanceDistributionForTotal(
      { easy: 3, medium: 3, hard: 0 },
      { easy: 2, medium: 0, hard: 0 },
      2
    )
    // Only easy has a mandatory floor (2); medium has to shrink to 0 to fit.
    expect(result.counts.easy).toBeGreaterThanOrEqual(2)
    expect(result.counts.easy + result.counts.medium + result.counts.hard).toBe(2)
  })

  it('returns an error when the new total is below the combined mandatory floor', () => {
    const result = rebalanceDistributionForTotal(
      { easy: 1, medium: 1, hard: 1 },
      { easy: 1, medium: 1, hard: 0 },
      1
    )
    expect(result.counts).toBeUndefined()
    expect(result.error).toBe(
      'Cannot reduce Questions per exam to 1 — 2 mandatory questions require at least 2 slots.'
    )
  })

  it('preserves the largest-remainder rounding used elsewhere (e.g. 10 -> 3 with an uneven split)', () => {
    const result = rebalanceDistributionForTotal({ easy: 5, medium: 3, hard: 2 }, { easy: 0, medium: 0, hard: 0 }, 3)
    const total = result.counts.easy + result.counts.medium + result.counts.hard
    expect(total).toBe(3)
  })

  it('on growth, restores a reincludable question to its own difficulty instead of guessing easy', () => {
    // Reproduces decrease -> apply -> increase: the baseline (post-apply
    // attached breakdown) has already lost the excluded medium question,
    // but it's still attached and reincludable.
    const result = rebalanceDistributionForTotal(
      { easy: 2, medium: 0, hard: 0 },
      { easy: 0, medium: 0, hard: 0 },
      3,
      { easy: 0, medium: 1, hard: 0 }
    )
    expect(result).toEqual({ counts: { easy: 2, medium: 1, hard: 0 } })
  })

  it('on growth, falls back to proportional scaling once reincludable questions run out', () => {
    const result = rebalanceDistributionForTotal(
      { easy: 2, medium: 0, hard: 0 },
      { easy: 0, medium: 0, hard: 0 },
      4,
      { easy: 0, medium: 1, hard: 0 }
    )
    // 1 slot restored to medium (reincludable), 1 leftover slot scaled
    // proportionally across the post-restore {easy: 2, medium: 1, hard: 0}.
    const total = result.counts.easy + result.counts.medium + result.counts.hard
    expect(total).toBe(4)
    expect(result.counts.medium).toBeGreaterThanOrEqual(1)
  })
})

describe('getMandatoryConflictGuidance', () => {
  it('uses Questions per exam wording for an untargeted mandatory conflict', () => {
    expect(getMandatoryConflictGuidance({ any: 2 })).toBe(
      'Cannot reduce Questions per exam: would need to exclude 2 mandatory questions. Unmark them as mandatory first, or keep the count higher.'
    )
  })

  it('lists which difficulty levels have a conflict', () => {
    const message = getMandatoryConflictGuidance({ easy: 1, medium: 0, hard: 0 })
    expect(message).toContain('1 more easy')
    expect(message).toContain('Unmark them as mandatory first')
  })
})


describe('shortfallToErrorMessage', () => {
  it('preserves the untargeted any bucket so guidance stays in plain-count mode', () => {
    expect(shortfallToErrorMessage({ any: 3 })).toBe(
      'Insufficient questions in the linked pools: need 3 more questions'
    )
  })
})
