import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
} from '../../api/client'
import { fetchOfferingBanks } from '../../api/question_bank'
import DifficultyDistributionConfig from './DifficultyDistributionConfig'
import GenerationPreviewModal from './GenerationPreviewModal'
import MandatoryQuestionsSelector from './MandatoryQuestionsSelector'
import {
  DEFAULT_MARKS_BY_DIFFICULTY,
  distributionTotal,
  emptyDistribution,
  isIncludedQuestion,
  validateDistribution,
  validateMarksByDifficulty,
} from './autoGenerationUtils'
import styles from './ExamAutoGenerationPanel.module.css'

const DEFAULT_CONFIG = {
  number_of_versions: 1,
  questions_per_exam: 10,
  shuffle_questions: true,
  shuffle_answers: true,
  shuffle_strategy: 'both',
  randomization_seed: null,
  difficulty_distribution: { easy: 3, medium: 5, hard: 2 },
}

const DIFFICULTY_LEVELS = ['easy', 'medium', 'hard']

function hasSavedConstructionConfig(config) {
  return Number(config?.questions_per_exam) > 0 &&
    distributionTotal(config?.difficulty_distribution || {}) > 0
}

function formatDifficultyList(levels) {
  if (levels.length === 1) return levels[0]
  if (levels.length === 2) return `${levels[0]} and ${levels[1]}`
  return `${levels.slice(0, -1).join(', ')}, and ${levels.at(-1)}`
}

function getAvailabilityErrorGuidance(message) {
  if (!message.startsWith('Insufficient questions for difficulty distribution')) {
    return message
  }

  const shortages = [...message.matchAll(/need (\d+) more (easy|medium|hard)/g)]
    .map(match => ({ count: Number(match[1]), level: match[2] }))
  if (shortages.length === 0) return message

  const shortageList = formatDifficultyList(
    shortages.map(({ count, level }) => `${count} more ${level}`)
  )
  const levels = shortages.map(({ level }) => level)
  const difficultyList = formatDifficultyList(levels)
  const countLabel = levels.length === 1 ? 'this count' : 'these counts'
  return `Not enough questions: need ${shortageList}. Reduce ${countLabel} in Generation Configuration or link banks with more ${difficultyList} questions.`
}

function getNoSpareQuestionWarning(warnings = []) {
  const levels = warnings.flatMap((message) => {
    const match = message.match(/^Using all \d+ available (easy|medium|hard) questions/)
    return match ? [match[1]] : []
  })

  if (levels.length === 0) return null
  return `No spare ${formatDifficultyList(levels)} questions — variants will reuse the same ones.`
}

export default function ExamAutoGenerationPanel({
  examId,
  offeringId,
  selectedBankId,
  availableQuestions,
  attachedQuestions,
  onGenerated,
  onError,
  targetTotalMarks = 0,
  disabled = false,
}) {
  const [config, setConfig] = useState(DEFAULT_CONFIG)
  const [marksByDifficulty, setMarksByDifficulty] = useState(DEFAULT_MARKS_BY_DIFFICULTY)
  const [linkedPools, setLinkedPools] = useState([])
  const [availableBanks, setAvailableBanks] = useState([])
  const [availability, setAvailability] = useState(null)
  const [mandatoryQuestionIds, setMandatoryQuestionIds] = useState([])
  const [preview, setPreview] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [checkingAvailability, setCheckingAvailability] = useState(false)
  const [configNeedsSaving, setConfigNeedsSaving] = useState(true)
  const availabilityUpdateQueue = useRef(Promise.resolve())
  const hasUserEditedConfigRef = useRef(false)

  const linkedBankIds = useMemo(
    () => new Set(linkedPools.map((pool) => pool.bank_id)),
    [linkedPools]
  )

  const poolQuestions = useMemo(
    () =>
      availableQuestions.filter((question) => linkedBankIds.has(question.bank_id)),
    [availableQuestions, linkedBankIds]
  )

  const banksById = useMemo(
    () => new Map(availableBanks.map((bank) => [bank.bank_id, bank])),
    [availableBanks]
  )

  const noSpareQuestionWarning = useMemo(
    () => getNoSpareQuestionWarning(availability?.warnings),
    [availability]
  )

  const otherAvailabilityWarnings = useMemo(
    () => (availability?.warnings || []).filter(
      (message) => !message.startsWith('Using all ')
    ),
    [availability]
  )

  // Excluded questions are filtered out here to match the backend's own
  // mandatory-question semantics (an excluded question never counts as
  // "mandatory" for auto-generation, even if the flag is still set on it) —
  // otherwise re-syncing mandatory questions after opening this panel could
  // delete an excluded-but-still-flagged-mandatory row that the user never
  // asked to remove.
  const attachedMandatoryIds = useMemo(
    () =>
      attachedQuestions
        .filter((question) => question.is_mandatory && isIncludedQuestion(question))
        .map((question) => question.question_id),
    [attachedQuestions]
  )

  const nonMandatoryAttachedCount = useMemo(
    () => attachedQuestions.filter((question) => !question.is_mandatory && isIncludedQuestion(question)).length,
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

  const calculatedTotalMarks = useMemo(
    () => DIFFICULTY_LEVELS.reduce(
      (sum, level) =>
        sum +
        Number(config.difficulty_distribution[level] || 0) *
          Number(marksByDifficulty[level] || 0),
      0
    ),
    [config.difficulty_distribution, marksByDifficulty]
  )

  const targetMarksSatisfied =
    Number(targetTotalMarks) <= 0 || calculatedTotalMarks === Number(targetTotalMarks)

  const refreshAvailability = useCallback(async () => {
    const response = await fetchPoolAvailability(examId)
    setAvailability(response.data)
    return response.data
  }, [examId])

  async function refreshPoolsAfterChange() {
    const poolsResponse = await fetchExamQuestionPools(examId)
    setLinkedPools(poolsResponse.data)

    if (configNeedsSaving) {
      setAvailability(null)
      return
    }

    await refreshAvailability()
  }

  async function showGenerationError(error, fallback) {
    const message = getBackendErrorMessage(error, fallback)
    if (message.startsWith('Insufficient questions for difficulty distribution')) {
      try {
        await refreshAvailability()
        onError('Fix the shortage shown in Question Availability before continuing.')
        return
      } catch {
        // Fall through to the page-level error if availability cannot refresh.
      }
    }
    onError(message)
  }

  const loadPanelData = useCallback(async () => {
    setLoading(true)
    onError('')

    try {
      const [configResponse, poolsResponse, banks] = await Promise.all([
        fetchExamConstructionConfig(examId),
        fetchExamQuestionPools(examId),
        offeringId ? fetchOfferingBanks(offeringId, { status: 'active' }) : Promise.resolve([]),
      ])

      const savedConfig = configResponse.data
      const hasSavedConfig = hasSavedConstructionConfig(savedConfig)

      if (hasSavedConfig) {
        setConfig({
          number_of_versions: savedConfig.number_of_versions,
          questions_per_exam: savedConfig.questions_per_exam,
          shuffle_questions: savedConfig.shuffle_questions,
          shuffle_answers: savedConfig.shuffle_answers,
          shuffle_strategy: savedConfig.shuffle_strategy,
          randomization_seed: savedConfig.randomization_seed,
          difficulty_distribution: {
            ...emptyDistribution(),
            ...savedConfig.difficulty_distribution,
          },
        })
        setConfigNeedsSaving(false)
      } else {
        setConfig(DEFAULT_CONFIG)
        setConfigNeedsSaving(true)
      }

      setLinkedPools(poolsResponse.data)
      setAvailableBanks(banks || [])
      if (hasSavedConfig) {
        await refreshAvailability()
      } else {
        setAvailability(null)
      }
    } catch (error) {
      onError(getBackendErrorMessage(error, 'Unable to load auto-generation settings.'))
    } finally {
      setLoading(false)
    }
  }, [offeringId, examId, onError, refreshAvailability])

  useEffect(() => {
    setMandatoryQuestionIds(attachedMandatoryIds)
  }, [attachedMandatoryIds])

  useEffect(() => {
    loadPanelData()
  }, [loadPanelData])

  // Link whichever bank is picked in the "Choose your Question Bank"
  // dropdown shared with Manual Selection, in addition to any pools already
  // linked — an instructor can pool several banks together (e.g. to satisfy
  // a difficulty distribution no single bank can meet on its own), so
  // switching the dropdown must never silently unlink an existing pool.
  // Removing a pool is a separate, explicit action (see handleUnlinkPool).
  useEffect(() => {
    if (loading || !selectedBankId) return undefined

    const numericBankId = Number(selectedBankId)
    const alreadyLinked = linkedPools.some((pool) => pool.bank_id === numericBankId)

    if (alreadyLinked) return undefined

    let cancelled = false

    async function linkSelectedBank() {
      setBusy(true)
      onError('')
      try {
        await linkExamQuestionPool(examId, { bank_id: numericBankId })
        if (!cancelled) await refreshPoolsAfterChange()
      } catch (error) {
        if (!cancelled) onError(getBackendErrorMessage(error, 'Unable to link the selected question bank.'))
      } finally {
        if (!cancelled) setBusy(false)
      }
    }

    linkSelectedBank()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBankId, loading])

  async function handleUnlinkPool(poolId) {
    setBusy(true)
    onError('')
    try {
      await unlinkExamQuestionPool(examId, poolId)
      await refreshPoolsAfterChange()
    } catch (error) {
      onError(getBackendErrorMessage(error, 'Unable to unlink the question bank.'))
    } finally {
      setBusy(false)
    }
  }

  // A different bank's config has never been touched by the user, so the
  // premature-error suppression below should apply again after switching.
  useEffect(() => {
    hasUserEditedConfigRef.current = false
  }, [selectedBankId])

  useEffect(() => {
    if (
      loading ||
      disabled ||
      !configNeedsSaving ||
      linkedPools.length === 0 ||
      configErrors.length > 0
    ) {
      return undefined
    }

    let cancelled = false
    const timer = window.setTimeout(() => {
      setCheckingAvailability(true)
      onError('')

      const updateAvailability = async () => {
        if (cancelled) return

        try {
          await saveExamConstructionConfig(examId, config)
          if (cancelled) return

          const response = await fetchPoolAvailability(examId)
          if (cancelled) return

          setAvailability(response.data)
          setConfigNeedsSaving(false)
          // Only surface a blocking error banner once the user has actually
          // touched the configuration — the very first automatic check (run
          // against untouched defaults right after a bank links) shouldn't
          // greet the user with an error before they've done anything.
          if (!response.data.is_valid && hasUserEditedConfigRef.current) {
            onError('Fix the shortage shown in Question Availability before continuing.')
          }
        } catch (error) {
          if (!cancelled) {
            onError(getBackendErrorMessage(error, 'Unable to update question availability.'))
          }
        } finally {
          if (!cancelled) setCheckingAvailability(false)
        }
      }

      availabilityUpdateQueue.current = availabilityUpdateQueue.current
        .catch(() => undefined)
        .then(updateAvailability)
    }, 300)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [
    config,
    configErrors.length,
    configNeedsSaving,
    disabled,
    examId,
    linkedPools.length,
    loading,
    onError,
  ])

  function updateDistribution(level, value) {
    hasUserEditedConfigRef.current = true
    setConfigNeedsSaving(true)
    setAvailability(null)
    setConfig((current) => ({
      ...current,
      difficulty_distribution: {
        ...current.difficulty_distribution,
        [level]: Math.max(0, Number(value) || 0),
      },
    }))
  }

  function updateQuestionsPerExam(value) {
    hasUserEditedConfigRef.current = true
    const nextCount = Math.max(1, Number(value) || 1)
    setConfigNeedsSaving(true)
    setAvailability(null)
    setConfig((current) => ({
      ...current,
      questions_per_exam: nextCount,
    }))
  }

  function updateMarks(level, value) {
    setMarksByDifficulty((current) => ({
      ...current,
      [level]: value,
    }))
  }

  function toggleMandatoryQuestion(questionId) {
    setMandatoryQuestionIds((current) =>
      current.includes(questionId)
        ? current.filter((id) => id !== questionId)
        : [...current, questionId]
    )
  }

  async function persistConfig() {
    await saveExamConstructionConfig(examId, config)
    const nextAvailability = await refreshAvailability()
    setConfigNeedsSaving(false)
    return nextAvailability
  }

  async function syncMandatoryQuestions() {
    const desiredMandatoryIds = new Set(mandatoryQuestionIds)
    const currentlyMandatoryIds = new Set(attachedMandatoryIds)

    const toAttach = [...desiredMandatoryIds].filter(
      (questionId) => !currentlyMandatoryIds.has(questionId)
    )
    const toRemove = attachedQuestions.filter(
      (question) =>
        question.is_mandatory && isIncludedQuestion(question) && !desiredMandatoryIds.has(question.question_id)
    )

    if (toAttach.length > 0) {
      // Use every attached row here, excluded ones included: the backend's
      // per-exam question_number uniqueness constraint doesn't care whether
      // a row is excluded, so the new numbers must clear the highest number
      // in use by any row, not just the ones currently shown as included.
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

  function buildGenerationPayload(clearExistingNonMandatory = false) {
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

  async function handlePreview() {
    if (configErrors.length > 0 || markErrors.length > 0) {
      onError('Fix configuration errors before previewing.')
      return
    }

    if (linkedPools.length === 0) {
      onError('Link at least one question bank before previewing.')
      return
    }

    if (configNeedsSaving || availability?.is_valid !== true) {
      onError('Wait for Question Availability to update and fix any shortage before previewing.')
      return
    }

    setPreviewLoading(true)
    setPreview(null)
    onError('')

    try {
      const latestAvailability = await persistConfig()
      if (!latestAvailability.is_valid) {
        onError('Fix the shortage shown in Question Availability before continuing.')
        return
      }
      await syncMandatoryQuestions()
      const response = await previewExamSelection(
        examId,
        buildGenerationPayload(false)
      )
      setPreview(response.data)
    } catch (error) {
      await showGenerationError(error, 'Unable to preview question selection.')
    } finally {
      setPreviewLoading(false)
    }
  }

  async function handleGenerate({ clearExistingNonMandatory = false } = {}) {
    if (configErrors.length > 0 || markErrors.length > 0) {
      onError('Fix configuration errors before generating.')
      return false
    }

    if (linkedPools.length === 0) {
      onError('Link at least one question bank before generating.')
      return false
    }

    if (configNeedsSaving || availability?.is_valid !== true) {
      onError('Wait for Question Availability to update and fix any shortage before generating.')
      return false
    }

    setBusy(true)
    onError('')

    try {
      const latestAvailability = await persistConfig()
      if (!latestAvailability.is_valid) {
        onError('Fix the shortage shown in Question Availability before continuing.')
        return false
      }
      await syncMandatoryQuestions()
      const response = await autoGenerateExamQuestions(
        examId,
        buildGenerationPayload(clearExistingNonMandatory)
      )

      setPreview(null)
      onGenerated(response.data)
      return true
    } catch (error) {
      await showGenerationError(error, 'Unable to auto-generate exam questions.')
      return false
    } finally {
      setBusy(false)
    }
  }

  async function handlePreviewConfirm() {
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

  if (loading) {
    return <p className={styles.meta}>Loading auto-generation settings...</p>
  }

  if (!selectedBankId) {
    return (
      <p className={styles.meta}>
        Choose your Question Bank on the right to configure variant generation.
      </p>
    )
  }

  return (
    <div className={styles.page}>
      <section className={`${styles.section} ${styles.configurationSection}`} aria-labelledby="generation-config-heading">
        <h3 id="generation-config-heading">Generation Configuration</h3>
        {configNeedsSaving && (
          <p className={styles.configurationNotice}>
            Question Availability updates automatically when the configuration is valid and a
            question bank is linked.
          </p>
        )}
        <div className={styles.configurationGrid}>
          <DifficultyDistributionConfig
            questionsPerExam={config.questions_per_exam}
            distribution={config.difficulty_distribution}
            onQuestionsPerExamChange={updateQuestionsPerExam}
            onDistributionChange={updateDistribution}
            availability={availability}
            marksByDifficulty={marksByDifficulty}
            onMarksChange={updateMarks}
            markErrors={markErrors}
            targetTotalMarks={targetTotalMarks}
            compact
          />
        </div>
      </section>

      <p className={styles.meta}>
        Generating from <strong>{banksById.get(Number(selectedBankId))?.bank_name || `Bank #${selectedBankId}`}</strong>
        {(busy || checkingAvailability) ? ' — syncing…' : ''}
      </p>

      {linkedPools.length > 0 && (
        <section className={styles.section} aria-labelledby="pools-heading">
          <h3 id="pools-heading">Linked Question Banks</h3>
          <p>Questions are pooled from every bank linked below.</p>
          <div className={styles.poolList}>
            {linkedPools.map((pool) => (
              <div key={pool.pool_id} className={styles.poolRow}>
                <span>{banksById.get(pool.bank_id)?.bank_name || `Bank #${pool.bank_id}`}</span>
                <button
                  type="button"
                  className={styles.danger}
                  onClick={() => handleUnlinkPool(pool.pool_id)}
                  disabled={disabled || busy}
                >
                  Unlink
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {(availability || configErrors.length > 0) && (
        <section className={styles.section} aria-labelledby="availability-heading">
          <h3 id="availability-heading">Question Availability</h3>
          {configErrors.length > 0 ? (
            <p className={styles.configurationNotice} role="status">
              Question Availability is paused until the difficulty counts add up to Questions
              per exam. Adjust the easy, medium, or hard counts above to continue.
            </p>
          ) : (
            <>
              <div className={styles.availabilityGrid}>
                {DIFFICULTY_LEVELS.map((level) => {
                  const availableCount = availability.available_by_difficulty?.[level] ?? 0
                  const requiredCount = availability.required_by_difficulty?.[level] ?? 0
                  const missingCount = Math.max(0, requiredCount - availableCount)
                  const ready = missingCount === 0

                  return (
                    <div
                      key={level}
                      className={`${styles.availabilityCell} ${ready ? styles.availabilityReady : styles.availabilityShortage}`}
                    >
                      <span className={styles.availabilityLevel}>{level}</span>
                      <strong>{availableCount}</strong>
                      <span className={styles.availabilityStatus}>
                        <span aria-hidden="true">{ready ? '✓' : '✕'}</span>{' '}
                        {ready ? 'Ready' : `${missingCount} more needed`}
                      </span>
                    </div>
                  )
                })}
              </div>
              {!availability.is_valid && availability.errors?.length > 0 && (
                <div className={styles.inlineErrors}>
                  <ul>
                    {availability.errors.map((message) => (
                      <li key={message}>{getAvailabilityErrorGuidance(message)}</li>
                    ))}
                  </ul>
                </div>
              )}
              {(noSpareQuestionWarning || otherAvailabilityWarnings.length > 0) && (
                <div className={styles.availabilityWarning} role="status">
                  <span aria-hidden="true">⚠</span>
                  <div>
                    {noSpareQuestionWarning && <p>{noSpareQuestionWarning}</p>}
                    {otherAvailabilityWarnings.map((message) => <p key={message}>{message}</p>)}
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {nonMandatoryAttachedCount > 0 && (
        <p className={styles.warningText}>
          Generating replaces non-mandatory draft questions.
        </p>
      )}

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.secondary}
          onClick={handlePreview}
          disabled={
            disabled ||
            busy ||
            previewLoading ||
            checkingAvailability ||
            configNeedsSaving ||
            availability?.is_valid !== true ||
            configErrors.length > 0 ||
            markErrors.length > 0
          }
        >
          {previewLoading ? 'Previewing...' : 'Preview selection'}
        </button>
        <button
          type="button"
          className={styles.primary}
          onClick={() => handleGenerate({ clearExistingNonMandatory: true })}
          disabled={
            disabled ||
            busy ||
            previewLoading ||
            checkingAvailability ||
            configNeedsSaving ||
            availability?.is_valid !== true ||
            configErrors.length > 0 ||
            markErrors.length > 0 ||
            distributionTotal(config.difficulty_distribution) !== config.questions_per_exam ||
            !targetMarksSatisfied
          }
        >
          {busy ? 'Generating...' : 'Generate exam draft'}
        </button>
      </div>

      <MandatoryQuestionsSelector
        questions={poolQuestions}
        selectedQuestionIds={mandatoryQuestionIds}
        onToggleQuestion={toggleMandatoryQuestion}
      />

      <GenerationPreviewModal
        preview={preview}
        loading={previewLoading}
        onClose={() => setPreview(null)}
        onConfirm={handlePreviewConfirm}
      />
    </div>
  )
}
