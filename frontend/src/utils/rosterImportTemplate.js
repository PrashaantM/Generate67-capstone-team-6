// Starter roster file offered next to the roster CSV importer. Same idea as
// ../utils/questionImportTemplates.js: the asset is pulled in as raw text so
// one file backs both the download and anything on screen that describes it.
//
// It is sample data, not an empty header row -- the point is to be able to
// stand up a course with a believable roster in one import, which is what a
// walkthrough needs before exams, results, and grading have anything to act on.

import rosterSampleRaw from '../assets/roster-import-templates/roster-import-sample.csv?raw'

export const ROSTER_IMPORT_TEMPLATE = {
  downloadLabel: 'Download sample CSV',
  downloadFilename: 'roster-import-sample.csv',
  downloadMimeType: 'text/csv',
  downloadContent: rosterSampleRaw.replace(/\s+$/, '\n'),
}
