import React, { useEffect, useState } from 'react'
import client from '../api/client'
import styles from './InstructorAccounts.module.css'

const EMPTY_FORM = {
  first_name: '',
  last_name: '',
  email: '',
  department: '',
  is_active: true,
}

function accountStatus(account) {
  if (!account.is_active) return 'Inactive'
  return account.activated_at ? 'Active' : 'Pending'
}

export default function TaAccounts() {
  const [accounts, setAccounts] = useState([])
  const [form, setForm] = useState(EMPTY_FORM)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function loadAccounts() {
    setLoading(true)
    setError('')
    try {
      const response = await client.get('/admin/tas')
      setAccounts(response.data || [])
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load teaching assistant accounts.')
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
      await client.post('/admin/tas', {
        ...form,
        department: form.department.trim() || null,
      })
      setForm(EMPTY_FORM)
      await loadAccounts()
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to create teaching assistant account.')
    } finally {
      setSaving(false)
    }
  }

  async function setActive(account, isActive) {
    setError('')
    try {
      await client.patch(`/admin/tas/${account.user_id}`, { is_active: isActive })
      await loadAccounts()
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update teaching assistant account.')
    }
  }

  async function resendActivation(account) {
    setError('')
    try {
      await client.post(`/admin/tas/${account.user_id}/resend-activation`)
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to resend activation.')
    }
  }

  return (
    <main className={styles.page}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Teaching Assistant Accounts</h1>
          <p>Create, identify, activate, and deactivate TA accounts.</p>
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
        <p>Loading accounts…</p>
      ) : (
        <table className={styles.table}>
          <thead><tr><th>Name</th><th>Email</th><th>Status</th><th>Role</th><th>Actions</th></tr></thead>
          <tbody>
            {accounts.map((account) => (
              <tr key={account.user_id}>
                <td>{account.first_name} {account.last_name}</td>
                <td>{account.email}</td>
                <td>{accountStatus(account)}</td>
                <td>Teaching Assistant</td>
                <td>
                  <button type="button" onClick={() => setActive(account, !account.is_active)}>
                    {account.is_active ? 'Deactivate' : 'Activate'}
                  </button>{' '}
                  {!account.activated_at && (
                    <button type="button" onClick={() => resendActivation(account)}>Resend activation</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  )
}
