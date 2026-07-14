import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  autoGenerateExamQuestions,
  bulkAttachExamQuestions,
  deleteExamQuestion,
  fetchExamConstructionConfig,
  fetchExamQuestionPools,
  fetchPoolAvailability,
  getBackendErrorMessage,
  linkExamQuestionPool,
  previewExamSelection,
  saveExamConstructionConfig,
  unlinkExamQuestionPool,
  updateExam,
} from '../api/client'
import { fetchQuestionBanks } from '../api/question_bank'
import {
  DEFAULT_MARKS_BY_DIFFICULTY,
  DIFFICULTY_LEVELS,
  validateDistribution,
  validateMarksByDifficulty,
  emptyDistribution,
} from '../components/exams/autoGenerationUtils'

const DEFAULT_CONFIG = {
  number_of_versions: 1,
  questions_per_exam: 10,
  shuffle_questions: true,
  shuffle_answers: true,
  difficulty_distribution: { easy: 3, medium: 5, hard: 2 },
}

export default function useAutoGenerationPanel ({
  examId,
  courseId,
  availableQuestions,
  attachedQuestions,
  onGenerated,
  onError,
  disabled = false,
}) {
  const [config, setConfig] = useState(DEFAULT_CONFIG)
  const [marksByDifficulty, setMarksByDifficulty] = useState(DEFAULT_MARKS_BY_DIFFICULTY)
  const [linkedPools, setLinkedPools] = useState([])
  const [availableBanks, setAvailableBanks] = useState([])
  const [selectedBankId, setSelectedBankId] = useState('')
  const [availability, setAvailability] = useState(null)
  const [mandatoryQuestionIds, setMandatoryQuestionIds] = useState([])
  const [preview, setPreview] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [previewLoading, setPreviewLoading] = useState(false)

  const linkedBankIds = useMemo(
    () => new Set(linkedPools.map((pool) => pool.bank_id)),
    [linkedPools]
  )

  const poolQuestions = useMemo(
    () =>
      availableQuestions.filter((question) => linkedBankIds.has(question.bank_id)),
    [availableQuestions, linkedBankIds]
  )

  const mixedQuestionCount = useMemo(
    () =>
      poolQuestions.filter(
        (question) => !DIFFICULTY_LEVELS.includes(question.difficulty)
      ).length,
    [poolQuestions]
  )

  const banksById = useMemo(
    () => new Map(availableBanks.map((bank) => [bank.bank_id, bank])),
    [availableBanks]
  )

  const unlinkedBanks = useMemo(
    () => availableBanks.filter((bank) => !linkedBankIds.has(bank.bank_id)),
    [availableBanks, linkedBankIds]
  )

  const availableBankCounts = useMemo(
    () =>
      unlinkedBanks.reduce(
        (counts, bank) => {
          const level = DIFFICULTY_LEVELS.includes(bank.difficulty)
            ? bank.difficulty
            : 'mixed'
          counts[level] += 1
          return counts
        },
        { easy: 0, medium: 0, hard: 0, mixed: 0 }
      ),
    [unlinkedBanks]
  )

  const attachedMandatoryIds = useMemo(
    () =>
      attachedQuestions
        .filter((question) => question.is_mandatory)
        .map((question) => question.question_id),
    [attachedQuestions]
  )

  const nonMandatoryAttachedCount = useMemo(
    () => attachedQuestions.filter((question) => !question.is_mandatory).length,
    [attachedQuestions]
  )

  const configErrors = useMemo(
    () => validateDistribution(config.questions_per_exam, config.difficulty_distribution),
    [config]
  )

  const markErrors = useMemo(
    () => validateMarksByDifficulty(marksByDifficulty),
    [marksByDifficulty]
  )

  const refreshAvailability = useCallback(async () => {
    const response = await fetchPoolAvailability(examId)
    setAvailability(response.data)
  }, [examId])

  const loadPanelData = useCallback(async () => {
    setLoading(true)
    onError('')

    try {
      const [configResponse, poolsResponse, banksResponse] = await Promise.all([
        fetchExamConstructionConfig(examId).catch((error) => {
          if (error.response?.status === 404) {
            return { data: null }
          }
          throw error
        }),
        fetchExamQuestionPools(examId),
        courseId ? fetchQuestionBanks(courseId) : Promise.resolve({ data: [] }),
      ])

      if (configResponse.data) {
        setConfig({
          number_of_versions: configResponse.data.number_of_versions,
          questions_per_exam: configResponse.data.questions_per_exam,
          shuffle_questions: configResponse.data.shuffle_questions,
          shuffle_answers: configResponse.data.shuffle_answers,
          difficulty_distribution: {
            ...emptyDistribution(),
            ...configResponse.data.difficulty_distribution,
          },
        })
      } else {
        setConfig(DEFAULT_CONFIG)
      }

      setLinkedPools(poolsResponse.data)
      setAvailableBanks(banksResponse.data || [])
      await refreshAvailability()
    } catch (error) {
      onError(getBackendErrorMessage(error, 'Unable to load auto-generation settings.'))
    } finally {
      setLoading(false)
    }
  }, [courseId, examId, onError, refreshAvailability])

  useEffect(() => {
    setMandatoryQuestionIds(attachedMandatoryIds)
  }, [attachedMandatoryIds])

  useEffect(() => {
    loadPanelData()
  }, [loadPanelData])

  function updateDistribution (level, value) {
    setConfig((current) => ({
      ...current,
      difficulty_distribution: {
        ...current.difficulty_distribution,
        [level]: Math.max(0, Number(value) || 0),
      },
    }))
  }

  function updateQuestionsPerExam (value) {
    const nextCount = Math.max(1, Number(value) || 1)
    setConfig((current) => ({
      ...current,
      questions_per_exam: nextCount,
    }))
  }

  function updateMarks (level, value) {
    setMarksByDifficulty((current) => ({
      ...current,
      [level]: value,
    }))
  }

  function toggleMandatoryQuestion (questionId) {
    setMandatoryQuestionIds((current) =>
      current.includes(questionId)
        ? current.filter((id) => id !== questionId)
        : [...current, questionId]
    )
  }

  async function persistConfig () {
    await saveExamConstructionConfig(examId, config)
    await refreshAvailability()
  }

  async function syncMandatoryQuestions () {
    const desiredMandatoryIds = new Set(mandatoryQuestionIds)
    const currentlyMandatoryIds = new Set(attachedMandatoryIds)

    const toAttach = [...desiredMandatoryIds].filter(
      (questionId) => !currentlyMandatoryIds.has(questionId)
    )
    const toRemove = attachedQuestions.filter(
      (question) =>
        question.is_mandatory && !desiredMandatoryIds.has(question.question_id)
    )

    if (toAttach.length > 0) {
      const startNumber =
        attachedQuestions.reduce(
          (max, question) => Math.max(max, Number(question.question_number || 0)),
          0
        ) + 1

      await bulkAttachExamQuestions(examId, {
        questions: toAttach.map((questionId, index) => {
          const question = poolQuestions.find((item) => item.question_id === questionId)
          return {
            question_id: questionId,
            question_number: startNumber + index,
            marks: Number(marksByDifficulty[question?.difficulty] || 1),
            is_mandatory: true,
          }
        }),
      })
    }

    for (const question of toRemove) {
      await deleteExamQuestion(examId, question.exam_question_id)
    }
  }

  function buildGenerationPayload (clearExistingNonMandatory = false) {
    return {
      randomization_seed: null,
      clear_existing_non_mandatory: clearExistingNonMandatory,
      marks_by_difficulty: {
        easy: Number(marksByDifficulty.easy),
        medium: Number(marksByDifficulty.medium),
        hard: Number(marksByDifficulty.hard),
      },
    }
  }

  async function handleLinkPool () {
    if (!selectedBankId) return

    setBusy(true)
    onError('')

    try {
      await linkExamQuestionPool(examId, { bank_id: Number(selectedBankId) })
      setSelectedBankId('')
      await loadPanelData()
    } catch (error) {
      onError(getBackendErrorMessage(error, 'Unable to link question bank.'))
    } finally {
      setBusy(false)
    }
  }

  async function handleUnlinkPool (poolId) {
    setBusy(true)
    onError('')

    try {
      await unlinkExamQuestionPool(examId, poolId)
      await loadPanelData()
    } catch (error) {
      onError(getBackendErrorMessage(error, 'Unable to remove question bank.'))
    } finally {
      setBusy(false)
    }
  }

  async function handlePreview () {
    if (configErrors.length > 0 || markErrors.length > 0) {
      onError('Fix configuration errors before previewing.')
      return
    }

    if (linkedPools.length === 0) {
      onError('Link at least one question bank before previewing.')
      return
    }

    setPreviewLoading(true)
    setPreview(null)
    onError('')

    try {
      await persistConfig()
      await syncMandatoryQuestions()
      const response = await previewExamSelection(
        examId,
        buildGenerationPayload(false)
      )
      setPreview(response.data)
    } catch (error) {
      onError(getBackendErrorMessage(error, 'Unable to preview question selection.'))
    } finally {
      setPreviewLoading(false)
    }
  }

  async function handleGenerate ({ clearExistingNonMandatory = false } = {}) {
    if (configErrors.length > 0 || markErrors.length > 0) {
      onError('Fix configuration errors before generating.')
      return false
    }

    if (linkedPools.length === 0) {
      onError('Link at least one question bank before generating.')
      return false
    }

    setBusy(true)
    onError('')

    try {
      await persistConfig()
      await syncMandatoryQuestions()
      const response = await autoGenerateExamQuestions(
        examId,
        buildGenerationPayload(clearExistingNonMandatory)
      )

      await updateExam(examId, {
        total_marks: response.data.total_marks,
      })

      setPreview(null)
      onGenerated(response.data)
      return true
    } catch (error) {
      onError(getBackendErrorMessage(error, 'Unable to auto-generate exam questions.'))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function handlePreviewConfirm () {
    if (nonMandatoryAttachedCount > 0) {
      const confirmed = window.confirm(
        `This exam already has ${nonMandatoryAttachedCount} non-mandatory question(s). Replace them with a new auto-generated set?`
      )
      if (!confirmed) return
      await handleGenerate({ clearExistingNonMandatory: true })
      return
    }

    await handleGenerate()
  }

  return {
    loading,
    busy,
    previewLoading,
    disabled,
    config,
    marksByDifficulty,
    linkedPools,
    availableBanks,
    selectedBankId,
    setSelectedBankId,
    availability,
    mandatoryQuestionIds,
    preview,
    setPreview,
    poolQuestions,
    mixedQuestionCount,
    banksById,
    unlinkedBanks,
    availableBankCounts,
    nonMandatoryAttachedCount,
    configErrors,
    markErrors,
    updateDistribution,
    updateQuestionsPerExam,
    updateMarks,
    toggleMandatoryQuestion,
    handleLinkPool,
    handleUnlinkPool,
    handlePreview,
    handleGenerate,
    handlePreviewConfirm,
  }
}
