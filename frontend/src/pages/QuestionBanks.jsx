import React, { useEffect, useState} from 'react'
import { useParams } from 'react-router-dom'
import {
  fetchQuestionBanks,
  createQuestionBank
} from '../api/question_bank'
import styles from './QuestionBanks.module.css'

export default function QuestionBanks () {
  const { courseId } = useParams()
  const [banks, setBanks] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect (() => {
    fetchQuestionBanks(courseId)
    .then(res => setBanks(res.data))
    .catch(() => setError('Failed'))
    .finally(() => setLoading(false))
  }, [])

  if (loading) return <p>Loading...</p>
  if (error) return <p>{error}</p>

  return (
    <div className={styles.page}>
      
      <div className={styles.header}>
        {banks.map( bank => {
          return <div key={bank.bank_id}>{bank.bank_name}</div>
        })}
    </div>
    <p>Test</p>
    </div>
  )
}
