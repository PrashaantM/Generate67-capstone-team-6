import { describe, expect, it } from 'vitest'
import { parseRespondusCsvText } from '../utils/respondusCsvParser'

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
      { label: 'A', text: '3' },
      { label: 'B', text: '4' },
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
      { label: 'A', text: 'True' },
      { label: 'B', text: 'False' },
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
    // utf-8-sig decode -- the Type column comes out as "MC", not "﻿MC".
    const bom = '﻿'
    const { questions } = parseRespondusCsvText(`${bom}MC,,,"What is 2+2?",B,3,4\n`)

    expect(questions).toHaveLength(1)
    expect(questions[0].issues).toEqual([])
    expect(questions[0].questionText).toBe('What is 2+2?')
  })
})
