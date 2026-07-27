import React, { useCallback, useEffect, useRef, useState } from 'react'
import Modal from '../common/Modal'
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
  {
    value: 'view',
    label: 'View only',
    description: "Can view this bank's questions. Cannot edit or delete anything.",
  },
  {
    value: 'edit',
    label: 'Edit',
    description: "Can edit this bank's questions and copy it into their own courses.",
  },
]

const PERMISSION_LABELS = Object.fromEntries(PERMISSION_OPTIONS.map((o) => [o.value, o.label]))

// Custom listbox (not a native <select>) so each option can show its label
// and description on two lines -- a native <select>'s <option> can't render
// rich multi-line content in any browser.
function PermissionDropdown({ value, onChange, disabled, ariaLabel }) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef(null)

  useEffect(() => {
    if (!open) return

    function handlePointerDown(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false)
      }
    }
    function handleKeyDown(event) {
      if (event.key === 'Escape') setOpen(false)
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const selected = PERMISSION_OPTIONS.find((option) => option.value === value)

  return (
    <div className={styles.permissionDropdown} ref={containerRef}>
      <button
        type="button"
        className={styles.permissionTrigger}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span>{selected?.label}</span>
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <path d="M5.5 8l4.5 4.5L14.5 8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <ul className={styles.permissionMenu} role="listbox" aria-label={ariaLabel}>
          {PERMISSION_OPTIONS.map((option) => (
            <li key={option.value} role="option" aria-selected={option.value === value}>
              <button
                type="button"
                className={styles.permissionOption}
                onClick={() => {
                  onChange(option.value)
                  setOpen(false)
                }}
              >
                <span className={styles.permissionCheck} aria-hidden="true">
                  {option.value === value ? '✓' : ''}
                </span>
                <span className={styles.permissionOptionText}>
                  <span className={styles.permissionOptionLabel}>{option.label}</span>
                  <span className={styles.permissionOptionDesc}>{option.description}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// Self-contained "Share Question Bank" modal (UR2.27): fetches and manages
// question_bank_share rows for one bank. Mirrors the Collaborators panel in
// CourseDetail.jsx, but owns its own data since it's mounted from both
// QuestionBanks.jsx and QuestionBankDetailPage.jsx.
export default function QuestionBankShareModal({ open, bankId, bankName, onClose, isCreator = false, currentUserId = null }) {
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
      <div className={styles.modalBody}>
        <div className={styles.topSection}>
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
              <PermissionDropdown
                value={permission}
                onChange={setPermission}
                disabled={!email.trim()}
                ariaLabel="Permission"
              />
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
        </div>

        <div className={styles.shareListSection}>
          {loading ? (
            <p className={styles.loading}>Loading shares…</p>
          ) : shares.length === 0 ? (
            <EmptyState
              title="Not shared yet"
              description="Share this bank by email to let another instructor view or edit it."
            />
          ) : (
            <ul className={styles.list}>
              {shares.map((share) => {
                const isSelf = currentUserId != null && Number(share.user_id) === Number(currentUserId)
                return (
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
                    <PermissionDropdown
                      value={share.permission}
                      onChange={(newPermission) => handlePermissionChange(share.user_id, newPermission)}
                      disabled={busyUserId === share.user_id || (isSelf && !isCreator)}
                      ariaLabel={`Permission for ${share.email}`}
                    />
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
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </Modal>
  )
}

export { PERMISSION_LABELS }
