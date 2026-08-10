import { describe, expect, it } from 'vitest'
import { parseAikenText, suggestBankNameFromFilename } from '../utils/aikenParser'

// Kept byte-for-byte identical to
// backend/tests/fixtures/sample_bank_aiken_broken.txt (inlined rather than
// read from disk since the frontend and backend run in separate containers
// with no shared filesystem) — this is the canonical acceptance-check file
// for the AIKEN parser's block-boundary rules.
const SAMPLE_BANK_AIKEN_BROKEN = [
  'What is the capital of France?',
  'A. London',
  'B. Paris',
  'C. Berlin',
  'ANSWER: B',
  '',
  'What is 2 + 2?',
  'A. 3',
  'B. 4',
  'ANSWER: B',
  'ANSWER: A',
  '',
  'What is the boiling point of water in Celsius?',
  'A. 90',
  'B. 100',
  'ANSWER: B',
  'just a stray comment here',
  '',
  'What color is the sky on a clear day?',
  'A. Green',
  'B. Blue',
  '',
  'Which planet is known as the Red Planet?',
  'A. Venus',
  'B. Mars',
  'ANSWER',
  '',
  'Which gas do plants absorb from the atmosphere?',
  '1. Oxygen',
  '2. Carbon Dioxide',
  'ANSWER: B',
  '',
  'What is the chemical symbol for water?',
  'A. H2O',
  'A. CO2',
  'ANSWER: A',
  '',
  'Who wrote Romeo and Juliet?',
  'A. Charles Dickens',
  'B. William Shakespeare',
  'ANSWER: C',
  '',
  'What is the largest planet in our solar system?',
  'some unexpected freeform note',
  'A. Earth',
  'B. Jupiter',
  'ANSWER: B',
  '',
  'What is the freezing point of water in Celsius?',
  'A. 0',
  'B. 32',
  'C. 100',
  'ANSWER: A',
].join('\n')

const VALID = [
  'What is 2+2?',
  'A. 3',
  'B. 4',
  'ANSWER: B',
  '',
  'What is the capital of France?',
  'A. London',
  'B. Paris',
  'C. Berlin',
  'ANSWER: B',
].join('\n')

describe('parseAikenText', () => {
  it('parses a valid file into questions with no issues', () => {
    const { questions, noQuestionsFound } = parseAikenText(VALID)

    expect(noQuestionsFound).toBe(false)
    expect(questions).toHaveLength(2)
    expect(questions.every((q) => q.issues.length === 0)).toBe(true)
    expect(questions[0].questionText).toBe('What is 2+2?')
    expect(questions[0].correctLabels).toEqual(['B'])
    expect(questions[1].options.map((o) => o.text)).toEqual(['London', 'Paris', 'Berlin'])
  })

  it('flags a blank file as having no question blocks at all', () => {
    const { questions, noQuestionsFound } = parseAikenText('')
    expect(questions).toEqual([])
    expect(noQuestionsFound).toBe(true)
  })

  it('still renders a row for prose with no AIKEN structure, rather than refusing any preview', () => {
    const { questions, noQuestionsFound } = parseAikenText('just some prose\nwith no options\n')
    expect(noQuestionsFound).toBe(false)
    expect(questions).toHaveLength(1)
    expect(questions[0].issues.length).toBeGreaterThan(0)
  })

  it('flags an answer letter that does not match any option as an invalid row, not a blocked file', () => {
    const { questions } = parseAikenText('Question?\nA. Yes\nB. No\nANSWER: C\n')
    expect(questions).toHaveLength(1)
    expect(questions[0].issues.some((issue) => issue.includes('does not match'))).toBe(true)
  })

  it('flags zero options as an invalid row', () => {
    const { questions } = parseAikenText('Question?\nANSWER: A\n')
    expect(questions).toHaveLength(1)
    expect(questions[0].issues).toContain('At least two answer options are required')
  })

  it('flags non-sequential option labels as an invalid row', () => {
    const { questions } = parseAikenText('Question?\nA. Yes\nC. No\nANSWER: A\n')
    expect(questions).toHaveLength(1)
    expect(questions[0].issues.some((issue) => issue.includes('sequential'))).toBe(true)
  })

  it('keeps valid questions and reports a partially invalid file instead of silently dropping the bad question', () => {
    const content = `${VALID}\n\nBroken question with no answer line\nA. only one option\n`
    const { questions } = parseAikenText(content)

    expect(questions).toHaveLength(3)
    expect(questions[0].issues).toEqual([])
    expect(questions[1].issues).toEqual([])
    expect(questions[2].issues.length).toBeGreaterThan(0)
    expect(questions[2].issues.some((issue) => issue.includes('Missing ANSWER line'))).toBe(true)
  })

  it('delimits blocks by blank lines only — text after ANSWER stays in the same block, not a new one', () => {
    const content = 'First question?\nA. Yes\nB. No\nANSWER: A\nstray line here\n'
    const { questions } = parseAikenText(content)

    expect(questions).toHaveLength(1)
    expect(questions[0].issues).toEqual(['Unexpected text after ANSWER line (line 5)'])
  })

  it('treats a block with two ANSWER lines as one question with a Multiple ANSWER lines issue', () => {
    const { questions } = parseAikenText('Question?\nA. Yes\nB. No\nANSWER: A\nANSWER: B\n')

    expect(questions).toHaveLength(1)
    expect(questions[0].issues).toEqual(['Multiple ANSWER lines'])
  })

  it('reports Missing ANSWER line alone when nothing else is wrong', () => {
    const { questions } = parseAikenText('Question?\nA. Yes\nB. No\n')

    expect(questions[0].issues).toEqual(['Missing ANSWER line'])
  })

  it('reports a bare ANSWER line as Malformed, not unexpected text', () => {
    const { questions } = parseAikenText('Question?\nA. Yes\nB. No\nANSWER\n')

    expect(questions[0].issues).toEqual(['Malformed ANSWER line'])
  })

  it('reports digit-prefixed options as Unrecognized option format and does not merge them into the question text', () => {
    const { questions } = parseAikenText('Question?\n1. Yes\n2. No\nANSWER: A\n')

    expect(questions[0].questionText).toBe('Question?')
    expect(questions[0].issues).toContain('Unrecognized option format (line 2)')
    expect(questions[0].issues).toContain('Unrecognized option format (line 3)')
  })

  it('treats stray content mid-block as invalid even when options and answer look otherwise fine', () => {
    const { questions } = parseAikenText('Question?\nsome unexpected note\nA. Yes\nB. No\nANSWER: A\n')

    expect(questions[0].issues).toContain('Unexpected content in question block (line 2)')
  })

  it('matches the specified acceptance result for sample_bank_aiken_broken.txt: 10 detected, 2 valid (first and last), 8 invalid', () => {
    const { questions, noQuestionsFound } = parseAikenText(SAMPLE_BANK_AIKEN_BROKEN)

    expect(noQuestionsFound).toBe(false)
    expect(questions).toHaveLength(10)

    const validIndices = questions
      .map((question, index) => (question.issues.length === 0 ? index : null))
      .filter((index) => index !== null)
    expect(validIndices).toEqual([0, 9])

    const invalidCount = questions.filter((question) => question.issues.length > 0).length
    expect(invalidCount).toBe(8)
  })
})

describe('suggestBankNameFromFilename', () => {
  it('strips a single extension', () => {
    expect(suggestBankNameFromFilename('midterm bank.txt')).toBe('midterm bank')
  })

  it('leaves filenames without an extension untouched', () => {
    expect(suggestBankNameFromFilename('midterm')).toBe('midterm')
  })
})
