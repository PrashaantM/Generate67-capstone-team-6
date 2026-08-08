import React from 'react'
import Modal from '../common/Modal'

// Presentational shell for the "copy this question bank into a course"
// modal shared by QuestionBankDetailPage and QuestionBanksOverview. All
// state lives in useCopyBankToCourse; this component only renders it, and
// takes the pieces that differ between the two call sites (wording, CSS
// module, element ids, and the empty-state message) as props instead of
// hardcoding one page's version.
export default function CopyToCourseModal ({
  open,
  bank,
  styles,
  idPrefix,
  intro,
  courses,
  targetCourseId,
  onTargetCourseChange,
  name,
  onNameChange,
  nameMaxLength,
  emptyCoursesMessage,
  error,
  submitting,
  onSubmit,
  onClose,
}) {
  const bankName = bank?.bank_name ?? ''

  return (
    <Modal open={open} onClose={onClose} title="Copy Question Bank">
      <form className={styles.modalBody} onSubmit={onSubmit}>
        {intro}

        <div className={styles.section}>
          <label className={styles.label} htmlFor={`${idPrefix}-target-course`}>
            Target course
          </label>
          <select
            id={`${idPrefix}-target-course`}
            className={styles.select}
            value={targetCourseId}
            onChange={(event) => onTargetCourseChange(event.target.value)}
            required
          >
            <option value="">Select a course...</option>
            {courses.map((course) => (
              <option key={course.course_id} value={course.course_id}>
                {course.course_code} — {course.course_name}
              </option>
            ))}
          </select>
        </div>

        <div className={styles.section}>
          <label className={styles.label} htmlFor={`${idPrefix}-bank-name`}>
            New bank name (optional — defaults to "Copy of {bankName}")
          </label>
          <input
            id={`${idPrefix}-bank-name`}
            className={styles.input}
            type="text"
            value={name}
            {...(nameMaxLength ? { maxLength: nameMaxLength } : {})}
            onChange={(event) => onNameChange(event.target.value)}
            placeholder={`Copy of ${bankName}`}
          />
        </div>

        {courses.length === 0 && emptyCoursesMessage}

        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}

        <div className={styles.modalActions}>
          <button type="button" className={styles.secondary} onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button
            type="submit"
            className={styles.primary}
            disabled={submitting || !targetCourseId}
          >
            {submitting ? 'Copying...' : 'Copy'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
