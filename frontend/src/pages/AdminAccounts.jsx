import React, { useEffect, useReducer, useState } from 'react'
import { Navigate } from 'react-router-dom'
import client from '../api/client'
import { useAuth } from '../context/AuthContext'
import Tabs from '../components/common/Tabs'
import styles from './InstructorAccounts.module.css'

const STATUS_FILTER_OPTIONS = ['All', 'Active', 'Inactive', 'Pending'].map((label) => ({
  value: label,
  label,
}))

function deriveStatus(account) {
  if (!account.is_active) return 'Inactive'
  if (!account.activated_at) return 'Pending'
  return 'Active'
}

function getInitials(first, last) {
  return `${first?.[0] ?? ''}${last?.[0] ?? ''}`.toUpperCase()
}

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

function InviteAdminModal({ onClose, onCreated }) {
  const [form, dispatch] = useReducer(formReducer, EMPTY_FORM)
  const [errors, setErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [serverError, setServerError] = useState(null)

  function set(field) {
    return (e) => {
      dispatch({ type: 'set', field, value: e.target.value })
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
        is_active: true,
      }
      const res = await client.post('/admin/admins', payload)
      onCreated(res.data)
      dispatch({ type: 'reset' })
      onClose()
    } catch (err) {
      const detail = err.response?.data?.detail
      if (err.response?.status === 409) {
        setErrors({ email: 'An account with this email already exists' })
      } else {
        setServerError(typeof detail === 'string' ? detail : 'Something went wrong. Please try again.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-labelledby="invite-admin-title">
      <div className={styles.modal}>
        <div className={styles.modalHeader}>
          <h2 id="invite-admin-title" className={styles.modalTitle}>Invite Admin</h2>
          <p className={styles.modalSubtitle}>
            We'll email them an activation code — they set their own password, then can manage instructors.
          </p>
        </div>
        <form onSubmit={handleSubmit} noValidate>
          <div className={styles.fieldRow}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="admin_first_name">FIRST NAME</label>
              <input
                id="admin_first_name"
                className={`${styles.input} ${errors.first_name ? styles.inputError : ''}`}
                value={form.first_name}
                onChange={set('first_name')}
              />
              {errors.first_name && <span className={styles.fieldError}>{errors.first_name}</span>}
            </div>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="admin_last_name">LAST NAME</label>
              <input
                id="admin_last_name"
                className={`${styles.input} ${errors.last_name ? styles.inputError : ''}`}
                value={form.last_name}
                onChange={set('last_name')}
              />
              {errors.last_name && <span className={styles.fieldError}>{errors.last_name}</span>}
            </div>
          </div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="admin_email">EMAIL</label>
            <input
              id="admin_email"
              type="email"
              className={`${styles.input} ${errors.email ? styles.inputError : ''}`}
              value={form.email}
              onChange={set('email')}
            />
            {errors.email && <span className={styles.fieldError}>{errors.email}</span>}
          </div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="admin_department">DEPARTMENT (OPTIONAL)</label>
            <input
              id="admin_department"
              className={styles.input}
              value={form.department}
              onChange={set('department')}
            />
          </div>
          {serverError && <p role="alert" className={styles.serverError}>{serverError}</p>}
          <div className={styles.modalActions}>
            <button type="button" className={styles.cancelBtn} onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button type="submit" className={styles.submitBtn} disabled={submitting}>
              {submitting ? 'Sending…' : 'Send Invite'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default function AdminAccounts() {
  const { user } = useAuth()
  const [admins, setAdmins] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [statusFilter, setStatusFilter] = useState('All')
  const [showInvite, setShowInvite] = useState(false)
  const [notice, setNotice] = useState(null)
  const isGodAdmin = Boolean(user?.is_god_admin)

  async function loadAdmins() {
    setLoading(true)
    setError(null)
    try {
      const res = await client.get('/admin/admins')
      setAdmins(res.data)
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load admin accounts.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!isGodAdmin) return undefined
    loadAdmins()
    return undefined
  }, [isGodAdmin])

  if (!isGodAdmin) {
    return <Navigate to="/dashboard" replace />
  }

  async function resendActivation(account) {
    setNotice(null)
    try {
      const res = await client.post(`/admin/admins/${account.user_id}/resend-activation`)
      if (!res.data.activation_email_sent) {
        setNotice(`Invite resent, but the email to ${account.email} failed to send.`)
      } else {
        setNotice(`Activation email resent to ${account.email}.`)
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to resend activation email.')
    }
  }

  function handleCreated(newAdmin) {
    setAdmins((prev) => [newAdmin, ...prev])
    if (!newAdmin.activation_email_sent) {
      setNotice(
        `Admin created, but the activation email to ${newAdmin.email} failed to send. Use "Resend Activation".`
      )
    } else {
      setNotice(`Invite sent to ${newAdmin.email}.`)
    }
  }

  const filtered = admins.filter((account) => {
    if (statusFilter === 'All') return true
    return deriveStatus(account) === statusFilter
  })

  return (
    <div className={styles.page}>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.title}>Admin Accounts</h1>
          <p className={styles.subtitle}>
            God admin only — invite department admins by email. They set their own password.
          </p>
        </div>
        <button type="button" className={styles.addBtn} onClick={() => setShowInvite(true)}>
          Invite Admin
        </button>
      </div>

      <div className={styles.toolbar}>
        <Tabs
          options={STATUS_FILTER_OPTIONS}
          value={statusFilter}
          onChange={setStatusFilter}
          ariaLabel="Filter admins by status"
        />
      </div>

      {notice && <p role="status" className={styles.subtitle}>{notice}</p>}
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {loading && <p className={styles.loading}>Loading…</p>}

      {!loading && (
        <div className={styles.tableWrapper}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Admin</th>
                <th>Email</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((account) => {
                const status = deriveStatus(account)
                const badgeClass =
                  status === 'Active'
                    ? styles.badgeActive
                    : status === 'Pending'
                      ? styles.badgePending
                      : styles.badgeInactive
                return (
                  <tr key={account.user_id}>
                    <td>
                      <div className={styles.nameCell}>
                        <span className={styles.avatar}>
                          {getInitials(account.first_name, account.last_name)}
                        </span>
                        {account.first_name} {account.last_name}
                        {account.is_god_admin ? ' (God)' : ''}
                      </div>
                    </td>
                    <td>{account.email}</td>
                    <td>
                      <span className={`${styles.badge} ${badgeClass}`}>{status}</span>
                    </td>
                    <td className={styles.actions}>
                      {status === 'Pending' && !account.is_god_admin && (
                        <button
                          type="button"
                          className={styles.editBtn}
                          onClick={() => resendActivation(account)}
                        >
                          Resend Activation
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={4} className={styles.empty}>
                    No admin accounts match this filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {showInvite && (
        <InviteAdminModal onClose={() => setShowInvite(false)} onCreated={handleCreated} />
      )}
    </div>
  )
}
