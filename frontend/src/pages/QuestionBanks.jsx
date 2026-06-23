import React from 'react'
import styles from './QuestionBanks.module.css'

export default function QuestionBanks () {
  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1>Question Banks</h1>
      </div>

      <p>
        Open a question bank to view and manage its questions.
      </p>
    </div>
  )
}
