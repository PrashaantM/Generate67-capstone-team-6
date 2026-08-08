import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  applyReconciliation,
  createExamPreset,
  deleteExamPreset,
  fetchExamConstructionConfig,
  fetchExamParameterHistory,
  fetchExamPresets,
  fetchPoolAvailability,
  fetchReconciliationPreview,
  generateExamRandomizationSeed,
  getBackendErrorMessage,
  patchExamConstructionConfig,
} from '../../api/client'
import {
  computeParameterValidationError,
  distributionTotal,
  getMandatoryConflictGuidance,
  hasSavedConstructionConfig,
  isIncludedQuestion,
  mandatoryCountsByDifficulty,
  rebalanceDistributionForTotal,
} from './autoGenerationUtils'
import InfoTooltip from '../common/InfoTooltip'
import Tooltip from '../common/Tooltip'
import PopoverCard from '../common/PopoverCard'
import ReincludeQuestionsModal from './ReincludeQuestionsModal'
import ConfirmNewQuestionsModal from './ConfirmNewQuestionsModal'
import styles from './ExamParametersPanel.module.css'

const PARAM_EXPLANATIONS = {
  questions: 'Total number of questions included in each generated exam version.',
  difficulty: 'Number of easy, medium, and hard questions per version — must add up to Questions per exam.',
  shuffle: 'Whether questions, answers, or both are shuffled independently for each generated version.',
}

// Used before the real config/capacity has loaded, and as the fallback when
// no pools are linked yet — all-zero rather than a hardcoded guess, since a
// nonzero placeholder here would misrepresent what the linked banks can
// actually supply.
// number_of_versions is no longer instructor-editable here — it will reflect
// how many times an instructor has duplicated this exam, wired up in a
// future PR — so it's fixed at 1 rather than surfaced as a form field.
const DEFAULTS = {
  number_of_versions: 1,
  questions_per_exam: 0,
  shuffle_strategy: 'both',
  randomization_seed: null,
  difficulty_distribution: { easy: 0, medium: 0, hard: 0 },
}

const STRATEGIES = {
  both: 'Questions and answers',
  questions: 'Questions only',
  answers: 'Answers only',
}

const DIFFICULTY_LEVELS = ['easy', 'medium', 'hard']

function isBlank (value) {
  return value === '' || value === null || value === undefined
}

// Unsaved parameter edits are kept here so they survive navigating away to
// edit a question bank and back (which remounts this panel) instead of
// silently disappearing.
function draftStorageKey (examId) {
  return `exam-params-draft-${examId}`
}

function readStoredDraft (examId) {
  try {
    const raw = window.sessionStorage.getItem(draftStorageKey(examId))
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function writeStoredDraft (examId, draft) {
  try {
    window.sessionStorage.setItem(draftStorageKey(examId), JSON.stringify(draft))
  } catch {
    // Non-critical: worst case the draft doesn't survive navigation.
  }
}

function clearStoredDraft (examId) {
  try {
    window.sessionStorage.removeItem(draftStorageKey(examId))
  } catch {
    // Non-critical.
  }
}

// When exactly two of the three difficulty fields have a value and the
// third is blank, the third can be inferred from Questions per exam.
function computeAutoFill (distribution, questionsPerExam) {
  const filledLevels = DIFFICULTY_LEVELS.filter((level) => !isBlank(distribution[level]))
  const blankLevels = DIFFICULTY_LEVELS.filter((level) => isBlank(distribution[level]))
  if (filledLevels.length !== 2 || blankLevels.length !== 1) return null
  const target = blankLevels[0]
  const sumFilled = filledLevels.reduce((sum, level) => sum + Number(distribution[level] || 0), 0)
  return { level: target, value: Math.max(0, Number(questionsPerExam || 0) - sumFilled) }
}

// Percentage-mode equivalent of computeAutoFill: when exactly two of the
// three percentage fields have a value, the third can be inferred so the
// three add up to 100%.
function computePercentageAutoFill (percentages) {
  const filledLevels = DIFFICULTY_LEVELS.filter((level) => !isBlank(percentages[level]))
  const blankLevels = DIFFICULTY_LEVELS.filter((level) => isBlank(percentages[level]))
  if (filledLevels.length !== 2 || blankLevels.length !== 1) return null
  const target = blankLevels[0]
  const sumFilled = filledLevels.reduce((sum, level) => sum + Number(percentages[level] || 0), 0)
  return { level: target, value: Math.max(0, 100 - sumFilled) }
}

// Bounds a percentage value to [0, 100] — the single source of truth for
// that bound, so the input field, the live preview, and the committed
// counts can never disagree (e.g. a typed "150" reading back as 150% while
// everything else silently treats it as 100%).
function clampPercent (value) {
  return Math.max(0, Math.min(100, Number(value) || 0))
}

// Converts a set of per-level percentages of `total` into integer counts.
// Rounding each level independently can undershoot `total` even when the
// percentages add up to exactly 100% (e.g. 33/33/34% of 10 -> 3/3/3 = 9, not
// 10). The largest-remainder method fixes that by handing the leftover
// unit(s) to whichever level(s) were rounded down the most.
function computeCountsFromPercentages (percentages, total) {
  const exact = DIFFICULTY_LEVELS.map((level) => {
    const percent = clampPercent(percentages[level])
    const raw = (percent / 100) * total
    return { level, floor: Math.floor(raw), remainder: raw - Math.floor(raw) }
  })
  const targetSum = Math.round(exact.reduce((sum, item) => sum + item.floor + item.remainder, 0))
  let extra = targetSum - exact.reduce((sum, item) => sum + item.floor, 0)

  const counts = {}
  exact.forEach((item) => { counts[item.level] = item.floor })
  for (const item of [...exact].sort((a, b) => b.remainder - a.remainder)) {
    if (extra <= 0) break
    counts[item.level] += 1
    extra -= 1
  }
  return counts
}

// A field left blank (rather than auto-filled or explicitly set) must not
// be sent to the backend, saved into a preset, or exported as ''.
function sanitizeDistribution (distribution) {
  const result = {}
  DIFFICULTY_LEVELS.forEach((level) => {
    result[level] = isBlank(distribution[level]) ? 0 : Number(distribution[level])
  })
  return result
}

function computePercentageText (distribution, questionsPerExam) {
  const total = Number(questionsPerExam) || 0
  const next = {}
  DIFFICULTY_LEVELS.forEach((level) => {
    const count = distribution[level]
    if (isBlank(count)) {
      next[level] = ''
    } else if (total <= 0) {
      next[level] = '0'
    } else {
      next[level] = String(Math.round((Number(count) / total) * 100))
    }
  })
  return next
}

function formatPresetSummary (configuration) {
  const parts = []
  if (!isBlank(configuration.number_of_versions)) {
    parts.push(`${configuration.number_of_versions} version${Number(configuration.number_of_versions) === 1 ? '' : 's'}`)
  }
  if (!isBlank(configuration.questions_per_exam)) {
    parts.push(`${configuration.questions_per_exam} questions`)
  }
  const distribution = configuration.difficulty_distribution || {}
  const difficultyParts = DIFFICULTY_LEVELS
    .filter((level) => !isBlank(distribution[level]))
    .map((level) => `${level} ${distribution[level]}`)
  if (difficultyParts.length) parts.push(difficultyParts.join(' · '))
  return parts.length ? parts.join(' · ') : 'Blank template'
}

export default function ExamParametersPanel({
  examId,
  examStatus,
  attachedQuestions = [],
  poolsVersion = 0,
  onReconciled = () => {},
  defaultExpanded = false,
}) {
  const [config, setConfig] = useState(DEFAULTS)
  const [draft, setDraft] = useState(DEFAULTS)
  const [history, setHistory] = useState([])
  const [presets, setPresets] = useState([])
  const [editing, setEditing] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [expanded, setExpanded] = useState(defaultExpanded)
  const defaultExpandedRef = useRef(defaultExpanded)
  const [busy, setBusy] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [autoFilledLevel, setAutoFilledLevel] = useState(null)
  // Set when decreasing Questions per exam can't be rebalanced across the
  // difficulty fields because mandatory questions already claim more slots
  // than the new total allows — see rebalanceDistributionForTotal.
  const [rebalanceError, setRebalanceError] = useState(null)
  const [percentageMode, setPercentageMode] = useState(false)
  const [percentageText, setPercentageText] = useState({ easy: '', medium: '', hard: '' })
  const [configMenuOpen, setConfigMenuOpen] = useState(false)
  const [loadPresetOpen, setLoadPresetOpen] = useState(false)
  const [previewPresetId, setPreviewPresetId] = useState(null)
  // Bank-aware cap: mandatory questions already on the exam plus whatever
  // else the linked pools can still supply, per difficulty. Both the
  // starting defaults (when nothing is saved yet) and Save's cap validation
  // are derived from this same number so they can never disagree.
  const [capacity, setCapacity] = useState({ easy: 0, medium: 0, hard: 0 })
  const [noPoolsLinked, setNoPoolsLinked] = useState(false)
  const [reconcileModalOpen, setReconcileModalOpen] = useState(false)
  const [reconcileCandidates, setReconcileCandidates] = useState([])
  const [pendingSkipPresetPrompt, setPendingSkipPresetPrompt] = useState(false)
  const [pendingCollapsePanel, setPendingCollapsePanel] = useState(false)
  const [pendingConfigPayload, setPendingConfigPayload] = useState(null)
  const [reconciling, setReconciling] = useState(false)
  // Carries the in-flight reconciliation preview across the (up to) two
  // confirmation steps below -- ReincludeQuestionsModal needs it to know
  // which difficulty each candidate belongs to, and the fresh-questions step
  // needs it to know how many new questions are still needed per difficulty
  // once the instructor's reinclude choices are factored in.
  const [pendingPreview, setPendingPreview] = useState(null)
  const [pendingReincludeIds, setPendingReincludeIds] = useState([])
  // Shown only when covering the increase in Questions per exam needs
  // brand-new questions from the linked bank(s) (reinclude candidates alone
  // aren't enough) -- lets the instructor choose how those new questions
  // split across difficulties instead of silently accepting the
  // proportional default.
  const [freshQuestionsModalOpen, setFreshQuestionsModalOpen] = useState(false)
  const [freshQuestionsDefaults, setFreshQuestionsDefaults] = useState({ easy: 0, medium: 0, hard: 0 })
  const [freshQuestionsAvailable, setFreshQuestionsAvailable] = useState({ easy: 0, medium: 0, hard: 0 })
  const fileRef = useRef(null)
  const configMenuButtonRef = useRef(null)
  const loadPresetButtonRef = useRef(null)
  // The difficulty counts as last explicitly chosen by the user (or loaded
  // from a saved config/preset) — distinct from `draft.difficulty_distribution`,
  // which can also hold two other kinds of transient/derived values that
  // must NOT be treated as a new "real" baseline:
  //  1. A field the user has backspaced to blank mid-edit, about to be
  //     retyped (see updateDifficulty) — losing the pre-clear value here
  //     would make the retype look like a fill-from-blank instead of a
  //     delta, silently desyncing Questions per exam from the total.
  //  2. The result of rebalanceDistributionForTotal when Questions per exam
  //     itself changes — always rebalancing from this stable baseline
  //     (rather than chaining off the last rebalance's rounded output)
  //     keeps repeated changes reversible, e.g. decreasing then increasing
  //     Questions per exam back to its original value restores the exact
  //     original counts instead of drifting into a rounding-induced
  //     capacity violation.
  const distributionBaselineRef = useRef(draft.difficulty_distribution)
  // Last attached-question composition signature capacity was fetched for
  // — see the refresh effect below attachedStats.
  const attachedCompositionRef = useRef(null)

  async function load() {
    setBusy(true)
    setLoadError('')
    try {
      const [configResponse, historyResponse, presetsResponse, availabilityResponse] = await Promise.all([
        fetchExamConstructionConfig(examId),
        fetchExamParameterHistory(examId),
        fetchExamPresets(),
        fetchPoolAvailability(examId),
      ])

      const rawCapacity = availabilityResponse.data?.capacity_by_difficulty || {}
      const capacityValues = {
        easy: Number(rawCapacity.easy) || 0,
        medium: Number(rawCapacity.medium) || 0,
        hard: Number(rawCapacity.hard) || 0,
      }
      setCapacity(capacityValues)

      const savedConfig = configResponse.data
      const hasSavedConfig = hasSavedConstructionConfig(savedConfig)
      const baseDefaults = hasSavedConfig
        ? DEFAULTS
        : {
            ...DEFAULTS,
            questions_per_exam: capacityValues.easy + capacityValues.medium + capacityValues.hard,
            difficulty_distribution: { ...capacityValues },
          }
      setNoPoolsLinked(!hasSavedConfig && capacityValues.easy + capacityValues.medium + capacityValues.hard === 0)

      // When nothing is saved yet, `savedConfig` is just the GET endpoint's
      // own zero/empty sentinel — merging it in would overwrite the
      // capacity-derived defaults right back to 0. Only spread it in once
      // it actually carries the instructor's real saved values.
      const next = hasSavedConfig
        ? { ...baseDefaults, ...savedConfig, difficulty_distribution: {
            ...baseDefaults.difficulty_distribution,
            ...(savedConfig.difficulty_distribution || {}),
          } }
        : baseDefaults
      setConfig(next)

      const storedDraft = readStoredDraft(examId)
      if (storedDraft && examStatus === 'draft') {
        setDraft(storedDraft)
        distributionBaselineRef.current = storedDraft.difficulty_distribution
        setEditing(true)
      } else {
        if (storedDraft) clearStoredDraft(examId)
        setDraft(next)
        distributionBaselineRef.current = next.difficulty_distribution
        setEditing(defaultExpandedRef.current && examStatus === 'draft')
      }

      setHistory(historyResponse.data || [])
      setPresets(presetsResponse.data || [])
    } catch (err) {
      setLoadError(getBackendErrorMessage(err, 'Unable to load exam parameters.'))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { load() }, [examId])
  useEffect(() => { setExpanded(defaultExpandedRef.current) }, [examId])

  // Keeps unsaved parameter edits around in sessionStorage so they survive
  // navigating away (e.g. to edit a question bank) and back.
  useEffect(() => {
    if (busy) return
    if (editing) {
      writeStoredDraft(examId, draft)
    } else {
      clearStoredDraft(examId)
    }
  }, [examId, editing, draft, busy])

  // Lightweight refreshes for after an action that only changed one slice of
  // server state — avoids re-fetching (and re-blanking the panel behind a
  // "Loading..." state via `busy`) everything `load()` pulls.
  async function loadHistory() {
    try {
      const historyResponse = await fetchExamParameterHistory(examId)
      setHistory(historyResponse.data || [])
    } catch {
      // Non-critical: the action that triggered this already succeeded.
    }
  }

  async function loadPresets() {
    try {
      const presetsResponse = await fetchExamPresets()
      setPresets(presetsResponse.data || [])
    } catch {
      // Non-critical: the action that triggered this already succeeded.
    }
  }

  useEffect(() => {
    if (!message) return undefined
    const timer = window.setTimeout(() => setMessage(''), 4000)
    return () => window.clearTimeout(timer)
  }, [message])

  // Action-triggered error feedback (e.g. a failed Save/Generate Seed click)
  // is transient — it clears on its own after a second. Field-level feedback
  // (validationError below, and the load failure banner) is not touched by
  // this timer and instead persists until the user changes the field or the
  // page reloads.
  useEffect(() => {
    if (!error) return undefined
    const timer = window.setTimeout(() => setError(''), 1000)
    return () => window.clearTimeout(timer)
  }, [error])

  // Stat cards (view mode) reflect the actual included-question count/split
  // rather than the last-saved target, so Save Draft in the question list
  // retroactively updates the cards without a dedicated backend call — the
  // same idea as the existing total-marks sync. Falls back to the saved
  // config's own numbers until questions are actually attached.
  const attachedStats = useMemo(() => {
    const included = (attachedQuestions || []).filter(isIncludedQuestion)
    const breakdown = { easy: 0, medium: 0, hard: 0 }
    included.forEach((question) => {
      if (breakdown[question.difficulty] !== undefined) breakdown[question.difficulty] += 1
    })
    // Softly-excluded questions are still attached and reconciliation can
    // restore them for free — tracked separately so a Questions-per-exam
    // increase can offer them back at their own difficulty instead of
    // guessing via proportional scaling (see rebalanceDistributionForTotal).
    const reincludableByDifficulty = { easy: 0, medium: 0, hard: 0 }
    ;(attachedQuestions || []).filter((question) => !isIncludedQuestion(question)).forEach((question) => {
      if (reincludableByDifficulty[question.difficulty] !== undefined) reincludableByDifficulty[question.difficulty] += 1
    })
    return {
      total: included.length,
      breakdown,
      mandatoryByDifficulty: mandatoryCountsByDifficulty(attachedQuestions),
      reincludableByDifficulty,
    }
  }, [attachedQuestions])

  // `capacity` (from load() above) is a point-in-time snapshot of what the
  // linked pools can supply. Attaching/removing/excluding questions in the
  // Select Your Questions panel persists to the backend immediately (not
  // just this panel's local draft), which changes that answer — without
  // this, `capacity` goes stale after the first load and Edit Parameters
  // can reject counts that are actually fine (e.g. reporting 0 available
  // for a difficulty that already has attached questions of that level).
  // Keyed on the actual per-difficulty composition (not the attachedQuestions
  // array reference) so a marks-only or mandatory-only edit doesn't trigger
  // a pointless refetch.
  useEffect(() => {
    // `poolsVersion` folded into the signature (rather than compared
    // separately) so linking/unlinking a question bank forces a refetch even
    // when attachedStats hasn't changed at all -- a bank link changes what
    // the pools can supply without attaching any question itself.
    const signature = `${poolsVersion}:${attachedStats.total}:${attachedStats.breakdown.easy}:${attachedStats.breakdown.medium}:${attachedStats.breakdown.hard}`
    if (busy) {
      attachedCompositionRef.current = signature
      return
    }
    if (attachedCompositionRef.current === signature) return
    attachedCompositionRef.current = signature
    fetchPoolAvailability(examId)
      .then((response) => {
        const rawCapacity = response.data.capacity_by_difficulty || {}
        setCapacity({
          easy: Number(rawCapacity.easy) || 0,
          medium: Number(rawCapacity.medium) || 0,
          hard: Number(rawCapacity.hard) || 0,
        })
      })
      .catch(() => {
        // Non-critical: the stale capacity stays in place, same as before
        // this refresh existed.
      })
  }, [examId, busy, poolsVersion, attachedStats.total, attachedStats.breakdown.easy, attachedStats.breakdown.medium, attachedStats.breakdown.hard])

  const requiredFieldsBlank = isBlank(draft.questions_per_exam)
  const hasAttachedQuestions = (attachedQuestions || []).length > 0
  // rebalanceError takes priority over the generic mismatch/cap checks
  // below: it's set only when a Questions-per-exam decrease couldn't be
  // rebalanced because mandatory questions already claim more slots than
  // the new total allows (see rebalanceDistributionForTotal), which is a
  // more specific, more actionable message than "totals X; expected Y".
  //
  // `capacity` (attached-included + attached-excluded + spare-in-bank) is
  // the true ceiling for a difficulty regardless of how growth would later
  // be fulfilled, so this stays a hard, immediate block: it only ever fires
  // when the request is genuinely infeasible. Requests that are within
  // capacity but above what's currently included pass through here and are
  // instead resolved at Save time by reconciliation (startReconciliation),
  // which offers to cover the gap by re-including excluded questions and/or
  // confirming a split of brand-new ones.
  const validationError = requiredFieldsBlank
    ? 'Questions per exam is required.'
    : rebalanceError || computeParameterValidationError(draft.difficulty_distribution, draft.questions_per_exam, {
        capacity,
        mandatoryCounts: attachedStats.mandatoryByDifficulty,
      })
  const finalized = examStatus !== 'draft'
  const displayQuestionsPerExam = hasAttachedQuestions ? attachedStats.total : config.questions_per_exam
  const displayDistribution = hasAttachedQuestions ? attachedStats.breakdown : config.difficulty_distribution

  function update(field, value) {
    if (field === 'questions_per_exam') {
      setAutoFilledLevel(null)
      if (!isBlank(value)) {
        const newTotal = Math.max(0, Number(value) || 0)
        const currentTotal = distributionTotal(draft.difficulty_distribution)
        if (newTotal !== currentTotal) {
          // Changing the total (up or down) rebalances the difficulty
          // fields to match it, preserving their current proportions as
          // closely as possible and never dropping a level below its
          // mandatory floor.
          // Deliberately scales from distributionBaselineRef (the last
          // explicitly-chosen distribution), not the previous rebalance's
          // own output and not draft.difficulty_distribution — otherwise a
          // round trip through two total changes would chain off rounded
          // intermediate counts instead of restoring the original
          // composition exactly.
          const result = rebalanceDistributionForTotal(distributionBaselineRef.current, attachedStats.mandatoryByDifficulty, newTotal, attachedStats.reincludableByDifficulty)
          if (result.counts) {
            setRebalanceError(null)
            setDraft((current) => ({ ...current, questions_per_exam: value, difficulty_distribution: result.counts }))
            if (percentageMode) setPercentageText(computePercentageText(result.counts, value))
          } else {
            setRebalanceError(result.error)
            setDraft((current) => ({ ...current, questions_per_exam: value }))
          }
          return
        }
      }
      setRebalanceError(null)
      if (percentageMode) {
        setPercentageText(computePercentageText(draft.difficulty_distribution, value))
      }
    }
    setDraft((current) => ({ ...current, [field]: value }))
  }

  // Matches updateDifficulty's blank-on-delete behavior: clearing the input
  // stays blank instead of snapping to 0.
  function updateNumberField (field, value) {
    update(field, value === '' ? '' : Math.max(0, Number(value) || 0))
  }

  function applyDraft(nextDraft) {
    setDraft(nextDraft)
    distributionBaselineRef.current = nextDraft.difficulty_distribution
    setAutoFilledLevel(null)
    if (percentageMode) {
      setPercentageText(computePercentageText(nextDraft.difficulty_distribution, nextDraft.questions_per_exam))
    }
  }

  function setDifficultyValue(level, rawValue) {
    setDraft((current) => ({
      ...current,
      difficulty_distribution: { ...current.difficulty_distribution, [level]: rawValue },
    }))
    setAutoFilledLevel((current) => (current === level ? null : current))
  }

  function updateDifficulty(level, value) {
    // The delta is computed against what's currently displayed for this
    // field, not distributionBaselineRef directly — a total-driven
    // rebalance changes what's shown without moving the baseline (see the
    // comment in update() above), so diffing against the stale baseline
    // here would silently miscompute the delta after a rebalance. The one
    // exception: backspacing a field to clear it before typing the
    // replacement digit fires this handler with the field already blank,
    // and diffing against that transient blank (instead of the last real
    // value) would drop the Questions-per-exam adjustment entirely — so
    // fall back to the baseline's last non-blank value in that case.
    const displayedValue = draft.difficulty_distribution[level]
    const baselineValue = isBlank(displayedValue) ? distributionBaselineRef.current[level] : displayedValue
    const nextValue = value === '' ? '' : Math.max(0, Number(value) || 0)
    setRebalanceError(null)

    // Filling in a previously-blank field has nothing to "follow" — that's
    // left to handleDifficultyBlur's auto-fill. Editing an already-set
    // count keeps Questions per exam in sync by the same delta, so a
    // single-field edit (e.g. Easy 2 -> 1) just works without also having
    // to separately retype the total; the actual question added/removed on
    // Save is chosen by the reconciliation flow, never a hard delete.
    if (isBlank(baselineValue) || isBlank(nextValue)) {
      setDifficultyValue(level, nextValue)
      return
    }

    const delta = Number(nextValue) - Number(baselineValue)
    setDraft((current) => ({
      ...current,
      questions_per_exam: Math.max(0, Number(current.questions_per_exam || 0) + delta),
      difficulty_distribution: { ...current.difficulty_distribution, [level]: nextValue },
    }))
    distributionBaselineRef.current = { ...distributionBaselineRef.current, [level]: nextValue }
    setAutoFilledLevel((current) => (current === level ? null : current))
  }

  // Confirmation for auto-fill is "focus leaves the difficulty fields" —
  // clicking into the third (blank) field or clicking anywhere else both
  // blur whichever field was just edited, so a single blur handler on the
  // fieldset covers both cases.
  function handleDifficultyBlur() {
    const autoFill = computeAutoFill(draft.difficulty_distribution, draft.questions_per_exam)
    if (!autoFill) return
    setDraft((current) => ({
      ...current,
      difficulty_distribution: { ...current.difficulty_distribution, [autoFill.level]: autoFill.value },
    }))
    distributionBaselineRef.current = { ...distributionBaselineRef.current, [autoFill.level]: autoFill.value }
    setAutoFilledLevel(autoFill.level)
    if (percentageMode) {
      setPercentageText(computePercentageText(
        { ...draft.difficulty_distribution, [autoFill.level]: autoFill.value },
        draft.questions_per_exam
      ))
    }
  }

  function togglePercentageMode() {
    if (!percentageMode) {
      setPercentageText(computePercentageText(draft.difficulty_distribution, draft.questions_per_exam))
    }
    setPercentageMode((current) => !current)
  }

  function updateDifficultyPercentageText(level, value) {
    // Normalize what's actually shown, not just what's saved — otherwise a
    // typed "150" keeps reading back as 150% while validation and the
    // saved counts silently treat it as 100%.
    const normalized = value === '' ? '' : String(clampPercent(value))
    setPercentageText((current) => ({ ...current, [level]: normalized }))
    setAutoFilledLevel((current) => (current === level ? null : current))
  }

  // The percentage boxes are left showing exactly what was typed (not
  // re-derived from the rounded counts) so committing one field doesn't
  // overwrite what's still typed into another before the user has tabbed
  // through all three.
  function commitDifficultyPercentage(level) {
    const total = Number(draft.questions_per_exam) || 0
    const rawText = percentageText[level]

    if (rawText === '' || total <= 0) {
      const nextValue = rawText === '' ? '' : 0
      setDraft((current) => ({
        ...current,
        difficulty_distribution: { ...current.difficulty_distribution, [level]: nextValue },
      }))
      if (!isBlank(nextValue)) {
        distributionBaselineRef.current = { ...distributionBaselineRef.current, [level]: nextValue }
      }
      setAutoFilledLevel(null)
      return
    }

    const counts = computeCountsFromPercentages(percentageText, total)
    setDraft((current) => ({
      ...current,
      difficulty_distribution: { ...current.difficulty_distribution, ...counts },
    }))
    distributionBaselineRef.current = { ...distributionBaselineRef.current, ...counts }
    setAutoFilledLevel(null)
  }

  // Mirrors handleDifficultyBlur (count mode): once two of the three
  // percentage fields are filled and focus leaves the group, the third is
  // inferred so the split adds up to 100%.
  function handleDifficultyPercentageBlur() {
    const autoFill = computePercentageAutoFill(percentageText)
    if (!autoFill) return
    const nextPercentageText = { ...percentageText, [autoFill.level]: String(autoFill.value) }
    setPercentageText(nextPercentageText)
    setAutoFilledLevel(autoFill.level)

    const total = Number(draft.questions_per_exam) || 0
    if (total > 0) {
      const counts = computeCountsFromPercentages(nextPercentageText, total)
      setDraft((current) => ({
        ...current,
        difficulty_distribution: { ...current.difficulty_distribution, ...counts },
      }))
      distributionBaselineRef.current = { ...distributionBaselineRef.current, ...counts }
    }
  }

  // Live "(N questions)" preview shown next to a percentage field as the
  // user types, independent of the largest-remainder split applied on
  // commit — a straightforward per-field rounding is clearer as an
  // in-progress hint than the redistributed final count would be.
  function percentagePreviewCount(level) {
    const total = Number(draft.questions_per_exam) || 0
    const rawText = percentageText[level]
    if (isBlank(rawText) || total <= 0) return null
    const percent = clampPercent(rawText)
    return Math.round((percent / 100) * total)
  }

  // Once questions are attached, "Save Preset" may need to reconcile the
  // actual attached-question set to the new target (add/remove questions)
  // instead of just rewriting the config row — this decides whether that's
  // necessary for the given payload.
  function reconciliationTargetDiffers(payload) {
    const included = (attachedQuestions || []).filter(isIncludedQuestion)
    if (Number(payload.questions_per_exam) !== included.length) return true
    const currentBreakdown = { easy: 0, medium: 0, hard: 0 }
    included.forEach((question) => {
      if (currentBreakdown[question.difficulty] !== undefined) currentBreakdown[question.difficulty] += 1
    })
    return DIFFICULTY_LEVELS.some(
      (level) => Number(payload.difficulty_distribution[level] || 0) !== currentBreakdown[level]
    )
  }

  // Shared by both save paths below — runs only after the exam-level save
  // has actually succeeded, and its own failure is reported without
  // implying the (already-successful) save failed.
  async function maybeCreatePreset(payload) {
    const presetName = window.prompt('Also save these parameters as a reusable preset? Enter a name, or leave blank to skip.')
    if (!presetName?.trim()) return
    try {
      await createExamPreset({ name: presetName.trim(), configuration: payload })
      // Refresh only the preset list — createExamPreset already succeeded,
      // so a hiccup in this follow-up fetch must not blame the save itself.
      await loadPresets()
      setMessage('Parameters saved and preset created.')
    } catch (err) {
      setMessage('')
      setError(getBackendErrorMessage(err, 'Parameters saved, but the preset could not be created.'))
    }
  }

  async function finalizeReconciliation(payload, reincludeQuestionIds, options = {}) {
    const { skipPresetPrompt = false, collapsePanel = false } = options
    setReconciling(true)
    setSaving(true)
    setError('')
    try {
      const response = await applyReconciliation(examId, {
        ...payload,
        questions_per_exam: Number(payload.questions_per_exam),
        reinclude_question_ids: reincludeQuestionIds,
      })
      const newConfig = response.data.config
      setConfig(newConfig)
      applyDraft(newConfig)
      setEditing(false)
      if (collapsePanel) {
        setExpanded(false)
        setShowHistory(false)
      }
      setReconcileModalOpen(false)
      setFreshQuestionsModalOpen(false)
      setPendingConfigPayload(null)
      setReconcileCandidates([])
      setPendingPreview(null)
      setPendingReincludeIds([])
      setPendingCollapsePanel(false)
      setMessage('Parameters saved and questions reconciled.')
      await loadHistory()
      onReconciled(response.data)
      setSaving(false)
      setReconciling(false)
      if (!skipPresetPrompt) await maybeCreatePreset(payload)
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Unable to save exam parameters.'))
      setSaving(false)
      setReconciling(false)
    }
  }

  // How many brand-new (not-currently-attached) questions per difficulty
  // are still needed once the instructor's reinclude choices are applied --
  // `preview.added_by_difficulty` is the full growth per level regardless of
  // reinclude choices, so subtracting however many of *this* level's
  // reincludable candidates actually got selected (which may be fewer than
  // preview's own default of "all of them", if the instructor unchecked
  // some) gives the true remaining gap that must come from the bank pool.
  function computeFreshNeeded(preview, reincludeIds) {
    const idToLevel = new Map((preview.reincludable_excluded || []).map((q) => [q.question_id, q.difficulty]))
    const reincludedByLevel = { easy: 0, medium: 0, hard: 0 }
    reincludeIds.forEach((id) => {
      const level = idToLevel.get(id)
      if (level) reincludedByLevel[level] += 1
    })
    const fresh = {}
    DIFFICULTY_LEVELS.forEach((level) => {
      fresh[level] = Math.max(0, Number(preview.added_by_difficulty?.[level] || 0) - reincludedByLevel[level])
    })
    return fresh
  }

  async function startReconciliation(payload, options = {}) {
    const { skipPresetPrompt = false, autoConfirmReinclude = false, collapsePanel = false } = options
    setSaving(true)
    setError('')
    try {
      const previewResponse = await fetchReconciliationPreview(examId, {
        questions_per_exam: Number(payload.questions_per_exam),
        difficulty_distribution: payload.difficulty_distribution,
      })
      const preview = previewResponse.data
      // Defense-in-depth: the live validationError check should already
      // have blocked Save before this is ever reached, but the plan is
      // always recomputed fresh here in case attached-question state
      // changed since the form was last rendered (e.g. another tab).
      if (preview.has_mandatory_conflict) {
        setError(getMandatoryConflictGuidance(preview.mandatory_conflict))
        setSaving(false)
        return
      }
      if (preview.has_shortfall) {
        setError('Selected question bank does not have enough questions to proceed.')
        setSaving(false)
        return
      }
      if (preview.reincludable_excluded?.length > 0 && !autoConfirmReinclude) {
        setPendingConfigPayload(payload)
        setPendingPreview(preview)
        setReconcileCandidates(preview.reincludable_excluded)
        setPendingSkipPresetPrompt(skipPresetPrompt)
        setPendingCollapsePanel(collapsePanel)
        setReconcileModalOpen(true)
        setSaving(false)
        return
      }
      const reincludeIds = autoConfirmReinclude
        ? (preview.reincludable_excluded || []).map((question) => question.question_id)
        : []
      await proceedPastReinclude(payload, reincludeIds, preview, { skipPresetPrompt, autoConfirmReinclude, collapsePanel })
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Unable to preview parameter changes.'))
      setSaving(false)
    }
  }

  // Shared by every path that has just settled which excluded questions (if
  // any) will be re-included: either finalize immediately, or -- if
  // reinclusion alone doesn't cover the growth -- pause for the instructor
  // to confirm how the remaining brand-new questions should split across
  // difficulties. Skipped under autoConfirmReinclude (compatible preset
  // apply), which is meant to apply immediately without any prompts, same
  // as it already skips the reinclude step.
  async function proceedPastReinclude(payload, reincludeIds, preview, options = {}) {
    const { skipPresetPrompt = false, autoConfirmReinclude = false, collapsePanel = false } = options
    const fresh = computeFreshNeeded(preview, reincludeIds)
    const totalFresh = DIFFICULTY_LEVELS.reduce((sum, level) => sum + fresh[level], 0)
    if (totalFresh > 0 && !autoConfirmReinclude) {
      setPendingConfigPayload(payload)
      setPendingReincludeIds(reincludeIds)
      setFreshQuestionsDefaults(fresh)
      setFreshQuestionsAvailable(preview.available_by_difficulty || { easy: 0, medium: 0, hard: 0 })
      setPendingSkipPresetPrompt(skipPresetPrompt)
      setPendingCollapsePanel(collapsePanel)
      setFreshQuestionsModalOpen(true)
      setSaving(false)
      return
    }
    await finalizeReconciliation(payload, reincludeIds, { skipPresetPrompt, collapsePanel })
  }

  function handleReincludeConfirm(selectedIds) {
    if (!pendingConfigPayload || !pendingPreview) return
    const payload = pendingConfigPayload
    const preview = pendingPreview
    setReconcileModalOpen(false)
    setReconcileCandidates([])
    setPendingPreview(null)
    proceedPastReinclude(payload, selectedIds, preview, {
      skipPresetPrompt: pendingSkipPresetPrompt,
      collapsePanel: pendingCollapsePanel,
    })
  }

  function handleReincludeCancel() {
    setReconcileModalOpen(false)
    setPendingConfigPayload(null)
    setReconcileCandidates([])
    setPendingPreview(null)
    setPendingSkipPresetPrompt(false)
    setPendingCollapsePanel(false)
  }

  // The counts entered here replace only the "brand-new" slice of the
  // target distribution -- current attached counts and whatever's being
  // reincluded are already fixed by this point, so shifting the new-question
  // split across difficulties just means adding the edited counts (and
  // subtracting the original default ones) from the payload's difficulty
  // totals, leaving Questions per exam itself untouched.
  function handleFreshQuestionsConfirm(editedFresh) {
    if (!pendingConfigPayload) return
    const nextDistribution = { ...pendingConfigPayload.difficulty_distribution }
    DIFFICULTY_LEVELS.forEach((level) => {
      const original = Number(nextDistribution[level] || 0)
      const defaultFresh = Number(freshQuestionsDefaults[level] || 0)
      const chosenFresh = Number(editedFresh[level] || 0)
      nextDistribution[level] = original - defaultFresh + chosenFresh
    })
    const payload = { ...pendingConfigPayload, difficulty_distribution: nextDistribution }
    setFreshQuestionsModalOpen(false)
    finalizeReconciliation(payload, pendingReincludeIds, {
      skipPresetPrompt: pendingSkipPresetPrompt,
      collapsePanel: pendingCollapsePanel,
    })
  }

  function handleFreshQuestionsCancel() {
    setFreshQuestionsModalOpen(false)
    setPendingConfigPayload(null)
    setPendingReincludeIds([])
    setPendingSkipPresetPrompt(false)
    setPendingCollapsePanel(false)
  }

  // Single commit path shared by "Save Preset", "Apply Preset", and a
  // compatible preset's direct-apply. Validates the exact payload being
  // committed (not the live `draft`/`validationError`, since a compatible
  // preset's payload is applied before that state's re-render has
  // happened) and either rewrites the config directly or, once questions
  // are attached and the target actually changed, goes through
  // reconciliation (preview -> maybe confirm re-includes -> apply) so the
  // attached-question set never silently drifts out of sync with the saved
  // target.
  async function commitParameters(payload, options = {}) {
    const { skipPresetPrompt = false, autoConfirmReinclude = false, requireConfirm = true, collapsePanel = false } = options
    if (finalized) return
    // Mirrors the live validationError above -- validates the exact payload
    // being committed against the same hard capacity ceiling and mandatory
    // floor.
    const issue = computeParameterValidationError(payload.difficulty_distribution, payload.questions_per_exam, {
      capacity,
      mandatoryCounts: attachedStats.mandatoryByDifficulty,
    })
    if (issue) {
      setError(issue)
      return
    }
    if (requireConfirm && !window.confirm('Save these parameter changes? Existing variants may need regeneration.')) return

    if ((attachedQuestions || []).length > 0 && reconciliationTargetDiffers(payload)) {
      await startReconciliation(payload, { skipPresetPrompt, autoConfirmReinclude, collapsePanel })
      return
    }

    setSaving(true)
    setError('')
    try {
      const response = await patchExamConstructionConfig(examId, payload)
      setConfig(response.data)
      applyDraft(response.data)
      setEditing(false)
      if (collapsePanel) {
        setExpanded(false)
        setShowHistory(false)
      }
      setMessage('Parameters saved and audit history updated.')
      await loadHistory()
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Unable to save exam parameters.'))
      setSaving(false)
      return
    }
    setSaving(false)
    if (!skipPresetPrompt) await maybeCreatePreset(payload)
  }

  // "Save Changes" commits the draft to the exam and, if the instructor
  // names one, also saves those same values as a reusable preset. A fresh
  // randomization seed is generated as part of this commit rather than via
  // a separate user-facing action.
  async function saveAndPreset() {
    const seed = await generateSeed()
    if (seed === null) return
    const payload = {
      ...draft,
      randomization_seed: seed,
      difficulty_distribution: sanitizeDistribution(draft.difficulty_distribution),
    }
    await commitParameters(payload)
  }

  // "Apply Changes" is the same commit path without the trailing "also save
  // as a new preset?" prompt or the "save changes?" confirm dialog — for
  // applying the currently-edited values (often loaded from an existing
  // preset) without creating a duplicate. Also generates a fresh seed.
  async function applyPreset() {
    const seed = await generateSeed()
    if (seed === null) return
    const payload = {
      ...draft,
      randomization_seed: seed,
      difficulty_distribution: sanitizeDistribution(draft.difficulty_distribution),
    }
    await commitParameters(payload, { skipPresetPrompt: true, requireConfirm: false })
  }

  // Loading a compatible preset applies it immediately: no confirm dialog,
  // no "save as preset?" prompt, and any excluded questions the plan would
  // reinclude are accepted automatically (safe, since reinclusion is
  // strictly additive and compatibility was already established by
  // presetIsCompatible before this preset's Load Preset button offered
  // this path).
  async function applyPresetDirectly(preset) {
    const nextDraft = { ...DEFAULTS, ...preset.configuration }
    const payload = { ...nextDraft, difficulty_distribution: sanitizeDistribution(nextDraft.difficulty_distribution) }
    applyDraft(nextDraft)
    setLoadPresetOpen(false)
    setPreviewPresetId(null)
    await commitParameters(payload, {
      skipPresetPrompt: true,
      autoConfirmReinclude: true,
      requireConfirm: false,
      collapsePanel: true,
    })
  }

  // Whether a preset's saved parameters can be applied to this exam as-is
  // right now, using the same validation rule the edit form itself is
  // gated on (mismatch / bank capacity / mandatory floor) — cheap and
  // reuses already-fetched data, so it's computed fresh per preset on
  // render rather than fetched. Blank/unset presets aren't meaningfully
  // "compatible" or "incompatible", so they're treated as incompatible
  // (routed to Edit Parameters for the instructor to fill in).
  function presetIsCompatible(preset) {
    const config = preset.configuration || {}
    if (isBlank(config.questions_per_exam) || Number(config.questions_per_exam) <= 0) return false
    return computeParameterValidationError(config.difficulty_distribution || {}, config.questions_per_exam, {
      capacity,
      mandatoryCounts: attachedStats.mandatoryByDifficulty,
    }) === null
  }

  // The randomization seed is no longer a visible/editable field — it's
  // generated fresh behind the scenes whenever Save Changes or Apply Changes
  // commits a new configuration, and is only ever surfaced again via
  // Export Configuration. Returns the new seed (or null on failure) so
  // callers can fold it directly into the payload they're about to commit.
  async function generateSeed() {
    if (finalized) return null
    try {
      const response = await generateExamRandomizationSeed(examId)
      const seed = response.data.randomization_seed
      setConfig((current) => ({ ...current, randomization_seed: seed }))
      setDraft((current) => ({ ...current, randomization_seed: seed }))
      return seed
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Unable to generate a randomization seed.'))
      return null
    }
  }

  // Initializes the editable fields from the exam's actual current
  // composition (what's really attached and included right now) rather
  // than the last-saved construction config, which can go stale once
  // questions are individually mandatory-toggled or excluded from the
  // question list without going through this panel's Save.
  function openBlankEditing() {
    if (hasAttachedQuestions) {
      applyDraft({
        ...config,
        questions_per_exam: attachedStats.total,
        difficulty_distribution: { ...attachedStats.breakdown },
      })
    }
    setRebalanceError(null)
    setEditing(true)
  }

  function closeLoadPreset() {
    setLoadPresetOpen(false)
    setPreviewPresetId(null)
  }

  // Clicking a preset row previews its values first; loading it into the
  // draft is a separate, explicit step (togglePresetPreview + selectPreset)
  // so the instructor can see what they're about to overwrite the form with.
  function togglePresetPreview(presetId) {
    setPreviewPresetId((current) => (current === presetId ? null : presetId))
  }

  function selectPreset(preset) {
    applyDraft({ ...DEFAULTS, ...preset.configuration })
    setEditing(true)
    setLoadPresetOpen(false)
    setPreviewPresetId(null)
  }

  function exportHistory() {
    const rows = [['changed_at', 'parameter', 'old_value', 'new_value', 'reason'], ...history.map((entry) => [
      entry.changed_at, entry.parameter_name, entry.old_value || '', entry.new_value || '', entry.change_reason || '',
    ])]
    const csv = rows.map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `exam-${examId}-parameter-history.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  async function removePreset(presetId) {
    if (!window.confirm('Delete this preset?')) return
    try {
      await deleteExamPreset(presetId)
      await loadPresets()
      setPreviewPresetId((current) => (current === presetId ? null : current))
      setMessage('Preset deleted.')
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Unable to delete preset.'))
    }
  }

  function exportConfig() {
    const exportable = { ...draft, difficulty_distribution: sanitizeDistribution(draft.difficulty_distribution) }
    const blob = new Blob([JSON.stringify(exportable, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `exam-${examId}-parameters.json`
    link.click()
    URL.revokeObjectURL(url)
  }

  function importConfig(event) {
    const file = event.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        applyDraft({ ...DEFAULTS, ...JSON.parse(reader.result) })
        setEditing(true)
        setMessage('Configuration imported; review and save it.')
      } catch { setError('Configuration file is not valid JSON.') }
    }
    reader.readAsText(file)
  }

  function toggleExpanded() {
    if (expanded) {
      setShowHistory(false)
      setConfigMenuOpen(false)
      setLoadPresetOpen(false)
      setPreviewPresetId(null)
      applyDraft(config)
      setEditing(false)
      setExpanded(false)
      return
    }
    setExpanded(true)
    if (!finalized) openBlankEditing()
  }

  if (busy) return <p className={styles.muted}>Loading parameter controls...</p>

  return (
    <section
      className={`${styles.panel} ${expanded ? '' : styles.panelCollapsed}`}
      aria-labelledby="parameter-controls-heading"
    >
      <div className={styles.header}>
        <div className={styles.headerLeft}>
          <button
            type="button"
            className={styles.sectionToggle}
            onClick={toggleExpanded}
            aria-expanded={expanded}
            aria-label="Exam Parameters"
          >
            <span className={styles.toggleTitleRow}>
              <span className={styles.chevron} aria-hidden="true">{expanded ? '▾' : '▸'}</span>
              <span id="parameter-controls-heading">Exam Parameters</span>
            </span>
            {!expanded && (
              <span className={styles.collapsedSummary}>
                <span>Questions: {displayQuestionsPerExam}</span>
                <span>Shuffle strategy: {STRATEGIES[config.shuffle_strategy] || 'Questions and answers'}</span>
                <span>Easy {displayDistribution.easy || 0} · Medium {displayDistribution.medium || 0} · Hard {displayDistribution.hard || 0}</span>
              </span>
            )}
          </button>
          {expanded && <div className={styles.presetToolbar}>
            {!finalized && (
              <>
                <span className={styles.actionWithInfo}>
                  <button type="button" className={`${styles.tintButton} ${styles.tintPrimary}`} onClick={openBlankEditing}>Edit Parameters</button>
                  <InfoTooltip text="Open the form below to edit questions per exam, shuffle strategy, and difficulty distribution." />
                </span>
                <span className={styles.actionWithInfo}>
                  <button
                    ref={loadPresetButtonRef}
                    type="button"
                    className={`${styles.tintButton} ${styles.tintNeutral}`}
                    aria-haspopup="listbox"
                    aria-expanded={loadPresetOpen}
                    onClick={() => (loadPresetOpen ? closeLoadPreset() : setLoadPresetOpen(true))}
                  >
                    Load Parameters
                  </button>
                  <InfoTooltip text="Load a previously saved preset's values into the edit form below." />
                </span>
              </>
            )}
            <span className={styles.actionWithInfo}>
              <button
                ref={configMenuButtonRef}
                type="button"
                className={`${styles.tintButton} ${styles.tintNeutral}`}
                aria-haspopup="menu"
                aria-expanded={configMenuOpen}
                onClick={() => setConfigMenuOpen((current) => !current)}
              >
                Import/Export Configuration
              </button>
              <InfoTooltip text="Import parameter values from a JSON file, or export the current values (including the randomization seed) to a JSON file." />
            </span>
            <input ref={fileRef} hidden type="file" accept="application/json" onChange={importConfig} />
            <Tooltip content="Show a log of who changed each parameter and when.">
              <button
                type="button"
                className={`${styles.tintButton} ${styles.tintNeutral} ${styles.historyToolbarButton}`}
                onClick={() => setShowHistory((current) => !current)}
              >
                {showHistory ? 'Hide History' : 'View History'}
              </button>
            </Tooltip>
          </div>}
        </div>
      </div>

      {expanded && <>
      {loadError && <p className={styles.error} role="alert">{loadError}</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {message && <p className={styles.success} role="status">{message}</p>}
      {finalized && <p className={styles.warning}>Finalized exams cannot edit parameters or generate seeds.</p>}

      <div className={styles.panelBody}>
      <div className={styles.panelMain}>
      {/* Both views stay mounted and are toggled with CSS rather than an
          unmount/remount JSX conditional — applying a preset (which flips
          `editing` from false to true) would otherwise tear down and
          rebuild this entire section, reading as the whole panel reloading
          instead of just its values updating. */}
      <div className={editing ? styles.hidden : styles.statGrid} hidden={editing}>
          <div className={styles.statCard}>
            <span className={styles.statLabel}>Questions per exam<InfoTooltip text={PARAM_EXPLANATIONS.questions} /></span>
            <strong className={styles.statValue}>{displayQuestionsPerExam}</strong>
          </div>
          <div className={styles.statCard}>
            <span className={styles.statLabel}>Shuffle strategy<InfoTooltip text={PARAM_EXPLANATIONS.shuffle} /></span>
            <strong className={styles.statValue}>{STRATEGIES[config.shuffle_strategy] || 'Questions and answers'}</strong>
          </div>
          <div className={styles.statCard}>
            <span className={styles.statLabel}>Difficulty distribution<InfoTooltip text={PARAM_EXPLANATIONS.difficulty} /></span>
            <strong className={styles.statValue}>
              {Object.entries(displayDistribution || {}).map(([key, value]) => `${key} ${value}`).join(' · ')}
            </strong>
          </div>
        </div>

      <div className={editing ? `${styles.form} ${styles.formAccent}` : styles.hidden} hidden={!editing}>
          <div className={styles.paramGrid}>
            <div className={styles.topParameterFields}>
              <label className={styles.paramLine}>
                <span>Questions Per Exam:</span>
                <input
                  className={styles.compactInput}
                  aria-label="Questions per exam"
                  type="number"
                  min="1"
                  value={draft.questions_per_exam}
                  onChange={(e) => updateNumberField('questions_per_exam', e.target.value)}
                />
                <InfoTooltip text={PARAM_EXPLANATIONS.questions} />
              </label>
              <label className={styles.paramLine}>
                <span>Shuffle Strategy:</span>
                <select
                  className={`${styles.compactInput} ${styles.strategyInput}`}
                  aria-label="Shuffle strategy"
                  value={draft.shuffle_strategy}
                  onChange={(e) => update('shuffle_strategy', e.target.value)}
                >
                  {Object.entries(STRATEGIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
                <InfoTooltip text={PARAM_EXPLANATIONS.shuffle} />
              </label>
            </div>

            <fieldset
              className={`${styles.paramCol} ${styles.quadrantFieldset} ${styles.difficultyCard}`}
              onBlur={percentageMode ? handleDifficultyPercentageBlur : handleDifficultyBlur}
            >
              <div className={styles.difficultyCardHeader}>
                <span className={styles.difficultyCardTitle}>
                  Difficulty distribution<InfoTooltip text={PARAM_EXPLANATIONS.difficulty} />
                </span>
                <button type="button" className={styles.percentageToggle} onClick={togglePercentageMode}>
                  {percentageMode ? 'Enter Count' : 'Enter Percentage'}
                </button>
              </div>
              <div className={styles.difficultyFields}>
              {DIFFICULTY_LEVELS.map((level) => {
                const previewCount = percentageMode ? percentagePreviewCount(level) : null
                return (
                  <label key={level} className={`${styles.paramLine} ${styles.difficultyField}`}>
                    <span className={styles.levelLabel}>{level}</span>
                    {percentageMode ? (
                      <span className={styles.percentageInputRow}>
                        <input
                          className={styles.compactInput}
                          aria-label={level}
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          value={percentageText[level]}
                          onChange={(e) => updateDifficultyPercentageText(level, e.target.value.replace(/[^0-9]/g, ''))}
                          onBlur={() => commitDifficultyPercentage(level)}
                        />
                        <span className={styles.percentSign} aria-hidden="true">%</span>
                        {previewCount !== null && (
                          <span className={styles.percentagePreview} aria-hidden="true">
                            ({previewCount} question{previewCount === 1 ? '' : 's'})
                          </span>
                        )}
                      </span>
                    ) : (
                      <input
                        className={styles.compactInput}
                        aria-label={level}
                        type="number"
                        min="0"
                        value={draft.difficulty_distribution[level] ?? ''}
                        onChange={(e) => updateDifficulty(level, e.target.value)}
                      />
                    )}
                    <span className={styles.availableCount}>{capacity[level] || 0} available</span>
                    {autoFilledLevel === level && <span className={styles.autoFilledNote}>Auto-filled</span>}
                  </label>
                )
              })}
              </div>
            </fieldset>

            <div className={styles.paramButtonsRow}>
              <div className={styles.paramButtonsLeft}>
                {noPoolsLinked && (
                  <p className={`${styles.warning} ${styles.warningInline}`}>
                    No question bank is linked to this exam.
                  </p>
                )}
                <button
                  type="button"
                  className={`${styles.tintButton} ${styles.tintPrimary}`}
                  onClick={saveAndPreset}
                  disabled={saving || Boolean(validationError)}
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
                <button
                  type="button"
                  className={`${styles.tintButton} ${styles.tintPrimary}`}
                  onClick={applyPreset}
                  disabled={saving || Boolean(validationError)}
                >
                  {saving ? 'Applying...' : 'Apply Changes'}
                </button>
              </div>
              <button
                type="button"
                className={`${styles.tintButton} ${styles.tintDanger} ${styles.cancelButton}`}
                onClick={() => { applyDraft(config) }}
              >
                Cancel Changes
              </button>
            </div>
          </div>

          {validationError && <p className={styles.error}>{validationError}</p>}
        </div>
      </div>

      {showHistory && (
        <div className={styles.historySidebar}>
          <div className={styles.historyPanel}>
            <div className={styles.historyPanelHeader}>
              <h3>Parameter History</h3>
              <button
                type="button"
                className={styles.historyPanelClose}
                aria-label="Close"
                onClick={() => setShowHistory(false)}
              >
                ×
              </button>
            </div>
            <div className={styles.historyPanelBody}>
              {history.length === 0 ? (
                <p className={styles.muted}>No parameter changes yet.</p>
              ) : (
                <ol className={styles.history}>
                  {history.map((entry) => (
                    <li key={entry.change_id}><time>{new Date(entry.changed_at).toLocaleString()}</time> <strong>{entry.parameter_name}</strong>: {entry.old_value || 'unset'} → {entry.new_value || 'unset'}</li>
                  ))}
                </ol>
              )}
            </div>
            <div className={styles.historyPanelFooter}>
              <button
                type="button"
                className={`${styles.tintButton} ${styles.tintPrimary}`}
                onClick={exportHistory}
                disabled={!history.length}
              >
                Export History as CSV
              </button>
            </div>
          </div>
        </div>
      )}
      </div>

      <PopoverCard
        open={loadPresetOpen}
        onClose={closeLoadPreset}
        anchorEl={loadPresetButtonRef.current}
        className={styles.presetsPopoverCard}
      >
        <div className={styles.presetsPopover}>
          <div className={styles.presetsPopoverHeader}>
            <h3>Load Preset Parameters</h3>
            <button
              type="button"
              className={styles.presetsPopoverClose}
              aria-label="Close"
              onClick={closeLoadPreset}
            >
              ×
            </button>
          </div>
          {presets.length === 0 ? (
            <p className={styles.muted}>No presets yet.</p>
          ) : (
            <ul className={styles.presetsPopoverList} role="listbox" aria-label="Presets">
              {presets.map((preset) => {
                const isPreviewing = previewPresetId === preset.preset_id
                const compatible = presetIsCompatible(preset)
                return (
                  <li key={preset.preset_id}>
                    <div className={styles.presetsPopoverRowMain}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={isPreviewing}
                        className={styles.presetsPopoverLoad}
                        onClick={() => togglePresetPreview(preset.preset_id)}
                      >
                        <span className={styles.presetsPopoverName}>
                          {preset.name}
                          <Tooltip
                            content={compatible
                              ? 'Compatible with this exam’s current mandatory questions and linked banks.'
                              : 'Incompatible with this exam right now — loading it opens Edit Parameters so you can adjust it.'}
                          >
                            <span
                              className={`${styles.compatBadge} ${compatible ? styles.compatCompatible : styles.compatIncompatible}`}
                            >
                              {compatible ? 'Compatible' : 'Incompatible'}
                            </span>
                          </Tooltip>
                        </span>
                        <span className={styles.presetsPopoverSummary}>{formatPresetSummary(preset.configuration)}</span>
                      </button>
                      <button
                        type="button"
                        className={styles.presetsPopoverDelete}
                        aria-label={`Delete ${preset.name}`}
                        onClick={() => removePreset(preset.preset_id)}
                      >
                        🗑
                      </button>
                    </div>
                    {isPreviewing && (
                      <div className={styles.presetPreview}>
                        <dl className={styles.presetPreviewList}>
                          <div>
                            <dt>Questions per exam</dt>
                            <dd>{isBlank(preset.configuration.questions_per_exam) ? '—' : preset.configuration.questions_per_exam}</dd>
                          </div>
                          <div>
                            <dt>Shuffle strategy</dt>
                            <dd>{STRATEGIES[preset.configuration.shuffle_strategy] || 'Questions and answers'}</dd>
                          </div>
                          <div>
                            <dt>Difficulty</dt>
                            <dd>
                              {DIFFICULTY_LEVELS.map((level) => {
                                const count = preset.configuration.difficulty_distribution?.[level]
                                return `${level} ${isBlank(count) ? '—' : count}`
                              }).join(' · ')}
                            </dd>
                          </div>
                        </dl>
                        <span className={styles.actionWithInfo}>
                          <button
                            type="button"
                            className={`${styles.tintButton} ${styles.tintPrimary} ${styles.presetPreviewLoad}`}
                            onClick={() => (compatible ? applyPresetDirectly(preset) : selectPreset(preset))}
                          >
                            Load Preset
                          </button>
                          <span
                            className={`${styles.compatBadge} ${compatible ? styles.compatCompatible : styles.compatIncompatible}`}
                          >
                            {compatible ? 'Compatible — applies immediately' : 'Incompatible — opens Edit Parameters'}
                          </span>
                        </span>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </PopoverCard>

      <PopoverCard
        open={configMenuOpen}
        onClose={() => setConfigMenuOpen(false)}
        anchorEl={configMenuButtonRef.current}
      >
        <div className={styles.configMenu} role="menu">
          {!finalized && (
            <button
              type="button"
              role="menuitem"
              onClick={() => { setConfigMenuOpen(false); fileRef.current?.click() }}
            >
              Import Configuration
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => { setConfigMenuOpen(false); exportConfig() }}
          >
            Export Configuration
          </button>
        </div>
      </PopoverCard>

      <ReincludeQuestionsModal
        open={reconcileModalOpen}
        candidates={reconcileCandidates}
        busy={reconciling}
        onClose={handleReincludeCancel}
        onConfirm={handleReincludeConfirm}
      />

      <ConfirmNewQuestionsModal
        open={freshQuestionsModalOpen}
        defaults={freshQuestionsDefaults}
        available={freshQuestionsAvailable}
        busy={reconciling}
        onClose={handleFreshQuestionsCancel}
        onConfirm={handleFreshQuestionsConfirm}
      />
      </>}
    </section>
  )
}
