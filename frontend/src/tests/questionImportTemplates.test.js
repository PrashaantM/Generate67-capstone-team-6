import { describe, expect, it } from 'vitest'
import Papa from 'papaparse'

import csvTemplateRaw from '../assets/question-import-templates/question-import-template.csv?raw'
import aikenTemplateRaw from '../assets/question-import-templates/aiken-import-template.txt?raw'
import blackboardTemplateRaw from '../assets/question-import-templates/blackboard-import-template.txt?raw'
import respondusTemplateRaw from '../assets/question-import-templates/respondus-import-template.txt?raw'
import { parseAikenText } from '../utils/aikenParser'
import { parseBlackboardText } from '../utils/blackboardParser'
import { parseRespondusText } from '../utils/respondusParser'
import {
  buildCsvRowFromValues,
  buildQuestionStructuralChecks,
  validateQuestionRows,
} from '../utils/csvQuestionValidation'

// Guards the actual bytes in ../assets/question-import-templates/ against
// drifting into something that fails its own format's parser -- these files
// back both the Download button and the on-screen sample excerpt, so a
// broken template would be a broken "starter file" handed straight to users.

describe('question import template files', () => {
  it('question-import-template.csv has no invalid rows', () => {
    const { data } = Papa.parse(csvTemplateRaw.trim(), { skipEmptyLines: true })
    const [headers, ...dataRows] = data
    const rows = dataRows.map((values) => buildCsvRowFromValues(headers, values))

    const structuralChecks = buildQuestionStructuralChecks(headers, rows.length)
    const rowResults = validateQuestionRows(rows, headers)

    structuralChecks.forEach((check) => {
      expect(check.ok, check.message).toBe(true)
    })
    rowResults.forEach((result, index) => {
      expect(result.errors, `row ${index + 1}`).toEqual([])
    })
    expect(rowResults.length).toBeGreaterThan(0)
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
