import React, { useEffect, useState } from 'react'
import client, { getBackendErrorMessage } from '../api/client'
import { useNotify } from '../context/NotificationContext'
import { deriveAccountStatus } from '../utils/accountStatus'
import styles from './InstructorAccounts.module.css'

const EMPTY_FORM = {
  first_name: '',
  last_name: '',
  email: '',
  department: '',
  is_active: true,
}

export default function TaAccounts() {
  const notify = useNotify()
  const [accounts, setAccounts] = useState([])
  const [form, setForm] = useState(EMPTY_FORM)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [togglingId, setTogglingId] = useState(null)
  const [resendingId, setResendingId] = useState(null)

  async function loadAccounts() {
    setLoading(true)
    setError('')
    try {
      const response = await client.get('/admin/tas')
      setAccounts(response.data || [])
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Could not load teaching assistant accounts.'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAccounts()
  }, [])

  async function createAccount(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const response = await client.post('/admin/tas', {
        ...form,
        department: form.department.trim() || null,
      })
      const created = response.data || {}
      setForm(EMPTY_FORM)
      await loadAccounts()
      if (created.activation_email_sent === false) {
        notify.warning(
          `Teaching assistant created, but the activation email could not be sent to ${created.email || 'the account'}.`
        )
      } else {
        notify.success(
          `Activation link sent to ${created.email || form.email}. They can set their password from the email.`
        )
      }
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Could not create teaching assistant account.'))
    } finally {
      setSaving(false)
    }
  }

  async function setActive(account, isActive) {
    setError('')
    setTogglingId(account.user_id)
    try {
      const res = await client.patch(`/admin/tas/${account.user_id}`, { is_active: isActive })
      setAccounts((prev) => prev.map((a) => (a.user_id === res.data.user_id ? res.data : a)))
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Could not update teaching assistant account.'))
    } finally {
      setTogglingId(null)
    }
  }

  async function resendActivation(account) {
    setError('')
    setResendingId(account.user_id)
    try {
      const response = await client.post(`/admin/tas/${account.user_id}/resend-activation`)
      if (response.data?.activation_email_sent === false) {
        notify.warning(`Could not resend the activation email to ${account.email}.`)
      } else {
        notify.success(`Activation link resent to ${account.email}.`)
      }
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Could not resend activation email.'))
    } finally {
      setResendingId(null)
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.title}>Teaching Assistant Accounts</h1>
        </div>
      </div>

      {error && <p className={styles.serverError} role="alert">{error}</p>}

      <form className={styles.modal} onSubmit={createAccount}>
        <h2 className={styles.modalTitle}>Add Teaching Assistant</h2>
        <div className={styles.fieldRow}>
          <label className={styles.field}>First name
            <input className={styles.input} required value={form.first_name} onChange={(event) => setForm({ ...form, first_name: event.target.value })} />
          </label>
          <label className={styles.field}>Last name
            <input className={styles.input} required value={form.last_name} onChange={(event) => setForm({ ...form, last_name: event.target.value })} />
          </label>
        </div>
        <label className={styles.field}>Email
          <input className={styles.input} type="email" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
        </label>
        <label className={styles.field}>Department
          <input className={styles.input} value={form.department} onChange={(event) => setForm({ ...form, department: event.target.value })} />
        </label>
        <button className={styles.submitBtn} type="submit" disabled={saving}>
          {saving ? 'Creating…' : 'Create account'}
        </button>
      </form>

      {loading ? (
        <p className={styles.loading}>Loading accounts…</p>
      ) : (
        <div className={styles.tableWrapper}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>NAME</th>
                <th>EMAIL</th>
                <th>DEPARTMENT</th>
                <th>STATUS</th>
                <th>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {accounts.length === 0 ? (
                <tr>
                  <td colSpan={5} className={styles.empty}>No teaching assistants found.</td>
                </tr>
              ) : (
                accounts.map((account) => {
                  const status = deriveAccountStatus(account)
                  const isToggling = togglingId === account.user_id
                  const isResending = resendingId === account.user_id
                  return (
                    <tr key={account.user_id}>
                      <td>{account.first_name} {account.last_name}</td>
                      <td>{account.email}</td>
                      <td>{account.department ?? <span className={styles.na}>—</span>}</td>
                      <td>
                        <span className={`${styles.badge} ${styles[`badge${status}`]}`}>
                          {status}
                        </span>
                      </td>
                      <td className={styles.actions}>
                        {account.is_active ? (
                          <button
                            type="button"
                            className={styles.deactivateBtn}
                            disabled={isToggling}
                            onClick={() => setActive(account, false)}
                          >
                            {isToggling ? '…' : 'Deactivate'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={styles.activateBtn}
                            disabled={isToggling}
                            onClick={() => setActive(account, true)}
                          >
                            {isToggling ? '…' : 'Activate'}
                          </button>
                        )}
                        {status === 'Pending' && (
                          <button
                            type="button"
                            className={styles.editBtn}
                            disabled={isResending}
                            onClick={() => resendActivation(account)}
                          >
                            {isResending ? '…' : 'Resend Activation'}
                          </button>
                        )}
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
  )
}
