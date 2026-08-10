import { describe, expect, it } from 'vitest'

import {
  DUPLICATE_IN_BANK_EXACT,
  DUPLICATE_IN_BANK_TEXT,
  DUPLICATE_IN_FILE,
  buildExistingQuestionIndex,
  findDuplicateQuestions,
  normalizeText,
} from '../utils/duplicateQuestions'

function storedMc (text, options) {
  return {
    question_text: text,
    question_type: 'mc',
    answer_options: options.map(([option_text, is_correct], index) => ({
      answer_option_id: index + 1,
      option_text,
      default_label: String.fromCharCode(65 + index),
      is_correct,
      is_displayed: true,
      blank_key: null,
    })),
  }
}

function previewMc (questionText, options, correctLabels) {
  return {
    questionText,
    issues: [],
    options: options.map((text, index) => ({
      label: String.fromCharCode(65 + index),
      text,
    })),
    correctLabels,
  }
}

function previewShortAnswer (questionText, accepted) {
  return {
    questionText,
    issues: [],
    questionType: 'short_answer',
    options: [],
    correctLabels: [],
    acceptedAnswers: accepted.map((text) => ({ text, blankKey: null })),
  }
}

const EXISTING = [storedMc('What is 2+2?', [['3', false], ['4', true]])]

function verdicts (questions, existing = EXISTING) {
  return findDuplicateQuestions(questions, buildExistingQuestionIndex(existing))
}

describe('normalizeText', () => {
  it('lowercases, trims, and collapses whitespace', () => {
    expect(normalizeText('  What   IS  2+2? ')).toBe('what is 2+2?')
  })

  it('treats null and undefined as empty', () => {
    expect(normalizeText(null)).toBe('')
    expect(normalizeText(undefined)).toBe('')
  })
})

describe('findDuplicateQuestions against the destination bank', () => {
  it('flags an identical question and its answers as an exact duplicate', () => {
    const [verdict] = verdicts([previewMc('What is 2+2?', ['3', '4'], ['B'])])

    expect(verdict.severity).toBe(DUPLICATE_IN_BANK_EXACT)
  })

  it('ignores case and spacing differences in the question text', () => {
    const [verdict] = verdicts([previewMc('  what  IS 2+2? ', ['3', '4'], ['B'])])

    expect(verdict.severity).toBe(DUPLICATE_IN_BANK_EXACT)
  })

  it('ignores the order the answer options are listed in', () => {
    const [verdict] = verdicts([previewMc('What is 2+2?', ['4', '3'], ['A'])])

    expect(verdict.severity).toBe(DUPLICATE_IN_BANK_EXACT)
  })

  it('warns rather than errors when the text matches but the options differ', () => {
    const [verdict] = verdicts([previewMc('What is 2+2?', ['3', '5'], ['B'])])

    expect(verdict.severity).toBe(DUPLICATE_IN_BANK_TEXT)
  })

  it('treats a different correct answer as a different question, not an exact duplicate', () => {
    const [verdict] = verdicts([previewMc('What is 2+2?', ['3', '4'], ['A'])])

    expect(verdict.severity).toBe(DUPLICATE_IN_BANK_TEXT)
  })

  it('returns null for a question the bank does not have', () => {
    expect(verdicts([previewMc('What is 3+3?', ['5', '6'], ['B'])])).toEqual([null])
  })

  it('matches a short-answer question on its accepted answers', () => {
    const existing = [
      {
        question_text: 'Who invented television?',
        question_type: 'short_answer',
        answer_options: [
          {
            answer_option_id: 1,
            option_text: 'Zworykin',
            default_label: 'A',
            is_correct: false,
            is_displayed: false,
            blank_key: null,
          },
        ],
      },
    ]

    // One question per call: two same-text rows in one file would be an
    // in-file duplicate, which is a different rule.
    const index = buildExistingQuestionIndex(existing)
    const [exact] = findDuplicateQuestions(
      [previewShortAnswer('Who invented television?', ['zworykin'])],
      index
    )
    const [differing] = findDuplicateQuestions(
      [previewShortAnswer('Who invented television?', ['Farnsworth'])],
      index
    )

    expect(exact.severity).toBe(DUPLICATE_IN_BANK_EXACT)
    expect(differing.severity).toBe(DUPLICATE_IN_BANK_TEXT)
  })

  it('matches the right one when the bank holds the same text with two different answer sets', () => {
    const existing = [
      storedMc('What is 2+2?', [['3', false], ['4', true]]),
      storedMc('What is 2+2?', [['four', true], ['five', false]]),
    ]

    const index = buildExistingQuestionIndex(existing)
    const check = (question) => findDuplicateQuestions([question], index)[0]

    expect(check(previewMc('What is 2+2?', ['3', '4'], ['B'])).severity)
      .toBe(DUPLICATE_IN_BANK_EXACT)
    expect(check(previewMc('What is 2+2?', ['four', 'five'], ['A'])).severity)
      .toBe(DUPLICATE_IN_BANK_EXACT)
    expect(check(previewMc('What is 2+2?', ['7', '8'], ['A'])).severity)
      .toBe(DUPLICATE_IN_BANK_TEXT)
  })
})

describe('findDuplicateQuestions within the file', () => {
  it('flags the later copy and leaves the first one importable', () => {
    const [first, second] = findDuplicateQuestions([
      previewMc('What is 3+3?', ['5', '6'], ['B']),
      previewMc('what is 3+3?', ['5', '6'], ['B']),
    ])

    expect(first).toBeNull()
    expect(second.severity).toBe(DUPLICATE_IN_FILE)
    expect(second.message).toContain('#1')
  })

  it('flags a repeat even when its answers differ', () => {
    const [, second] = findDuplicateQuestions([
      previewMc('What is 3+3?', ['5', '6'], ['B']),
      previewMc('What is 3+3?', ['1', '2'], ['A']),
    ])

    expect(second.severity).toBe(DUPLICATE_IN_FILE)
  })

  it('points every later copy back at the first one', () => {
    const [, second, third] = findDuplicateQuestions([
      previewMc('Repeated', ['a', 'b'], ['A']),
      previewMc('Repeated', ['a', 'b'], ['A']),
      previewMc('Repeated', ['a', 'b'], ['A']),
    ])

    expect(second.message).toContain('#1')
    expect(third.message).toContain('#1')
  })

  it('takes precedence over an exact match in the bank', () => {
    const [, second] = verdicts([
      previewMc('What is 2+2?', ['3', '4'], ['B']),
      previewMc('What is 2+2?', ['3', '4'], ['B']),
    ])

    expect(second.severity).toBe(DUPLICATE_IN_FILE)
  })
})

describe('findDuplicateQuestions edge cases', () => {
  it('skips rows that failed to parse, which cannot be imported anyway', () => {
    const unparsed = { questionText: 'What is 2+2?', issues: ['Missing answer'], options: [] }

    expect(verdicts([unparsed])).toEqual([null])
  })

  it('reports only in-file duplicates when there is no destination bank yet', () => {
    const [first, second] = findDuplicateQuestions([
      previewMc('What is 2+2?', ['3', '4'], ['B']),
      previewMc('What is 2+2?', ['3', '4'], ['B']),
    ])

    expect(first).toBeNull()
    expect(second.severity).toBe(DUPLICATE_IN_FILE)
  })

  it('does not match blank question text against other blank text', () => {
    const blank = { questionText: '   ', issues: [], options: [], correctLabels: [] }

    expect(findDuplicateQuestions([blank, blank])).toEqual([null, null])
  })
})
