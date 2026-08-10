import { MAX_IMPORT_FILE_SIZE_BYTES, parseAikenText } from './aikenParser'
import { parseBlackboardText } from './blackboardParser'
import { parseRespondusText, renumberQuestionsByPosition } from './respondusParser'
import { rtfToPlainText } from './rtfText'
import { detectImportFormat } from './importFormat'

export const MAX_FILE_SIZE_MB = Math.round(MAX_IMPORT_FILE_SIZE_BYTES / (1024 * 1024))

// Mirrors DOC_UNSUPPORTED_MESSAGE in backend/app/parsers/respondus_binary.py.
export const DOC_UNSUPPORTED_MESSAGE = (
  'Legacy .doc files are not supported. Please save the file as .docx or ' +
  '.txt and try again.'
)

// Reads and parses a non-CSV question-import file (AIKEN/Blackboard/Respondus
// text, or .rtf/.docx extracted as Respondus text). `.csv` is deliberately
// out of scope here -- each caller's .csv format differs (Respondus CSV for
// bank creation vs. the labels-column CSV for appending to an existing
// bank), so callers keep their own .csv branch, mirroring the backend's
// dispatch_non_csv_import split. Callers are also responsible for their own
// file-size check on the .csv branch, since this function's size guard only
// runs for the categories it actually handles.
//
// Returns one of:
//   { status: 'too-large' }
//   { status: 'doc-unsupported' }
//   { status: 'unknown-format', text }        -- caller should show a manual
//                                                 format picker; re-parse via
//                                                 parseNonCsvTextWithFormat
//                                                 once the user picks one
//   { status: 'parsed', parsed: { questions, noQuestionsFound, positionIsLine, fileWarnings? } }
// Rejects only on a genuine file-read failure -- callers should catch and
// show a generic "could not read the file" message, same as before.
export async function readAndParseNonCsvImportFile (file, category) {
  if (file.size > MAX_IMPORT_FILE_SIZE_BYTES) {
    return { status: 'too-large' }
  }

  if (category === 'doc') {
    return { status: 'doc-unsupported' }
  }

  const text = category === 'docx'
    ? await Promise.all([file.arrayBuffer(), import('mammoth')])
      .then(([buffer, mammoth]) => mammoth.extractRawText({ arrayBuffer: buffer }))
      .then((result) => result.value)
    : await file.text()

  if (category === 'rtf' || category === 'docx') {
    const plainText = category === 'rtf' ? rtfToPlainText(text) : text
    const result = parseRespondusText(plainText)
    return {
      status: 'parsed',
      parsed: {
        questions: renumberQuestionsByPosition(result.questions),
        noQuestionsFound: result.noQuestionsFound,
        positionIsLine: false,
      },
    }
  }

  // An empty file has no signal for any format -- there's nothing to
  // disambiguate, so skip the picker and let AIKEN's own "no question
  // blocks found" handling produce the result, same as before.
  const format = text.trim() ? detectImportFormat(text) : 'aiken'
  if (format === 'unknown') {
    return { status: 'unknown-format', text }
  }

  return { status: 'parsed', parsed: parseNonCsvTextWithFormat(text, format) }
}

// Used both for the initial auto-detected format and for re-parsing after
// the user picks a format manually via the "could not detect" picker.
export function parseNonCsvTextWithFormat (text, format) {
  const result = format === 'blackboard'
    ? parseBlackboardText(text)
    : format === 'respondus'
      ? parseRespondusText(text)
      : parseAikenText(text)
  return { ...result, positionIsLine: true }
}
