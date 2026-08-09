import React from 'react'
import RichTextEditor from '../common/RichTextEditor'
import RichTextDisplay from '../common/RichTextDisplay'
import styles from './ExamFrontPage.module.css'

function formatExamDate (value) {
  if (!value) return null
  const parsed = new Date(`${value}T00:00:00`)
  if (Number.isNaN(parsed.getTime())) return value
  return parsed.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
}

function formatMarks (value) {
  const num = Number(value)
  if (!Number.isFinite(num)) return null
  return Math.round(num * 100) / 100
}

// Mirrors backend/app/services/rich_text.py's
// DEFAULT_STANDARD_RULES_HTML/DEFAULT_INTEGRITY_STATEMENT_HTML exactly, so
// an uncustomized exam's on-screen preview reads the same as its exported
// PDF/DOCX.
const DEFAULT_STANDARD_RULES_HTML = [
  '<ul>',
  '<li>This exam paper must not be removed from the examination room.</li>',
  '<li>No electronic devices, notes, or aids are permitted unless explicitly stated above.</li>',
  '<li>Read each question carefully and answer in the space or format provided.</li>',
  '<li>Do not open this exam until you are instructed to begin.</li>',
  '</ul>',
].join('')

const DEFAULT_INTEGRITY_STATEMENT_HTML =
  "<p>By signing below, I confirm that I have read and understood the above instructions and " +
  "that I will complete this examination in accordance with the University's Academic Integrity Policy.</p>"

// A UBC Okanagan-style exam cover/front page -- the same "paper" surface is
// reused everywhere an instructor or student needs to see what the printed
// exam actually looks like: the top of the Finalize preview, the Preview/
// Answer Key modals on ready+ exams, and the exports flow's Preview option.
// Deliberately theme-invariant (plain white/black, not the app's CSS
// variables) -- it represents a literal sheet of paper, so it should look
// identical regardless of whether the surrounding app is in light or dark
// mode, the same way a PDF viewer doesn't re-theme the document itself.
//
// `editable` covers the exam title heading plus all three rich-text
// sections (Instructions, Standard Rules, Academic Integrity Statement) --
// editing happens directly in place on the page, not in a separate box.
// Course/term/section, date, marks, and the student-info/signature lines
// stay derived/read-only here regardless of `editable`; they're edited
// through their own dedicated fields elsewhere (Exam Title input, Exam
// Date picker, question marks) so there is exactly one source of truth for
// each.
export default function ExamFrontPage ({
  courseName,
  offeringSection,
  offeringTerm,
  offeringYear,
  examTitle,
  examDate,
  totalMarks,
  instructions,
  standardRules,
  integrityStatement,
  variantLabel,
  className = '',
  editable = false,
  // Independent from `editable`: the title is only meant to be editable
  // in-place where a live PATCH can actually apply (a draft exam, whose
  // dedicated Exam Title field is also still unlocked) -- on a
  // ready/analytics-available exam, `editable` still covers Instructions/
  // Standard Rules/Integrity Statement (allowed post-draft), but the title
  // stays locked the same way its own dedicated field already is.
  // Defaults to `editable` so callers that never have this constraint
  // (e.g. the variant Preview/Answer Key "create an edited draft copy"
  // flow, which never PATCHes the live title) don't need to pass both.
  titleEditable,
  onExamTitleChange,
  onInstructionsChange,
  onStandardRulesChange,
  onIntegrityStatementChange,
  disabled = false,
  autoFocusField = null,
}) {
  const isTitleEditable = titleEditable ?? editable
  // Tag-only HTML ("<p></p>", "<p><br></p>") is what an emptied rich-text field
  // leaves behind, and it has nothing to print.
  const hasInstructions = Boolean(
    instructions && instructions.replace(/<[^>]*>/g, '').trim()
  )
  const formattedDate = formatExamDate(examDate)
  const formattedMarks = formatMarks(totalMarks)
  const termLine = [
    offeringTerm && offeringYear ? `${offeringTerm} ${offeringYear}` : null,
    offeringSection ? `Section ${offeringSection}` : null,
  ].filter(Boolean).join(' · ')

  return (
    <div className={`${styles.page} ${className}`}>
      <div className={styles.letterhead}>
        <p className={styles.university}>The University of British Columbia</p>
        <p className={styles.campus}>Okanagan Campus</p>
      </div>

      <div className={styles.courseBlock}>
        {courseName && <p className={styles.courseName}>{courseName}</p>}
        {termLine && <p className={styles.termLine}>{termLine}</p>}
      </div>

      <h1 className={styles.examTitle}>
        {isTitleEditable ? (
          <input
            type="text"
            className={styles.examTitleInput}
            value={examTitle || ''}
            onChange={(event) => onExamTitleChange?.(event.target.value)}
            placeholder="Untitled Exam"
            aria-label="Exam title"
            disabled={disabled}
            autoFocus={autoFocusField === 'title'}
          />
        ) : (
          examTitle || 'Untitled Exam'
        )}
        {variantLabel ? <span className={styles.variantTag}> — {variantLabel}</span> : null}
      </h1>

      {/* A fact with no stored value leaves its cell empty rather than showing
          a dash or a rule: an invigilator writes Time Allowed in on the day,
          and a placeholder only gets in the way. Kept in step with
          _front_page_facts in the backend's routers/exports.py. */}
      <div className={styles.factsRow}>
        <div className={styles.factCell}>
          <span className={styles.factLabel}>Date</span>
          <span className={styles.factValue}>{formattedDate || ''}</span>
        </div>
        <div className={styles.factCell}>
          <span className={styles.factLabel}>Time Allowed</span>
          <span className={styles.factValue} />
        </div>
        <div className={styles.factCell}>
          <span className={styles.factLabel}>Total Marks</span>
          <span className={styles.factValue}>{formattedMarks ?? ''}</span>
        </div>
      </div>

      <div className={styles.studentInfoRow}>
        <label className={styles.studentInfoField}>
          Family Name
          <span className={styles.fillLine} aria-hidden="true" />
        </label>
        <label className={styles.studentInfoField}>
          First Name
          <span className={styles.fillLine} aria-hidden="true" />
        </label>
        <label className={styles.studentInfoField}>
          Student Number
          <span className={styles.fillLine} aria-hidden="true" />
        </label>
      </div>

      <div className={styles.instructionsSection}>
        {/* Editing needs the field even when it is empty; reading does not.
            A heading over a line saying there is nothing to read is wasted
            space on paper, so the printed exam drops the section entirely and
            this page has to agree with it -- see _front_page_sections in the
            backend's routers/exports.py. */}
        {editable ? (
          <>
            <h2 className={styles.sectionHeading}>Instructions to Students</h2>
            <RichTextEditor
              className={styles.richTextEditable}
              value={instructions ?? ''}
              onChange={onInstructionsChange}
              ariaLabel="Instructions to Students"
              placeholder="No additional instructions have been provided for this exam."
              disabled={disabled}
              autoFocus={autoFocusField === 'instructions'}
            />
          </>
        ) : hasInstructions ? (
          <>
            <h2 className={styles.sectionHeading}>Instructions to Students</h2>
            <RichTextDisplay className={styles.instructionsText} html={instructions} />
          </>
        ) : null}

        <h2 className={styles.sectionHeading}>Standard Rules</h2>
        {editable ? (
          <RichTextEditor
            className={styles.richTextEditable}
            value={standardRules ?? DEFAULT_STANDARD_RULES_HTML}
            onChange={onStandardRulesChange}
            ariaLabel="Standard Rules"
            placeholder={DEFAULT_STANDARD_RULES_HTML.replace(/<[^>]+>/g, ' ').trim()}
            disabled={disabled}
            autoFocus={autoFocusField === 'standardRules'}
          />
        ) : (
          <RichTextDisplay
            className={styles.standardRules}
            html={standardRules}
            fallback={DEFAULT_STANDARD_RULES_HTML}
          />
        )}
      </div>

      <div className={styles.integritySection}>
        {editable ? (
          <RichTextEditor
            className={styles.richTextEditable}
            value={integrityStatement ?? DEFAULT_INTEGRITY_STATEMENT_HTML}
            onChange={onIntegrityStatementChange}
            ariaLabel="Academic Integrity Statement"
            placeholder={DEFAULT_INTEGRITY_STATEMENT_HTML.replace(/<[^>]+>/g, ' ').trim()}
            disabled={disabled}
            autoFocus={autoFocusField === 'integrityStatement'}
          />
        ) : (
          <RichTextDisplay
            className={styles.integrityText}
            html={integrityStatement}
            fallback={DEFAULT_INTEGRITY_STATEMENT_HTML}
          />
        )}
        <label className={styles.studentInfoField}>
          Signature
          <span className={styles.fillLine} aria-hidden="true" />
        </label>
      </div>
    </div>
  )
}
