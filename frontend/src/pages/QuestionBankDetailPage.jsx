import React, { useCallback, useEffect, useRef, useState } from 'react'
import { NavLink, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  archiveQuestion,
  createQuestion,
  fetchQuestions,
  importQuestionsCsv,
  updateQuestion,
} from '../api/client'
import { duplicateQuestionBank, fetchQuestionBank } from '../api/question_bank'
import { fetchCourseOfferings, fetchCourses } from '../api/courses'
import QuestionForm from '../components/questions/QuestionForm'
import QuestionTags from '../components/questions/QuestionTags'
import { useSetPageMeta } from '../components/Layout'
import styles from './QuestionBankDetailPage.module.css'

function getErrorMessage (error) {
  const detail = error.response?.data?.detail

  if (typeof detail === 'string') {
    return detail
  }

  if (Array.isArray(detail)) {
    return detail
      .map(item => item.msg || item.message)
      .filter(Boolean)
      .join(' ')
  }

  return 'Unable to complete the request. Please try again.'
}

function toApiPayload (formData) {
  return {
    question_text: formData.prompt,
    difficulty: formData.difficulty || null,
    topic: formData.topic || null,
    learning_outcome: formData.outcome || null,
    status: formData.status,
    answer_options: formData.options.map(option => ({
      option_text: option,
    })),
    correct_option_indices: formData.correct,
  }
}

function toFormValues (question) {
  return {
    questionId: question.question_id,
    prompt: question.question_text,
    options: question.answer_options.map(option => option.option_text),
    correct: question.answer_options.reduce(
      (indices, option, index) =>
        option.is_correct ? [...indices, index] : indices,
      []
    ),
    difficulty: question.difficulty || '',
    topic: question.topic || '',
    outcome: question.learning_outcome || '',
    status: question.status,
  }
}

export default function QuestionBankDetailPage () {
  const { bankId } = useParams()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const offeringId = searchParams.get('offering')
  const [bank, setBank] = useState(null)
  const [offering, setOffering] = useState(null)
  const [questions, setQuestions] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [editingQuestion, setEditingQuestion] = useState(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [importing, setImporting] = useState(false)
  const [importErrors, setImportErrors] = useState([])
  const fileInputRef = useRef(null)
  const [duplicateOpen, setDuplicateOpen] = useState(false)
  const [duplicateName, setDuplicateName] = useState('')
  const [duplicateCourseId, setDuplicateCourseId] = useState('')
  const [duplicateCourses, setDuplicateCourses] = useState([])
  const [duplicating, setDuplicating] = useState(false)
  const [duplicateNameError, setDuplicateNameError] = useState('')
  const [duplicateError, setDuplicateError] = useState('')

  const validBankId = /^\d+$/.test(bankId || '')
  const bankName = bank?.bank_name ?? `Question Bank ${bankId}`
  // Hide owner-only controls until the bank has actually loaded, instead of assuming ownership.
  const isOwner = !validBankId || (bank != null && bank.is_owner !== false)

  useSetPageMeta({ hideSidebar: true })

  useEffect(() => {
    if (!validBankId) return
    fetchQuestionBank(bankId)
      .then((res) => setBank(res.data))
      .catch(() => setBank(null))
  }, [bankId, validBankId])

  useEffect(() => {
    if (!bank || !offeringId) {
      setOffering(null)
      return
    }
    fetchCourseOfferings(bank.course_id)
      .then((res) => {
        const match = res.data.find(
          (o) => String(o.offering_id) === String(offeringId)
        )
        setOffering(match ?? null)
      })
      .catch(() => setOffering(null))
  }, [bank, offeringId])

  const loadQuestions = useCallback(async () => {
    if (!validBankId) {
      setError('Invalid question bank ID.')
      setLoading(false)
      return
    }

    setLoading(true)
    setError('')

    try {
      const response = await fetchQuestions(bankId)
      setQuestions(response.data)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }, [bankId, validBankId])

  useEffect(() => {
    loadQuestions()
  }, [loadQuestions])

  function openCreateForm () {
    setEditingQuestion(null)
    setError('')
    setSuccess('')
    setImportErrors([])
    setFormOpen(true)
  }

  function openEditForm (question) {
    setEditingQuestion(question)
    setError('')
    setSuccess('')
    setImportErrors([])
    setFormOpen(true)
  }

  function closeForm () {
    if (saving) return
    setFormOpen(false)
    setEditingQuestion(null)
    setError('')
  }

  async function handleSave (formData) {
    if (saving) return

    setSaving(true)
    setError('')
    setSuccess('')

    try {
      const payload = toApiPayload(formData)

      if (editingQuestion) {
        await updateQuestion(
          bankId,
          editingQuestion.question_id,
          payload
        )
        setSuccess('Question updated successfully.')
      } else {
        await createQuestion(bankId, payload)
        setSuccess('Question created successfully.')
      }

      setFormOpen(false)
      setEditingQuestion(null)
      await loadQuestions()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSaving(false)
    }
  }

  async function handleArchive (question) {
    const confirmed = window.confirm(
      'Archive this question? It will be removed from the active list.'
    )

    if (!confirmed) return

    setError('')
    setSuccess('')
    setImportErrors([])

    try {
      await archiveQuestion(bankId, question.question_id)
      setSuccess('Question archived successfully.')
      await loadQuestions()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  function openImportPicker () {
    setImportErrors([])
    setError('')
    setSuccess('')
    fileInputRef.current?.click()
  }

  async function handleFileSelected (event) {
    const file = event.target.files?.[0]
    event.target.value = ''

    if (!file) {
      setImportErrors([{ row: 0, message: 'Choose a CSV file first.' }])
      return
    }

    setImporting(true)
    setImportErrors([])
    setError('')
    setSuccess('')

    try {
      const result = await importQuestionsCsv(bankId, file)
      setSuccess(`Imported ${result.added} question(s).`)
      await loadQuestions()
    } catch (requestError) {
      const data = requestError.response?.data
      const detail = data?.detail
      const status = requestError.response?.status

      if (status === 404 && detail === 'Question bank not found') {
        setError(
          'Question bank not found. Use a valid bank ID (for example /banks/1 after seed data exists).'
        )
        return
      }

      if (data?.errors?.length) {
        setImportErrors(data.errors)
      } else if (detail?.errors?.length) {
        setImportErrors(detail.errors)
      } else if (typeof detail === 'string') {
        setImportErrors([{ row: 0, message: detail }])
      } else {
        setImportErrors([{ row: 0, message: 'Question import failed.' }])
      }
    } finally {
      setImporting(false)
    }
  }

  function openDuplicateDialog () {
    setDuplicateName(`${bankName} (Copy)`)
    setDuplicateCourseId('')
    setDuplicateNameError('')
    setDuplicateError('')
    setDuplicateOpen(true)
    fetchCourses()
      .then(res => setDuplicateCourses(res.data.filter(course => course.status === 'active')))
      .catch(() => setDuplicateCourses([]))
  }

  function closeDuplicateDialog () {
    if (duplicating) return
    setDuplicateOpen(false)
  }

  async function handleDuplicateSubmit (event) {
    event.preventDefault()
    if (duplicating || !duplicateCourseId) return

    setDuplicating(true)
    setDuplicateNameError('')
    setDuplicateError('')

    try {
      const response = await duplicateQuestionBank(bankId, {
        new_name: duplicateName,
        target_course_id: Number(duplicateCourseId),
      })
      setDuplicateOpen(false)
      navigate(`/banks/${response.data.bank_id}`)
    } catch (requestError) {
      const message = getErrorMessage(requestError)
      if (requestError.response?.status === 409) {
        setDuplicateNameError(message)
      } else {
        setDuplicateError(message)
      }
    } finally {
      setDuplicating(false)
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <nav className={styles.breadcrumb} aria-label="Breadcrumb">
            <NavLink to="/courses" className={styles.breadcrumbLink}>
              Courses
            </NavLink>
            {bank && offering && (
              <>
                <span className={styles.breadcrumbSeparator}>{'>'}</span>
                <NavLink
                  to={`/courses/${bank.course_id}?offering=${offering.offering_id}`}
                  className={styles.breadcrumbLink}
                >
                  {offering.term} {offering.year} · Section {offering.section}
                </NavLink>
              </>
            )}
            {bank && (
              <>
                <span className={styles.breadcrumbSeparator}>{'>'}</span>
                <NavLink
                  to={`/courses/${bank.course_id}/banks${offeringId ? `?offeringId=${offeringId}` : ''}`}
                  className={styles.breadcrumbLink}
                >
                  Question Banks
                </NavLink>
              </>
            )}
            <span className={styles.breadcrumbSeparator}>{'>'}</span>
            <span className={styles.breadcrumbCurrent}>{bankName}</span>
          </nav>
          <h1>{bankName}</h1>
        </div>

        {!formOpen && (
          <div className={styles.headerActions}>
            {isOwner && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  aria-label="question import file"
                  className={styles.hiddenFileInput}
                  disabled={!validBankId || importing}
                  onChange={handleFileSelected}
                />
                <button
                  type="button"
                  className={styles.secondary}
                  onClick={openImportPicker}
                  disabled={!validBankId || importing || saving}
                >
                  {importing ? 'Importing…' : 'Import Question'}
                </button>
                <span className={styles.importHint}>
                  Supports CSV
                </span>
                <button
                  type="button"
                  className={styles.primary}
                  onClick={openCreateForm}
                  disabled={!validBankId || saving || importing}
                >
                  Create Question
                </button>
              </>
            )}
            <button
              type="button"
              className={styles.secondary}
              onClick={openDuplicateDialog}
              disabled={!validBankId}
            >
              Duplicate
            </button>
          </div>
        )}
      </div>

      {!isOwner && bank && (
        <p className={styles.readOnlyBanner} role="status">
          This question bank belongs to the course "{bank.course_name}" and is read-only.
        </p>
      )}

      {success && (
        <p className={styles.success} role="status">
          {success}
        </p>
      )}

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      {!formOpen && importErrors.length > 0 && (
        <div className={styles.importError} role="alert">
          <strong>Import validation failed:</strong>
          <ul className={styles.errorList}>
            {importErrors.map((importError) => (
              <li key={`${importError.row}-${importError.message}`}>
                {importError.row > 0 ? `Row ${importError.row}: ` : ''}
                {importError.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {formOpen && (
        <div className={styles.formSection}>
          {saving && (
            <p className={styles.saving} role="status">
              Saving question...
            </p>
          )}

          <QuestionForm
            key={
              editingQuestion
                ? `edit-${editingQuestion.question_id}`
                : 'create'
            }
            initial={
              editingQuestion
                ? toFormValues(editingQuestion)
                : null
            }
            onSave={handleSave}
            onCancel={closeForm}
          />
        </div>
      )}

      {!formOpen && loading && (
        <p className={styles.message}>Loading questions...</p>
      )}

      {!formOpen && !loading && !error && questions.length === 0 && (
        <div className={styles.empty}>
          <h2>No questions yet</h2>
          <p>Create a question or import questions from a CSV file.</p>
        </div>
      )}

      {!formOpen && !loading && questions.length > 0 && (
        <div className={styles.questionList}>
          {questions.map((question, index) => (
            <article
              key={question.question_id}
              className={styles.question}
            >
              <div className={styles.questionHeader}>
                <div>
                  <span className={styles.status}>
                    {question.status}
                  </span>
                  {question.difficulty && (
                    <span className={styles.metadata}>
                      {question.difficulty}
                    </span>
                  )}
                  {question.topic && (
                    <span className={styles.metadata}>
                      {question.topic}
                    </span>
                  )}
                </div>

                {isOwner && (
                  <div className={styles.actions}>
                    <button
                      type="button"
                      className={styles.secondary}
                      onClick={() => openEditForm(question)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className={styles.danger}
                      onClick={() => handleArchive(question)}
                    >
                      Archive
                    </button>
                  </div>
                )}
              </div>

              <h2 className={styles.questionText}>
                <span className={styles.questionNumber}>
                  Q{index + 1}
                </span>
                <span>{question.question_text}</span>
              </h2>

              <ol className={styles.options} type="A">
                {question.answer_options.map(option => (
                  <li
                    key={option.answer_option_id}
                    className={
                      option.is_correct ? styles.correct : undefined
                    }
                  >
                    {option.option_text}
                    {option.is_correct && ' (correct)'}
                  </li>
                ))}
              </ol>

              {question.learning_outcome && (
                <p className={styles.outcome}>
                  Learning outcome: {question.learning_outcome}
                </p>
              )}

              <QuestionTags
                bankId={bankId}
                questionId={question.question_id}
                tags={question.tags || []}
                readOnly={!isOwner}
                onTagsChange={newTags => {
                  setQuestions(current =>
                    current.map(q =>
                      q.question_id === question.question_id
                        ? { ...q, tags: newTags }
                        : q
                    )
                  )
                }}
              />
            </article>
          ))}
        </div>
      )}

      {duplicateOpen && (
        <div className={styles.overlay}>
          <div className={styles.dialog}>
            <h2>Duplicate Question Bank</h2>
            <form onSubmit={handleDuplicateSubmit}>
              <label htmlFor="duplicate-name">New bank name</label>
              <input
                id="duplicate-name"
                type="text"
                value={duplicateName}
                onChange={event => setDuplicateName(event.target.value)}
                disabled={duplicating}
              />
              {duplicateNameError && (
                <p className={styles.fieldError}>{duplicateNameError}</p>
              )}

              <label htmlFor="duplicate-course">Target course</label>
              <select
                id="duplicate-course"
                value={duplicateCourseId}
                onChange={event => setDuplicateCourseId(event.target.value)}
                disabled={duplicating}
              >
                <option value="">Select a course</option>
                {duplicateCourses.map(course => (
                  <option key={course.course_id} value={course.course_id}>
                    {course.course_name}
                  </option>
                ))}
              </select>

              {duplicateError && (
                <p className={styles.error} role="alert">{duplicateError}</p>
              )}

              <div className={styles.dialogActions}>
                <button
                  type="button"
                  className={styles.secondary}
                  onClick={closeDuplicateDialog}
                  disabled={duplicating}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={styles.primary}
                  disabled={duplicating || !duplicateCourseId}
                >
                  {duplicating ? 'Duplicating...' : 'Duplicate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
