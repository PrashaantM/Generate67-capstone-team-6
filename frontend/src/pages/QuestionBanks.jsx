import { useState } from 'react'
import styles from './QuestionBanks.module.css'

export default function QuestionBanks () {
  const [open, setOpen] = useState(false)   // modal placeholder

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1>Question Banks</h1>
        <button className={styles.btn} onClick={() => setOpen(true)}>
          + Add Question
        </button>
      </div>

      {open && (
        <p style={{ marginTop: '2rem' }}>
          (Question form modal will appear here in Step 3)
        </p>
      )}
    </div>
  )
}