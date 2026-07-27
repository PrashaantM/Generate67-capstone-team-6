import React, { useCallback, useEffect, useState } from 'react'
import Modal from '../common/Modal'
import EmptyState from '../common/EmptyState'
import InfoTooltip from '../common/InfoTooltip'
import { getBackendErrorMessage } from '../../api/client'
import {
  fetchBankShares,
  addBankShare,
  updateBankShare,
  removeBankShare,
} from '../../api/question_bank'
import styles from './QuestionBankShareModal.module.css'

const PERMISSION_OPTIONS = [
  { value: 'view', label: 'View', description: 'can view questions but not edit' },
  { value: 'edit', label: 'Edit', description: 'can view and edit questions' },
]

const PERMISSION_LABELS = Object.fromEntries(PERMISSION_OPTIONS.map((o) => [o.value, o.label]))

// Self-contained "Share Question Bank" modal (UR2.27): fetches and manages
// question_bank_share rows for one bank. Mirrors the Collaborators panel in
// CourseDetail.jsx, but owns its own data since it's mounted from both
// QuestionBanks.jsx and QuestionBankDetailPage.jsx.
export default function QuestionBankShareModal({ open, bankId, bankName, onClose, isCreator = false }) {
  const [shares, setShares] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [email, setEmail] = useState('')
  const [permission, setPermission] = useState('view')
  const [canManageShares, setCanManageShares] = useState(false)
  const [adding, setAdding] = useState(false)
  const [busyUserId, setBusyUserId] = useState(null)

  const loadShares = useCallback(async () => {
    if (!bankId) return
    setLoading(true)
    setError('')
    try {
      const response = await fetchBankShares(bankId)
      setShares(response.data || [])
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Failed to load shares.'))
      setShares([])
    } finally {
      setLoading(false)
    }
  }, [bankId])

  useEffect(() => {
    if (open) loadShares()
  }, [open, loadShares])

  async function handleAdd(event) {
    event.preventDefault()
    if (!email.trim() || adding) return
    setAdding(true)
    setError('')
    try {
      await addBankShare(bankId, email.trim(), permission, isCreator ? canManageShares : false)
      setEmail('')
      setPermission('view')
      setCanManageShares(false)
      await loadShares()
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Failed to share this question bank.'))
    } finally {
      setAdding(false)
    }
  }

  async function handlePermissionChange(userId, newPermission) {
    setBusyUserId(userId)
    setError('')
    try {
      await updateBankShare(bankId, userId, newPermission)
      await loadShares()
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Failed to update permission.'))
    } finally {
      setBusyUserId(null)
    }
  }

  async function handleManageSharesToggle(share) {
    setBusyUserId(share.user_id)
    setError('')
    try {
      await updateBankShare(bankId, share.user_id, share.permission, !share.can_manage_shares)
      await loadShares()
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Failed to update manage-sharing access.'))
    } finally {
      setBusyUserId(null)
    }
  }

  async function handleRemove(userId) {
    setBusyUserId(userId)
    setError('')
    try {
      await removeBankShare(bankId, userId)
      await loadShares()
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Failed to revoke access.'))
    } finally {
      setBusyUserId(null)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={`Share "${bankName}"`} wide>
      {error && (
        <p className={styles.error} role="alert">{error}</p>
      )}

      <h4 className={styles.sectionHeading}>Add people</h4>

      <form className={styles.form} onSubmit={handleAdd}>
        <div className={styles.actionBar}>
          <input
            type="email"
            className={styles.emailInput}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="instructor2@example.com"
            aria-label="Email address"
            aria-describedby="share-email-hint"
            required
          />
          <span className={styles.permissionWrap}>
            <select
              aria-label="Permission"
              className={styles.permissionSelect}
              value={permission}
              onChange={(event) => setPermission(event.target.value)}
              disabled={!email.trim()}
            >
              {PERMISSION_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <InfoTooltip
              direction="bottom"
              text={PERMISSION_OPTIONS.find((option) => option.value === permission)?.description}
            />
          </span>
          <button
            type="submit"
            className={styles.primaryButton}
            disabled={adding || !email.trim()}
          >
            {adding ? 'Sharing…' : 'Share'}
          </button>
        </div>

        <div className={styles.formMeta}>
          <p id="share-email-hint" className={styles.fieldHint}>
            Must match an active instructor login email exactly.
          </p>

          {isCreator && (
            <label className={styles.checkboxRow}>
              <input
                type="checkbox"
                checked={canManageShares}
                onChange={(event) => setCanManageShares(event.target.checked)}
                disabled={!email.trim()}
              />
              Allow this user to manage sharing
            </label>
          )}
        </div>
      </form>

      <hr className={styles.divider} />

      <h4 className={styles.sectionHeading}>People with access</h4>

      {loading ? (
        <p className={styles.loading}>Loading shares…</p>
      ) : shares.length === 0 ? (
        <EmptyState
          title="Not shared yet"
          description="Share this bank by email to let another instructor view or edit it."
        />
      ) : (
        <ul className={styles.list}>
          {shares.map((share) => (
            <li key={share.user_id} className={styles.row}>
              <div>
                <div className={styles.name}>
                  <span className={styles.nameText}>{share.first_name} {share.last_name}</span>
                  {share.can_manage_shares && (
                    <span className={styles.managerBadge} title="Can manage this bank's sharing">
                      Manager
                    </span>
                  )}
                </div>
                <div className={styles.email}>{share.email}</div>
                {isCreator && (
                  <label className={styles.checkboxField}>
                    <input
                      type="checkbox"
                      checked={share.can_manage_shares}
                      onChange={() => handleManageSharesToggle(share)}
                      disabled={busyUserId === share.user_id}
                    />
                    Can also manage sharing
                  </label>
                )}
              </div>
              <div className={styles.rowActions}>
                <select
                  value={share.permission}
                  onChange={(event) => handlePermissionChange(share.user_id, event.target.value)}
                  disabled={busyUserId === share.user_id}
                  aria-label={`Permission for ${share.email}`}
                >
                  {PERMISSION_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className={styles.removeButton}
                  onClick={() => handleRemove(share.user_id)}
                  disabled={busyUserId === share.user_id}
                >
                  {busyUserId === share.user_id ? 'Removing…' : 'Remove'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}

export { PERMISSION_LABELS }
