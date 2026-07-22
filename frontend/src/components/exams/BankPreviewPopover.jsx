import React, { useEffect, useState } from 'react'
import { getBackendErrorMessage } from '../../api/client'
import { fetchQuestionBank } from '../../api/question_bank'
import PopoverCard from '../common/PopoverCard'
import styles from '../../pages/ExamDetailPage.module.css'

export default function BankPreviewPopover ({ bankId, anchorEl, onClose, onError }) {
  const [bank, setBank] = useState(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (bankId == null) {
      setBank(null)
      return undefined
    }
    let cancelled = false
    setLoading(true)
    setBank(null)
    fetchQuestionBank(bankId)
      .then(response => { if (!cancelled) setBank(response.data) })
      .catch((err) => {
        if (cancelled) return
        onError?.(getBackendErrorMessage(err, 'Unable to load question bank preview.'))
        onClose?.()
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [bankId])

  return (
    <PopoverCard open={bankId !== null} onClose={onClose} anchorEl={anchorEl}>
      <div className={styles.bankPreview}>
        <div className={styles.optionsPopoverHeader}>
          <h3>{bank?.bank_name || 'Question Bank Preview'}</h3>
          <button
            type="button"
            className={styles.optionsPopoverClose}
            aria-label="Close"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        {loading ? (
          <p className={styles.muted}>Loading preview...</p>
        ) : bank ? (
          <>
            <p>{bank.description || 'No description provided.'}</p>
            <p className={styles.muted}>{bank.question_count} questions</p>
            {bank.topics?.length > 0 && <p>Topics: {bank.topics.join(', ')}</p>}
            {bank.learning_outcomes?.length > 0 && (
              <p>Learning outcomes: {bank.learning_outcomes.join(', ')}</p>
            )}
          </>
        ) : null}
      </div>
    </PopoverCard>
  )
}
