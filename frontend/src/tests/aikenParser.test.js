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
  it('parses a valid file into questions with no errors', () => {
    const { questions, errors } = parseAikenText(VALID)

    expect(errors).toEqual([])
    expect(questions).toHaveLength(2)
    expect(questions[0].questionText).toBe('What is 2+2?')
    expect(questions[0].correctLabel).toBe('B')
    expect(questions[1].options.map((o) => o.text)).toEqual(['London', 'Paris', 'Berlin'])
  })

  it('flags an empty file', () => {
    const { questions, errors } = parseAikenText('')
    expect(questions).toEqual([])
    expect(errors[0].message).toBe('AIKEN file is empty')
  })

  it('flags an answer letter that does not match any option', () => {
    const { errors } = parseAikenText('Question?\nA. Yes\nB. No\nANSWER: C\n')
    expect(errors[0].message).toContain('does not match')
  })

  it('flags non-sequential option labels', () => {
    const { errors } = parseAikenText('Question?\nA. Yes\nC. No\nANSWER: A\n')
    expect(errors[0].message).toContain('sequential')
  })

  it('reports a partially invalid file instead of silently dropping the bad question', () => {
    const content = `${VALID}\n\nBroken question with no answer line\nA. only one option\n`
    const { questions, errors } = parseAikenText(content)

    expect(questions).toHaveLength(2)
    expect(errors).toHaveLength(1)
    expect(errors[0].message).toContain('Missing ANSWER line')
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
