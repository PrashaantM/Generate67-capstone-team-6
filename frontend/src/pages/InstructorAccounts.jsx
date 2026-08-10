import React from "react"
import { useEffect, useReducer, useState } from 'react'
import client, { getBackendErrorMessage } from '../api/client'
import Tabs from '../components/common/Tabs'
import { useNotify } from '../context/NotificationContext'
import { deriveAccountStatus, ACCOUNT_STATUS_FILTER_OPTIONS } from '../utils/accountStatus'
import styles from './InstructorAccounts.module.css'

function formatLastLogin(ts) {
  if (!ts) return 'Never'
  const diff = Date.now() - new Date(ts).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins} min ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  if (days < 7) return `${days} day${days > 1 ? 's' : ''} ago`
  const weeks = Math.floor(days / 7)
  return `${weeks} week${weeks > 1 ? 's' : ''} ago`
}

function getInitials(first, last) {
  return `${first[0] ?? ''}${last[0] ?? ''}`.toUpperCase()
}

// Shared form state used by both Add and Edit modals
const EMPTY_FORM = {
  first_name: '',
  last_name: '',
  email: '',
  department: '',
  is_active: true,
}

function formReducer(state, action) {
  if (action.type === 'set') return { ...state, [action.field]: action.value }
  if (action.type === 'reset') return EMPTY_FORM
  return state
}

function validate(form) {
  const errors = {}
  if (!form.first_name.trim()) errors.first_name = 'Required'
  if (!form.last_name.trim()) errors.last_name = 'Required'
  if (!form.email.trim()) errors.email = 'Required'
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) errors.email = 'Invalid email'
  return errors
}

function AddAccountModal({ onClose, onCreated }) {
  const [form, dispatch] = useReducer(formReducer, EMPTY_FORM)
  const [errors, setErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [serverError, setServerError] = useState(null)

  function set(field) {
    return (e) => {
      const value = field === 'is_active' ? e.target.value === 'Active' : e.target.value
      dispatch({ type: 'set', field, value })
      setErrors((prev) => ({ ...prev, [field]: undefined }))
    }
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const errs = validate(form)
    if (Object.keys(errs).length) {
      setErrors(errs)
      return
    }

    setSubmitting(true)
    setServerError(null)
    try {
      const payload = {
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        email: form.email.trim(),
        department: form.department.trim() || null,
        is_active: form.is_active,
      }
      const res = await client.post('/admin/users', payload)
      onCreated(res.data)
      dispatch({ type: 'reset' })
      onClose()
    } catch (err) {
      const detail = err.response?.data?.detail
      if (err.response?.status === 409) {
        setErrors({ email: 'An account with this email already exists' })
      } else {
        setServerError(detail || 'Something went wrong. Please try again.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div className={styles.modal}>
        <div className={styles.modalHeader}>
          <h2 id="modal-title" className={styles.modalTitle}>Add Instructor Account</h2>
          <p className={styles.modalSubtitle}>
            We'll email the instructor an activation code — they set their own password.
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div className={styles.fieldRow}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="first_name">FIRST NAME</label>
              <input
                id="first_name"
                className={`${styles.input} ${errors.first_name ? styles.inputError : ''}`}
                placeholder="Jane"
                value={form.first_name}
                onChange={set('first_name')}
                autoComplete="off"
              />
              {errors.first_name && <span className={styles.fieldError}>{errors.first_name}</span>}
            </div>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="last_name">LAST NAME</label>
              <input
                id="last_name"
                className={`${styles.input} ${errors.last_name ? styles.inputError : ''}`}
                placeholder="Smith"
                value={form.last_name}
                onChange={set('last_name')}
                autoComplete="off"
              />
              {errors.last_name && <span className={styles.fieldError}>{errors.last_name}</span>}
            </div>
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="email">EMAIL</label>
            <input
              id="email"
              type="email"
              className={`${styles.input} ${errors.email ? styles.inputError : ''}`}
              placeholder="j.smith@university.edu"
              value={form.email}
              onChange={set('email')}
              autoComplete="off"
            />
            {errors.email && <span className={styles.fieldError}>{errors.email}</span>}
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="department">DEPARTMENT</label>
            <input
              id="department"
              className={styles.input}
              placeholder="Computer Science"
              value={form.department}
              onChange={set('department')}
              autoComplete="off"
            />
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="account_status">ACCOUNT STATUS</label>
            <select
              id="account_status"
              className={styles.select}
              value={form.is_active ? 'Active' : 'Inactive'}
              onChange={set('is_active')}
            >
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>

          {serverError && <p className={styles.serverError}>{serverError}</p>}

          <div className={styles.modalActions}>
            <button type="button" className={styles.cancelBtn} onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button type="submit" className={styles.submitBtn} disabled={submitting}>
              {submitting ? 'Creating…' : 'Create Account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function editFormFromInstructor(inst) {
  return {
    first_name: inst.first_name,
    last_name: inst.last_name,
    department: inst.department ?? '',
    is_active: inst.is_active,
  }
}

function validateEdit(form) {
  const errors = {}
  if (!form.first_name.trim()) errors.first_name = 'Required'
  if (!form.last_name.trim()) errors.last_name = 'Required'
  return errors
}

function EditAccountModal({ instructor, onClose, onUpdated }) {
  const [form, dispatch] = useReducer(formReducer, editFormFromInstructor(instructor))
  const [errors, setErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [serverError, setServerError] = useState(null)

  function set(field) {
    return (e) => {
      const value = field === 'is_active' ? e.target.value === 'Active' : e.target.value
      dispatch({ type: 'set', field, value })
      setErrors((prev) => ({ ...prev, [field]: undefined }))
    }
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const errs = validateEdit(form)
    if (Object.keys(errs).length) {
      setErrors(errs)
      return
    }

    setSubmitting(true)
    setServerError(null)
    try {
      const payload = {
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        department: form.department.trim() || null,
        is_active: form.is_active,
      }
      const res = await client.patch(`/admin/users/${instructor.user_id}`, payload)
      onUpdated(res.data)
      onClose()
    } catch (err) {
      const detail = err.response?.data?.detail
      if (err.response?.status === 403) {
        setServerError('Session expired or insufficient permissions. Please log out and back in.')
      } else {
        setServerError(detail || 'Something went wrong. Please try again.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-labelledby="edit-modal-title">
      <div className={styles.modal}>
        <div className={styles.modalHeader}>
          <h2 id="edit-modal-title" className={styles.modalTitle}>Edit Instructor Account</h2>
          <p className={styles.modalSubtitle}>{instructor.email}</p>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div className={styles.fieldRow}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="edit_first_name">FIRST NAME</label>
              <input
                id="edit_first_name"
                className={`${styles.input} ${errors.first_name ? styles.inputError : ''}`}
                value={form.first_name}
                onChange={set('first_name')}
                autoComplete="off"
              />
              {errors.first_name && <span className={styles.fieldError}>{errors.first_name}</span>}
            </div>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="edit_last_name">LAST NAME</label>
              <input
                id="edit_last_name"
                className={`${styles.input} ${errors.last_name ? styles.inputError : ''}`}
                value={form.last_name}
                onChange={set('last_name')}
                autoComplete="off"
              />
              {errors.last_name && <span className={styles.fieldError}>{errors.last_name}</span>}
            </div>
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="edit_department">DEPARTMENT</label>
            <input
              id="edit_department"
              className={styles.input}
              value={form.department}
              onChange={set('department')}
              autoComplete="off"
            />
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="edit_account_status">ACCOUNT STATUS</label>
            <select
              id="edit_account_status"
              className={styles.select}
              value={form.is_active ? 'Active' : 'Inactive'}
              onChange={set('is_active')}
            >
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>

          {serverError && <p className={styles.serverError}>{serverError}</p>}

          <div className={styles.modalActions}>
            <button type="button" className={styles.cancelBtn} onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button type="submit" className={styles.submitBtn} disabled={submitting}>
              {submitting ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function DeleteConfirmModal({ instructor, onClose, onDeleted }) {
  const [deleting, setDeleting] = useState(false)
  const [serverError, setServerError] = useState(null)

  async function handleDelete() {
    setDeleting(true)
    setServerError(null)
    try {
      await client.delete(`/admin/users/${instructor.user_id}`)
      onDeleted(instructor.user_id)
      onClose()
    } catch (err) {
      setServerError(getBackendErrorMessage(err, 'Could not delete account. Please try again.'))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-labelledby="delete-modal-title">
      <div className={`${styles.modal} ${styles.deleteModal}`}>
        <div className={styles.modalHeader}>
          <h2 id="delete-modal-title" className={styles.modalTitle}>Permanently Delete Account</h2>
          <p className={styles.modalSubtitle}>
            This will permanently remove <strong>{instructor.first_name} {instructor.last_name}</strong> ({instructor.email}) and cannot be undone.
          </p>
        </div>

        {serverError && <p className={styles.serverError}>{serverError}</p>}

        <div className={styles.modalActions}>
          <button type="button" className={styles.cancelBtn} onClick={onClose} disabled={deleting}>
            Cancel
          </button>
          <button type="button" className={styles.deleteConfirmBtn} onClick={handleDelete} disabled={deleting}>
            {deleting ? 'Deleting…' : 'Delete Permanently'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function InstructorAccounts() {
  const notify = useNotify()
  const [instructors, setInstructors] = useState([])
  const [loading, setLoading] = useState(true)
  const [listError, setListError] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [filter, setFilter] = useState('All')
  const [search, setSearch] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [editingInstructor, setEditingInstructor] = useState(null)
  const [togglingId, setTogglingId] = useState(null)
  const [deleteConfirmInstructor, setDeleteConfirmInstructor] = useState(null)
  const [resendingId, setResendingId] = useState(null)

  function loadInstructors() {
    setLoading(true)
    setListError(null)
    client
      .get('/admin/users')
      .then((res) => {
        // Sort once, at load time. Sorting live off `instructors` (which
        // handleSetActive mutates) would reshuffle every row on each
        // activate/deactivate, moving the row a user just clicked out from
        // under their cursor.
        const sorted = [...res.data].sort((a, b) => Number(b.is_active) - Number(a.is_active))
        setInstructors(sorted)
      })
      .catch((err) => {
        const message = getBackendErrorMessage(err, 'Could not load instructor accounts.')
        setListError(message)
        notify.error(message)
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    loadInstructors()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initial load only
  }, [])

  function handleCreated(newInstructor) {
    setInstructors((prev) => [newInstructor, ...prev])
    if (!newInstructor.activation_email_sent) {
      const message = `Account created, but the activation email to ${newInstructor.email} failed to send. Use Resend Activation.`
      setActionError(message)
      notify.warning(message)
    } else {
      setActionError(null)
      notify.success(`Activation link sent to ${newInstructor.email}. They can set their password from the email.`)
    }
  }

  function handleUpdated(updated) {
    setInstructors((prev) => prev.map((i) => (i.user_id === updated.user_id ? updated : i)))
  }

  function handleDeleted(userId) {
    setInstructors((prev) => prev.filter((i) => i.user_id !== userId))
    notify.success('Instructor account deleted.')
  }

  async function handleSetActive(inst, active) {
    setTogglingId(inst.user_id)
    try {
      const res = await client.patch(`/admin/users/${inst.user_id}`, { is_active: active })
      handleUpdated(res.data)
      setActionError(null)
      notify.success(
        active
          ? `${inst.first_name} ${inst.last_name} activated.`
          : `${inst.first_name} ${inst.last_name} deactivated.`,
      )
    } catch (err) {
      const message =
        err.response?.status === 403
          ? 'Session expired or insufficient permissions. Please log out and back in.'
          : getBackendErrorMessage(err, 'Could not update account status.')
      setActionError(message)
      notify.error(message)
    } finally {
      setTogglingId(null)
    }
  }

  async function handleResendActivation(inst) {
    setResendingId(inst.user_id)
    try {
      const res = await client.post(`/admin/users/${inst.user_id}/resend-activation`)
      if (!res.data.activation_email_sent) {
        const message = `Resend failed for ${inst.email}. Check the email service configuration.`
        setActionError(message)
        notify.error(message)
      } else {
        setActionError(null)
        notify.success(`Activation email resent to ${inst.email}.`)
      }
    } catch (err) {
      const message = getBackendErrorMessage(err, 'Could not resend activation email.')
      setActionError(message)
      notify.error(message)
    } finally {
      setResendingId(null)
    }
  }

  const filtered = instructors.filter((inst) => {
    const status = deriveAccountStatus(inst)
    const matchesFilter = filter === 'All' || status === filter
    const q = search.toLowerCase()
    const matchesSearch =
      !q ||
      `${inst.first_name} ${inst.last_name}`.toLowerCase().includes(q) ||
      inst.email.toLowerCase().includes(q) ||
      (inst.department ?? '').toLowerCase().includes(q)
    return matchesFilter && matchesSearch
  })

  return (
    <div className={styles.page}>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.title}>Instructor Accounts</h1>
        </div>
        <button type="button" className={styles.addBtn} onClick={() => setShowModal(true)}>
          + Add Account
        </button>
      </div>

      <div className={styles.toolbar}>
        <div className={styles.searchWrapper}>
          <svg className={styles.searchIcon} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="9" cy="9" r="6" />
            <path d="M15 15l3 3" strokeLinecap="round" />
          </svg>
          <input
            className={styles.searchInput}
            placeholder="Search instructors..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search instructors"
          />
        </div>
        <div className={styles.filterTabs}>
          <Tabs
            value={filter}
            onChange={setFilter}
            options={ACCOUNT_STATUS_FILTER_OPTIONS}
            ariaLabel="Filter by status"
            idPrefix="instructor-status"
            panelId="instructor-status-panel"
          />
        </div>
      </div>

      {listError && (
        <div className={styles.feedback} role="alert">
          <p className={styles.error}>{listError}</p>
          <div className={styles.feedbackActions}>
            <button type="button" className={styles.retryBtn} onClick={loadInstructors}>
              Retry
            </button>
            <button type="button" className={styles.retryBtn} onClick={() => setListError(null)}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      {actionError && (
        <div className={styles.feedback} role="alert">
          <p className={styles.error}>{actionError}</p>
          <div className={styles.feedbackActions}>
            <button type="button" className={styles.retryBtn} onClick={() => setActionError(null)}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      <div
        id="instructor-status-panel"
        role="tabpanel"
        aria-labelledby={`instructor-status-tab-${filter}`}
        tabIndex={0}
      >
      {loading ? (
        <p className={styles.loading}>Loading…</p>
      ) : (
        <div className={styles.tableWrapper}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>NAME</th>
                <th>EMAIL</th>
                <th>DEPARTMENT</th>
                <th>LAST LOGIN</th>
                <th>STATUS</th>
                <th>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className={styles.empty}>No instructors found.</td>
                </tr>
              ) : (
                filtered.map((inst) => {
                  const status = deriveAccountStatus(inst)
                  const isToggling = togglingId === inst.user_id
                  const isResending = resendingId === inst.user_id
                  return (
                    <tr key={inst.user_id}>
                      <td>
                        <div className={styles.nameCell}>
                          <div className={styles.avatar}>
                            {getInitials(inst.first_name, inst.last_name)}
                          </div>
                          <span>{inst.first_name} {inst.last_name}</span>
                        </div>
                      </td>
                      <td>{inst.email}</td>
                      <td>{inst.department ?? <span className={styles.na}>—</span>}</td>
                      <td>{formatLastLogin(inst.last_login)}</td>
                      <td>
                        <span className={`${styles.badge} ${styles[`badge${status}`]}`}>
                          {status}
                        </span>
                      </td>
                      <td className={styles.actions}>
                        <button
                          type="button"
                          className={styles.editBtn}
                          onClick={() => setEditingInstructor(inst)}
                        >
                          Edit
                        </button>
                        {status === 'Pending' && (
                          <button
                            type="button"
                            className={styles.editBtn}
                            disabled={isResending}
                            onClick={() => handleResendActivation(inst)}
                          >
                            {isResending ? '…' : 'Resend Activation'}
                          </button>
                        )}
                        {inst.is_active ? (
                          <button
                            type="button"
                            className={styles.deactivateBtn}
                            disabled={isToggling}
                            onClick={() => handleSetActive(inst, false)}
                          >
                            {isToggling ? '…' : 'Deactivate'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={styles.activateBtn}
                            disabled={isToggling}
                            onClick={() => handleSetActive(inst, true)}
                          >
                            {isToggling ? '…' : 'Activate'}
                          </button>
                        )}
                        <button
                          type="button"
                          className={styles.deleteBtn}
                          onClick={() => setDeleteConfirmInstructor(inst)}
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      )}
      </div>

      {showModal && (
        <AddAccountModal
          onClose={() => setShowModal(false)}
          onCreated={handleCreated}
        />
      )}

      {editingInstructor && (
        <EditAccountModal
          instructor={editingInstructor}
          onClose={() => setEditingInstructor(null)}
          onUpdated={(updated) => {
            handleUpdated(updated)
            setEditingInstructor(null)
          }}
        />
      )}

      {deleteConfirmInstructor && (
        <DeleteConfirmModal
          instructor={deleteConfirmInstructor}
          onClose={() => setDeleteConfirmInstructor(null)}
          onDeleted={handleDeleted}
        />
      )}
    </div>
  )
}
