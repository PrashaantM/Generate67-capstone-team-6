import { useMemo, useState } from 'react'

const DEFAULT_FILTERS = {
  search: '',
  difficulty: '',
  topic: '',
  learningOutcome: '',
}

export default function useQuestionFilters (questions) {
  const [filters, setFilters] = useState(DEFAULT_FILTERS)

  const facets = useMemo(() => {
    const difficulties = new Set()
    const topics = new Set()
    const learningOutcomes = new Set()

    questions.forEach(question => {
      if (question.difficulty) difficulties.add(question.difficulty)
      if (question.topic) topics.add(question.topic)
      if (question.learning_outcome) learningOutcomes.add(question.learning_outcome)
    })

    return {
      difficulties: [...difficulties].sort(),
      topics: [...topics].sort(),
      learningOutcomes: [...learningOutcomes].sort(),
    }
  }, [questions])

  const filteredQuestions = useMemo(() => {
    const search = filters.search.trim().toLowerCase()

    return questions.filter(question => {
      if (search && !question.question_text.toLowerCase().includes(search)) {
        return false
      }
      if (filters.difficulty && question.difficulty !== filters.difficulty) {
        return false
      }
      if (filters.topic && question.topic !== filters.topic) {
        return false
      }
      if (filters.learningOutcome && question.learning_outcome !== filters.learningOutcome) {
        return false
      }
      return true
    })
  }, [questions, filters])

  function updateFilter (key, value) {
    setFilters(current => ({ ...current, [key]: value }))
  }

  function resetFilters () {
    setFilters(DEFAULT_FILTERS)
  }

  const hasActiveFilters = Object.values(filters).some(Boolean)

  return { filters, updateFilter, resetFilters, hasActiveFilters, facets, filteredQuestions }
}
