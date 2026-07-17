import React from 'react'
import { Link } from 'react-router-dom'
import styles from './ExamAutoGenerationPanel.module.css'

function difficultyLabel(difficulty) {
  if (!difficulty) return 'Mixed'
  return `${difficulty.charAt(0).toUpperCase()}${difficulty.slice(1)}`
}

export default function QuestionPoolSelector({
  linkedPools,
  availableBanks,
  selectedBankId,
  onSelectedBankChange,
  onLinkPool,
  onUnlinkPool,
  linking,
  courseId,
  offeringId,
}) {
  const noBanksAvailable = linkedPools.length === 0 && availableBanks.length === 0

  return (
    <section className={styles.section} aria-labelledby="pools-heading">
      <h3 id="pools-heading">Question Pools</h3>
      <p>Link question banks that the auto-generator can draw from.</p>

      <div className={`${styles.actions} ${styles.poolActions}`}>
        <label className={`${styles.field} ${styles.poolField}`}>
          Add question bank
          <select
            value={selectedBankId}
            onChange={(event) => onSelectedBankChange(event.target.value)}
          >
            <option value="">Select a bank</option>
            {availableBanks.map((bank) => (
              <option key={bank.bank_id} value={String(bank.bank_id)}>
                {bank.bank_name} ({difficultyLabel(bank.difficulty)})
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className={styles.secondary}
          onClick={onLinkPool}
          disabled={!selectedBankId || linking}
        >
          {linking ? 'Linking...' : 'Link bank'}
        </button>
      </div>

      {noBanksAvailable && courseId && (
        <p className={styles.meta}>
          No question banks are assigned to this offering yet.{' '}
          <Link to={`/courses/${courseId}/banks?offeringId=${offeringId}`}>
            Manage Question Banks
          </Link>{' '}
          to assign one.
        </p>
      )}

      {linkedPools.length === 0 ? (
        <p className={styles.meta}>No question banks linked yet.</p>
      ) : (
        <div className={styles.poolList}>
          {linkedPools.map((pool) => (
            <div key={pool.pool_id} className={styles.poolRow}>
              <div>
                <strong>{pool.bank_name}</strong>
                <div className={styles.meta}>
                  {difficultyLabel(pool.difficulty)} bank · Bank #{pool.bank_id}
                </div>
              </div>
              <button
                type="button"
                className={styles.danger}
                onClick={() => onUnlinkPool(pool.pool_id)}
                disabled={linking}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
