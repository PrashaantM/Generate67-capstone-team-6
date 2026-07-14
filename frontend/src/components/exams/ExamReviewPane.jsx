import React, { useState } from 'react'
import EmptyState from '../common/EmptyState'
import Tabs from '../common/Tabs'
import useExamQuestionOptions from '../../hooks/useExamQuestionOptions'
import ReviewWarningsBanner from './ReviewWarningsBanner'
import styles from './ExamReviewPane.module.css'

const PREVIEW_MODE_OPTIONS = [
  { value: 'student', label: 'Student Preview' },
  { value: 'instructor', label: 'Instructor Preview' },
  { value: 'answerKey', label: 'Answer Key Preview' },
]

function optionLetter (index) {
  return String.fromCharCode(65 + index)
}

export default function ExamReviewPane ({ attachedQuestions, examInstructions }) {
  const [previewMode, setPreviewMode] = useState('student')
  const { optionsByQuestionId, loading, error } = useExamQuestionOptions(attachedQuestions)

  const sortedQuestions = [...attachedQuestions].sort(
    (left, right) => Number(left.question_number) - Number(right.question_number)
  )

  return (
    <section className={styles.pane} aria-labelledby="review-heading">
      <div className={styles.header}>
        <div>
          <h2 id="review-heading">Review Exam</h2>
          <p>Proofread the finished exam before generating.</p>
        </div>
        <Tabs
          value={previewMode}
          onChange={setPreviewMode}
          options={PREVIEW_MODE_OPTIONS}
          ariaLabel="Preview mode"
        />
      </div>

      <ReviewWarningsBanner
        attachedQuestions={attachedQuestions}
        examInstructions={examInstructions}
      />

      {attachedQuestions.length === 0 ? (
        <EmptyState
          title="Nothing to review yet"
          description="Add questions to the exam draft before reviewing."
        />
      ) : loading ? (
        <p className={styles.meta}>Loading answer options...</p>
      ) : error ? (
        <p className={styles.errorText} role="alert">{error}</p>
      ) : previewMode === 'answerKey' ? (
        <ol className={styles.answerKeyList}>
          {sortedQuestions.map(question => {
            const options = optionsByQuestionId.get(question.question_id) || []
            const correctLetters = options
              .map((option, index) => (option.is_correct ? optionLetter(index) : null))
              .filter(Boolean)
              .join(', ')

            return (
              <li key={question.exam_question_id}>
                <span className={styles.answerKeyNumber}>Q{question.question_number}</span>
                <span>{correctLetters || '—'}</span>
              </li>
            )
          })}
        </ol>
      ) : (
        <ol className={styles.questionList}>
          {sortedQuestions.map(question => {
            const options = optionsByQuestionId.get(question.question_id) || []

            return (
              <li key={question.exam_question_id} className={styles.questionCard}>
                <div className={styles.questionHeader}>
                  <span className={styles.number}>{question.question_number}</span>
                  <strong>{question.question_text}</strong>
                  <span className={styles.marks}>
                    {question.marks} marks{question.is_mandatory ? ' · Mandatory' : ''}
                  </span>
                </div>
                <ul className={styles.optionList}>
                  {options.map((option, index) => (
                    <li
                      key={option.answer_option_id}
                      className={
                        previewMode === 'instructor' && option.is_correct
                          ? styles.correctOption
                          : undefined
                      }
                    >
                      <span className={styles.optionLabel}>{optionLetter(index)}</span>
                      {option.option_text}
                      {previewMode === 'instructor' && option.is_correct && (
                        <span className={styles.correctBadge}> ✓ Correct</span>
                      )}
                    </li>
                  ))}
                </ul>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
