import { useEffect, useMemo, useState } from 'react'
import { fetchQuestions } from '../api/client'

export default function useExamQuestionOptions (attachedQuestions) {
  const [optionsByBankId, setOptionsByBankId] = useState({})
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const bankIds = useMemo(
    () => [...new Set(attachedQuestions.map(question => question.bank_id))].sort(),
    [attachedQuestions]
  )

  useEffect(() => {
    if (bankIds.length === 0) return

    let active = true

    async function loadOptions () {
      setLoading(true)
      setError('')

      try {
        const responses = await Promise.all(
          bankIds.map(bankId => fetchQuestions(bankId))
        )

        if (!active) return

        const nextOptionsByBankId = {}
        bankIds.forEach((bankId, index) => {
          nextOptionsByBankId[bankId] = responses[index].data
        })
        setOptionsByBankId(nextOptionsByBankId)
      } catch (requestError) {
        if (active) setError('Unable to load answer options for review.')
      } finally {
        if (active) setLoading(false)
      }
    }

    loadOptions()

    return () => {
      active = false
    }
  }, [bankIds])

  const optionsByQuestionId = useMemo(() => {
    const map = new Map()
    Object.values(optionsByBankId).forEach(questions => {
      questions.forEach(question => {
        map.set(question.question_id, question.answer_options || [])
      })
    })
    return map
  }, [optionsByBankId])

  return { optionsByQuestionId, loading, error }
}
