import React from "react"
import { useState } from 'react'
import QuestionForm from '../components/questions/QuestionForm'
import styles from './QuestionBanks.module.css'

export default function QuestionBanks () {
  const [open, setOpen] = useState(false)

  function handleSave (data) {
    console.log('saved', data)
    setOpen(false)
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1>Question Banks</h1>

        <button
          type="button"
          className={styles.btn}
          onClick={() => setOpen(true)}
        >
          + Add Question
        </button>
      </div>

      {open && (
        <QuestionForm
          onSave={handleSave}
          onCancel={() => setOpen(false)}
        />
      )}
    </div>
  )
}