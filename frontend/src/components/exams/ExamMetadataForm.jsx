import React, { useState } from 'react'
import InfoTooltip from '../common/InfoTooltip'
import Tooltip from '../common/Tooltip'
import MiniCalendar from '../common/MiniCalendar'
import Modal from '../common/Modal'
import IconButton from '../common/IconButton'
import ExamFrontPage from './ExamFrontPage'
import styles from '../../pages/ExamDetailPage.module.css'
import { MAX_NAME_LENGTH } from '../../utils/nameValidation'
import QuestionWriteInArea from './QuestionWriteInArea'

export default function ExamMetadataForm ({
  form,
  exam,
  isDraft,
  canEditInstructions = false,
  savingMetadata,
  savingInstructions = false,
  saving,
  deletingDraft,
  totalMarksJustSynced,
  totalMarksSyncError,
  targetTotalMarks,
  attachedQuestions,
  totalMarks,
  tomorrowDate,
  offeringLabel,
  onFieldChange,
  onDateChange,
  onSave,
  onCancel,
  onRetryTotalMarksSync,
  onSaveFrontPageText,
  saveLabel = 'Save & Exit',
  cancelLabel = 'Delete Draft & Exit',
  showActions = true,
}) {
  const [frontPageOpen, setFrontPageOpen] = useState(false)
  const [editingFrontPage, setEditingFrontPage] = useState(false)
  const [frontPageDraft, setFrontPageDraft] = useState({ instructions: '', standard_rules: '', integrity_statement: '' })
  const [frontPageError, setFrontPageError] = useState('')

  // `exam` (the full record) reflects the real lifecycle status; the
  // `isDraft` prop is permission-gated (false for a TA even on an actual
  // draft — see ExamDetailPage) and NewExamPage never has an `exam` at all,
  // so fall back to the prop there.
  const isDraftExam = exam ? exam.status === 'draft' : isDraft
  const frontPageLabel = isDraftExam ? 'Preview Exam' : 'Preview Original Exam'

  function openFrontPage () {
    setFrontPageError('')
    setEditingFrontPage(false)
    setFrontPageOpen(true)
  }

  function closeFrontPage () {
    if (savingInstructions) return
    setFrontPageOpen(false)
    setEditingFrontPage(false)
  }

  function startEditingFrontPage () {
    setFrontPageDraft({
      instructions: form.instructions || '',
      // Left as null/undefined (not '') when unset so ExamFrontPage seeds
      // the editor with the same default HTML the read-only preview
      // already falls back to -- otherwise the editor opens empty instead
      // of showing the text the instructor is meant to be editing.
      standard_rules: exam?.standard_rules,
      integrity_statement: exam?.integrity_statement,
    })
    setFrontPageError('')
    setEditingFrontPage(true)
  }

  async function handleSaveFrontPageClick () {
    const ok = await onSaveFrontPageText(frontPageDraft)
    if (ok) {
      setEditingFrontPage(false)
    } else {
      setFrontPageError('Unable to save. Please try again.')
    }
  }

  return (
    <section className={`${styles.panel} ${styles.metadataPanel}`}>
      <div className={styles.metadataRow}>
        <div className={`${styles.metadataField} ${styles.metadataWideField}`}>
          <span className={styles.fieldLabelRow}>
            <label htmlFor="exam-title-input">Exam Title</label>
            <InfoTooltip text={`Up to ${MAX_NAME_LENGTH} characters; letters, numbers, spaces, and common punctuation.`} />
          </span>
          <input
            id="exam-title-input"
            className={styles.input}
            value={form.exam_title}
            maxLength={MAX_NAME_LENGTH}
            disabled={!isDraft || savingMetadata}
            onChange={event => onFieldChange('exam_title', event.target.value)}
          />
        </div>

        <label className={`${styles.metadataField} ${styles.metadataWideField}`}>
          <span className={styles.fieldLabelRow}>
            <span>Course Offering</span>
            <InfoTooltip text="The course, section, and term this exam belongs to. Locked after the exam is created — duplicate the exam to build one for a different offering." />
          </span>
          <Tooltip content={offeringLabel}>
            <input className={styles.input} value={offeringLabel} disabled readOnly />
          </Tooltip>
        </label>

        <label className={`${styles.metadataField} ${styles.metadataDateField}`}>
          Exam Date
          <MiniCalendar
            value={form.exam_date}
            onChange={onDateChange}
            min={tomorrowDate}
          />
        </label>

        {/* A plain wrapper (not <label>) — nesting the error/retry button
            inside the label corrupts the accessible name computed for the
            Total Marks input (and for the button itself), since a label's
            name absorbs all of its descendants' text. */}
        <div className={`${styles.metadataField} ${styles.metadataMarksField}`}>
          <label>
            Total Marks
            <div className={styles.totalMarksDisplay}>
              <Tooltip content="Auto-calculated from the marks of attached questions. Adjust individual question marks below to change this.">
                <input
                  className={styles.input}
                  type="number"
                  value={targetTotalMarks}
                  disabled
                  readOnly
                />
              </Tooltip>
              {totalMarksJustSynced && <span className={styles.autoSavedTag}>Auto-saved</span>}
            </div>
          </label>
          {totalMarksSyncError && (
            <p className={styles.totalMarksSyncError} role="alert">
              {totalMarksSyncError}{' '}
              <button type="button" className={styles.retryLink} onClick={onRetryTotalMarksSync}>
                Retry
              </button>
            </p>
          )}
        </div>

        {/* Same read-only front-page trigger + edit modal on every exam
            status, draft included -- the exam's instructions are what
            becomes its printed front page, so previewing/editing them
            should look identical everywhere instead of a plain textarea
            on drafts and a paper preview everywhere else. */}
        <div className={`${styles.metadataField} ${styles.metadataInstructionsField}`}>
          <span className={styles.fieldLabelRow}>
            <span>Instructions</span>
            {canEditInstructions && (
              <IconButton icon="edit" label="Edit exam front page" onClick={() => { openFrontPage(); startEditingFrontPage() }} />
            )}
          </span>
          <button type="button" className={styles.frontPageTrigger} onClick={openFrontPage}>
            {frontPageLabel}
          </button>
        </div>

        {showActions && (
          <div className={styles.metadataActions}>
            <button
              type="button"
              className={styles.secondary}
              onClick={onCancel}
              disabled={!isDraft || deletingDraft}
            >
              {deletingDraft ? 'Deleting...' : cancelLabel}
            </button>
            <button
              type="button"
              className={styles.primary}
              onClick={onSave}
              disabled={!isDraft || savingMetadata || saving || deletingDraft}
            >
              {savingMetadata ? 'Saving...' : saveLabel}
            </button>
          </div>
        )}
      </div>

      <Modal
        open={frontPageOpen}
        onClose={closeFrontPage}
        title={frontPageLabel}
        xwide
        footer={(
          <>
            {canEditInstructions && !editingFrontPage && (
              <button type="button" className={styles.secondary} onClick={startEditingFrontPage}>
                Edit Front Page
              </button>
            )}
            {editingFrontPage && (
              <>
                <button type="button" className={styles.secondary} onClick={() => setEditingFrontPage(false)} disabled={savingInstructions}>
                  Cancel
                </button>
                <button type="button" className={styles.primary} onClick={handleSaveFrontPageClick} disabled={savingInstructions}>
                  {savingInstructions ? 'Saving...' : 'Save Front Page'}
                </button>
              </>
            )}
          </>
        )}
      >
        <div className={styles.finalizeCanvas}>
          <ExamFrontPage
            courseName={exam?.course_name}
            offeringSection={exam?.offering_section}
            offeringTerm={exam?.offering_term}
            offeringYear={exam?.offering_year}
            examTitle={form.exam_title}
            examDate={exam?.exam_date}
            totalMarks={targetTotalMarks}
            instructions={editingFrontPage ? frontPageDraft.instructions : form.instructions}
            standardRules={editingFrontPage ? frontPageDraft.standard_rules : exam?.standard_rules}
            integrityStatement={editingFrontPage ? frontPageDraft.integrity_statement : exam?.integrity_statement}
            editable={editingFrontPage}
            // The title itself is never editable here -- it's covered by
            // the dedicated Exam Title field above, which is the only
            // source of truth. Editing it in this modal too would bypass
            // Save Front Page/Cancel (which only persist the three
            // rich-text fields), so a change made here couldn't be undone
            // by Cancel or reliably captured by Save.
            titleEditable={false}
            onInstructionsChange={value => setFrontPageDraft(current => ({ ...current, instructions: value }))}
            onStandardRulesChange={value => setFrontPageDraft(current => ({ ...current, standard_rules: value }))}
            onIntegrityStatementChange={value => setFrontPageDraft(current => ({ ...current, integrity_statement: value }))}
            disabled={savingInstructions}
            autoFocusField={editingFrontPage ? 'instructions' : null}
          />
          {editingFrontPage && frontPageError && <p className={styles.error}>{frontPageError}</p>}

          {/* This preview always shows the full document (front page +
              questions), not just the cover -- on a draft it's the only
              place to see the exam as currently configured before it's
              marked ready, and on a ready/analytics-available/archived exam
              it's the original (unshuffled) exam, V0. */}
          {attachedQuestions?.length > 0 && (
            <div className={styles.finalizeQuestionsPage}>
              <p>
                <strong>{attachedQuestions.length}</strong> questions, <strong>{totalMarks}</strong> / {targetTotalMarks} marks.
              </p>

              <ol className={styles.previewQuestionList}>
                {attachedQuestions.map(question => (
                  <li key={question.exam_question_id}>
                    <div className={styles.previewQuestionHeading}>
                      <strong>{question.question_number}. {question.question_text}</strong>
                      <span>{Number(question.marks)} marks</span>
                    </div>
                    {question.answer_options?.length > 0 && (
                      <ol className={styles.previewOptions}>
                        {question.answer_options.map((option, index) => (
                          <li key={`${question.exam_question_id}-${index}`}>
                            <span>{String.fromCharCode(65 + index)}.</span> {option}
                          </li>
                        ))}
                      </ol>
                    )}
                    <QuestionWriteInArea
                      questionType={question.question_type}
                      blankKeys={question.blank_keys}
                      hasOptions={question.answer_options?.length > 0}
                    />
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      </Modal>

    </section>
  )
}
