import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  autoGenerateExamQuestions,
  bulkAttachExamQuestions,
  createExamPreset,
  deleteExamQuestion,
  fetchExamConstructionConfig,
  fetchExamPresets,
  fetchExamQuestionPools,
  fetchPoolAvailability,
  getBackendErrorMessage,
  linkExamQuestionPool,
  previewExamSelection,
  saveExamConstructionConfig,
} from '../../api/client'
import { fetchQuestionBanks } from '../../api/question_bank'
import Modal from '../common/Modal'
import DifficultyDistributionConfig from './DifficultyDistributionConfig'
import ExamTemplatesCard from './ExamTemplatesCard'
import GenerationPreviewModal from './GenerationPreviewModal'
import MandatoryQuestionsSelector from './MandatoryQuestionsSelector'
import {
  DEFAULT_MARKS_BY_DIFFICULTY,
  computeParameterValidationError,
  distributionTotal,
  emptyDistribution,
  getAvailabilityErrorGuidance,
  getNoSpareQuestionWarning,
  hasSavedConstructionConfig,
  isIncludedQuestion,
  mandatoryCountsByDifficulty,
  validateDistribution,
  validateMarksByDifficulty,
} from './autoGenerationUtils'
import styles from './ExamAutoGenerationPanel.module.css'

const BLANK_CONFIG = {
  number_of_versions: 1,
  questions_per_exam: 0,
  shuffle_questions: true,
  shuffle_answers: true,
  shuffle_strategy: 'both',
  randomization_seed: null,
  difficulty_distribution: { easy: 0, medium: 0, hard: 0 },
}

const DIFFICULTY_LEVELS = ['easy', 'medium', 'hard']

// Normalizes a pool-availability response's capacity_by_difficulty into a
// plain { easy, medium, hard } number map -- shared by every call site that
// reads it (initial load and every capacity refresh below) so they can't
// drift into reading raw/undefined values differently.
function normalizeCapacity (rawCapacity = {}) {
  return {
    easy: Number(rawCapacity.easy) || 0,
    medium: Number(rawCapacity.medium) || 0,
    hard: Number(rawCapacity.hard) || 0,
  }
}

// Pool availability from the API is evaluated against the last saved
// configuration. While the instructor is editing a new configuration, show
// the freshly linked banks against the values currently on screen instead
// of hiding the availability card until Preview/Generate saves them.
function availabilityForDraftConfig (capacity, distribution) {
  const required = normalizeCapacity(distribution)
  const missing = {}
  const shortages = []
  const warnings = []

  DIFFICULTY_LEVELS.forEach((level) => {
    missing[level] = Math.max(0, required[level] - capacity[level])
    if (missing[level] > 0) shortages.push(`need ${missing[level]} more ${level}`)
    if (required[level] > 0 && required[level] === capacity[level]) {
      warnings.push(`Using all ${required[level]} available ${level} questions from linked pools.`)
    }
  })

  return {
    available_by_difficulty: capacity,
    required_by_difficulty: required,
    is_valid: shortages.length === 0,
    warnings,
    errors: shortages.length > 0
      ? [`Insufficient questions for difficulty distribution: ${shortages.join(', ')}`]
      : [],
  }
}

export default function ExamAutoGenerationPanel({
  examId,
  courseId,
  selectedBankId,
  availableQuestions,
  attachedQuestions,
  onGenerated,
  onError,
  onPoolsChanged = () => {},
  poolsRevision = 0,
  targetTotalMarks = 0,
  disabled = false,
  onPeekNextQuestionNumberBase,
  onCommitQuestionNumbers,
  onContinueToFinalize = () => {},
  canFinalize = true,
  showTemplates = true,
  pendingTemplateConfig = null,
  onPendingTemplateConsumed = () => {},
  onConfigSnapshot = () => {},
}) {
  const [config, setConfig] = useState(BLANK_CONFIG)
  const [marksByDifficulty, setMarksByDifficulty] = useState(DEFAULT_MARKS_BY_DIFFICULTY)
  // Which difficulty levels the instructor has actually edited -- the
  // marks inputs start pre-filled with DEFAULT_MARKS_BY_DIFFICULTY so the
  // panel has something to show, but an untouched default must not be sent
  // as an explicit override, or a question's own points (e.g. imported
  // from Respondus) would never get a chance to apply. Only touched
  // levels are included in the generate/attach payloads below.
  const [touchedMarksLevels, setTouchedMarksLevels] = useState(() => new Set())
  const [linkedPools, setLinkedPools] = useState([])
  const [availableBanks, setAvailableBanks] = useState([])
  // Exam Templates -- the same saved-preset store Exam Parameters uses
  // (fetchExamPresets/createExamPreset), surfaced here too so an instructor
  // can populate Generation Configuration below without leaving this tab.
  const [templates, setTemplates] = useState([])
  const [selectedTemplateId, setSelectedTemplateId] = useState('')
  const [showGenerationSuccess, setShowGenerationSuccess] = useState(false)
  const [availability, setAvailability] = useState(null)
  // Bank-supplied capacity per difficulty (attached + still-available in
  // linked pools) -- unlike `availability`, this is NOT nulled out on every
  // config edit, since it depends only on which pools are linked, not on
  // the currently-edited-but-unsaved questions_per_exam/distribution. Used
  // to block Preview/Generate from persisting a target the linked banks
  // can't actually supply (see the capacityIssue check below) -- otherwise
  // the invalid numbers get written to exam_construction_config before
  // availability is re-checked, corrupting the saved config even though
  // generation itself correctly refuses to run.
  const [capacity, setCapacity] = useState({ easy: 0, medium: 0, hard: 0 })
  const [mandatoryQuestionIds, setMandatoryQuestionIds] = useState([])
  const [preview, setPreview] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [configNeedsSaving, setConfigNeedsSaving] = useState(true)
  const appliedPoolsRevisionRef = useRef(0)

  // Only a confirmed-invalid availability (fetched at load time, or
  // refreshed by an explicit Preview/Generate click via persistConfig())
  // blocks those buttons — an edit that hasn't been re-checked yet
  // (availability === null) is "unknown", not "known bad", and re-checking
  // it is exactly what clicking Preview/Generate itself does.
  const availabilityKnownInvalid = availability != null && availability.is_valid === false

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

  // When several banks are linked, the same question_id can appear in more
  // than one of them. Generation already dedupes by question_id; surface that
  // so instructors know the shared items are not double-counted in the pool.
  const sharedQuestionsWarning = useMemo(() => {
    if (linkedPools.length < 2) return null
    const linkedIds = new Set(linkedPools.map((pool) => pool.bank_id))
    const banksByQuestion = new Map()
    availableQuestions.forEach((question) => {
      if (!linkedIds.has(question.bank_id)) return
      const banks = banksByQuestion.get(question.question_id) || new Set()
      banks.add(question.bank_id)
      banksByQuestion.set(question.question_id, banks)
    })
    const sharedCount = [...banksByQuestion.values()].filter((banks) => banks.size > 1).length
    if (sharedCount === 0) return null
    return sharedCount === 1
      ? 'Linked question banks share 1 of the same question. It is added to the question pool only once.'
      : `Linked question banks share ${sharedCount} of the same questions. Each shared question is added to the question pool only once.`
  }, [availableQuestions, linkedPools])

  const linkedBankNames = useMemo(() => {
    if (linkedPools.length === 0) return []
    return linkedPools.map((pool) => (
      banksById.get(pool.bank_id)?.bank_name || pool.bank_name || `Bank #${pool.bank_id}`
    ))
  }, [banksById, linkedPools])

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

  const mandatoryCounts = useMemo(
    () => mandatoryCountsByDifficulty(attachedQuestions),
    [attachedQuestions]
  )

  // Same capacity/mandatory-floor rule ExamParametersPanel's Save Preset
  // already enforces, applied here too so Preview/Generate can refuse
  // *before* persistConfig() writes the target to exam_construction_config
  // -- without this, a count the linked banks can't supply gets saved
  // unconditionally (the backend intentionally doesn't cap it either; see
  // get_pool_capacity's docstring), and only the later is_valid check
  // blocks actual generation, leaving the exam's saved config corrupted
  // even though nothing visibly errored.
  const capacityIssue = useMemo(
    () => computeParameterValidationError(config.difficulty_distribution, config.questions_per_exam, {
      capacity,
      mandatoryCounts,
    }),
    [config, capacity, mandatoryCounts]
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
    setCapacity(normalizeCapacity(response.data.capacity_by_difficulty))
    return response.data
  }, [examId])

  async function refreshPoolsAfterChange() {
    const poolsResponse = await fetchExamQuestionPools(examId)
    setLinkedPools(poolsResponse.data)
    onPoolsChanged()

    if (configNeedsSaving) {
      // `is_valid`/`required`/`available` would still reflect the OLD saved
      // config, not the unsaved edits in progress, so those stay unknown --
      // but capacity depends only on the pools that just changed, so it's
      // safe (and necessary) to refresh on its own. Best-effort: a failure
      // here must not break the pool link/unlink that triggered this
      // refresh, so the stale capacity is left in place, same as
      // ExamParametersPanel's equivalent refresh.
      try {
        const response = await fetchPoolAvailability(examId)
        const nextCapacity = normalizeCapacity(response.data.capacity_by_difficulty)
        setCapacity(nextCapacity)
        setAvailability(availabilityForDraftConfig(nextCapacity, config.difficulty_distribution))
      } catch {
        // Non-critical.
      }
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
      const [configResponse, poolsResponse, banks, availabilityResponse, presetsResponse] = await Promise.all([
        fetchExamConstructionConfig(examId),
        fetchExamQuestionPools(examId),
        courseId ? fetchQuestionBanks(courseId, { status: 'active' }).then(res => res.data) : Promise.resolve([]),
        fetchPoolAvailability(examId),
        fetchExamPresets().then(res => res.data).catch(() => []),
      ])
      setTemplates(presetsResponse || [])

      const savedConfig = configResponse.data
      const hasSavedConfig = hasSavedConstructionConfig(savedConfig)
      const capacityFromLoad = normalizeCapacity(availabilityResponse.data?.capacity_by_difficulty)
      setCapacity(capacityFromLoad)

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
        // Already fetched above in the same round-trip — no need for a
        // second refreshAvailability() call right after load.
        setAvailability(availabilityResponse.data)
      } else {
        // No saved config yet: start from what the linked pools can
        // actually supply (mandatory + available, per difficulty) instead
        // of a hardcoded guess, so the starting numbers are never
        // misleading. All-zero when nothing is linked yet.
        setConfig({
          ...BLANK_CONFIG,
          questions_per_exam: capacityFromLoad.easy + capacityFromLoad.medium + capacityFromLoad.hard,
          difficulty_distribution: capacityFromLoad,
        })
        setConfigNeedsSaving(true)
        setAvailability(null)
      }

      setLinkedPools(poolsResponse.data)
      setAvailableBanks(banks || [])
    } catch (error) {
      onError(getBackendErrorMessage(error, 'Unable to load auto-generation settings.'))
    } finally {
      setLoading(false)
    }
  }, [courseId, examId, onError])

  useEffect(() => {
    setMandatoryQuestionIds(attachedMandatoryIds)
  }, [attachedMandatoryIds])

  useEffect(() => {
    loadPanelData()
  }, [loadPanelData])

  useEffect(() => {
    appliedPoolsRevisionRef.current = 0
  }, [examId])

  useEffect(() => {
    if (loading || poolsRevision === 0 || appliedPoolsRevisionRef.current === poolsRevision) return undefined
    appliedPoolsRevisionRef.current = poolsRevision

    let cancelled = false

    async function refreshExternalPools() {
      try {
        const poolsResponse = await fetchExamQuestionPools(examId)
        if (cancelled) return

        const nextPools = poolsResponse.data || []
        setLinkedPools(nextPools)
        if (nextPools.length === 0) {
          setCapacity({ easy: 0, medium: 0, hard: 0 })
          setAvailability(null)
          return
        }

        const availabilityResponse = await fetchPoolAvailability(examId)
        if (cancelled) return
        const nextCapacity = normalizeCapacity(availabilityResponse.data.capacity_by_difficulty)
        setCapacity(nextCapacity)
        setAvailability(
          configNeedsSaving
            ? availabilityForDraftConfig(nextCapacity, config.difficulty_distribution)
            : availabilityResponse.data
        )
      } catch (error) {
        if (!cancelled) onError(getBackendErrorMessage(error, 'Unable to refresh linked question banks.'))
      }
    }

    refreshExternalPools()

    return () => { cancelled = true }
  }, [config.difficulty_distribution, configNeedsSaving, examId, loading, onError, poolsRevision])

  // Link whichever bank is picked in the "Choose your Question Bank"
  // dropdown shared with Manual Selection, in addition to any pools already
  // linked — an instructor can pool several banks together (e.g. to satisfy
  // a difficulty distribution no single bank can meet on its own), so
  // switching the dropdown must never silently unlink an existing pool.
  // Removing a pool remains an explicit action in the shared question-bank
  // dropdown above this panel.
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

  // Populates Questions per exam + the difficulty counts below from a
  // saved template -- the instructor still reviews Question Availability
  // and clicks Preview & Generate themselves, this just fills the form.
  function applyTemplateConfig(templateConfig = {}) {
    setConfigNeedsSaving(true)
    setAvailability(null)
    setConfig((current) => ({
      ...current,
      questions_per_exam: templateConfig.questions_per_exam ?? current.questions_per_exam,
      difficulty_distribution: {
        ...current.difficulty_distribution,
        ...(templateConfig.difficulty_distribution || {}),
      },
    }))
  }

  function applyTemplate(presetId) {
    setSelectedTemplateId(presetId)
    if (!presetId) return
    const template = templates.find((item) => String(item.preset_id) === String(presetId))
    if (!template) return
    applyTemplateConfig(template.configuration || {})
  }

  useEffect(() => {
    if (!pendingTemplateConfig) return
    if (pendingTemplateConfig.presetId != null) {
      setSelectedTemplateId(String(pendingTemplateConfig.presetId))
    }
    applyTemplateConfig(pendingTemplateConfig.configuration || pendingTemplateConfig)
    onPendingTemplateConsumed()
  }, [pendingTemplateConfig, onPendingTemplateConsumed])

  useEffect(() => {
    onConfigSnapshot({
      questions_per_exam: config.questions_per_exam,
      difficulty_distribution: config.difficulty_distribution,
      shuffle_strategy: config.shuffle_strategy,
    })
  }, [config, onConfigSnapshot])

  async function saveAsTemplate() {
    const name = window.prompt('Save the current Questions per exam and difficulty counts as a template. Enter a name:')
    if (!name?.trim()) return
    try {
      await createExamPreset({
        name: name.trim(),
        configuration: {
          number_of_versions: 1,
          questions_per_exam: config.questions_per_exam,
          shuffle_strategy: config.shuffle_strategy,
          randomization_seed: null,
          difficulty_distribution: config.difficulty_distribution,
        },
      })
      const response = await fetchExamPresets()
      setTemplates(response.data || [])
    } catch (error) {
      onError(getBackendErrorMessage(error, 'Unable to save this template.'))
    }
  }

  function updateDistribution(level, value) {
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
    setTouchedMarksLevels((current) => new Set(current).add(level))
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
      // Numbers come from the shared counter (onPeekNextQuestionNumberBase),
      // not a max computed over the attachedQuestions prop: a prior removal
      // can have locally compacted that prop's question_numbers without yet
      // persisting the compaction (Save Draft hasn't run), so its max can be
      // lower than a number the backend still has assigned to another row --
      // reusing it here would 409 the same way it did for the manual add
      // flow (see nextQuestionNumberRef in ExamDetailPage).
      const startNumber = onPeekNextQuestionNumberBase() + 1

      await bulkAttachExamQuestions(examId, {
        questions: toAttach.map((questionId, index) => {
          const question = poolQuestions.find((item) => item.question_id === questionId)
          const difficulty = question?.difficulty
          // Same rule as buildGenerationPayload: only send marks when the
          // instructor actually edited this difficulty's value, so an
          // untouched default doesn't outrank the question's own points.
          const marksOverride =
            difficulty && touchedMarksLevels.has(difficulty)
              ? { marks: Number(marksByDifficulty[difficulty]) }
              : {}
          return {
            question_id: questionId,
            question_number: startNumber + index,
            ...marksOverride,
            is_mandatory: true,
          }
        }),
      })
      onCommitQuestionNumbers(startNumber + toAttach.length - 1)
    }

    for (const question of toRemove) {
      await deleteExamQuestion(examId, question.exam_question_id)
    }
  }

  function buildGenerationPayload(clearExistingNonMandatory = false) {
    // Only levels the instructor actually edited are sent as an explicit
    // override -- an untouched level falls back to each question's own
    // points, then the difficulty default, entirely server-side.
    const marksOverride = {}
    for (const level of touchedMarksLevels) {
      marksOverride[level] = Number(marksByDifficulty[level])
    }

    return {
      randomization_seed: null,
      clear_existing_non_mandatory: clearExistingNonMandatory,
      marks_by_difficulty: touchedMarksLevels.size > 0 ? marksOverride : null,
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

    if (capacityIssue) {
      onError(capacityIssue)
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

    if (capacityIssue) {
      onError(capacityIssue)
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
      await onGenerated(response.data)
      setShowGenerationSuccess(true)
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
        'Generating replaces non-mandatory questions. Continue?'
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
        Choose a question bank above to configure auto-generation.
      </p>
    )
  }

  return (
    <div className={styles.page}>
      {sharedQuestionsWarning && (
        <div className={styles.availabilityWarning} role="status">
          <span aria-hidden="true">⚠</span>
          <div>
            <p>{sharedQuestionsWarning}</p>
          </div>
        </div>
      )}

      {showTemplates && (
        <ExamTemplatesCard
          templates={templates}
          selectedTemplateId={selectedTemplateId}
          onSelect={applyTemplate}
          onSave={saveAsTemplate}
        />
      )}

      <section className={`${styles.section} ${styles.configurationSection}`} aria-labelledby="generation-config-heading">
        <h3 id="generation-config-heading">Generation Configuration</h3>
        {configNeedsSaving && (
          <p className={styles.configurationNotice}>
            Question Availability below reflects the currently linked banks. Preview &amp; Generate saves these configuration values.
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

      <div className={styles.generationContextRow}>
        <p className={styles.meta}>
          Generating from{' '}
          <strong>
            {linkedBankNames.length > 0
              ? linkedBankNames.join(', ')
              : (banksById.get(Number(selectedBankId))?.bank_name || `Bank #${selectedBankId}`)}
          </strong>
          {busy ? ' — syncing…' : ''}
        </p>
        <div className={styles.generationActions}>
          <button type="button" className={styles.secondary} onClick={handlePreview} disabled={disabled || busy || previewLoading || linkedPools.length === 0 || availabilityKnownInvalid || configErrors.length > 0 || markErrors.length > 0 || Boolean(capacityIssue) || distributionTotal(config.difficulty_distribution) !== config.questions_per_exam || !targetMarksSatisfied}>
            {previewLoading ? 'Previewing...' : 'Preview & Generate'}
          </button>
        </div>
      </div>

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

      {capacityIssue && <p className={styles.errorText} role="alert">{capacityIssue}</p>}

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

      <Modal
        open={showGenerationSuccess}
        onClose={() => setShowGenerationSuccess(false)}
        title="Exam Generated"
        footer={(
          <>
            <button type="button" className={styles.secondary} onClick={() => setShowGenerationSuccess(false)}>
              Continue editing
            </button>
            <button
              type="button"
              className={styles.primary}
              disabled={!canFinalize}
              title={!canFinalize ? 'Complete the finalization requirements before continuing.' : undefined}
              onClick={() => {
                setShowGenerationSuccess(false)
                onContinueToFinalize()
              }}
            >
              Continue to Finalize Exam
            </button>
          </>
        )}
      >
        <p className={styles.generationSuccessMessage}>
          The exam questions were generated successfully. Review the generated questions, or continue to finalization when you are ready.
        </p>
      </Modal>
    </div>
  )
}
