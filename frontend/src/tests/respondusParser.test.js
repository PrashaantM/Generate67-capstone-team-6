import { describe, expect, it } from 'vitest'
import { parseRespondusText } from '../utils/respondusParser'

describe('parseRespondusText', () => {
  it('parses a valid MC question with an inline star', () => {
    const { questions, noQuestionsFound } = parseRespondusText(
      '1. What is 2+2?\nA. 3\n*B. 4\n'
    )

    expect(noQuestionsFound).toBe(false)
    expect(questions).toHaveLength(1)
    expect(questions[0].issues).toEqual([])
    expect(questions[0].questionText).toBe('What is 2+2?')
    expect(questions[0].options).toEqual([
      { label: 'A', text: '3' },
      { label: 'B', text: '4' },
    ])
    expect(questions[0].correctLabels).toEqual(['B'])
  })

  it('defaults to choice A when no star or Answers list is present', () => {
    const { questions } = parseRespondusText('1. What is 2+2?\nA. 3\nB. 4\n')

    expect(questions[0].issues).toEqual([])
    expect(questions[0].correctLabels).toEqual(['A'])
  })

  it('flags multiple stars without a Type: MR declaration as invalid', () => {
    const { questions } = parseRespondusText('1. What is 2+2?\n*A. 3\n*B. 4\n')

    expect(questions[0].issues.some((issue) => issue.includes('Multiple correct answers'))).toBe(true)
  })

  it('recognizes TF when True is listed before False', () => {
    const { questions } = parseRespondusText('1. The sky is blue.\n*A. True\nB. False\n')

    expect(questions[0].issues).toEqual([])
    expect(questions[0].correctLabels).toEqual(['A'])
  })

  it('treats False-before-True as an MC question, not TF', () => {
    const { questions } = parseRespondusText('1. The sky is blue.\nA. False\n*B. True\n')

    expect(questions[0].options).toEqual([
      { label: 'A', text: 'False' },
      { label: 'B', text: 'True' },
    ])
    expect(questions[0].correctLabels).toEqual(['B'])
  })

  it('parses Type: MR with multiple starred choices', () => {
    const { questions } = parseRespondusText(
      '1. Type: MR\nSelect all primes.\n*A. 2\n*B. 3\nC. 4\n'
    )

    expect(questions[0].issues).toEqual([])
    expect(questions[0].correctLabels).toEqual(['A', 'B'])
  })

  it('treats Type: MA as a synonym for MR', () => {
    const { questions } = parseRespondusText(
      '1. Type: MA\nSelect all primes.\n*A. 2\n*B. 3\nC. 4\n'
    )

    expect(questions[0].correctLabels).toEqual(['A', 'B'])
  })

  it('takes the correct answer from a trailing Answers list', () => {
    const { questions } = parseRespondusText(
      '1. What is 2+2?\nA. 3\nB. 4\nAnswers:\n1. B\n'
    )

    expect(questions[0].correctLabels).toEqual(['B'])
  })

  it('accepts True/T/A and False/F/B synonyms for TF answers in the list', () => {
    const trueCase = parseRespondusText(
      '1. The sky is blue.\nA. True\nB. False\nAnswers:\n1. T\n'
    )
    expect(trueCase.questions[0].correctLabels).toEqual(['A'])

    const falseCase = parseRespondusText(
      '1. The sky is blue.\nA. True\nB. False\nAnswers:\n1. B\n'
    )
    expect(falseCase.questions[0].correctLabels).toEqual(['B'])
  })

  it('accepts space and comma separated MR answers in the list', () => {
    const spaceCase = parseRespondusText(
      '1. Type: MR\nSelect all primes.\nA. 2\nB. 3\nC. 4\nAnswers:\n1. A B\n'
    )
    expect(spaceCase.questions[0].correctLabels).toEqual(['A', 'B'])

    const commaCase = parseRespondusText(
      '1. Type: MR\nSelect all primes.\nA. 2\nB. 3\nC. 4\nAnswers:\n1. A,B\n'
    )
    expect(commaCase.questions[0].correctLabels).toEqual(['A', 'B'])
  })

  it('reports an Answers list entry that does not match any option', () => {
    const { questions } = parseRespondusText(
      '1. What is 2+2?\nA. 3\nB. 4\nAnswers:\n1. Z\n'
    )

    expect(questions[0].issues[0]).toContain('does not match any option')
  })

  it('gives inline stars precedence over the Answers list', () => {
    const { questions } = parseRespondusText(
      '1. What is 2+2?\nA. 3\n*B. 4\nAnswers:\n1. A\n'
    )

    expect(questions[0].correctLabels).toEqual(['B'])
  })

  it('discards Title:/Points: lines, feedback, img tags, and HTML blocks', () => {
    const { questions } = parseRespondusText(
      '1. What is 2+2?\nTitle: Basic Math\nPoints: 5\nA. 3\n~Nope.\n*B. 4\n@Good job!\n'
    )

    expect(questions[0].questionText).toBe('What is 2+2?')
    expect(questions[0].options).toEqual([
      { label: 'A', text: '3' },
      { label: 'B', text: '4' },
    ])
  })

  it('reports an unsupported declared type without blocking other questions', () => {
    const { questions } = parseRespondusText(
      '1. What is 2+2?\nA. 3\n*B. 4\n2. Type: MT\nMatch these.\nA. left\nB. right\n'
    )

    expect(questions).toHaveLength(2)
    expect(questions[0].issues).toEqual([])
    expect(questions[1].issues).toEqual(['Unsupported question type (MT)'])
  })

  it('flags fewer than two options as invalid', () => {
    const { questions } = parseRespondusText('1. What is 2+2?\n*A. 4\n')

    expect(questions[0].issues).toContain('At least two answer options are required')
  })

  it('returns noQuestionsFound for an empty file', () => {
    const { questions, noQuestionsFound } = parseRespondusText('')

    expect(questions).toEqual([])
    expect(noQuestionsFound).toBe(true)
  })

  it('returns noQuestionsFound when no numbered question is present', () => {
    const { questions, noQuestionsFound } = parseRespondusText('just some prose\nwith no question\n')

    expect(questions).toEqual([])
    expect(noQuestionsFound).toBe(true)
  })

  it('reports line numbers matching the actual file position', () => {
    const { questions } = parseRespondusText(
      '1. What is 2+2?\nA. 3\n*B. 4\n2. Second question?\n*A. Yes\nB. No\n'
    )

    expect(questions.map((question) => question.row)).toEqual([1, 4])
  })
})
