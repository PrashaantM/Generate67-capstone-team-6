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

  it('relabels options and correctLabels to contiguous positions when the source skips a letter', () => {
    // Source uses "a." then "c." (skipping "b."). The persisted bank always
    // relabels by position (see _default_label on the backend), so the
    // preview must show "B" for the second option too, not the source's
    // own "C" -- and the correct-answer label must follow the same
    // remapping, not the original source letter.
    const { questions } = parseRespondusText('1. Which is correct?\na. Wrong one\n*c. Right one\n')

    expect(questions[0].issues).toEqual([])
    expect(questions[0].options).toEqual([
      { label: 'A', text: 'Wrong one' },
      { label: 'B', text: 'Right one' },
    ])
    expect(questions[0].correctLabels).toEqual(['B'])
  })

  it('defaults to choice A when no star or Answers list is present, and warns about it', () => {
    const { questions } = parseRespondusText('1. What is 2+2?\nA. 3\nB. 4\n')

    expect(questions[0].issues).toEqual([])
    expect(questions[0].correctLabels).toEqual(['A'])
    expect(questions[0].warnings).toEqual(['No correct answer indicated; defaulted to A'])
  })

  it('does not warn when an inline star or an Answers list entry indicates the answer', () => {
    const starred = parseRespondusText('1. What is 2+2?\nA. 3\n*B. 4\n')
    expect(starred.questions[0].warnings).toEqual([])

    const listed = parseRespondusText('1. What is 2+2?\nA. 3\nB. 4\nAnswers:\n1. B\n')
    expect(listed.questions[0].warnings).toEqual([])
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
      'Type: MR\n1. Select all primes.\n*A. 2\n*B. 3\nC. 4\n'
    )

    expect(questions[0].issues).toEqual([])
    expect(questions[0].correctLabels).toEqual(['A', 'B'])
  })

  it('treats Type: MA as a synonym for MR', () => {
    const { questions } = parseRespondusText(
      'Type: MA\n1. Select all primes.\n*A. 2\n*B. 3\nC. 4\n'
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
      'Type: MR\n1. Select all primes.\nA. 2\nB. 3\nC. 4\nAnswers:\n1. A B\n'
    )
    expect(spaceCase.questions[0].correctLabels).toEqual(['A', 'B'])

    const commaCase = parseRespondusText(
      'Type: MR\n1. Select all primes.\nA. 2\nB. 3\nC. 4\nAnswers:\n1. A,B\n'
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

  it('discards Title:/Points: lines and feedback lines', () => {
    const { questions } = parseRespondusText(
      '1. What is 2+2?\nTitle: Basic Math\nPoints: 5\nA. 3\n~Nope.\n*B. 4\n@Good job!\n'
    )

    expect(questions[0].questionText).toBe('What is 2+2?')
    expect(questions[0].options).toEqual([
      { label: 'A', text: '3' },
      { label: 'B', text: '4' },
    ])
  })

  it('removes an inline [img: ...] tag with no alt text and warns', () => {
    const { questions } = parseRespondusText(
      '1. Look at [img: "diagram.jpg"] and answer.\nA. 3\n*B. 4\n'
    )

    expect(questions[0].questionText).toBe('Look at  and answer.')
    expect(questions[0].warnings).toEqual(['⚠ Image skipped'])
  })

  it('replaces an inline [img: ...] tag with its alt text and warns', () => {
    const { questions } = parseRespondusText(
      '1. Look at [img: "diagram.jpg" "A diagram"] and answer.\nA. 3\n*B. 4\n'
    )

    expect(questions[0].questionText).toBe('Look at A diagram and answer.')
    expect(questions[0].warnings).toEqual(['⚠ Image skipped; replaced with alt text'])
  })

  it('extracts the text content of a [HTML]/[/HTML] block, stripping its tags', () => {
    const { questions } = parseRespondusText(
      '6) [HTML] <b>Which</b> data structure uses FIFO ordering? [/HTML]\na. Stack\n*b. Queue\nc. Hash Table\n'
    )

    expect(questions).toHaveLength(1)
    expect(questions[0].issues).toEqual([])
    expect(questions[0].questionText).toBe('Which data structure uses FIFO ordering?')
    expect(questions[0].options).toEqual([
      { label: 'A', text: 'Stack' },
      { label: 'B', text: 'Queue' },
      { label: 'C', text: 'Hash Table' },
    ])
  })

  it('does not merge the question after an inline-tagged question into it', () => {
    const text = [
      '5) The interferometer, shown here [img: "interferometer.jpg" "Picture of an interferometer"], was used by which scientist?',
      'a. Albert Einstein',
      '*b. Albert Michelson',
      'c. Thomas Edison',
      '',
      '6) [HTML] <b>Which</b> data structure uses FIFO ordering? [/HTML]',
      'a. Stack',
      '*b. Queue',
      'c. Hash Table',
      '',
    ].join('\n')

    const { questions } = parseRespondusText(text)

    expect(questions).toHaveLength(2)
    expect(questions[0].issues).toEqual([])
    expect(questions[0].questionText).toBe(
      'The interferometer, shown here Picture of an interferometer, was used by which scientist?'
    )
    expect(questions[0].warnings).toEqual(['⚠ Image skipped; replaced with alt text'])
    expect(questions[1].issues).toEqual([])
    expect(questions[1].questionText).toBe('Which data structure uses FIFO ordering?')
  })

  it('reports an unsupported declared type without blocking other questions', () => {
    const { questions } = parseRespondusText(
      '1. What is 2+2?\nA. 3\n*B. 4\nType: MT\n2. Match these.\nA. left\nB. right\n'
    )

    expect(questions).toHaveLength(2)
    expect(questions[0].issues).toEqual([])
    expect(questions[1].issues).toEqual(['Unsupported question type (MT)'])
  })

  it('parses Type: F as short_answer with accepted answers', () => {
    const { questions } = parseRespondusText(
      'Type: F\n1. The chemical symbol for water is\na. H2O\nb. water\n'
    )

    expect(questions).toHaveLength(1)
    expect(questions[0].issues).toEqual([])
    expect(questions[0].questionType).toBe('short_answer')
    expect(questions[0].acceptedAnswers.map((entry) => entry.text)).toEqual(['H2O', 'water'])
    expect(questions[0].options).toEqual([])
    expect(questions[0].correctLabels).toEqual(['H2O', 'water'])
  })

  it('parses Type: F Answers: section when inline answers are missing', () => {
    const { questions } = parseRespondusText(
      'Type: F\n1. The capital of France is\n\nAnswers:\n1. Paris, paris, PARIS\n'
    )

    expect(questions).toHaveLength(1)
    expect(questions[0].issues).toEqual([])
    expect(questions[0].questionType).toBe('short_answer')
    expect(questions[0].acceptedAnswers.map((entry) => entry.text)).toEqual([
      'Paris',
      'paris',
      'PARIS',
    ])
  })

  it('keeps multiple Answers: synonym lines for Type: F', () => {
    const { questions } = parseRespondusText(
      'Type: F\n1. Who invented television?\n\nAnswers:\n1. Zworykin\n1. Vladimir Zworykin\n1. Vladimir Kosma Zworykin\n'
    )

    expect(questions[0].issues).toEqual([])
    expect(questions[0].acceptedAnswers.map((entry) => entry.text)).toEqual([
      'Zworykin',
      'Vladimir Zworykin',
      'Vladimir Kosma Zworykin',
    ])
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

  it('splits a stray line followed by more options into a new question missing its number, instead of merging', () => {
    const { questions } = parseRespondusText(
      '1. First question?\nA. 3\n*B. 4\nStray line with no number\nA. left\n*B. right\n'
    )

    expect(questions).toHaveLength(2)
    expect(questions[0].issues).toEqual([])
    expect(questions[0].options).toEqual([
      { label: 'A', text: '3' },
      { label: 'B', text: '4' },
    ])
    expect(questions[1].issues).toEqual(['Missing question number'])
  })

  it('never lets a missing-number split merge into a duplicate-label error on the preceding question', () => {
    const { questions } = parseRespondusText(
      '1. First question?\nA. 3\n*B. 4\nSecond question stem with no number\n*A. left\nB. right\n'
    )

    expect(questions[0].issues).not.toContain('Duplicate answer option label')
  })

  it('keeps a stray line with no following options as unexpected content on the current question', () => {
    const { questions } = parseRespondusText(
      '1. First question?\nA. 3\n*B. 4\nSome trailing note with no following options\n'
    )

    expect(questions).toHaveLength(1)
    expect(questions[0].issues.some((issue) => issue.includes('Unexpected content'))).toBe(true)
  })

  it('treats a stray line before any option as ordinary multi-line question text', () => {
    const { questions } = parseRespondusText(
      '1. First line of the question\ncontinues on a second line\nA. 3\n*B. 4\n'
    )

    expect(questions).toHaveLength(1)
    expect(questions[0].issues).toEqual([])
    expect(questions[0].questionText).toBe('First line of the question continues on a second line')
  })

  it('reports a blank line inside the Answers list as a file-level warning', () => {
    const { fileWarnings } = parseRespondusText(
      '1. Q1?\nA. 3\nB. 4\n2. Q2?\nA. 3\nB. 4\nAnswers:\n1. B\n\n2. A\n'
    )

    expect(fileWarnings).toHaveLength(1)
    expect(fileWarnings[0].message).toContain('Blank line')
    expect(fileWarnings[0].message).toContain('were not read')
  })

  it('does not read Answers list entries after the blank line, defaulting them with a per-question warning', () => {
    const { questions } = parseRespondusText(
      '1. Q1?\nA. 3\nB. 4\n2. Q2?\nA. 3\nB. 4\nAnswers:\n1. B\n\n2. A\n'
    )

    expect(questions[0].correctLabels).toEqual(['B'])
    expect(questions[1].correctLabels).toEqual(['A'])
    expect(questions[1].warnings).toEqual(['No correct answer indicated; defaulted to A'])
  })

  it('produces no file warning when the Answers list has no blank line', () => {
    const { fileWarnings } = parseRespondusText(
      '1. Q1?\nA. 3\nB. 4\nAnswers:\n1. B\n'
    )

    expect(fileWarnings).toEqual([])
  })
})
