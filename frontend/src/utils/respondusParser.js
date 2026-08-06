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
// A line that is none of the above (a question number, an option, a
// Type:/Title:/Points: line, or a feedback line) is unrecognized content. If
// it is immediately followed by one or more answer option lines while the
// current question already has options of its own, it is treated as
// starting a NEW question that is missing its number -- reported as
// "Missing question number" -- rather than having its options silently
// merged into the preceding question. Otherwise it is reported on the
// current question as unexpected content.
//
// Correct choices may instead be given in a trailing "Answers:" list, keyed
// by question number, one entry per line, with no blank lines inside the
// list. A blank line there ends the list early and is reported, since it
// isn't otherwise visible that later entries were never read. Any other
// text after the list is ignored. A TF answer in that list may be written
// as True/T/A or False/F/B. An MR answer in that list may be written as
// "B D", "B, D", or "B,D". If a question has no correct answer indicated by
// either method, choice A is treated as correct, matching Respondus
// behavior -- reported as a warning, since Respondus itself warns about
// this before completing an import, and the question remains importable.
//
// Title: lines are recognized and discarded without being treated as
// question text or reported as an issue.
//
// "Points: <number>" sets the point value for the question it precedes and
// every question after it, until the next Points: line changes it -- unlike
// Type:, it is not consumed by a single question, and it may appear
// anywhere in the file (even before the first question). A Points: line
// with no valid decimal number is reported as a file-level warning and
// otherwise ignored, leaving whatever value was previously in effect
// (none, if it's the first Points: line in the file) unchanged.
//
// Feedback lines start with "~" (shown for a correct answer) or "@" (shown
// for an incorrect answer), and need at least one space after the symbol to
// be captured -- a line that merely starts with one of these characters
// with no following space is treated as noise and dropped, same as before.
// Placed before any answer choice, a feedback line is general feedback for
// the whole question (~ sets generalFeedbackCorrect, @ sets
// generalFeedbackIncorrect; multiple such lines are joined with a space).
// Placed immediately after a specific answer choice, an "@" line is that
// choice's own feedback instead -- there is no per-choice "~" form, and a
// "~" line in that position is dropped. Feedback is only stored for
// MC/TF/MR questions; Type: F (short answer) questions ignore any feedback
// lines the same way they always could, though they still pick up Points:.
//
// [HTML]...[/HTML] blocks are replaced by their
// extracted text content (HTML tags stripped) in a preprocessing pass over
// the raw text, before any question or block parsing, since the block may
// sit inline within a question or option line rather than on a line of its
// own. [img: "file"] tags are removed and [img: "file" "alt text"] tags are
// replaced with their alt text, each reported as a warning on the question
// it appears in ("Image skipped" / "Image skipped; replaced with alt text")
// since the image itself is lost.
//
// Parsing is lenient: every question that can be located is returned,
// whether or not it's valid, so a full preview can always be rendered and
// only the invalid questions are skipped at import time. The only case with
// no questions at all is a file with no question found whatsoever.

// Types that may be validly declared with a "Type: X" line. MC and TF are
// never declared -- they are always inferred -- so they are deliberately
// not included here.
const SUPPORTED_DECLARED_TYPES = new Set(['MR', 'F'])

const QUESTION_START_RE = /^(\d+)[.)]\s+(.*)$/
const OPTION_RE = /^(\*)?([A-Za-z])[.)]\s+(.*)$/
const TYPE_DECL_RE = /^Type:\s*(\S+)\s*$/i
const TITLE_RE = /^Title:/i
const POINTS_RE = /^Points:/i
const POINTS_VALUE_RE = /^Points:\s*([0-9]+(?:\.[0-9]+)?)\s*$/i
const FEEDBACK_LINE_RE = /^([~@])\s+(.*)$/
const ANSWERS_HEADER_RE = /^Answers:\s*$/i
const ANSWERS_ENTRY_RE = /^(\d+)[.)]\s+(.*)$/
const IMG_TAG_RE = /\[img:\s*"([^"]*)"(?:\s+"([^"]*)")?\s*\]/gi
const HTML_BLOCK_RE = /\[HTML\]([\s\S]*?)\[\/HTML\]/gi

const IMG_NO_ALT_WARNING = '⚠ Image skipped'
const IMG_ALT_WARNING = '⚠ Image skipped; replaced with alt text'

const TF_TRUE_VALUES = new Set(['true', 't'])
const TF_FALSE_VALUES = new Set(['false', 'f'])
const ANSWER_LIST_TRUE_VALUES = new Set(['true', 't', 'a'])
const ANSWER_LIST_FALSE_VALUES = new Set(['false', 'f', 'b'])

const MISSING_ANSWER_WARNING = 'No correct answer indicated; defaulted to A'

// Splits like Python's str.splitlines(): every line terminator splits, but a
// terminator at the very end of the string does not produce a trailing
// empty element. Matters here because a blank line inside "Answers:" is now
// reported -- without this, a file's own closing newline would look like a
// blank line ending the list and produce a spurious warning.
function splitLines (text) {
  const lines = text.split(/\r\n|\r|\n/)
  if (lines.length > 0 && lines[lines.length - 1] === '' && /\r\n$|\r$|\n$/.test(text)) {
    lines.pop()
  }
  return lines
}

function htmlFragmentToText (fragment) {
  return new DOMParser().parseFromString(fragment, 'text/html').body.textContent ?? ''
}

function stripHtmlBlocks (text) {
  // Each [HTML]...[/HTML] block is replaced by its extracted text content
  // (tags stripped), not discarded -- the newlines it contained are part of
  // that extracted text, so line numbers of anything after it are
  // unaffected.
  return text.replace(HTML_BLOCK_RE, (_match, inner) => htmlFragmentToText(inner))
}

// Strips [img: ...] tags from a single line. A tag with alt text is
// replaced by the alt text; one without is removed outright. Either way the
// image itself is lost, so each occurrence returns a warning to attach to
// whichever question the line belongs to.
function stripImgTags (line) {
  const warnings = []
  const newLine = line.replace(IMG_TAG_RE, (_match, _file, alt) => {
    if (alt) {
      warnings.push(IMG_ALT_WARNING)
      return alt
    }
    warnings.push(IMG_NO_ALT_WARNING)
    return ''
  })
  return { line: newLine, warnings }
}

function isDiscardableContentLine (stripped) {
  // Points: is handled earlier in buildRawBlocks's main loop (it carries
  // forward across questions rather than belonging to one block), so it
  // never reaches here. Title: and feedback (~/@) lines still land in a
  // block's restLines -- finalizeBlock reads the feedback ones for their
  // content; this function only decides they don't split into a new
  // question the way an unrecognized stray line would.
  if (!stripped) return true
  if (TITLE_RE.test(stripped)) return true
  return stripped.startsWith('~') || stripped.startsWith('@')
}

// Converts a 0-based option position into a display label (0 -> A, 1 -> B,
// ...), matching how the backend assigns default_label at persistence time
// (see _default_label in app/routers/questions.py). Source files aren't
// required to use contiguous letters (e.g. "a." then "c.", skipping "b."),
// but the persisted bank always relabels by position -- so the preview
// must too, or a source label like "C" would show correct in the preview
// while the same option shows as "B" once actually imported.
function indexToDisplayLabel (index) {
  return String.fromCharCode('A'.charCodeAt(0) + index)
}

function isTfChoiceSet (options) {
  if (options.length !== 2) return false
  const firstText = options[0].text.trim().toLowerCase()
  const secondText = options[1].text.trim().toLowerCase()
  return TF_TRUE_VALUES.has(firstText) && TF_FALSE_VALUES.has(secondText)
}

// Returns { correctLabels, issue, warning }.
function resolveCorrectLabels (qType, labels, starredLabels, answerEntry, questionNumber) {
  if (starredLabels.length > 0) {
    return { correctLabels: starredLabels, issue: null, warning: null }
  }

  if (answerEntry != null) {
    if (qType === 'TF') {
      const value = answerEntry.trim().toLowerCase()
      if (ANSWER_LIST_TRUE_VALUES.has(value)) return { correctLabels: ['A'], issue: null, warning: null }
      if (ANSWER_LIST_FALSE_VALUES.has(value)) return { correctLabels: ['B'], issue: null, warning: null }
      return {
        correctLabels: null,
        issue: `Answer for question ${questionNumber} must be True/T/A or False/F/B`,
        warning: null,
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
            warning: null,
          }
        }
        indices.push(letter)
      }
      if (indices.length > 0) {
        return { correctLabels: [...new Set(indices)].sort(), issue: null, warning: null }
      }
      return { correctLabels: ['A'], issue: null, warning: MISSING_ANSWER_WARNING }
    }

    const letter = answerEntry.trim().toUpperCase()
    if (!labels.includes(letter)) {
      return {
        correctLabels: null,
        issue: `Answer ${letter} for question ${questionNumber} does not match any option`,
        warning: null,
      }
    }
    return { correctLabels: [letter], issue: null, warning: null }
  }

  // Neither method indicated a correct answer -- Respondus defaults to
  // treating choice A as correct, but warns about it rather than silently
  // accepting the question.
  return { correctLabels: ['A'], issue: null, warning: MISSING_ANSWER_WARNING }
}

function finalizeBlock (block, answerEntries) {
  const {
    questionNumber, firstRow, declaredTypeRaw, wording, restLines,
    warnings: blockWarnings, points,
  } = block
  const issues = []
  const entries = Array.isArray(answerEntries)
    ? answerEntries
    : answerEntries
      ? [answerEntries]
      : []
  const answerEntry = entries.length > 0 ? entries[entries.length - 1] : null

  if (questionNumber === null) issues.push('Missing question number')

  let declaredType = null
  if (declaredTypeRaw !== null) {
    const normalized = declaredTypeRaw === 'MA' ? 'MR' : declaredTypeRaw
    if (!SUPPORTED_DECLARED_TYPES.has(normalized)) {
      return {
        row: firstRow,
        questionText: '',
        questionType: null,
        acceptedAnswers: [],
        options: [],
        correctLabels: [],
        issues: [`Unsupported question type (${declaredTypeRaw})`],
        warnings: [],
        points,
        generalFeedbackCorrect: null,
        generalFeedbackIncorrect: null,
      }
    }
    declaredType = normalized
  }

  const questionTextParts = [wording.trim()]
  // Each option is { label, text, starred, feedback }; feedback starts as
  // null and is filled in by an "@" line encountered right after it.
  const options = []
  let seenOption = false
  const generalFeedbackCorrectParts = []
  const generalFeedbackIncorrectParts = []

  for (const [row, rawLine] of restLines) {
    const line = rawLine.trim()
    if (!line) continue
    if (TITLE_RE.test(line)) continue

    if (line.startsWith('~') || line.startsWith('@')) {
      // Needs a space after the symbol to count as real feedback (per the
      // Respondus format); without one it's noise, same as before.
      const feedbackMatch = line.match(FEEDBACK_LINE_RE)
      if (feedbackMatch) {
        const symbol = feedbackMatch[1]
        const text = feedbackMatch[2].trim()
        if (text) {
          if (seenOption) {
            // Per-choice feedback attaches to the choice it directly
            // follows. Only "@" has a defined meaning here -- Respondus
            // has no per-choice "~" form, so a "~" this late is dropped.
            if (symbol === '@' && options.length > 0) {
              const last = options[options.length - 1]
              last.feedback = last.feedback ? `${last.feedback} ${text}` : text
            }
          } else if (symbol === '~') {
            generalFeedbackCorrectParts.push(text)
          } else {
            generalFeedbackIncorrectParts.push(text)
          }
        }
      }
      continue
    }

    const optionMatch = line.match(OPTION_RE)
    if (optionMatch) {
      seenOption = true
      options.push({
        label: optionMatch[2].toUpperCase(),
        text: optionMatch[3].trim(),
        starred: optionMatch[1] === '*',
        feedback: null,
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

  const generalFeedbackCorrect = generalFeedbackCorrectParts.length > 0
    ? generalFeedbackCorrectParts.join(' ')
    : null
  const generalFeedbackIncorrect = generalFeedbackIncorrectParts.length > 0
    ? generalFeedbackIncorrectParts.join(' ')
    : null

  // FR3.5: Type F = fill-in / short answer. Letter lines are accepted answer
  // strings, not displayed MC options. When inline answers are missing, fall
  // back to Answers: — all synonym lines for this question number, plus
  // comma/semicolon splits within each line.
  if (declaredType === 'F') {
    // Feedback lines don't apply to Type: F (short answer); Points: still
    // does, so `points` still flows into the returned object below.
    let acceptedAnswers = options
      .map((option) => ({ text: option.text, blankKey: null }))
      .filter((entry) => entry.text)

    if (acceptedAnswers.length < 1 && entries.length > 0) {
      acceptedAnswers = []
      for (const entry of entries) {
        for (const part of entry.split(/[,;]+/)) {
          const text = part.trim()
          if (text) acceptedAnswers.push({ text, blankKey: null })
        }
      }
    }

    if (acceptedAnswers.length < 1) {
      issues.push('Type: F requires at least one accepted answer')
    }
    for (const option of options) {
      if (!option.text) issues.push('Empty accepted answer text')
    }

    return {
      row: firstRow,
      questionText,
      questionType: 'short_answer',
      acceptedAnswers,
      options: [],
      correctLabels: acceptedAnswers.map((entry) => entry.text),
      issues,
      warnings: [...blockWarnings],
      points,
      generalFeedbackCorrect: null,
      generalFeedbackIncorrect: null,
    }
  }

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

  // Displayed with contiguous labels (by position), not the source file's
  // own letters -- see indexToDisplayLabel.
  const displayOptions = options.map(({ text, feedback }, index) => ({
    label: indexToDisplayLabel(index),
    text,
    feedback,
  }))

  if (issues.length > 0) {
    return {
      row: firstRow,
      questionText,
      questionType: qType === 'MR' ? 'ma' : qType === 'TF' ? 'tf' : 'mc',
      acceptedAnswers: [],
      options: displayOptions,
      correctLabels: [],
      issues,
      warnings: [],
      points,
      generalFeedbackCorrect,
      generalFeedbackIncorrect,
    }
  }

  const { correctLabels: sourceCorrectLabels, issue, warning } = resolveCorrectLabels(
    qType, labels, starredLabels, answerEntry, questionNumber
  )
  const mappedType = qType === 'MR' ? 'ma' : qType === 'TF' ? 'tf' : 'mc'
  if (issue) {
    return {
      row: firstRow,
      questionText,
      questionType: mappedType,
      acceptedAnswers: [],
      options: displayOptions,
      correctLabels: [],
      issues: [issue],
      warnings: [],
      points,
      generalFeedbackCorrect,
      generalFeedbackIncorrect,
    }
  }

  // resolveCorrectLabels returns labels as written in the source file --
  // remap them to the same contiguous, position-based labels displayOptions
  // uses, so a correct option is marked correct under the label it's
  // actually shown (and later imported) as.
  const correctLabels = sourceCorrectLabels.map((label) => indexToDisplayLabel(labels.indexOf(label)))

  return {
    row: firstRow,
    questionText,
    questionType: mappedType,
    acceptedAnswers: [],
    options: displayOptions,
    correctLabels,
    issues: [],
    warnings: warning ? [...blockWarnings, warning] : [...blockWarnings],
    points,
    generalFeedbackCorrect,
    generalFeedbackIncorrect,
  }
}

// Returns { answersMap, warning }. answersMap values are arrays of strings
// so Type F can keep multiple synonym lines for the same question number.
function parseAnswersSection (numberedAnswerLines) {
  const answersMap = {}
  for (const [row, rawLine] of numberedAnswerLines) {
    if (!rawLine.trim()) {
      return {
        answersMap,
        warning: {
          row,
          message: 'Blank line in Answers: list; entries after this line were not read',
        },
      }
    }
    const match = rawLine.trim().match(ANSWERS_ENTRY_RE)
    if (!match) break
    const questionNumber = Number(match[1])
    if (!answersMap[questionNumber]) answersMap[questionNumber] = []
    answersMap[questionNumber].push(match[2].trim())
  }
  return { answersMap, warning: null }
}

function buildRawBlocks (rawBodyLines) {
  // [img: ...] tags are stripped per line (rather than in one global pass
  // over the whole file) so each occurrence's warning can be attached to
  // whichever question the line ends up belonging to.
  const bodyLines = []
  const lineWarnings = new Map()
  rawBodyLines.forEach((rawLine, lineIndex) => {
    const { line, warnings } = stripImgTags(rawLine)
    bodyLines.push(line)
    if (warnings.length > 0) lineWarnings.set(lineIndex + 1, warnings)
  })

  const rawBlocks = []
  const fileWarnings = []
  let current = null
  let currentSeenOption = false
  let pendingTypeRaw = null
  let pendingTypeRow = null
  // Unlike Type:, a Points: value is never "pending" for just the next
  // question -- it applies from here on until another Points: line changes
  // it, so it's tracked as running state rather than reset per block.
  let currentPoints = null

  const total = bodyLines.length
  let index = 0
  while (index < total) {
    const offset = index + 1
    const rawLine = bodyLines[index]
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
      index += 1
      continue
    }

    const pointsMatch = stripped ? stripped.match(POINTS_RE) : null
    if (pointsMatch) {
      // A Points: line is always fully consumed as a directive -- it never
      // becomes part of any block's restLines, and it neither opens nor
      // closes a question block itself.
      const valueMatch = stripped.match(POINTS_VALUE_RE)
      if (valueMatch) {
        currentPoints = Number(valueMatch[1])
      } else {
        fileWarnings.push({
          row: offset,
          message: `Points: line on line ${offset} has no valid numeric value and was ignored`,
        })
      }
      index += 1
      continue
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
        warnings: lineWarnings.get(offset) ?? [],
        points: currentPoints,
      }
      currentSeenOption = false
      pendingTypeRaw = null
      pendingTypeRow = null
      index += 1
      continue
    }

    if (isDiscardableContentLine(stripped)) {
      if (current) {
        current.restLines.push([offset, rawLine])
        current.warnings.push(...(lineWarnings.get(offset) ?? []))
      }
      index += 1
      continue
    }

    if (OPTION_RE.test(stripped)) {
      if (current) {
        current.restLines.push([offset, rawLine])
        current.warnings.push(...(lineWarnings.get(offset) ?? []))
        currentSeenOption = true
      }
      // else: an option line with no block open at all is ignored, same as
      // any other stray content before the first question.
      index += 1
      continue
    }

    // A genuine stray content line: not blank/title/points/feedback, not an
    // option, not a type/number delimiter.
    const nextIsOption = index + 1 < total && OPTION_RE.test(bodyLines[index + 1].trim())

    if (current && currentSeenOption && nextIsOption) {
      // Immediately followed by option lines, after the current question
      // already had options of its own -- this starts a NEW question
      // missing its number, rather than becoming unattributed trailing
      // content that merges its options into the current one.
      rawBlocks.push(current)
      current = {
        declaredTypeRaw: null,
        firstRow: offset,
        questionNumber: null,
        wording: stripped,
        restLines: [],
        warnings: lineWarnings.get(offset) ?? [],
        points: currentPoints,
      }
      currentSeenOption = false
      index += 1
      continue
    }

    if (current) {
      current.restLines.push([offset, rawLine])
      current.warnings.push(...(lineWarnings.get(offset) ?? []))
    }
    index += 1
  }

  if (current) rawBlocks.push(current)
  return { rawBlocks, fileWarnings }
}

// Returns { questions, noQuestionsFound, fileWarnings }. `questions` includes
// every located question, valid or not — check `issues.length === 0` per
// question for validity. `fileWarnings` holds file-level (not per-question)
// notices, e.g. `{ row, message }` for a blank line inside "Answers:".
export function parseRespondusText (text) {
  const cleaned = stripHtmlBlocks(text)

  if (!cleaned.trim()) {
    return { questions: [], noQuestionsFound: true, fileWarnings: [] }
  }

  const lines = splitLines(cleaned)

  let answersHeaderIndex = null
  for (let index = 0; index < lines.length; index += 1) {
    if (ANSWERS_HEADER_RE.test(lines[index].trim())) {
      answersHeaderIndex = index
      break
    }
  }

  let bodyLines
  let answersMap
  const fileWarnings = []
  if (answersHeaderIndex !== null) {
    bodyLines = lines.slice(0, answersHeaderIndex)
    const numberedAnswerLines = lines
      .map((rawLine, index) => [index + 1, rawLine])
      .filter(([index]) => index - 1 > answersHeaderIndex)
    const result = parseAnswersSection(numberedAnswerLines)
    answersMap = result.answersMap
    if (result.warning) fileWarnings.push(result.warning)
  } else {
    bodyLines = lines
    answersMap = {}
  }

  const { rawBlocks, fileWarnings: blockWarnings } = buildRawBlocks(bodyLines)
  fileWarnings.push(...blockWarnings)

  if (rawBlocks.length === 0) {
    return { questions: [], noQuestionsFound: true, fileWarnings: [] }
  }

  const questions = rawBlocks.map((block) => finalizeBlock(block, answersMap[block.questionNumber]))

  return { questions, noQuestionsFound: false, fileWarnings }
}

// Replaces each question's line-number `row` with its 1-based position
// among all questions. Used after parsing text extracted from a binary
// source (.rtf/.docx), where the extracted text's line numbers don't
// correspond to anything the user can see in the original file.
export function renumberQuestionsByPosition (questions) {
  return questions.map((question, index) => ({ ...question, row: index + 1 }))
}
