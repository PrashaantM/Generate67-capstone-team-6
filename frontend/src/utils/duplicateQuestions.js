// Flags questions in an import preview that already exist in the destination
// bank, or that appear twice in the uploaded file.
//
// Matching is content-based and deliberately forgiving about presentation:
// text is lowercased, trimmed, and has runs of whitespace collapsed, so
// "What  is 2+2?" and "what is 2+2?" are the same question. Answer order is
// ignored too (a set, not a list) -- reordering options does not make a new
// question.
//
// Two severities, because they mean different things to the person importing:
//
//   'exact'  the question text AND its answers both match something already
//            in the bank -- importing it again just duplicates a row.
//   'text'   the question text matches but the answers differ. That is often
//            a revised version of the question rather than a duplicate, so it
//            is a warning, not an error.
//
// Which answers are "correct" counts as part of the answers: same prompt and
// same options but a different correct choice is a different question, so it
// lands on 'text', not 'exact'.
//
// Duplicates are never folded into a preview row's `issues`/`warnings`.
// Those mean "this could not be parsed" and exclude a row from import
// entirely; a duplicate is perfectly importable, and the user decides.

export const DUPLICATE_IN_BANK_EXACT = 'exact'
export const DUPLICATE_IN_BANK_TEXT = 'text'
export const DUPLICATE_IN_FILE = 'in-file'

export function normalizeText (value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
}

// A stable, order-independent signature for a question's answers. Correct
// answers are marked so that flipping the correct option changes the
// signature. Cloze accepted answers carry their blank key, since the same
// word accepted for a different blank is a different answer.
function answerSignature (answers) {
  return answers
    .map(({ text, isCorrect, blankKey }) => {
      const key = blankKey ? `${normalizeText(blankKey)}:` : ''
      return `${isCorrect ? '+' : '-'}${key}${normalizeText(text)}`
    })
    .sort()
    .join('|')
}

// Stored questions keep short-answer/cloze accepted answers as answer_option
// rows with is_displayed = false (see FR3.5), so both kinds of answer live in
// the same list and need pulling apart the same way the preview does.
function answersFromStoredQuestion (question) {
  return (question.answer_options ?? []).map((option) => ({
    text: option.option_text,
    // An accepted answer is correct by definition -- it is the answer, and
    // stored rows do not always set is_correct on the hidden ones.
    isCorrect: option.is_displayed === false ? true : Boolean(option.is_correct),
    blankKey: option.blank_key ?? null,
  }))
}

function answersFromPreviewQuestion (question) {
  if (question.acceptedAnswers?.length > 0) {
    return question.acceptedAnswers.map((entry) => ({
      text: entry.text,
      isCorrect: true,
      blankKey: entry.blankKey ?? null,
    }))
  }

  const correctLabels = new Set((question.correctLabels ?? []).map((label) => String(label).toUpperCase()))
  return (question.options ?? []).map((option) => ({
    text: option.text,
    isCorrect: correctLabels.has(String(option.label).toUpperCase()),
    blankKey: null,
  }))
}

// Groups the bank's existing questions by normalized text, keeping every
// answer signature seen for that text: the same prompt can legitimately exist
// more than once with different answers, and an incoming question matching
// any one of them exactly is an exact duplicate.
export function buildExistingQuestionIndex (existingQuestions = []) {
  const index = new Map()

  for (const question of existingQuestions) {
    const text = normalizeText(question.question_text)
    if (!text) continue

    const signature = answerSignature(answersFromStoredQuestion(question))
    const signatures = index.get(text)
    if (signatures) signatures.add(signature)
    else index.set(text, new Set([signature]))
  }

  return index
}

/**
 * Returns one entry per preview question, in the same order, each either null
 * (not a duplicate) or { severity, message }.
 *
 * `existingIndex` comes from buildExistingQuestionIndex. Pass an empty index
 * when there is no destination bank yet (importing into a brand new bank),
 * and only in-file duplicates are reported.
 */
export function findDuplicateQuestions (previewQuestions = [], existingIndex = new Map()) {
  const firstSeenAt = new Map()

  return previewQuestions.map((question, questionIndex) => {
    // A row that could not be parsed has no text to compare and is already
    // excluded from the import on its own merits.
    if (question.issues?.length > 0) return null

    const text = normalizeText(question.questionText)
    if (!text) return null

    const questionNumber = questionIndex + 1
    const earlier = firstSeenAt.get(text)
    if (earlier === undefined) firstSeenAt.set(text, questionNumber)

    // An earlier copy in the same file wins: re-importing the bank's own
    // question is a judgement call, but shipping the same question twice in
    // one file is a mistake in the file.
    if (earlier !== undefined) {
      return {
        severity: DUPLICATE_IN_FILE,
        message: `Same question as #${earlier} in this file`,
      }
    }

    const signatures = existingIndex.get(text)
    if (!signatures) return null

    const signature = answerSignature(answersFromPreviewQuestion(question))
    if (signatures.has(signature)) {
      return {
        severity: DUPLICATE_IN_BANK_EXACT,
        message: 'Already in this bank',
      }
    }

    return {
      severity: DUPLICATE_IN_BANK_TEXT,
      message: 'A question with this text is already in this bank, with different answers',
    }
  })
}

export function isBlockingDuplicate (duplicate) {
  return duplicate?.severity === DUPLICATE_IN_BANK_EXACT || duplicate?.severity === DUPLICATE_IN_FILE
}
