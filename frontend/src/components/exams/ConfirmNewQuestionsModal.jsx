import React, { useEffect, useState } from 'react'
import Modal from '../common/Modal'
import styles from '../../pages/ExamDetailPage.module.css'

const DIFFICULTY_LEVELS = ['easy', 'medium', 'hard']

function sumCounts (counts) {
  return DIFFICULTY_LEVELS.reduce((sum, level) => sum + (Number(counts[level]) || 0), 0)
}

// Shown when growing "Questions per exam" needs brand-new questions drawn
// from the linked bank(s) (i.e. re-including previously-excluded questions
// isn't enough to cover the increase on its own). Defaults to the
// proportional split ExamParametersPanel already computed, but lets the
// instructor redistribute that split across difficulties before anything is
// attached -- each level is capped at that difficulty's spare bank capacity,
// and the total must keep matching the number of new questions actually
// needed so the overall exam total stays correct.
export default function ConfirmNewQuestionsModal ({
  open,
  defaults,
  available,
  busy,
  onClose,
  onConfirm,
}) {
  const [counts, setCounts] = useState(defaults || { easy: 0, medium: 0, hard: 0 })

  useEffect(() => {
    if (open) setCounts(defaults || { easy: 0, medium: 0, hard: 0 })
  }, [open, defaults])

  const requiredTotal = sumCounts(defaults || {})
  const currentTotal = sumCounts(counts)

  const overCapacityLevel = DIFFICULTY_LEVELS.find(
    (level) => (Number(counts[level]) || 0) > (Number(available?.[level]) || 0)
  )
  const totalMismatch = currentTotal !== requiredTotal
  const validationError = overCapacityLevel
    ? `Only ${available[overCapacityLevel]} ${overCapacityLevel} questions are available in the linked bank(s).`
    : totalMismatch
      ? `These counts must add up to ${requiredTotal} (currently ${currentTotal}).`
      : null

  function updateCount (level, value) {
    const next = value === '' ? '' : Math.max(0, Number(value) || 0)
    setCounts((current) => ({ ...current, [level]: next }))
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Confirm new questions"
      footer={(
        <>
          <button type="button" className={styles.secondary} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={styles.primary}
            onClick={() => onConfirm(counts)}
            disabled={busy || Boolean(validationError)}
          >
            {busy ? 'Applying...' : 'Confirm'}
          </button>
        </>
      )}
    >
      <p>
        Reaching your new target requires {requiredTotal} brand-new question{requiredTotal === 1 ? '' : 's'} from
        the linked bank(s). Choose how they should be split across difficulties.
      </p>
      <div className={styles.freshSplitGrid}>
        {DIFFICULTY_LEVELS.map((level) => (
          <label key={level} className={styles.freshSplitField}>
            <span className={styles.freshSplitLabel}>
              {level}
              <span className={styles.freshSplitAvailable}>
                {' '}({available?.[level] ?? 0} available)
              </span>
            </span>
            <input
              type="number"
              min="0"
              max={available?.[level] ?? undefined}
              value={counts[level] ?? ''}
              onChange={(e) => updateCount(level, e.target.value)}
              disabled={busy}
            />
          </label>
        ))}
      </div>
      {validationError && <p className={styles.error}>{validationError}</p>}
    </Modal>
  )
}
