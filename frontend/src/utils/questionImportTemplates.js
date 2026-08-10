// Per-format reference content shown in the "before a file is chosen" state
// of the question-import drop zone: a downloadable starter file, the
// structural rule for that format, and a short sample. Purely documentation
// -- switching tabs here never changes what file the user can actually drop
// (format is still detected from the file itself, same as always).
//
// The starter files themselves live in ../assets/question-import-templates/
// and are pulled in as raw text so there is exactly one copy of each: the
// same file content backs both the on-screen sample excerpt and the actual
// bytes the Download button hands out.

import csvTemplateRaw from '../assets/question-import-templates/respondus-csv-import-template.csv?raw'
import aikenTemplateRaw from '../assets/question-import-templates/aiken-import-template.txt?raw'
import blackboardTemplateRaw from '../assets/question-import-templates/blackboard-import-template.txt?raw'
import respondusTemplateRaw from '../assets/question-import-templates/respondus-import-template.txt?raw'

// Trims a trailing run of blank lines down to a single final newline, so a
// source file's own formatting quirks don't leak into the download.
function normalizeTrailingNewline (raw) {
  return raw.replace(/\s+$/, '\n')
}

function splitLines (raw) {
  return raw.replace(/\r\n/g, '\n').split('\n')
}

// First `count` non-blank lines, in source order -- used for the flat,
// one-row-per-question formats (Respondus CSV rows, Blackboard lines).
function firstLines (raw, count) {
  return splitLines(raw).filter((line) => line.trim() !== '').slice(0, count)
}

// First blank-line-delimited block -- used for the multi-line-per-question
// formats (AIKEN, Respondus), where slicing by line count could cut a
// question in half.
function firstBlock (raw) {
  const lines = splitLines(raw)
  const blockEnd = lines.findIndex((line) => line.trim() === '')
  return blockEnd === -1 ? lines : lines.slice(0, blockEnd)
}

const CSV_DOWNLOAD_CONTENT = normalizeTrailingNewline(csvTemplateRaw)
const AIKEN_DOWNLOAD_CONTENT = normalizeTrailingNewline(aikenTemplateRaw)
const BLACKBOARD_DOWNLOAD_CONTENT = normalizeTrailingNewline(blackboardTemplateRaw)
const RESPONDUS_DOWNLOAD_CONTENT = normalizeTrailingNewline(respondusTemplateRaw)

// Blackboard leads: it is the only format that carries every question type the
// platform stores, so it is the one to reach for when a bank needs fill in the
// blank or short answer alongside the choice types.
export const QUESTION_IMPORT_TEMPLATE_ORDER = ['blackboard', 'csv', 'aiken', 'respondus']

export const QUESTION_IMPORT_TEMPLATES = {
  csv: {
    label: 'Respondus CSV',
    blurb: 'Correct column order already filled in — replace the sample rows',
    requiredLine: 'No header row. Each row: type code (MC/TF/MR/FB), title, points, question, correct answer, then the choices',
    optionalLine: 'FB rows are fill-in-the-blank: the correct-answer column holds the accepted answers · difficulty is set after upload',
    sampleLines: firstLines(csvTemplateRaw, 3),
    downloadLabel: 'Download template',
    downloadFilename: 'respondus-csv-import-template.csv',
    downloadMimeType: 'text/csv',
    downloadContent: CSV_DOWNLOAD_CONTENT,
  },
  aiken: {
    label: 'AIKEN',
    blurb: 'Correct block layout already filled in — replace the sample questions',
    requiredLine: 'Each block: question text, options labelled A., B., …, then a final ANSWER: X line',
    optionalLine: 'Blocks are separated by a blank line · difficulty is set after upload',
    sampleLines: firstBlock(aikenTemplateRaw),
    downloadLabel: 'Download template',
    downloadFilename: 'aiken-import-template.txt',
    downloadMimeType: 'text/plain',
    downloadContent: AIKEN_DOWNLOAD_CONTENT,
  },
  blackboard: {
    label: 'Blackboard',
    blurb: 'Correct tab-delimited layout already filled in — replace the sample rows',
    requiredLine: 'Each line: a type code (MC/MA/TF/FIB/SR) followed by the question and tab-separated options',
    optionalLine: 'FIB / SR lines are fill-in-the-blank and short answer · difficulty is set after upload',
    sampleLines: firstLines(blackboardTemplateRaw, 2),
    downloadLabel: 'Download template',
    downloadFilename: 'blackboard-import-template.txt',
    downloadMimeType: 'text/plain',
    downloadContent: BLACKBOARD_DOWNLOAD_CONTENT,
  },
  respondus: {
    label: 'Respondus Text',
    blurb: 'Correct numbered layout already filled in — replace the sample questions',
    requiredLine: 'Each question starts with a number (1.), options are lettered, and "*" marks the correct one',
    optionalLine: 'Type: F blocks are fill-in-the-blank · correct answers may also be listed in a trailing Answers: section · difficulty is set after upload',
    sampleLines: firstBlock(respondusTemplateRaw),
    downloadLabel: 'Download template',
    downloadFilename: 'respondus-import-template.txt',
    downloadMimeType: 'text/plain',
    downloadContent: RESPONDUS_DOWNLOAD_CONTENT,
  },
}
