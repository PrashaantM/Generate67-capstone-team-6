// Per-format reference content shown in the "before a file is chosen" state
// of the question-import drop zone: a downloadable starter file, the
// structural rule for that format, and a short sample. Purely documentation
// -- switching tabs here never changes what file the user can actually drop
// (format is still detected from the file itself, same as always).

const CSV_SAMPLE_LINES = [
  'prompt,option_a,option_b,correct,difficulty',
  'What does SQL stand for?,Structured Query Language,Simple Query Logic,a,medium',
  'Which key identifies a row?,Primary key,Foreign key,a,easy',
]

const AIKEN_SAMPLE_LINES = [
  'What does SQL stand for?',
  'A. Structured Query Language',
  'B. Simple Query Logic',
  'ANSWER: A',
  '',
  'Which key identifies a row?',
  'A. Primary key',
  'B. Foreign key',
  'ANSWER: A',
]

const BLACKBOARD_SAMPLE_LINES = [
  'MC\tWhat does SQL stand for?\tStructured Query Language\tcorrect\tSimple Query Logic\tincorrect',
  'MC\tWhich key identifies a row?\tPrimary key\tcorrect\tForeign key\tincorrect',
]

const RESPONDUS_SAMPLE_LINES = [
  '1. What does SQL stand for?',
  '*A. Structured Query Language',
  'B. Simple Query Logic',
  '',
  '2. Which key identifies a row?',
  '*A. Primary key',
  'B. Foreign key',
]

export const QUESTION_IMPORT_TEMPLATE_ORDER = ['csv', 'aiken', 'blackboard', 'respondus']

export const QUESTION_IMPORT_TEMPLATES = {
  csv: {
    label: 'CSV',
    blurb: 'Correct headers already filled in — replace the sample rows',
    requiredLine: 'Required columns: prompt, option_a, option_b, correct, difficulty',
    optionalLine: 'Optional: option_c–option_z, topic, labels, notes · extra columns are ignored',
    sampleLines: CSV_SAMPLE_LINES,
    downloadLabel: 'Download .csv',
    downloadFilename: 'question-import-template.csv',
    downloadMimeType: 'text/csv',
    downloadContent: CSV_SAMPLE_LINES.join('\n') + '\n',
  },
  aiken: {
    label: 'AIKEN',
    blurb: 'Correct block layout already filled in — replace the sample questions',
    requiredLine: 'Each block: question text, options labelled A., B., …, then a final ANSWER: X line',
    optionalLine: 'Blocks are separated by a blank line · difficulty is set after upload',
    sampleLines: AIKEN_SAMPLE_LINES,
    downloadLabel: 'Download .txt',
    downloadFilename: 'aiken-import-template.txt',
    downloadMimeType: 'text/plain',
    downloadContent: AIKEN_SAMPLE_LINES.join('\n') + '\n',
  },
  blackboard: {
    label: 'Blackboard',
    blurb: 'Correct tab-delimited layout already filled in — replace the sample rows',
    requiredLine: 'Each line: a type code (MC/MA/TF/FIB) followed by the question and tab-separated options',
    optionalLine: 'One question per line · difficulty is set after upload',
    sampleLines: BLACKBOARD_SAMPLE_LINES,
    downloadLabel: 'Download .txt',
    downloadFilename: 'blackboard-import-template.txt',
    downloadMimeType: 'text/plain',
    downloadContent: BLACKBOARD_SAMPLE_LINES.join('\n') + '\n',
  },
  respondus: {
    label: 'Respondus',
    blurb: 'Correct numbered layout already filled in — replace the sample questions',
    requiredLine: 'Each question starts with a number (1.), options are lettered, and "*" marks the correct one',
    optionalLine: 'Correct answers may also be listed in a trailing Answers: section · difficulty is set after upload',
    sampleLines: RESPONDUS_SAMPLE_LINES,
    downloadLabel: 'Download .txt',
    downloadFilename: 'respondus-import-template.txt',
    downloadMimeType: 'text/plain',
    downloadContent: RESPONDUS_SAMPLE_LINES.join('\n') + '\n',
  },
}
