import React from 'react'
import Modal from '../common/Modal'
import styles from './ExamCompletionBlockedModal.module.css'

// Shown by useExamCompletion's completeExam() when the target exam has no
// generated variants yet -- shared between Manage Exams and Course Details
// so the copy and the "go generate one" escape hatch stay identical.
export default function ExamCompletionBlockedModal ({ exam, onClose, onOpenExam }) {
  return (
    <Modal
      open={Boolean(exam)}
      onClose={onClose}
      title="Generate a variant first"
      footer={(
        <>
          <button type="button" className={styles.secondary} onClick={onClose}>Close</button>
          <button
            type="button"
            className={styles.primary}
            onClick={() => {
              const examId = exam?.exam_id
              onClose()
              if (examId) onOpenExam(examId)
            }}
          >
            Open Exam
          </button>
        </>
      )}
    >
      <p>At least one exam variant must be generated before this exam can be marked complete.</p>
    </Modal>
  )
}
