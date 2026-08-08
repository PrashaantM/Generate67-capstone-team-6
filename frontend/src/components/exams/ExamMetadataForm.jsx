import React, { useState } from 'react'
import InfoTooltip from '../common/InfoTooltip'
import Tooltip from '../common/Tooltip'
import MiniCalendar from '../common/MiniCalendar'
import Modal from '../common/Modal'
import IconButton from '../common/IconButton'
import ExamFrontPage from './ExamFrontPage'
import styles from '../../pages/ExamDetailPage.module.css'
import { MAX_NAME_LENGTH } from '../../utils/nameValidation'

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
  tomorrowDate,
  offeringLabel,
  onFieldChange,
  onDateChange,
  onSave,
  onCancel,
  onRetryTotalMarksSync,
  onSaveInstructions,
  saveLabel = 'Save & Exit',
  cancelLabel = 'Delete Draft & Exit',
  showActions = true,
}) {
  const [frontPageOpen, setFrontPageOpen] = useState(false)
  const [editingInstructions, setEditingInstructions] = useState(false)
  const [instructionsDraft, setInstructionsDraft] = useState('')
  const [instructionsError, setInstructionsError] = useState('')

  function openFrontPage () {
    setInstructionsError('')
    setEditingInstructions(false)
    setFrontPageOpen(true)
  }

  function closeFrontPage () {
    if (savingInstructions) return
    setFrontPageOpen(false)
    setEditingInstructions(false)
  }

  function startEditingInstructions () {
    setInstructionsDraft(form.instructions || '')
    setInstructionsError('')
    setEditingInstructions(true)
  }

  async function handleSaveInstructionsClick () {
    const ok = await onSaveInstructions(instructionsDraft)
    if (ok) {
      setEditingInstructions(false)
    } else {
      setInstructionsError('Unable to save instructions. Please try again.')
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

        {isDraft ? (
          <label className={`${styles.metadataField} ${styles.metadataInstructionsField}`}>
            Instructions
            <textarea
              className={`${styles.input} ${styles.instructionsInput}`}
              value={form.instructions}
              disabled={savingMetadata}
              rows={2}
              onChange={event => onFieldChange('instructions', event.target.value)}
            />
          </label>
        ) : (
          <div className={`${styles.metadataField} ${styles.metadataInstructionsField}`}>
            <span className={styles.fieldLabelRow}>
              <span>Instructions</span>
              {canEditInstructions && (
                <IconButton icon="edit" label="Edit exam instructions" onClick={() => { openFrontPage(); startEditingInstructions() }} />
              )}
            </span>
            <button type="button" className={styles.frontPageTrigger} onClick={openFrontPage}>
              View Front Page
            </button>
          </div>
        )}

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
        title="Exam Front Page"
        xwide
        footer={(
          <>
            {canEditInstructions && !editingInstructions && (
              <button type="button" className={styles.secondary} onClick={startEditingInstructions}>
                Edit Instructions
              </button>
            )}
            {editingInstructions && (
              <>
                <button type="button" className={styles.secondary} onClick={() => setEditingInstructions(false)} disabled={savingInstructions}>
                  Cancel
                </button>
                <button type="button" className={styles.primary} onClick={handleSaveInstructionsClick} disabled={savingInstructions}>
                  {savingInstructions ? 'Saving...' : 'Save Instructions'}
                </button>
              </>
            )}
          </>
        )}
      >
        <div className={styles.finalizeCanvas}>
          {editingInstructions ? (
            <div className={styles.instructionsEditPage}>
              <label className={styles.instructionsEditLabel} htmlFor="front-page-instructions-input">
                Instructions to Students
              </label>
              <textarea
                id="front-page-instructions-input"
                className={styles.instructionsEditTextarea}
                value={instructionsDraft}
                onChange={event => setInstructionsDraft(event.target.value)}
                disabled={savingInstructions}
                rows={10}
                autoFocus
              />
              {instructionsError && <p className={styles.error}>{instructionsError}</p>}
            </div>
          ) : (
            <ExamFrontPage
              courseName={exam?.course_name}
              offeringSection={exam?.offering_section}
              offeringTerm={exam?.offering_term}
              offeringYear={exam?.offering_year}
              examTitle={exam?.exam_title}
              examDate={exam?.exam_date}
              totalMarks={targetTotalMarks}
              instructions={form.instructions}
            />
          )}
        </div>
      </Modal>

    </section>
  )
}
