import { useCallback, useEffect, useState } from 'react'
import { fetchExamConstructionConfig, saveExamConstructionConfig } from '../api/client'
import { emptyDistribution } from '../components/exams/autoGenerationUtils'

const DEFAULT_CONFIG = {
  number_of_versions: 1,
  questions_per_exam: 10,
  shuffle_questions: true,
  shuffle_answers: true,
  difficulty_distribution: { easy: 3, medium: 5, hard: 2 },
}

export default function useExamConstructionConfig (examId) {
  const [config, setConfig] = useState(DEFAULT_CONFIG)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadConfig = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const response = await fetchExamConstructionConfig(examId)
      setConfig({
        number_of_versions: response.data.number_of_versions,
        questions_per_exam: response.data.questions_per_exam,
        shuffle_questions: response.data.shuffle_questions,
        shuffle_answers: response.data.shuffle_answers,
        difficulty_distribution: {
          ...emptyDistribution(),
          ...response.data.difficulty_distribution,
        },
      })
    } catch (requestError) {
      if (requestError.response?.status === 404) {
        setConfig(DEFAULT_CONFIG)
      } else {
        setError('Unable to load exam construction settings.')
      }
    } finally {
      setLoading(false)
    }
  }, [examId])

  useEffect(() => {
    loadConfig()
  }, [loadConfig])

  function updateField (field, value) {
    setConfig(current => ({ ...current, [field]: value }))
  }

  function updateDistribution (level, value) {
    setConfig(current => ({
      ...current,
      difficulty_distribution: {
        ...current.difficulty_distribution,
        [level]: Math.max(0, Number(value) || 0),
      },
    }))
  }

  function updateQuestionsPerExam (value) {
    const nextCount = Math.max(1, Number(value) || 1)
    setConfig(current => ({ ...current, questions_per_exam: nextCount }))
  }

  async function persistConfig () {
    await saveExamConstructionConfig(examId, config)
  }

  return {
    config,
    loading,
    error,
    updateField,
    updateDistribution,
    updateQuestionsPerExam,
    persistConfig,
    reloadConfig: loadConfig,
  }
}
