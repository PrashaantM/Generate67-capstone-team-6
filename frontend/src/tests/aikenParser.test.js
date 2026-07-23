import { describe, expect, it } from 'vitest'
import { parseAikenText, suggestBankNameFromFilename } from '../utils/aikenParser'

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
    expect(questions[0].correctLabel).toBe('B')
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

  it('reports a boundary problem without losing the next question block', () => {
    const content = 'First question?\nA. Yes\nB. No\nstray line here\nANSWER: A\n'
    const { questions } = parseAikenText(content)

    expect(questions).toHaveLength(2)
    expect(questions[0].issues.some((issue) => issue.includes('Unexpected text after answer options'))).toBe(true)
    expect(questions[1].row).toBeGreaterThan(questions[0].row)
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
