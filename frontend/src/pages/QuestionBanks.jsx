import React, { useEffect, useState} from 'react'
import { fetchQuestionBanks } from '../api/question_bank'
import styles from './QuestionBanks.module.css'

export default function QuestionBanks () {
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
      </div>
        {banks.map( bank => {
          return <div key={bank.bank_id}>{bank.bank_name}</div>
        })}
    </div>
  )
}
