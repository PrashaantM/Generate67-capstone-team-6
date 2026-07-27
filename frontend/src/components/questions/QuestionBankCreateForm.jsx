import React, { useState } from 'react'
import { createQuestionBank } from '../../api/question_bank'
import { getBackendErrorMessage } from '../../api/client'
import styles from '../../pages/QuestionBanks.module.css'
import { MAX_NAME_LENGTH, validateDisplayName } from '../../utils/nameValidation'

// Manual "+ New Question Bank" creation form. Shared by the course-scoped
// QuestionBanks page and the cross-course QuestionBanksOverview page so both
// stay pixel-for-pixel identical.
export default function QuestionBankCreateForm ({ courseId, offeringId, onCreated, onCancel }) {
  const [form, setForm] = useState({ bank_name: '', description: '' })
  const [formError, setFormError] = useState('')
  const [creating, setCreating] = useState(false)

  function handleSubmit (e) {
    e.preventDefault()
    const trimmed = form.bank_name.trim()
    const nameError = validateDisplayName(trimmed, 'Bank name')
    if (nameError) { setFormError(nameError); return }
    if (!courseId) { setFormError('Choose a course first.'); return }
    setFormError('')
    setCreating(true)
    createQuestionBank({
      course_id: Number(courseId),
      ...form,
      bank_name: trimmed,
      ...(offeringId ? { offering_id: Number(offeringId) } : {}),
    })
      .then(res => {
        setForm({ bank_name: '', description: '' })
        onCreated?.(res.data)
      })
      .catch(err => setFormError(getBackendErrorMessage(err, 'Failed to create question bank.')))
      .finally(() => setCreating(false))
  }

  return (
    <div className={styles.form}>
      <form onSubmit={handleSubmit}>
        <input
          placeholder="Bank Name"
          maxLength={MAX_NAME_LENGTH}
          value={form.bank_name}
          onChange={e => setForm(prev => ({ ...prev, bank_name: e.target.value }))}
          required
        />
        <input
          placeholder="Description (optional)"
          value={form.description}
          onChange={e => setForm(prev => ({ ...prev, description: e.target.value }))}
        />
        {formError && <p className={styles.fieldError} role="alert">{formError}</p>}
        <div className={styles.formActions}>
          <button type="submit" className={styles.primary} disabled={creating}>
            {creating ? 'Creating...' : 'Create'}
          </button>
          <button type="button" className={styles.secondary} disabled={creating} onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </div>
  )
}
