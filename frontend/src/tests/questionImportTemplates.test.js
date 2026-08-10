import { describe, expect, it } from 'vitest'

import csvTemplateRaw from '../assets/question-import-templates/respondus-csv-import-template.csv?raw'
import aikenTemplateRaw from '../assets/question-import-templates/aiken-import-template.txt?raw'
import blackboardTemplateRaw from '../assets/question-import-templates/blackboard-import-template.txt?raw'
import respondusTemplateRaw from '../assets/question-import-templates/respondus-import-template.txt?raw'
import { parseAikenText } from '../utils/aikenParser'
import { parseBlackboardText } from '../utils/blackboardParser'
import { parseRespondusText } from '../utils/respondusParser'
import { parseRespondusCsvText } from '../utils/respondusCsvParser'

// Guards the actual bytes in ../assets/question-import-templates/ against
// drifting into something that fails its own format's parser -- these files
// back both the Download button and the on-screen sample excerpt, so a
// broken template would be a broken "starter file" handed straight to users.

describe('question import template files', () => {
  it('respondus-csv-import-template.csv has no invalid rows', () => {
    const { questions, noQuestionsFound } = parseRespondusCsvText(csvTemplateRaw)

    expect(noQuestionsFound).toBe(false)
    questions.forEach((question, index) => {
      expect(question.issues, `row ${index + 1}`).toEqual([])
      expect(question.warnings ?? [], `row ${index + 1}`).toEqual([])
    })
    expect(questions.length).toBeGreaterThan(0)
  })

  it('respondus-csv-import-template.csv reports the question type of every row', () => {
    const { questions } = parseRespondusCsvText(csvTemplateRaw)

    // The preview's Type column reads questionType, so a parser that leaves
    // it unset shows a dash for a question the backend stores a type for.
    expect(questions.map((question) => question.questionType))
      .toEqual(['mc', 'mc', 'tf', 'ma', 'short_answer'])
  })

  it('aiken-import-template.txt reports every block as multiple choice', () => {
    const { questions } = parseAikenText(aikenTemplateRaw)

    expect(questions.every((question) => question.questionType === 'mc')).toBe(true)
  })

  it('respondus-csv-import-template.csv includes a fill-in-the-blank example', () => {
    const { questions } = parseRespondusCsvText(csvTemplateRaw)

    // The starter file works an FB row, since it is easy to miss that the
    // format supports fill-in-the-blank at all when every sample is
    // multiple choice.
    const fillIn = questions.filter((question) => question.questionType === 'short_answer')

    expect(fillIn.length).toBeGreaterThan(0)
    expect(fillIn[0].acceptedAnswers.map((entry) => entry.text)).toEqual(['foreign', 'foreign key'])
  })

  it('aiken-import-template.txt has no invalid blocks', () => {
    const { questions, noQuestionsFound } = parseAikenText(aikenTemplateRaw)

    expect(noQuestionsFound).toBe(false)
    questions.forEach((question, index) => {
      expect(question.issues, `block ${index + 1}`).toEqual([])
    })
    expect(questions.length).toBeGreaterThan(0)
  })

  it('blackboard-import-template.txt has no invalid lines', () => {
    const { questions, noQuestionsFound } = parseBlackboardText(blackboardTemplateRaw)

    expect(noQuestionsFound).toBe(false)
    questions.forEach((question, index) => {
      expect(question.issues, `line ${index + 1}`).toEqual([])
    })
    expect(questions.length).toBeGreaterThan(0)
  })

  it('blackboard-import-template.txt includes short answer and fill-in-the-blank examples', () => {
    const { questions } = parseBlackboardText(blackboardTemplateRaw)

    // Blackboard is the only format that carries both hand-graded types, so
    // the starter file works one of each rather than leaving them undiscovered.
    const shortAnswer = questions.filter((q) => q.questionType === 'short_answer')
    const cloze = questions.filter((q) => q.questionType === 'cloze')

    expect(shortAnswer.length).toBe(1)
    expect(shortAnswer[0].acceptedAnswers.map((entry) => entry.text))
      .toEqual(['Merge Sort', 'merge sort', 'mergesort'])
    expect(cloze.length).toBe(4)
    expect(cloze[0].acceptedAnswers.map((entry) => entry.text))
      .toEqual(['foreign', 'foreign key'])
  })

  it('blackboard-import-template.txt keeps its five / one / four question mix', () => {
    const { questions } = parseBlackboardText(blackboardTemplateRaw)

    // The starter file is sized for a demo bank as much as for documentation,
    // so the counts are the spec: five choice questions, one short answer,
    // four fill in the blank.
    const counts = questions.reduce((acc, question) => {
      acc[question.questionType] = (acc[question.questionType] ?? 0) + 1
      return acc
    }, {})

    expect(counts).toEqual({ mc: 3, tf: 1, ma: 1, short_answer: 1, cloze: 4 })
  })

  it('respondus-import-template.txt keeps its five / one question mix', () => {
    const { questions } = parseRespondusText(respondusTemplateRaw)

    const counts = questions.reduce((acc, question) => {
      acc[question.questionType] = (acc[question.questionType] ?? 0) + 1
      return acc
    }, {})

    expect(counts).toEqual({ mc: 1, tf: 2, ma: 2, short_answer: 1 })
  })

  it('blackboard-import-template.txt works a multi-blank FIB_PLUS example', () => {
    const { questions } = parseBlackboardText(blackboardTemplateRaw)

    // FIB_PLUS is the only way to author a question with more than one blank,
    // and its grouping (key, then that key's answers, blank cell between
    // groups) is the part of the format hardest to guess from the rule line.
    const multiBlank = questions.filter(
      (q) => q.questionType === 'cloze' && q.acceptedAnswers.some((entry) => entry.blankKey),
    )

    expect(multiBlank.length).toBe(2)
    expect(multiBlank[0].acceptedAnswers).toEqual([
      { text: 'O(log n)', blankKey: '1' },
      { text: 'log n', blankKey: '1' },
      { text: 'O(n)', blankKey: '2' },
      { text: 'n', blankKey: '2' },
    ])
  })

  it('respondus-import-template.txt includes a Type: F example', () => {
    const { questions } = parseRespondusText(respondusTemplateRaw)

    // The lettered lines under a Type: F block are accepted answers, not
    // displayed choices -- a distinction the sample has to show to be useful.
    const fillIn = questions.filter((question) => question.questionType === 'short_answer')

    expect(fillIn.length).toBe(1)
    expect(fillIn[0].acceptedAnswers.map((entry) => entry.text))
      .toEqual(['foreign key', 'foreign'])
  })

  it('respondus-import-template.txt has no invalid questions and no warnings', () => {
    const { questions, noQuestionsFound } = parseRespondusText(respondusTemplateRaw)

    expect(noQuestionsFound).toBe(false)
    questions.forEach((question, index) => {
      expect(question.issues, `question ${index + 1}`).toEqual([])
      expect(question.warnings, `question ${index + 1}`).toEqual([])
    })
    expect(questions.length).toBeGreaterThan(0)
  })
})
