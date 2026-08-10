import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  applyReconciliation,
  autoGenerateExamQuestions,
  bulkAttachExamQuestions,
  createExamPreset,
  deleteExamQuestion,
  fetchExamConstructionConfig,
  fetchExamParameterHistory,
  fetchExamPresets,
  fetchExamQuestionPools,
  fetchPoolAvailability,
  fetchReconciliationPreview,
  getBackendErrorMessage,
  linkExamQuestionPool,
  previewExamSelection,
  saveExamConstructionConfig,
  updateExamQuestion,
} from '../../api/client'
import { fetchQuestionBanks } from '../../api/question_bank'
import Modal from '../common/Modal'
import Tooltip from '../common/Tooltip'
import DifficultyDistributionConfig from './DifficultyDistributionConfig'
import ExamTemplatesCard from './ExamTemplatesCard'
import GenerationPreviewModal from './GenerationPreviewModal'
import AutoGenerationQuestionList from './AutoGenerationQuestionList'
import ReincludeQuestionsModal from './ReincludeQuestionsModal'
import {
  computeParameterValidationError,
  distributionTotal,
  emptyDistribution,
  getAvailabilityErrorGuidance,
  getMandatoryConflictGuidance,
  getNoSpareQuestionWarning,
  hasSavedConstructionConfig,
  isDifficultyTargeted,
  isIncludedQuestion,
  mandatoryCountsByDifficulty,
  rebalanceDistributionForTotal,
  shortfallToErrorMessage,
  validateDistribution,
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

// Same wording as the Exam Parameters panel's strategy dropdown, so the two
// places an instructor can set shuffling read identically.
const SHUFFLE_STRATEGIES = {
  both: 'Questions and answers',
  questions: 'Questions only',
  answers: 'Answers only',
}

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

// The rules a template stores, as a comparable string. Only the settings a
// template actually carries take part: renaming nothing else counts as a
// change worth saving.
function configSignature (config) {
  return JSON.stringify({
    questions_per_exam: Number(config?.questions_per_exam) || 0,
    shuffle_strategy: config?.shuffle_strategy || 'both',
    difficulty_distribution: {
      easy: Number(config?.difficulty_distribution?.easy) || 0,
      medium: Number(config?.difficulty_distribution?.medium) || 0,
      hard: Number(config?.difficulty_distribution?.hard) || 0,
    },
  })
}

// Holds every level at or below what the linked banks can supply.
function clampDistributionToCapacity (distribution, capacity) {
  const clamped = {}
  DIFFICULTY_LEVELS.forEach((level) => {
    clamped[level] = Math.min(Number(distribution?.[level] || 0), capacity?.[level] ?? 0)
  })
  return clamped
}

// capacity_total is the API's own sum of capacity_by_difficulty; the fallback
// keeps this working against a response that predates that field.
function readCapacityTotal (data = {}, normalizedCapacity = {}) {
  return Number(data.capacity_total) ||
    Object.values(normalizedCapacity).reduce((sum, count) => sum + count, 0)
}

// Pool availability from the API is evaluated against the last saved
// configuration. While the instructor is editing a new configuration, show
// the freshly linked banks against the values currently on screen instead
// of hiding the availability card until Preview/Generate saves them.
function availabilityForDraftConfig (capacity, distribution, questionsPerExam = 0, capacityTotal = null) {
  // Difficulty targeting off: one bucket, one number to compare, and wording
  // that doesn't mention difficulties the instructor never set.
  if (!isDifficultyTargeted(distribution)) {
    const available = capacityTotal == null
      ? Object.values(capacity).reduce((sum, count) => sum + count, 0)
      : Number(capacityTotal) || 0
    const required = Number(questionsPerExam) || 0
    const missing = Math.max(0, required - available)
    return {
      untargeted: true,
      available_total: available,
      required_total: required,
      is_valid: missing === 0,
      warnings: required > 0 && required === available
        ? [`Using all ${required} available questions from linked pools.`]
        : [],
      errors: missing > 0
        ? [`Insufficient questions in the linked pools: need ${missing} more question${missing === 1 ? '' : 's'}`]
        : [],
    }
  }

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
  onQuestionsChanged = async () => {},
}) {
  const [config, setConfig] = useState(BLANK_CONFIG)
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
  // The same capacity as one number. Reported separately by the API so it
  // stays correct while the instructor is switching difficulty targeting on
  // and off, which the saved config's shape can't answer for.
  const [capacityTotal, setCapacityTotal] = useState(0)
  const [mandatoryQuestionIds, setMandatoryQuestionIds] = useState([])
  // Set whenever a count field corrected itself, so the correction is visible
  // instead of silent. Cleared on the next edit that needed no correction.
  const [adjustmentNotice, setAdjustmentNotice] = useState('')
  // Outcome of the last "Apply to attached questions" run.
  const [applyResult, setApplyResult] = useState('')
  // exam_question_ids with a Mandatory/Exclude write in flight, so a row
  // cannot be toggled twice before the first write lands.
  const [questionFlagBusyIds, setQuestionFlagBusyIds] = useState([])
  const [templateModalOpen, setTemplateModalOpen] = useState(false)
  const [templateName, setTemplateName] = useState('')
  const [templateError, setTemplateError] = useState('')
  const [savingTemplate, setSavingTemplate] = useState(false)
  // The configuration as it stood when this panel last loaded or applied a
  // template. Saving a template that matches it exactly would just duplicate
  // rules the instructor already has, so that is blocked.
  const [savedConfigSnapshot, setSavedConfigSnapshot] = useState('')
  // "Apply to attached questions": resizes the exam that is already built to
  // the configuration on screen, instead of regenerating it from scratch.
  // This is the flow the standalone Exam Parameters card used to own; it
  // lives here now so Generation Configuration is the one place an
  // instructor sets these rules, per the exam-creation design doc.
  const [savingConfig, setSavingConfig] = useState(false)
  const [reconcileOpen, setReconcileOpen] = useState(false)
  const [reconcileCandidates, setReconcileCandidates] = useState([])
  const [pendingReconcilePayload, setPendingReconcilePayload] = useState(null)
  const [parameterHistory, setParameterHistory] = useState([])
  const [showParameterHistory, setShowParameterHistory] = useState(false)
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
      capacityTotal,
    }),
    [config, capacity, capacityTotal, mandatoryCounts]
  )

  const difficultyTargeted = isDifficultyTargeted(config.difficulty_distribution)

  const templateConfiguration = useMemo(() => ({
    number_of_versions: 1,
    questions_per_exam: config.questions_per_exam,
    shuffle_strategy: config.shuffle_strategy,
    randomization_seed: null,
    difficulty_distribution: config.difficulty_distribution,
  }), [config])

  // A template with nothing new in it is not worth creating, so Save stays
  // disabled until the configuration actually differs from what was loaded
  // (or from the template that was last applied).
  const configHasChanged = useMemo(
    () => config.questions_per_exam > 0 && configSignature(config) !== savedConfigSnapshot,
    [config, savedConfigSnapshot]
  )

  const attachedIncludedCount = useMemo(
    () => (attachedQuestions || []).filter(isIncludedQuestion).length,
    [attachedQuestions]
  )

  // Whether the exam as built already matches the configuration on screen --
  // compared on the total, plus each band when a split is targeted.
  const targetDiffers = useMemo(() => {
    const included = (attachedQuestions || []).filter(isIncludedQuestion)
    if (Number(config.questions_per_exam) !== included.length) return true
    if (!isDifficultyTargeted(config.difficulty_distribution)) return false
    const current = emptyDistribution()
    included.forEach((question) => {
      if (current[question.difficulty] !== undefined) current[question.difficulty] += 1
    })
    return DIFFICULTY_LEVELS.some(
      (level) => Number(config.difficulty_distribution[level] || 0) !== current[level]
    )
  }, [attachedQuestions, config.questions_per_exam, config.difficulty_distribution])

  const refreshAvailability = useCallback(async () => {
    const response = await fetchPoolAvailability(examId)
    setAvailability(response.data)
    const nextCapacity = normalizeCapacity(response.data.capacity_by_difficulty)
    setCapacity(nextCapacity)
    setCapacityTotal(readCapacityTotal(response.data, nextCapacity))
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
        const nextCapacityTotal = readCapacityTotal(response.data, nextCapacity)
        setCapacity(nextCapacity)
        setCapacityTotal(nextCapacityTotal)
        setAvailability(availabilityForDraftConfig(
          nextCapacity, config.difficulty_distribution, config.questions_per_exam, nextCapacityTotal,
        ))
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
      setCapacityTotal(readCapacityTotal(availabilityResponse.data, capacityFromLoad))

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
        setSavedConfigSnapshot(configSignature({
          questions_per_exam: savedConfig.questions_per_exam,
          shuffle_strategy: savedConfig.shuffle_strategy,
          difficulty_distribution: savedConfig.difficulty_distribution,
        }))
        // Already fetched above in the same round-trip — no need for a
        // second refreshAvailability() call right after load.
        setAvailability(availabilityResponse.data)
      } else {
        // No saved config yet: start from what the linked pools can actually
        // supply, so the starting number is never misleading (zero when
        // nothing is linked yet). Deliberately only the count -- difficulty
        // targeting is an advanced refinement, so a new exam starts in the
        // ordinary "any N questions from this pool" mode and the instructor
        // opts into a split rather than having to notice and undo one.
        setConfig({
          ...BLANK_CONFIG,
          questions_per_exam: capacityFromLoad.easy + capacityFromLoad.medium + capacityFromLoad.hard,
          difficulty_distribution: emptyDistribution(),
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
        const nextCapacityTotal = readCapacityTotal(availabilityResponse.data, nextCapacity)
        setCapacity(nextCapacity)
        setCapacityTotal(nextCapacityTotal)
        setAvailability(
          configNeedsSaving
            ? availabilityForDraftConfig(
              nextCapacity, config.difficulty_distribution, config.questions_per_exam, nextCapacityTotal,
            )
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

  // Populates the whole of Generation Configuration from a saved template --
  // the instructor still reviews Question Availability and clicks Preview &
  // Generate themselves, this just fills the form.
  //
  // The template's rules *replace* what is on screen rather than merging into
  // it. Merging silently dropped two of them: a template saved with difficulty
  // targeting off left whatever split was already there in place (its rule is
  // the absence of counts, which merging cannot express), and shuffle was
  // never applied at all even though it is one of the two settings a template
  // exists to carry.
  function applyTemplateConfig(templateConfig = {}) {
    setConfigNeedsSaving(true)
    setAvailability(null)
    setSavedConfigSnapshot(configSignature(templateConfig))
    setConfig((current) => {
      const strategy = templateConfig.shuffle_strategy || current.shuffle_strategy
      return {
        ...current,
        questions_per_exam: templateConfig.questions_per_exam ?? current.questions_per_exam,
        difficulty_distribution: {
          ...emptyDistribution(),
          ...(templateConfig.difficulty_distribution || {}),
        },
        shuffle_strategy: strategy,
        shuffle_questions: strategy === 'both' || strategy === 'questions',
        shuffle_answers: strategy === 'both' || strategy === 'answers',
      }
    })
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

  // Opens the confirmation step rather than saving straight away: a template
  // is reused across exams, so the instructor gets to see exactly which rules
  // it will carry before committing to them.
  function openTemplateSave() {
    setTemplateName('')
    setTemplateError('')
    setTemplateModalOpen(true)
  }

  async function confirmSaveTemplate() {
    const name = templateName.trim()
    if (!name) {
      setTemplateError('Give this template a name.')
      return
    }
    setSavingTemplate(true)
    setTemplateError('')
    try {
      await createExamPreset({ name, configuration: templateConfiguration })
      const response = await fetchExamPresets()
      setTemplates(response.data || [])
      setTemplateModalOpen(false)
      setSavedConfigSnapshot(configSignature(config))
      setApplyResult(`Template "${name}" saved.`)
    } catch (error) {
      // A duplicate name is the common case and belongs next to the field,
      // not in the panel-wide error banner.
      setTemplateError(getBackendErrorMessage(error, 'Unable to save this template.'))
    } finally {
      setSavingTemplate(false)
    }
  }

  // Every count field below corrects itself rather than reporting an error.
  // A number the linked banks cannot supply is not a mistake worth blocking
  // on -- it is a number that has one obvious right value, so it is set to
  // that value and the instructor is told it happened.
  function noteAdjustment(message) {
    setAdjustmentNotice(message)
  }

  function updateDistribution(level, value) {
    setConfigNeedsSaving(true)
    setAvailability(null)
    const requested = Math.max(0, Math.floor(Number(value) || 0))
    const max = capacity[level] ?? 0
    const clamped = Math.min(requested, max)
    if (clamped !== requested) {
      noteAdjustment(`Only ${max} ${level} question${max === 1 ? '' : 's'} available, so ${level} was set to ${max}.`)
    } else {
      setAdjustmentNotice('')
    }
    setConfig((current) => {
      const nextDistribution = { ...current.difficulty_distribution, [level]: clamped }
      // Questions per exam follows the split rather than constraining it, so
      // any combination of easy/medium/hard is valid by construction and the
      // "counts must add up" error can no longer happen.
      return {
        ...current,
        difficulty_distribution: nextDistribution,
        questions_per_exam: distributionTotal(nextDistribution),
      }
    })
  }

  function updateQuestionsPerExam(value) {
    setConfigNeedsSaving(true)
    setAvailability(null)
    // An empty field means zero, not one: clearing it to type a new number
    // must not fight the instructor by snapping back to 1.
    const requested = Math.max(0, Math.floor(Number(value) || 0))
    const max = capacityTotal
    const clamped = max > 0 ? Math.min(requested, max) : requested
    if (clamped !== requested) {
      noteAdjustment(`Only ${max} question${max === 1 ? '' : 's'} available across the linked banks, so Questions per exam was set to ${max}.`)
    } else {
      setAdjustmentNotice('')
    }
    setConfig((current) => {
      if (!isDifficultyTargeted(current.difficulty_distribution)) {
        return { ...current, questions_per_exam: clamped }
      }
      // Targeting on: the split owns the total, so scale it to the requested
      // count and let the derived total follow from what actually fits.
      const { counts } = rebalanceDistributionForTotal(
        current.difficulty_distribution,
        mandatoryCounts,
        clamped
      )
      const nextDistribution = clampDistributionToCapacity(counts || current.difficulty_distribution, capacity)
      return {
        ...current,
        difficulty_distribution: nextDistribution,
        questions_per_exam: distributionTotal(nextDistribution),
      }
    })
  }

  function updateShuffleStrategy(value) {
    setConfigNeedsSaving(true)
    setConfig((current) => ({
      ...current,
      shuffle_strategy: value,
      shuffle_questions: value === 'both' || value === 'questions',
      shuffle_answers: value === 'both' || value === 'answers',
    }))
  }

  // Turning targeting on fills each level with everything the linked banks can
  // supply, which is both the largest legal value and an obvious starting
  // point to trim down from. Turning it off clears the split, which is what
  // the stored "no targeting" state is.
  function toggleDifficultyTargeting(enabled) {
    setConfigNeedsSaving(true)
    setAvailability(null)
    setAdjustmentNotice('')
    setConfig((current) => {
      if (!enabled) {
        return { ...current, difficulty_distribution: emptyDistribution() }
      }
      const seeded = { ...capacity }
      return {
        ...current,
        difficulty_distribution: seeded,
        questions_per_exam: distributionTotal(seeded),
      }
    })
  }


  function reconcilePayload() {
    return {
      number_of_versions: config.number_of_versions,
      questions_per_exam: Number(config.questions_per_exam),
      shuffle_questions: config.shuffle_questions,
      shuffle_answers: config.shuffle_answers,
      shuffle_strategy: config.shuffle_strategy,
      randomization_seed: config.randomization_seed,
      difficulty_distribution: config.difficulty_distribution,
    }
  }

  async function finishReconciliation(reincludeQuestionIds) {
    setSavingConfig(true)
    try {
      const response = await applyReconciliation(examId, {
        ...reconcilePayload(),
        reinclude_question_ids: reincludeQuestionIds,
      })
      setReconcileOpen(false)
      setReconcileCandidates([])
      setPendingReconcilePayload(null)
      setConfigNeedsSaving(false)
      // Say so. Reconciliation can legitimately change very little on screen
      // (a couple of rows swapped), and a silent success reads as a dead
      // button -- which is exactly how this was reported.
      const added = distributionTotal(response.data?.added_by_difficulty || {})
      const removed = distributionTotal(response.data?.removed_by_difficulty || {})
      setApplyResult(
        added === 0 && removed === 0
          ? 'Configuration saved. The attached questions already matched it, so none were changed.'
          : `Configuration applied: ${added} question${added === 1 ? '' : 's'} added, ${removed} removed.`
      )
      await refreshAvailability()
      await loadParameterHistory()
      await onGenerated(response.data)
    } catch (error) {
      onError(getBackendErrorMessage(error, 'Unable to apply the configuration to the attached questions.'))
    } finally {
      setSavingConfig(false)
    }
  }

  // Saves the configuration, and brings the already-attached questions into
  // line with it. Nothing attached yet means there is nothing to reconcile,
  // so it is a plain config save.
  async function handleSaveConfiguration() {
    onError('')
    setApplyResult('')
    const included = (attachedQuestions || []).filter(isIncludedQuestion)

    if (included.length === 0) {
      setSavingConfig(true)
      try {
        await persistConfig()
        setConfigNeedsSaving(false)
        setApplyResult('Configuration saved.')
        await refreshAvailability()
        await loadParameterHistory()
      } catch (error) {
        onError(getBackendErrorMessage(error, 'Unable to save the configuration.'))
      } finally {
        setSavingConfig(false)
      }
      return
    }

    setSavingConfig(true)
    try {
      const previewResponse = await fetchReconciliationPreview(examId, {
        questions_per_exam: Number(config.questions_per_exam),
        difficulty_distribution: config.difficulty_distribution,
      })
      const preview = previewResponse.data

      // Recomputed server-side rather than trusted from the form, so a change
      // made in another tab is still caught before anything is mutated.
      if (preview.has_mandatory_conflict) {
        onError(getMandatoryConflictGuidance(preview.mandatory_conflict))
        return
      }
      if (preview.has_shortfall) {
        onError(getAvailabilityErrorGuidance(shortfallToErrorMessage(preview.shortfall)))
        return
      }

      // Questions already on the exam but excluded can cover part of a growth
      // for free, so the instructor gets to choose them before fresh ones are
      // drawn from the pool.
      if (preview.reincludable_excluded?.length > 0) {
        setPendingReconcilePayload(reconcilePayload())
        setReconcileCandidates(preview.reincludable_excluded)
        setReconcileOpen(true)
        return
      }

      await finishReconciliation([])
    } catch (error) {
      onError(getBackendErrorMessage(error, 'Unable to preview the configuration change.'))
    } finally {
      setSavingConfig(false)
    }
  }

  const loadParameterHistory = useCallback(async () => {
    try {
      const response = await fetchExamParameterHistory(examId)
      setParameterHistory(response.data || [])
    } catch {
      // History is informational -- never block the panel on it.
    }
  }, [examId])


  async function writeQuestionFlags(question, changes, failureMessage) {
    const id = question.exam_question_id
    setQuestionFlagBusyIds((current) => [...current, id])
    onError('')
    try {
      await updateExamQuestion(examId, id, changes)
      await onQuestionsChanged()
      await refreshAvailability()
    } catch (error) {
      onError(getBackendErrorMessage(error, failureMessage))
    } finally {
      setQuestionFlagBusyIds((current) => current.filter((busyId) => busyId !== id))
    }
  }

  function handleToggleQuestionMandatory(question, isMandatory) {
    return writeQuestionFlags(
      question,
      { is_mandatory: isMandatory },
      'Unable to update this question.'
    )
  }

  // is_excluded is what every selection query already filters on;
  // is_user_excluded is what marks it as the instructor's decision, so
  // capacity and reconciliation leave it alone permanently.
  function handleToggleQuestionExcluded(question, isExcluded) {
    return writeQuestionFlags(
      question,
      isExcluded
        ? { is_excluded: true, is_user_excluded: true, is_mandatory: false }
        : { is_excluded: false, is_user_excluded: false },
      'Unable to update this question.'
    )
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
          // No marks are sent: the question keeps its own points, and the
          // exam total is simply whatever the attached questions add up to.
          return {
            question_id: questionId,
            question_number: startNumber + index,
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
    return {
      randomization_seed: null,
      clear_existing_non_mandatory: clearExistingNonMandatory,
      // No per-difficulty marks override: each question keeps its own points,
      // and the exam total is whatever the drawn questions add up to.
      marks_by_difficulty: null,
    }
  }

  async function handlePreview() {
    if (configErrors.length > 0) {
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
    if (configErrors.length > 0) {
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
          onSave={openTemplateSave}
          canSave={configHasChanged}
        />
      )}

      <section className={`${styles.section} ${styles.configurationSection}`} aria-labelledby="generation-config-heading">
        <h3 id="generation-config-heading">Generation Configuration</h3>
        {configNeedsSaving && (
          <p className={styles.configurationNotice}>
            Question Availability below reflects the currently linked banks. Preview &amp; Generate saves these configuration values.
          </p>
        )}

        {/* The two settings the ordinary flow needs: how many questions, and
            whether to shuffle. Difficulty is deliberately not here -- it is an
            advanced refinement, not part of "give me 10 questions from this
            pool". */}
        <div className={styles.baseConfigRow}>
          <div className={styles.baseConfigField}>
            <label htmlFor="auto-questions-per-exam">Questions per exam</label>
            <input
              id="auto-questions-per-exam"
              type="number"
              min="1"
              className={styles.numberInput}
              value={config.questions_per_exam}
              onChange={(event) => updateQuestionsPerExam(event.target.value)}
            />
          </div>
          <div className={styles.baseConfigField}>
            <label htmlFor="auto-shuffle-strategy">Shuffle</label>
            <select
              id="auto-shuffle-strategy"
              className={styles.templateSelect}
              value={config.shuffle_strategy || 'both'}
              onChange={(event) => updateShuffleStrategy(event.target.value)}
            >
              {Object.entries(SHUFFLE_STRATEGIES).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>
        </div>

        <div className={styles.advancedOptions}>
          <label className={styles.advancedToggle}>
            <input
              type="checkbox"
              checked={difficultyTargeted}
              onChange={(event) => toggleDifficultyTargeting(event.target.checked)}
            />
            <span>Advanced: choose how many easy, medium, and hard questions</span>
          </label>
          <p className={styles.meta}>
            {difficultyTargeted
              ? 'Questions are drawn to match the counts below.'
              : `Any ${config.questions_per_exam || 0} questions from the pool, regardless of difficulty.`}
          </p>

          {/* The randomization seed is deliberately not shown. It exists so a
              generation can be reproduced, which is a backend concern -- it is
              still saved and sent with every config, just never surfaced as
              something an instructor has to read or think about. */}
          <div className={styles.seedRow}>
            <button
              type="button"
              className={styles.secondary}
              onClick={() => {
                setShowParameterHistory((current) => !current)
                if (!showParameterHistory) loadParameterHistory()
              }}
            >
              {showParameterHistory ? 'Hide parameter history' : 'Parameter history'}
            </button>
          </div>

          {showParameterHistory && (
            <div className={styles.historyList}>
              {parameterHistory.length === 0 ? (
                <p className={styles.meta}>No parameter changes recorded yet.</p>
              ) : (
                <ul>
                  {parameterHistory.map((entry) => (
                    <li key={entry.change_id}>
                      <strong>{entry.parameter_name}</strong>: {entry.old_value} → {entry.new_value}
                      <span className={styles.meta}>
                        {new Date(entry.changed_at).toLocaleString()}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {applyResult && (
            <p className={styles.adjustmentNotice} role="status">{applyResult}</p>
          )}

          {adjustmentNotice && (
            <p className={styles.adjustmentNotice} role="status">{adjustmentNotice}</p>
          )}

          {difficultyTargeted && (
            <div className={styles.configurationGrid}>
              <DifficultyDistributionConfig
                questionsPerExam={config.questions_per_exam}
                distribution={config.difficulty_distribution}
                onQuestionsPerExamChange={updateQuestionsPerExam}
                onDistributionChange={updateDistribution}
                availability={availability}
                compact
                showQuestionsPerExam={false}
              />
            </div>
          )}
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
          {/* Resize the exam that already exists instead of rebuilding it.
              Only offered when the two actually differ, so it never reads as
              a second way to do what Preview & Generate does. */}
          {attachedIncludedCount > 0 && (
            <Tooltip content={targetDiffers
              ? 'Resize the questions already on this exam to match the configuration above'
              : 'The attached questions already match this configuration'}>
              <button
                type="button"
                className={styles.secondary}
                onClick={handleSaveConfiguration}
                disabled={disabled || busy || savingConfig || !targetDiffers || configErrors.length > 0 || Boolean(capacityIssue)}
              >
                {savingConfig ? 'Applying…' : 'Apply to attached questions'}
              </button>
            </Tooltip>
          )}
          {/* The difficulty split only has to add up when there is one --
              requiring it unconditionally is what used to make a plain
              "10 questions" configuration ungeneratable. */}
          <button type="button" className={styles.secondary} onClick={handlePreview} disabled={disabled || busy || previewLoading || linkedPools.length === 0 || availabilityKnownInvalid || configErrors.length > 0 || Boolean(capacityIssue) || config.questions_per_exam < 1}>
            {previewLoading ? 'Previewing...' : 'Preview & Generate'}
          </button>
        </div>
      </div>

      {(availability || configErrors.length > 0) && (
        <section className={styles.section} aria-labelledby="availability-heading">
          <h3 id="availability-heading">Question Availability</h3>
          {configErrors.length > 0 ? (
            <p className={styles.configurationNotice} role="status">
              {difficultyTargeted
                ? 'Question Availability is paused until the difficulty counts add up to Questions per exam. Adjust the easy, medium, or hard counts above to continue.'
                : 'Question Availability is paused until Questions per exam is at least 1.'}
            </p>
          ) : !difficultyTargeted ? (
            /* One bucket, one tile: with no difficulty split there is a single
               number to compare against the pool. */
            <>
              <div className={styles.availabilityGrid}>
                {(() => {
                  const availableCount = availability.untargeted
                    ? availability.available_total
                    : capacityTotal
                  const requiredCount = config.questions_per_exam || 0
                  const missingCount = Math.max(0, requiredCount - availableCount)
                  const ready = missingCount === 0
                  return (
                    <div className={`${styles.availabilityCell} ${ready ? styles.availabilityReady : styles.availabilityShortage}`}>
                      <span className={styles.availabilityLevel}>any difficulty</span>
                      <strong>{availableCount}</strong>
                      <span className={styles.availabilityStatus}>
                        <span aria-hidden="true">{ready ? '✓' : '✕'}</span>{' '}
                        {ready ? 'Ready' : `${missingCount} more needed`}
                      </span>
                    </div>
                  )
                })()}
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
              {noSpareQuestionWarning && (
                <div className={styles.availabilityWarning} role="status">
                  <span aria-hidden="true">⚠</span>
                  <div><p>{noSpareQuestionWarning}</p></div>
                </div>
              )}
            </>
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

      <AutoGenerationQuestionList
        questions={attachedQuestions}
        busyQuestionIds={questionFlagBusyIds}
        onToggleMandatory={handleToggleQuestionMandatory}
        onToggleExcluded={handleToggleQuestionExcluded}
      />

      <Modal
        open={templateModalOpen}
        onClose={() => setTemplateModalOpen(false)}
        title="Save as template"
      >
        <div className={styles.templatePreview}>
          <p className={styles.meta}>
            A template stores these rules only. It never stores the questions
            themselves, or which of them are mandatory.
          </p>
          <dl>
            <div>
              <dt>Questions per exam</dt>
              <dd>{templateConfiguration.questions_per_exam}</dd>
            </div>
            <div>
              <dt>Shuffle</dt>
              <dd>{SHUFFLE_STRATEGIES[templateConfiguration.shuffle_strategy] || 'Questions and answers'}</dd>
            </div>
            <div>
              <dt>Difficulty</dt>
              <dd>
                {isDifficultyTargeted(templateConfiguration.difficulty_distribution)
                  ? DIFFICULTY_LEVELS
                    .map((level) => `${templateConfiguration.difficulty_distribution[level] || 0} ${level}`)
                    .join(', ')
                  : 'Any difficulty'}
              </dd>
            </div>
          </dl>

          <label className={styles.templateNameLabel} htmlFor="new-template-name">
            Template name
          </label>
          <input
            id="new-template-name"
            className={styles.templateSelect}
            value={templateName}
            onChange={(event) => setTemplateName(event.target.value)}
            maxLength={100}
          />
          {templateError && <p className={styles.errorText} role="alert">{templateError}</p>}

          <div className={styles.generationActions}>
            <button type="button" className={styles.secondary} onClick={() => setTemplateModalOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className={styles.secondary}
              onClick={confirmSaveTemplate}
              disabled={savingTemplate}
            >
              {savingTemplate ? 'Saving…' : 'Save template'}
            </button>
          </div>
        </div>
      </Modal>

      <ReincludeQuestionsModal
        open={reconcileOpen}
        candidates={reconcileCandidates}
        busy={savingConfig}
        onClose={() => {
          setReconcileOpen(false)
          setReconcileCandidates([])
          setPendingReconcilePayload(null)
        }}
        onConfirm={(selectedIds) => finishReconciliation(selectedIds)}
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
