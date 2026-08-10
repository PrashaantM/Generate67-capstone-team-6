// Builds the results CSV the upload page hands out, from the exam's own
// variants, answer keys, and roster.
//
// A fixed sample file cannot do this job: the column count is the exam's
// question count, and the variant column has to carry values that resolve
// against that exam's generated variants. Building it per exam also settles
// the variant_label / generation_id ambiguity at the source -- the file goes
// out with values the importer accepts, so nobody has to work out which
// identifier the exam needs.

import Papa from 'papaparse'

const REQUIRED_COLUMNS = ['student_number', 'first_name', 'last_name', 'email', 'variant_label']

// Share of answered questions the demo file gets right. Not 100%: an upload
// where every student scores full marks makes the analysis views (difficulty,
// score distribution) look broken rather than impressive.
const DEMO_CORRECT_RATE = 0.75

// Deterministic PRNG so the same exam always produces the same demo file.
// A walkthrough repeated after a reset should show the same numbers.
function createRng (seed) {
  let state = (seed >>> 0) || 1
  return function next () {
    state += 0x6d2b79f5
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// generation_id only earns a column when the exam has more than one generation.
// That is exactly when the importer refuses to resolve a bare variant_label
// (see _find_variant in the results router), and leaving it out otherwise
// keeps the common single-generation file down to the columns that matter.
export function needsGenerationColumn (variants) {
  const generations = new Set(
    variants
      .map((variant) => variant.generation_id)
      .filter((generationId) => generationId != null),
  )
  return generations.size > 1
}

function buildHeader (questionCount, includeGeneration) {
  const columns = [...REQUIRED_COLUMNS]
  if (includeGeneration) columns.push('generation_id')
  for (let number = 1; number <= questionCount; number += 1) {
    columns.push(`q${number}`)
  }
  return columns
}

// One answer for one question, as the letter(s) printed on that variant.
// Manually graded questions get an empty cell on purpose: the importer ignores
// whatever sits in their column and warns about it, because a written answer
// is not something it can score.
function answerFor (question, rng) {
  if (question.graded_manually) return ''

  const correct = question.correct_labels ?? []
  const labels = (question.answer_options ?? []).map((option) => option.option_label)

  if (correct.length === 0) return ''
  if (rng() < DEMO_CORRECT_RATE) return correct.join(' ')

  const wrong = labels.filter((label) => !correct.includes(label))
  if (wrong.length === 0) return correct.join(' ')
  return wrong[Math.floor(rng() * wrong.length)]
}

// Round-robins the roster across variants when the exam has no explicit
// assignments, which is the normal state -- assignments are optional and most
// exams never record them.
function variantForIndex (variants, index, assignmentsByStudentId, student) {
  const assigned = assignmentsByStudentId?.get(student.student_id)
  if (assigned) {
    const match = variants.find((variant) => variant.variant_id === assigned.variant_id)
    if (match) return match
  }
  return variants[index % variants.length]
}

const PLACEHOLDER_STUDENT = {
  student_id: null,
  student_number: '90019999',
  first_name: 'Sample',
  last_name: 'Student',
  email: 'sample.student@example.edu',
}

/**
 * @param {object} options
 * @param {Array} options.variants        fetchVariants() rows
 * @param {Map}   options.answerKeys      variant_id -> fetchVariantAnswerKey() response
 * @param {Array} options.students        fetchRoster() rows; empty falls back to one sample row
 * @param {Map}   [options.assignments]   student_id -> variant assignment, when the exam has them
 * @param {boolean} [options.withAnswers] fill the question columns instead of leaving them blank
 * @param {number}  [options.seed]        PRNG seed; pass the exam id for stable output
 */
export function buildResultsCsv ({
  variants,
  answerKeys,
  students,
  assignments = null,
  withAnswers = false,
  seed = 1,
}) {
  if (!variants || variants.length === 0) {
    throw new Error('Generate variants for this exam before downloading a results file.')
  }

  const firstKey = answerKeys.get(variants[0].variant_id)
  const questionCount = firstKey?.questions?.length ?? 0
  if (questionCount === 0) {
    throw new Error('This exam has no questions to build a results file from.')
  }

  const includeGeneration = needsGenerationColumn(variants)
  const header = buildHeader(questionCount, includeGeneration)
  const roster = students && students.length > 0 ? students : [PLACEHOLDER_STUDENT]
  const rng = createRng(seed)

  const rows = roster.map((student, index) => {
    const variant = variantForIndex(variants, index, assignments, student)
    const row = [
      student.student_number ?? '',
      student.first_name ?? '',
      student.last_name ?? '',
      student.email ?? '',
      variant.variant_label,
    ]
    if (includeGeneration) row.push(variant.generation_id ?? '')

    const questions = answerKeys.get(variant.variant_id)?.questions ?? []
    for (let number = 1; number <= questionCount; number += 1) {
      const question = questions.find((entry) => entry.question_number === number)
      row.push(withAnswers && question ? answerFor(question, rng) : '')
    }
    return row
  })

  return Papa.unparse({ fields: header, data: rows })
}
