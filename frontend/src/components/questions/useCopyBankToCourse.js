import { useState } from 'react'
import { duplicateQuestionBank } from '../../api/question_bank'

// Shared state machine behind the "copy this question bank into a course"
// modal, used by both QuestionBankDetailPage (copying the bank you're
// currently viewing) and QuestionBanksOverview (copying a bank picked from a
// list). The two call sites differ in which courses are eligible targets,
// how errors are formatted, whether the new name is validated client-side,
// and what happens after a successful copy -- all of that is passed in by
// the caller rather than hardcoded here, so this hook only owns the parts
// that were genuinely identical between the two pages.
export default function useCopyBankToCourse ({ fetchCourses, getErrorMessage, validateName, onSuccess }) {
  const [open, setOpen] = useState(false)
  const [bank, setBank] = useState(null)
  const [courses, setCourses] = useState([])
  const [targetCourseId, setTargetCourseId] = useState('')
  const [name, setName] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  function openModal (targetBank) {
    setBank(targetBank)
    setError('')
    setName('')
    setTargetCourseId('')
    setOpen(true)
    fetchCourses(targetBank)
      .then(setCourses)
      .catch(() => setCourses([]))
  }

  function closeModal () {
    if (submitting) return
    setOpen(false)
  }

  async function handleSubmit (event) {
    event.preventDefault()
    if (!bank || !targetCourseId || submitting) return

    if (validateName) {
      const nameError = name.trim() ? validateName(name) : ''
      if (nameError) {
        setError(nameError)
        return
      }
    }

    setSubmitting(true)
    setError('')

    try {
      const response = await duplicateQuestionBank(bank.bank_id, {
        targetCourseId: Number(targetCourseId),
        newName: name,
      })
      setOpen(false)
      onSuccess?.(response, { targetCourseId, bank })
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  return {
    open,
    bank,
    courses,
    targetCourseId,
    name,
    submitting,
    error,
    openModal,
    closeModal,
    setTargetCourseId,
    setName,
    handleSubmit,
  }
}
