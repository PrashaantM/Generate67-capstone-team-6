import { describe, expect, it } from 'vitest'
import { parseRespondusCsvText } from '../utils/respondusCsvParser'

// Builds a full-width row (Choice 1..10, Feedback 1..10 padded with blanks)
// the way the export builder writes them, so Feedback N always lands in
// its real column regardless of how few choices are given.
function rowFull (typeCode, points, question, correct, choices, feedbacks = []) {
  const fields = [typeCode, '', points, question, correct]
  fields.push(...choices, ...Array(10 - choices.length).fill(''))
  fields.push(...feedbacks, ...Array(10 - feedbacks.length).fill(''))
  return fields.map((field) => `"${String(field).replace(/"/g, '""')}"`).join(',') + '\n'
}

describe('parseRespondusCsvText', () => {
  it('parses a valid MC record with a letter answer', () => {
    const { questions, noQuestionsFound } = parseRespondusCsvText(
      'MC,,,"What is 2+2?",B,3,4\n'
    )

    expect(noQuestionsFound).toBe(false)
    expect(questions).toHaveLength(1)
    expect(questions[0].issues).toEqual([])
    expect(questions[0].questionText).toBe('What is 2+2?')
    expect(questions[0].options).toEqual([
      { label: 'A', text: '3', feedback: null },
      { label: 'B', text: '4', feedback: null },
    ])
    expect(questions[0].correctLabels).toEqual(['B'])
  })

  it('parses a valid MC record with a numeric answer', () => {
    const { questions } = parseRespondusCsvText('MC,,,"What is 2+2?",2,3,4\n')

    expect(questions[0].correctLabels).toEqual(['B'])
  })

  it('flags an answer that does not match any option', () => {
    const { questions } = parseRespondusCsvText('MC,,,"What is 2+2?",Z,3,4\n')

    expect(questions[0].issues[0]).toContain('does not match any option')
  })

  it('flags a missing Choice 1', () => {
    const { questions } = parseRespondusCsvText('MC,,,"What is 2+2?",A\n')

    expect(questions[0].issues).toContain('Missing required field: Choice 1')
  })

  it('parses TF with a numeric true answer', () => {
    const { questions } = parseRespondusCsvText('TF,,,"The sky is blue.",1\n')

    expect(questions[0].options).toEqual([
      { label: 'A', text: 'True', feedback: null },
      { label: 'B', text: 'False', feedback: null },
    ])
    expect(questions[0].correctLabels).toEqual(['A'])
  })

  it('parses TF with the word false case-insensitively', () => {
    const { questions } = parseRespondusCsvText('TF,,,"The sky is blue.",FALSE\n')

    expect(questions[0].correctLabels).toEqual(['B'])
  })

  it('parses MR with space-separated letters', () => {
    const { questions } = parseRespondusCsvText('MR,,,"Select all primes.","A B",2,3,4\n')

    expect(questions[0].correctLabels).toEqual(['A', 'B'])
  })

  it('parses MR with comma-separated numbers and a trailing separator', () => {
    const { questions } = parseRespondusCsvText('MR,,,"Select all primes.","1,2,",2,3,4\n')

    expect(questions[0].correctLabels).toEqual(['A', 'B'])
  })

  it('parses FB as short_answer with accepted answers', () => {
    const { questions } = parseRespondusCsvText(
      'FB,,,"The chemical symbol for water is.",H2O; water\n'
    )

    expect(questions[0].issues).toEqual([])
    expect(questions[0].questionType).toBe('short_answer')
    expect(questions[0].acceptedAnswers.map((entry) => entry.text)).toEqual([
      'H2O',
      'water',
    ])
    expect(questions[0].options).toEqual([])
  })

  it('reports FB with an empty Correct Answer', () => {
    const { questions } = parseRespondusCsvText('FB,,,"The answer is ___.",\n')

    expect(questions[0].issues).toEqual([
      'FB requires at least one accepted answer in Correct Answer',
    ])
  })

  it('reports ES as an unsupported question type', () => {
    const { questions } = parseRespondusCsvText('ES,,,"Write an essay.",\n')

    expect(questions[0].issues).toEqual(['Unsupported question type (ES)'])
  })

  it('reads the Points column', () => {
    const { questions } = parseRespondusCsvText(
      rowFull('MC', '2.5', 'What is 2+2?', 'B', ['3', '4'])
    )

    expect(questions[0].points).toBe(2.5)
  })

  it('leaves points unset when the Points column is blank', () => {
    const { questions } = parseRespondusCsvText(
      rowFull('MC', '', 'What is 2+2?', 'B', ['3', '4'])
    )

    expect(questions[0].points).toBeNull()
  })

  it('accepts a Points value of exactly 0', () => {
    const { questions } = parseRespondusCsvText(
      rowFull('MC', '0', 'What is 2+2?', 'B', ['3', '4'])
    )

    expect(questions[0].points).toBe(0)
  })

  it('warns and ignores a non-numeric Points value without failing the row', () => {
    const { questions } = parseRespondusCsvText(
      rowFull('MC', 'not-a-number', 'What is 2+2?', 'B', ['3', '4'])
    )

    expect(questions[0].points).toBeNull()
    expect(questions[0].issues).toEqual([])
    expect(questions[0].warnings.some((w) => w.includes('not a valid number'))).toBe(true)
  })

  it('warns and ignores a negative Points value', () => {
    const { questions } = parseRespondusCsvText(
      rowFull('MC', '-1', 'What is 2+2?', 'B', ['3', '4'])
    )

    expect(questions[0].points).toBeNull()
    expect(questions[0].warnings.some((w) => w.includes('zero or greater'))).toBe(true)
  })

  it('warns and ignores an Infinity Points value', () => {
    // Number('Infinity') doesn't return NaN, so this needs the explicit
    // Number.isFinite check -- matches the backend parser's guard against
    // the same value reaching the database as an unrepresentable NUMERIC.
    const { questions } = parseRespondusCsvText(
      rowFull('MC', 'Infinity', 'What is 2+2?', 'B', ['3', '4'])
    )

    expect(questions[0].points).toBeNull()
    expect(questions[0].warnings.some((w) => w.includes('not a valid number'))).toBe(true)
  })

  it('warns and ignores a NaN Points value', () => {
    const { questions } = parseRespondusCsvText(
      rowFull('MC', 'nan', 'What is 2+2?', 'B', ['3', '4'])
    )

    expect(questions[0].points).toBeNull()
    expect(questions[0].warnings.some((w) => w.includes('not a valid number'))).toBe(true)
  })

  it('pairs Feedback columns positionally with Choice columns', () => {
    const { questions } = parseRespondusCsvText(
      rowFull('MC', '', 'What is 2+2?', 'B', ['3', '4'], ['Too low.', 'Correct!'])
    )

    expect(questions[0].options).toEqual([
      { label: 'A', text: '3', feedback: 'Too low.' },
      { label: 'B', text: '4', feedback: 'Correct!' },
    ])
  })

  it('pairs Feedback columns with True/False by position for TF', () => {
    const { questions } = parseRespondusCsvText(
      rowFull('TF', '', 'The sky is blue.', '1', [], ['Correct!', 'Incorrect.'])
    )

    expect(questions[0].options).toEqual([
      { label: 'A', text: 'True', feedback: 'Correct!' },
      { label: 'B', text: 'False', feedback: 'Incorrect.' },
    ])
  })

  it('applies Points to FB (short_answer) questions too', () => {
    const { questions } = parseRespondusCsvText(
      rowFull('FB', '1.5', 'The chemical symbol for water is.', 'H2O; water', [])
    )

    expect(questions[0].points).toBe(1.5)
  })

  it('ignores blank lines between records', () => {
    const { questions } = parseRespondusCsvText(
      'MC,,,"Q1?",A,x,y\n\nMC,,,"Q2?",B,x,y\n'
    )

    expect(questions).toHaveLength(2)
    expect(questions.map((q) => q.row)).toEqual([1, 2])
  })

  it('returns noQuestionsFound for an empty file', () => {
    const { questions, noQuestionsFound } = parseRespondusCsvText('')

    expect(questions).toEqual([])
    expect(noQuestionsFound).toBe(true)
  })

  it('keeps valid records and reports the broken one', () => {
    const { questions } = parseRespondusCsvText(
      'MC,,,"Q1?",A,x,y\nMC,,,"Broken",A,onlyone\n'
    )

    expect(questions).toHaveLength(2)
    expect(questions[0].issues).toEqual([])
    expect(questions[1].issues.length).toBeGreaterThan(0)
  })

  it('swallows every following row into one field on an unterminated quote, same as the backend', () => {
    // PapaParse (used here) and Python's csv.reader (used by
    // question_respondus_csv.py) are independent CSV implementations, so
    // there's a general risk they disagree on malformed input -- but for
    // an unclosed quote specifically, both extend the field to end-of-file
    // rather than erroring, so this produces exactly one invalid record
    // here too (see the matching backend test in
    // test_question_respondus_csv_parser.py).
    const { questions } = parseRespondusCsvText(
      'MC,,,"What is 2+2?,A,3,4\nMC,,,Second question?,A,5,6\n'
    )

    expect(questions).toHaveLength(1)
    expect(questions[0].issues.length).toBeGreaterThan(0)
  })

  it('still parses correctly when the text starts with a UTF-8 BOM', () => {
    // PapaParse strips a leading U+FEFF on its own, matching the backend's
    // utf-8-sig decode -- the Type column below comes out as "MC", not with
    // the BOM prefix still attached (U+FEFF is the real BOM character under
    // test here, not a stray paste).
    const bom = '﻿'
    const { questions } = parseRespondusCsvText(`${bom}MC,,,"What is 2+2?",B,3,4\n`)

    expect(questions).toHaveLength(1)
    expect(questions[0].issues).toEqual([])
    expect(questions[0].questionText).toBe('What is 2+2?')
  })
})
