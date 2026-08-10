import { describe, expect, it } from 'vitest'
import { parseBlackboardText } from '../utils/blackboardParser'

describe('parseBlackboardText', () => {
  it('parses a valid MC line with no issues', () => {
    const { questions, noQuestionsFound } = parseBlackboardText(
      'MC\tWhat is 2+2?\t3\tincorrect\t4\tcorrect\n'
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

  it('parses a valid MA line with multiple correct labels', () => {
    const { questions } = parseBlackboardText(
      'MA\tSelect all primes\t2\tcorrect\t3\tcorrect\t4\tincorrect\n'
    )

    expect(questions[0].issues).toEqual([])
    expect(questions[0].correctLabels).toEqual(['A', 'B'])
  })

  it('flags MC with zero correct options as invalid', () => {
    const { questions } = parseBlackboardText('MC\tQuestion?\tYes\tincorrect\tNo\tincorrect\n')

    expect(questions[0].issues).toContain('MC must have exactly one option marked correct')
  })

  it('flags MC with more than one correct option as invalid', () => {
    const { questions } = parseBlackboardText('MC\tQuestion?\tYes\tcorrect\tNo\tcorrect\n')

    expect(questions[0].issues).toContain('MC must have exactly one option marked correct')
  })

  it('flags MA with zero correct options as invalid', () => {
    const { questions } = parseBlackboardText('MA\tQuestion?\tYes\tincorrect\tNo\tincorrect\n')

    expect(questions[0].issues).toContain('MA must have at least one option marked correct')
  })

  it('flags fewer than two options as invalid', () => {
    const { questions } = parseBlackboardText('MC\tQuestion?\tYes\tcorrect\n')

    expect(questions[0].issues).toContain('At least two answer options are required')
  })

  it('flags a malformed line with too few fields', () => {
    const { questions } = parseBlackboardText('MC\tQuestion?\n')

    expect(questions[0].issues).toContain('Malformed line: fewer fields than the type requires')
  })

  it('flags a field that is neither correct nor incorrect', () => {
    const { questions } = parseBlackboardText('MC\tQuestion?\tYes\tmaybe\tNo\tincorrect\n')

    expect(questions[0].issues.some((issue) => issue.includes('maybe'))).toBe(true)
  })

  it('flags a last option missing its correct/incorrect marker as malformed', () => {
    const { questions } = parseBlackboardText('MC\tQuestion?\tYes\tcorrect\tNo\n')

    expect(questions[0].issues).toContain('Malformed line: fewer fields than the type requires')
  })

  it('flags MA with only one option as invalid', () => {
    const { questions } = parseBlackboardText('MA\tQuestion?\tYes\tcorrect\n')

    expect(questions[0].issues).toContain('At least two answer options are required')
  })

  it('parses a true TF line', () => {
    const { questions } = parseBlackboardText('TF\tThe sky is blue.\ttrue\n')

    expect(questions[0].issues).toEqual([])
    expect(questions[0].options).toEqual([
      { label: 'A', text: 'True' },
      { label: 'B', text: 'False' },
    ])
    expect(questions[0].correctLabels).toEqual(['A'])
  })

  it('parses a false TF line case-insensitively', () => {
    const { questions } = parseBlackboardText('TF\tThe sky is green.\tFALSE\n')

    expect(questions[0].correctLabels).toEqual(['B'])
  })

  it('flags a TF answer that is neither true nor false', () => {
    const { questions } = parseBlackboardText('TF\tQuestion?\tmaybe\n')

    expect(questions[0].issues).toContain('TF answer must be true or false')
  })

  it('reports an unsupported type code and skips it without blocking other lines', () => {
    const content = [
      'MC\tWhat is 2+2?\t3\tincorrect\t4\tcorrect',
      'MAT\tMatch these\tleft\tright',
      'TF\tThe sky is blue.\ttrue',
    ].join('\n')
    const { questions } = parseBlackboardText(content)

    expect(questions).toHaveLength(3)
    expect(questions[0].issues).toEqual([])
    expect(questions[1].issues).toEqual(['Unsupported question type (MAT)'])
    expect(questions[2].issues).toEqual([])
  })

  it('reports an unrecognized type code the same way as a known unsupported one', () => {
    const { questions } = parseBlackboardText('XYZ\tSomething\n')

    expect(questions[0].issues).toEqual(['Unsupported question type (XYZ)'])
  })

  it.each(['ESS', 'MAT', 'ORD', 'NUM', 'OP'])(
    'reports %s as an unsupported question type',
    (typeCode) => {
      const { questions } = parseBlackboardText(`${typeCode}\tSome content\n`)

      expect(questions[0].issues).toEqual([`Unsupported question type (${typeCode})`])
    }
  )

  it('parses FIB as cloze with accepted answers', () => {
    const { questions } = parseBlackboardText(
      'FIB\tThe capital of France is _____.\tParis\tparis\tPARIS\n'
    )

    expect(questions[0].issues).toEqual([])
    expect(questions[0].questionType).toBe('cloze')
    expect(questions[0].acceptedAnswers).toEqual([
      { text: 'Paris', blankKey: null },
      { text: 'paris', blankKey: null },
      { text: 'PARIS', blankKey: null },
    ])
    expect(questions[0].options).toEqual([])
  })

  it('parses FIB_PLUS as cloze with blank keys', () => {
    const { questions } = parseBlackboardText(
      'FIB_PLUS\t[a] is the capital of [b].\ta\tParis\tparis\t\tb\tFrance\tfrance\t\n'
    )

    expect(questions[0].issues).toEqual([])
    expect(questions[0].questionType).toBe('cloze')
    expect(questions[0].acceptedAnswers).toEqual([
      { text: 'Paris', blankKey: 'a' },
      { text: 'paris', blankKey: 'a' },
      { text: 'France', blankKey: 'b' },
      { text: 'france', blankKey: 'b' },
    ])
  })

  it('parses SR as short_answer', () => {
    const { questions } = parseBlackboardText('SR\tName H2O.\twater\tH2O\n')

    expect(questions[0].issues).toEqual([])
    expect(questions[0].questionType).toBe('short_answer')
    expect(questions[0].acceptedAnswers.map((entry) => entry.text)).toEqual(['water', 'H2O'])
  })

  it('reports FIB with no accepted answers', () => {
    const { questions } = parseBlackboardText('FIB\tBlank only\n')

    expect(questions[0].issues).toContain('FIB requires at least one accepted answer')
  })


  it('flags a type code with no other fields as malformed', () => {
    const { questions } = parseBlackboardText('MC\n')

    expect(questions[0].issues).toContain('Malformed line: fewer fields than the type requires')
  })

  it('flags a line with no type code (starts with a tab) as unsupported', () => {
    const { questions } = parseBlackboardText('\tSome content\n')

    expect(questions[0].issues).toEqual(['Unsupported question type ()'])
  })

  it('flags a blank file as having no question rows at all', () => {
    const { questions, noQuestionsFound } = parseBlackboardText('')

    expect(questions).toEqual([])
    expect(noQuestionsFound).toBe(true)
  })

  it('does not skip a blank line between records — it is parsed and reported as an error', () => {
    // Unlike AIKEN, Blackboard has no blank-line block separator: one line
    // is always one question, so a blank line between records is itself
    // processed as a (malformed) line and reported, not ignored.
    const content = 'MC\tQ1?\tYes\tcorrect\tNo\tincorrect\n\n\nTF\tQ2?\ttrue\n'
    const { questions } = parseBlackboardText(content)

    expect(questions).toHaveLength(4)
    expect(questions[0].issues).toEqual([])
    expect(questions[1].issues).toEqual(['Unsupported question type ()'])
    expect(questions[2].issues).toEqual(['Unsupported question type ()'])
    expect(questions[3].issues).toEqual([])
  })

  it('keeps line numbers reflecting actual file position across blank lines', () => {
    const content = 'MC\tQ1?\tYes\tcorrect\tNo\tincorrect\n\nTF\tQ2?\ttrue\n'
    const { questions } = parseBlackboardText(content)

    expect(questions.map((question) => question.row)).toEqual([1, 2, 3])
    expect(questions[1].issues).toEqual(['Unsupported question type ()'])
  })

  it("does not turn a file's final trailing newline into a bogus extra row", () => {
    const content = 'MC\tQ1?\tYes\tcorrect\tNo\tincorrect\n'
    const { questions } = parseBlackboardText(content)

    expect(questions).toHaveLength(1)
  })
})
