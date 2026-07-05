import React, { useEffect, useState} from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  fetchQuestionBanks,
  createQuestionBank
} from '../api/question_bank'
import styles from './QuestionBanks.module.css'

export default function QuestionBanks () {
  const { courseId } = useParams()
  const navigate = useNavigate()
  const [banks, setBanks] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ bank_name: '', description: '' })

  useEffect (() => {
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

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <button onClick={() => setShowForm(prev => !prev)}>+ New Question Bank</button>

        {showForm && (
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
            <button type="submit">Create</button>
            <button type="button" onClick={() => setShowForm(false)}>Cancel</button>
          </form>
        )}

        {banks.map(bank => (
          <div key={bank.bank_id} onClick={() => navigate(`/banks/${bank.bank_id}`)} style={{ cursor: 'pointer' }}>
            {bank.bank_name}
          </div>
        ))}
      </div>
    </div>
  )
}
