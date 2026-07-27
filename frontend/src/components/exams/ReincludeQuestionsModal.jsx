import React, { useEffect, useState } from 'react'
import Modal from '../common/Modal'
import DifficultyBadge from '../questions/DifficultyBadge'
import styles from '../../pages/ExamDetailPage.module.css'

// Shown when growing "Questions per exam" / a difficulty count can be partly
// (or fully) covered by questions that are already attached to this exam but
// currently excluded, instead of always pulling brand-new ones from the
// linked banks. Candidates default to checked — re-including them is the
// less disruptive choice compared to drawing fresh questions.
export default function ReincludeQuestionsModal ({
  open,
  candidates,
  busy,
  onClose,
  onConfirm,
}) {
  const [selectedIds, setSelectedIds] = useState(() => new Set())

  useEffect(() => {
    if (open) {
      setSelectedIds(new Set((candidates || []).map((candidate) => candidate.question_id)))
    }
  }, [open, candidates])

  function toggle (questionId) {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (next.has(questionId)) next.delete(questionId)
      else next.add(questionId)
      return next
    })
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Re-include previously excluded questions?"
      footer={(
        <>
          <button type="button" className={styles.secondary} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={styles.primary}
            onClick={() => onConfirm(Array.from(selectedIds))}
            disabled={busy}
          >
            {busy ? 'Applying...' : 'Confirm'}
          </button>
        </>
      )}
    >
      <p>
        These questions are already attached to this exam but currently excluded. Re-including
        them can cover part of the growth in your new target instead of drawing brand-new
        questions from the linked banks.
      </p>
      <ul className={styles.previewQuestionList}>
        {(candidates || []).map((candidate) => (
          <li key={candidate.question_id}>
            <label className={styles.acknowledgement}>
              <input
                type="checkbox"
                checked={selectedIds.has(candidate.question_id)}
                onChange={() => toggle(candidate.question_id)}
                disabled={busy}
              />
              <span>
                <strong>{candidate.question_text || `Question #${candidate.question_id}`}</strong>
                {' '}(<DifficultyBadge difficulty={candidate.difficulty} />, {candidate.marks} marks{candidate.is_mandatory ? ', mandatory' : ''})
              </span>
            </label>
          </li>
        ))}
      </ul>
      {(candidates || []).length === 0 && <p>No previously excluded questions are available.</p>}
    </Modal>
  )
}
