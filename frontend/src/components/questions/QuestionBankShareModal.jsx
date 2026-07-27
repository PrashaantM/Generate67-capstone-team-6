import React, { useCallback, useEffect, useState } from 'react'
import Modal from '../common/Modal'
import FormField from '../common/FormField'
import EmptyState from '../common/EmptyState'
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
export default function QuestionBankShareModal({ open, bankId, bankName, onClose }) {
  const [shares, setShares] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [email, setEmail] = useState('')
  const [permission, setPermission] = useState('view')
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
      await addBankShare(bankId, email.trim(), permission)
      setEmail('')
      setPermission('view')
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
    <Modal open={open} onClose={onClose} title={`Manage sharing — "${bankName}"`}>
      <p className={styles.hint}>
        Invite another instructor by email, change their permission, or remove access.
        View is read-only; edit lets them change questions and copy the bank.
      </p>

      {error && (
        <p className={styles.error} role="alert">{error}</p>
      )}

      <form className={styles.form} onSubmit={handleAdd}>
        <FormField label="Instructor email">
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="instructor2@example.com"
            aria-describedby="share-email-hint"
            required
          />
          <p id="share-email-hint" className={styles.fieldHint}>
            Must match an active instructor login email exactly.
            {import.meta.env.DEV && (
              <> Local test account: <strong>instructor2@example.com</strong> / password123</>
            )}
          </p>
        </FormField>
        <FormField label="Permission">
          <select
            value={permission}
            onChange={(event) => setPermission(event.target.value)}
            disabled={!email.trim()}
          >
            {PERMISSION_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label} — {option.description}
              </option>
            ))}
          </select>
        </FormField>
        <button
          type="submit"
          className={styles.primaryButton}
          disabled={adding || !email.trim()}
        >
          {adding ? 'Sharing…' : 'Add access'}
        </button>
      </form>

      <h3 className={styles.sectionTitle}>People with access</h3>

      {loading ? (
        <p className={styles.loading}>Loading shares…</p>
      ) : shares.length === 0 ? (
        <EmptyState
          title="Not shared yet"
          description="Add an instructor above to give them view or edit access. You can remove them anytime."
        />
      ) : (
        <ul className={styles.list} aria-label="People with access">
          {shares.map((share) => (
            <li key={share.user_id} className={styles.row}>
              <div>
                <div className={styles.name}>{share.first_name} {share.last_name}</div>
                <div className={styles.email}>{share.email}</div>
              </div>
              <div className={styles.rowActions}>
                <select
                  value={share.permission}
                  onChange={(event) => handlePermissionChange(share.user_id, event.target.value)}
                  disabled={busyUserId === share.user_id}
                  aria-label={`Permission for ${share.email}`}
                >
                  {PERMISSION_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value} title={option.description}>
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
                  {busyUserId === share.user_id ? 'Removing…' : 'Remove access'}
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
