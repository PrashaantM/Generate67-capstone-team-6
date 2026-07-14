import React from 'react'
import styles from './QuestionCard.module.css'

function joinClasses (...classes) {
  return classes.filter(Boolean).join(' ')
}

export default function QuestionCard ({ question, selected = false, onToggle, readOnly = false }) {
  const body = (
    <span className={styles.body}>
      <strong className={styles.text}>{question.question_text}</strong>
      <span className={styles.metadata}>
        {question.bank_name}
        {question.difficulty ? ` · ${question.difficulty}` : ''}
        {question.topic ? ` · ${question.topic}` : ''}
      </span>
      <span className={styles.metadata}>
        {question.option_count} options
        {question.usage_count > 0 && (
          <span className={styles.usedTag}>
            Used {question.usage_count}x
          </span>
        )}
      </span>
    </span>
  )

  if (readOnly) {
    return <div className={styles.card}>{body}</div>
  }

  return (
    <label
      className={joinClasses(styles.card, styles.selectable, selected && styles.selected)}
    >
      <input type="checkbox" checked={selected} onChange={onToggle} />
      {body}
    </label>
  )
}
