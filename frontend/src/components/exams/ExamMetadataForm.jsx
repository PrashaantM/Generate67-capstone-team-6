import React from 'react'
import InfoTooltip from '../common/InfoTooltip'
import MiniCalendar from '../common/MiniCalendar'
import styles from '../../pages/ExamDetailPage.module.css'

export default function ExamMetadataForm ({
  form,
  isDraft,
  savingMetadata,
  metadataDirty,
  totalMarksJustSynced,
  targetTotalMarks,
  tomorrowDate,
  offeringLabel,
  onFieldChange,
  onDateChange,
  onSave,
  onCancel,
}) {
  return (
    <section className={styles.panel}>
      <div className={styles.metadataRow}>
        <label className={styles.metadataField}>
          Exam Title
          <input
            className={styles.input}
            value={form.exam_title}
            disabled={!isDraft || savingMetadata}
            onChange={event => onFieldChange('exam_title', event.target.value)}
          />
        </label>

        <label className={styles.metadataField}>
          Course Offering
          <InfoTooltip text="The course, section, and term this exam belongs to. Locked after the exam is created — duplicate the exam to build one for a different offering." />
          <input className={styles.input} value={offeringLabel} disabled readOnly title={offeringLabel} />
        </label>

        <label className={styles.metadataField}>
          Exam Date
          <MiniCalendar
            value={form.exam_date}
            onChange={onDateChange}
            min={tomorrowDate}
          />
        </label>

        <label className={styles.metadataField}>
          Total Marks
          <div className={styles.totalMarksDisplay}>
            <input
              className={styles.input}
              type="number"
              value={targetTotalMarks}
              disabled
              readOnly
              title="Auto-calculated from the marks of attached questions. Adjust individual question marks below to change this."
            />
            {totalMarksJustSynced && <span className={styles.autoSavedTag}>Auto-saved</span>}
          </div>
        </label>

        <label className={`${styles.metadataField} ${styles.instructionsField}`}>
          Instructions
          <textarea
            className={styles.input}
            rows={3}
            value={form.instructions}
            disabled={!isDraft || savingMetadata}
            onChange={event => onFieldChange('instructions', event.target.value)}
            placeholder="Shown to students on the exam cover page (optional)."
          />
        </label>

        <div className={styles.metadataActions}>
          <button
            type="button"
            className={styles.secondary}
            onClick={onCancel}
            disabled={!isDraft || savingMetadata || !metadataDirty}
          >
            Discard Changes
          </button>
          <button
            type="button"
            className={styles.primary}
            onClick={onSave}
            disabled={!isDraft || savingMetadata || !metadataDirty}
          >
            {savingMetadata ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>
    </section>
  )
}
