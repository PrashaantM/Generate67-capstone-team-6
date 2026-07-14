import React from 'react'
import EmptyState from '../common/EmptyState'
import QuestionCard from './QuestionCard'
import styles from './QuestionBrowserPane.module.css'

export default function QuestionBrowserPane ({
  questions,
  selectedIds = [],
  onToggle,
  readOnly = false,
  title,
  description,
  emptyTitle,
  emptyDescription,
  toolbarActions,
  headingId = 'question-browser-heading',
}) {
  return (
    <section className={styles.pane} aria-labelledby={headingId}>
      <div className={styles.header}>
        <div>
          <h2 id={headingId}>{title}</h2>
          {description && <p>{description}</p>}
        </div>

        <div className={styles.headerRight}>
          <span className={styles.count}>
            {questions.length} {readOnly ? 'in pool' : 'available'}
            {!readOnly && ` · ${selectedIds.length} selected`}
          </span>
          {toolbarActions}
        </div>
      </div>

      {questions.length === 0 ? (
        <EmptyState title={emptyTitle} description={emptyDescription} />
      ) : (
        <div className={styles.grid}>
          {questions.map(question => (
            <QuestionCard
              key={question.question_id}
              question={question}
              readOnly={readOnly}
              selected={selectedIds.includes(question.question_id)}
              onToggle={() => onToggle && onToggle(question.question_id)}
            />
          ))}
        </div>
      )}
    </section>
  )
}
