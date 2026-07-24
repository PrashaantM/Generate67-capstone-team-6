// Client-side Respondus standard text-format parser used for the import
// preview step.
//
// Mirrors backend/app/parsers/question_respondus.py so the preview shown
// before confirming matches what the server will actually create. Nothing is
// sent to the backend until the user confirms the import.
//
// A question begins with a number followed by "." or ")", a space, then the
// question wording -- that numbered line is what delimits one question from
// the next. An answer choice begins with a letter (A-Z) followed by "." or
// ")", a space, then the choice wording. A correct choice is marked with "*"
// directly before its letter, with no space.
//
// A "Type: X" declaration, when present, appears on its own line immediately
// above the question number line -- it belongs to the question that follows
// it, never to the one before it, and it starts a new question block on its
// own (the question number line right after it is part of that same block,
// not a fresh one). MC and TF need no declaration -- TF is recognized by its
// choices being True/T followed by False/F, in that order; if False is
// listed first it is an MC question instead. MR (multiple response) is
// declared with "Type: MR" or "Type: MA" -- both are treated the same way --
// and is the only type where more than one choice may be starred; multiple
// stars on an undeclared question are an MC question with more than one
// correct answer, and are reported as an error.
//
// Correct choices may instead be given in a trailing "Answers:" list, keyed
// by question number, one entry per line, with no blank lines inside the
// list; any text after the list is ignored. A TF answer in that list may be
// written as True/T/A or False/F/B. An MR answer in that list may be
// written as "B D", "B, D", or "B,D". If a question has no correct answer
// indicated by either method, choice A is treated as correct, matching
// Respondus behavior.
//
// Title:/Points: lines, feedback lines (starting with ~ or @), [img: ...]
// tags and [HTML]...[/HTML] blocks are recognized and discarded without
// being treated as question text or reported as an issue.
//
// Parsing is lenient: every question that can be located is returned,
// whether or not it's valid, so a full preview can always be rendered and
// only the invalid questions are skipped at import time. The only case with
// no questions at all is a file with no question found whatsoever.

// Types that may be validly declared with a "Type: X" line. MC and TF are
// never declared -- they are always inferred -- so they are deliberately
// not included here.
const SUPPORTED_DECLARED_TYPES = new Set(['MR'])

const QUESTION_START_RE = /^(\d+)[.)]\s+(.*)$/
const OPTION_RE = /^(\*)?([A-Za-z])[.)]\s+(.*)$/
const TYPE_DECL_RE = /^Type:\s*(\S+)\s*$/i
const TITLE_RE = /^Title:/i
const POINTS_RE = /^Points:/i
const ANSWERS_HEADER_RE = /^Answers:\s*$/i
const ANSWERS_ENTRY_RE = /^(\d+)[.)]\s+(.*)$/
const IMG_TAG_RE = /\[img:[^\]]*\]/gi
const HTML_BLOCK_RE = /\[HTML\][\s\S]*?\[\/HTML\]/gi

const TF_TRUE_VALUES = new Set(['true', 't'])
const TF_FALSE_VALUES = new Set(['false', 'f'])
const ANSWER_LIST_TRUE_VALUES = new Set(['true', 't', 'a'])
const ANSWER_LIST_FALSE_VALUES = new Set(['false', 'f', 'b'])

function stripHtmlBlocks (text) {
  // Replaced with only the newlines the block contained, so stripping it
  // never shifts the line numbers of anything that follows.
  return text.replace(HTML_BLOCK_RE, (match) => '\n'.repeat((match.match(/\n/g) || []).length))
}

function isTfChoiceSet (options) {
  if (options.length !== 2) return false
  const firstText = options[0].text.trim().toLowerCase()
  const secondText = options[1].text.trim().toLowerCase()
  return TF_TRUE_VALUES.has(firstText) && TF_FALSE_VALUES.has(secondText)
}

function resolveCorrectLabels (qType, labels, starredLabels, answerEntry, questionNumber) {
  if (starredLabels.length > 0) {
    return { correctLabels: starredLabels, issue: null }
  }

  if (answerEntry != null) {
    if (qType === 'TF') {
      const value = answerEntry.trim().toLowerCase()
      if (ANSWER_LIST_TRUE_VALUES.has(value)) return { correctLabels: ['A'], issue: null }
      if (ANSWER_LIST_FALSE_VALUES.has(value)) return { correctLabels: ['B'], issue: null }
      return {
        correctLabels: null,
        issue: `Answer for question ${questionNumber} must be True/T/A or False/F/B`,
      }
    }

    if (qType === 'MR') {
      const parts = answerEntry.trim().split(/[,\s]+/).filter(Boolean)
      const indices = []
      for (const part of parts) {
        const letter = part.toUpperCase()
        if (!labels.includes(letter)) {
          return {
            correctLabels: null,
            issue: `Answer ${letter} for question ${questionNumber} does not match any option`,
          }
        }
        indices.push(letter)
      }
      if (indices.length === 0) return { correctLabels: ['A'], issue: null }
      return { correctLabels: [...new Set(indices)].sort(), issue: null }
    }

    const letter = answerEntry.trim().toUpperCase()
    if (!labels.includes(letter)) {
      return {
        correctLabels: null,
        issue: `Answer ${letter} for question ${questionNumber} does not match any option`,
      }
    }
    return { correctLabels: [letter], issue: null }
  }

  // Neither method indicated a correct answer -- Respondus defaults to
  // treating choice A as correct.
  return { correctLabels: ['A'], issue: null }
}

function finalizeBlock (block, answerEntry) {
  const { questionNumber, firstRow, declaredTypeRaw, wording, restLines } = block
  const issues = []

  let declaredType = null
  if (declaredTypeRaw !== null) {
    const normalized = declaredTypeRaw === 'MA' ? 'MR' : declaredTypeRaw
    if (!SUPPORTED_DECLARED_TYPES.has(normalized)) {
      return {
        row: firstRow,
        questionText: '',
        options: [],
        correctLabels: [],
        issues: [`Unsupported question type (${declaredTypeRaw})`],
      }
    }
    declaredType = normalized
  }

  const questionTextParts = [wording.trim()]
  const options = []
  let seenOption = false

  for (const [row, rawLine] of restLines) {
    const line = rawLine.trim()
    if (!line) continue
    if (TITLE_RE.test(line) || POINTS_RE.test(line)) continue
    if (line.startsWith('~') || line.startsWith('@')) continue

    const optionMatch = line.match(OPTION_RE)
    if (optionMatch) {
      seenOption = true
      options.push({
        label: optionMatch[2].toUpperCase(),
        text: optionMatch[3].trim(),
        starred: optionMatch[1] === '*',
      })
      continue
    }

    if (!seenOption) {
      questionTextParts.push(line)
      continue
    }

    issues.push(`Unexpected content in question block (line ${row})`)
  }

  const questionText = questionTextParts.filter(Boolean).join(' ').trim()
  if (!questionText) issues.push('Missing question text')

  if (options.length < 2) issues.push('At least two answer options are required')

  const labels = options.map((option) => option.label)
  if (new Set(labels).size !== labels.length) issues.push('Duplicate answer option label')

  for (const option of options) {
    if (!option.text) issues.push(`Empty option text for option ${option.label}`)
  }

  const starredLabels = options.filter((option) => option.starred).map((option) => option.label)
  if (starredLabels.length > 1 && declaredType !== 'MR') {
    issues.push('Multiple correct answers marked with * for a question not declared Type: MR')
  }

  let qType
  if (declaredType === 'MR') {
    qType = 'MR'
  } else if (isTfChoiceSet(options)) {
    qType = 'TF'
  } else {
    qType = 'MC'
  }

  const displayOptions = options.map(({ label, text }) => ({ label, text }))

  if (issues.length > 0) {
    return { row: firstRow, questionText, options: displayOptions, correctLabels: [], issues }
  }

  const { correctLabels, issue } = resolveCorrectLabels(
    qType, labels, starredLabels, answerEntry, questionNumber
  )
  if (issue) {
    return { row: firstRow, questionText, options: displayOptions, correctLabels: [], issues: [issue] }
  }

  return { row: firstRow, questionText, options: displayOptions, correctLabels, issues: [] }
}

function parseAnswersSection (answerLines) {
  const answersMap = {}
  for (const rawLine of answerLines) {
    if (!rawLine.trim()) break
    const match = rawLine.trim().match(ANSWERS_ENTRY_RE)
    if (!match) break
    answersMap[Number(match[1])] = match[2].trim()
  }
  return answersMap
}

function buildRawBlocks (bodyLines) {
  const rawBlocks = []
  let current = null
  let pendingTypeRaw = null
  let pendingTypeRow = null

  bodyLines.forEach((rawLine, index) => {
    const offset = index + 1
    const stripped = rawLine.trim()

    const typeMatch = stripped ? stripped.match(TYPE_DECL_RE) : null
    if (typeMatch) {
      // A "Type:" line always starts a new question block -- it is never
      // trailing content of whatever came before it.
      if (current) {
        rawBlocks.push(current)
        current = null
      }
      pendingTypeRaw = typeMatch[1].toUpperCase()
      pendingTypeRow = offset
      return
    }

    const numMatch = stripped ? stripped.match(QUESTION_START_RE) : null
    if (numMatch) {
      if (current) rawBlocks.push(current)
      current = {
        declaredTypeRaw: pendingTypeRaw,
        firstRow: pendingTypeRaw !== null ? pendingTypeRow : offset,
        questionNumber: Number(numMatch[1]),
        wording: numMatch[2],
        restLines: [],
      }
      pendingTypeRaw = null
      pendingTypeRow = null
      return
    }

    if (current) {
      current.restLines.push([offset, rawLine])
    }
    // Stray content before any block has started (or between a "Type:" line
    // and its question number line) is ignored, same as content before the
    // first question in a file with no declarations at all.
  })

  if (current) rawBlocks.push(current)
  return rawBlocks
}

// Returns { questions, noQuestionsFound }. `questions` includes every located
// question, valid or not — check `issues.length === 0` per question for validity.
export function parseRespondusText (text) {
  let cleaned = stripHtmlBlocks(text)
  cleaned = cleaned.replace(IMG_TAG_RE, '')

  if (!cleaned.trim()) {
    return { questions: [], noQuestionsFound: true }
  }

  const lines = cleaned.split(/\r\n|\r|\n/)

  let answersHeaderIndex = null
  for (let index = 0; index < lines.length; index += 1) {
    if (ANSWERS_HEADER_RE.test(lines[index].trim())) {
      answersHeaderIndex = index
      break
    }
  }

  let bodyLines
  let answersMap
  if (answersHeaderIndex !== null) {
    bodyLines = lines.slice(0, answersHeaderIndex)
    answersMap = parseAnswersSection(lines.slice(answersHeaderIndex + 1))
  } else {
    bodyLines = lines
    answersMap = {}
  }

  const rawBlocks = buildRawBlocks(bodyLines)

  if (rawBlocks.length === 0) {
    return { questions: [], noQuestionsFound: true }
  }

  const questions = rawBlocks.map((block) => finalizeBlock(block, answersMap[block.questionNumber]))

  return { questions, noQuestionsFound: false }
}

// Replaces each question's line-number `row` with its 1-based position
// among all questions. Used after parsing text extracted from a binary
// source (.rtf/.docx), where the extracted text's line numbers don't
// correspond to anything the user can see in the original file.
export function renumberQuestionsByPosition (questions) {
  return questions.map((question, index) => ({ ...question, row: index + 1 }))
}
