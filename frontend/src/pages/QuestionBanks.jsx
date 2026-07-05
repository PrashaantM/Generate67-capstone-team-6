import React, { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { fetchQuestionBanks, createQuestionBank, updateBankStatus, deleteQuestionBank } from '../api/question_bank'
import styles from './QuestionBanks.module.css'

export default function QuestionBanks() {
  const { courseId } = useParams()
  const navigate = useNavigate()
  const [banks, setBanks] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ bank_name: '', description: '' })
  const [filter, setFilter] = useState('all')
  const [confirmDelete, setConfirmDelete] = useState(null)

  useEffect(() => {
    fetchQuestionBanks(courseId)
      .then(res => setBanks(res.data))
      .catch(() => setError('Failed'))
      .finally(() => setLoading(false))
  }, [])

  function handleSubmit(e) {
    e.preventDefault()
    createQuestionBank({ course_id: Number(courseId), ...form })
      .then(res => {
        setBanks(prev => [...prev, res.data])
        setShowForm(false)
        setForm({ bank_name: '', description: '' })
      })
      .catch(() => setError('Failed to create question bank'))
  }

  if (loading) return <p>Loading...</p>
  if (error) return <p>{error}</p>

  function handleDelete(e, bank) {
    e.stopPropagation()
    setConfirmDelete(bank)
  }

  function confirmDeleteBank() {
    deleteQuestionBank(confirmDelete.bank_id, courseId)
      .then(() => {
        setBanks(prev => prev.filter(b => b.bank_id !== confirmDelete.bank_id))
        setConfirmDelete(null)
      })
      .catch(() => setError('Failed to delete question bank'))
  }

  function handleStatusToggle(e, bank) {
    e.stopPropagation()
    const newStatus = bank.status === 'active' ? 'archived' : 'active'
    updateBankStatus(bank.bank_id, courseId, newStatus)
      .then(() => setBanks(prev => prev.map(b => b.bank_id === bank.bank_id ? { ...b, status: newStatus } : b)))
      .catch(() => setError('Failed to update status'))
  }

  const filtered = filter === 'all' ? banks : banks.filter(b => b.status === filter)

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div className={styles.titleBlock}>
          <h1>Question Banks</h1>
          <p>Manage question banks for this course</p>
        </div>
        <button className={styles.primaryBtn} onClick={() => setShowForm(prev => !prev)}>
          + New Question Bank
        </button>
      </div>

      {showForm && (
        <div className={styles.form}>
          <form onSubmit={handleSubmit}>
            <input
              placeholder="Bank Name"
              value={form.bank_name}
              onChange={e => setForm(prev => ({ ...prev, bank_name: e.target.value }))}
              required
            />
            <input
              placeholder="Description (optional)"
              value={form.description}
              onChange={e => setForm(prev => ({ ...prev, description: e.target.value }))}
            />
            <div className={styles.formActions}>
              <button type="submit" className={styles.primaryBtn}>Create</button>
              <button type="button" className={styles.secondaryBtn} onClick={() => setShowForm(false)}>Cancel</button>
            </div>
          </form>
        </div>
      )}

      <div className={styles.filters}>
        {['all', 'active', 'archived'].map(f => (
          <button
            key={f}
            className={`${styles.filterBtn} ${filter === f ? styles.active : ''}`}
            onClick={() => setFilter(f)}
          >
            {f.charAt(0).toUpperCase() + f.slice(1)}
          </button>
        ))}
      </div>

      {filtered.length === 0 && <p className={styles.empty}>No question banks found.</p>}

      <div className={styles.grid}>
        {filtered.map(bank => (
          <div key={bank.bank_id} className={styles.card} onClick={() => navigate(`/banks/${bank.bank_id}`, { state: { bankName: bank.bank_name } })}>
            <div className={styles.cardTitle}>{bank.bank_name}</div>
            {bank.description && <div className={styles.cardDesc}>{bank.description}</div>}
            {bank.difficulty && <div className={styles.cardMeta}>Difficulty: {bank.difficulty}</div>}
            <div className={styles.cardFooter}>
              <span className={`${styles.badge} ${bank.status === 'active' ? styles.badgeActive : styles.badgeArchived}`}>
                {bank.status.charAt(0).toUpperCase() + bank.status.slice(1)}
              </span>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button className={styles.secondaryBtn} onClick={e => handleStatusToggle(e, bank)}>
                  {bank.status === 'active' ? 'Archive' : 'Activate'}
                </button>
                <button className={styles.dangerBtn} onClick={e => handleDelete(e, bank)}>
                  Delete
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
      {confirmDelete && (
        <div className={styles.overlay}>
          <div className={styles.dialog}>
            <h2>Delete Question Bank</h2>
            <p>Are you sure you want to delete "{confirmDelete.bank_name}"? This action cannot be undone.</p>
            <div className={styles.dialogActions}>
              <button className={styles.secondaryBtn} onClick={() => setConfirmDelete(null)}>Cancel</button>
              <button className={styles.dangerBtn} onClick={confirmDeleteBank}>Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
