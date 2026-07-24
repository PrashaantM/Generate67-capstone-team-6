import React from 'react'
import Modal from '../common/Modal'
import { formatOfferingLabel } from '../../utils/offering'
import styles from './OfferingAssignModal.module.css'

// Shared "Assign to Offering" / "Switch Offering" picker for a question bank
// card. `offerings` should already exclude the bank's current offering (if
// any) so every option in the list is a real choice.
export default function OfferingAssignModal ({
  open,
  mode,
  bankName,
  offerings,
  busy,
  error,
  onSelect,
  onClose,
}) {
  const title = mode === 'switch'
    ? `Switch Offering for "${bankName}"`
    : `Assign "${bankName}" to an Offering`

  return (
    <Modal open={open} onClose={onClose} title={title}>
      {error && (
        <p className={styles.error} role="alert">{error}</p>
      )}

      {offerings.length === 0 ? (
        <p className={styles.empty}>
          {mode === 'switch'
            ? 'There are no other active offerings for this course.'
            : 'There are no active offerings for this course yet.'}
        </p>
      ) : (
        <ul className={styles.list}>
          {offerings.map((offering) => (
            <li key={offering.offering_id}>
              <button
                type="button"
                className={styles.optionButton}
                disabled={busy}
                onClick={() => onSelect(offering.offering_id)}
              >
                {formatOfferingLabel(offering)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}
