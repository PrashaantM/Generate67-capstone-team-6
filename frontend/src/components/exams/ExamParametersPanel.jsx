import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  applyExamPreset,
  createExamPreset,
  deleteExamPreset,
  fetchExamConstructionConfig,
  fetchExamParameterHistory,
  fetchExamPresets,
  generateExamRandomizationSeed,
  getBackendErrorMessage,
  patchExamConstructionConfig,
} from '../../api/client'
import InfoTooltip from '../common/InfoTooltip'
import PopoverCard from '../common/PopoverCard'
import styles from './ExamParametersPanel.module.css'

const PARAM_EXPLANATIONS = {
  versions: 'How many distinct shuffled versions of this exam (Version A, B, C…) will be generated to reduce copying between students.',
  questions: 'The total number of questions each generated version will contain.',
  difficulty: 'How many questions of each difficulty level are pulled into every version. The easy + medium + hard counts must add up to Questions per exam.',
  shuffle: 'Whether question order, answer order, or both are randomized independently for each generated version.',
  seed: 'A fixed value that makes the shuffle reproducible — generating with the same seed again produces identical versions. Leave unset for a fresh random shuffle.',
}

const DEFAULTS = {
  number_of_versions: 1,
  questions_per_exam: 10,
  shuffle_strategy: 'both',
  randomization_seed: null,
  difficulty_distribution: { easy: 3, medium: 5, hard: 2 },
}

// Used for "Clear All" — every field starts blank so the instructor fills
// in their own numbers, rather than silently inheriting values they didn't
// choose.
const BLANK_DRAFT = {
  number_of_versions: '',
  questions_per_exam: '',
  shuffle_strategy: 'both',
  randomization_seed: null,
  difficulty_distribution: { easy: '', medium: '', hard: '' },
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

export default function ExamParametersPanel({ examId, examStatus }) {
  const [config, setConfig] = useState(DEFAULTS)
  const [draft, setDraft] = useState(DEFAULTS)
  const [history, setHistory] = useState([])
  const [presets, setPresets] = useState([])
  const [editing, setEditing] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [busy, setBusy] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [autoFilledLevel, setAutoFilledLevel] = useState(null)
  const [percentageMode, setPercentageMode] = useState(false)
  const [percentageText, setPercentageText] = useState({ easy: '', medium: '', hard: '' })
  const [presetsPopoverOpen, setPresetsPopoverOpen] = useState(false)
  const [loadPresetOpen, setLoadPresetOpen] = useState(false)
  const [previewPresetId, setPreviewPresetId] = useState(null)
  const [selectedPresetId, setSelectedPresetId] = useState('')
  const fileRef = useRef(null)
  const viewPresetsButtonRef = useRef(null)
  const loadPresetButtonRef = useRef(null)

  async function load() {
    setBusy(true)
    setLoadError('')
    try {
      const [configResponse, historyResponse, presetsResponse] = await Promise.all([
        fetchExamConstructionConfig(examId),
        fetchExamParameterHistory(examId),
        fetchExamPresets(),
      ])
      const next = { ...DEFAULTS, ...configResponse.data, difficulty_distribution: {
        ...DEFAULTS.difficulty_distribution,
        ...(configResponse.data.difficulty_distribution || {}),
      } }
      setConfig(next)

      const storedDraft = readStoredDraft(examId)
      if (storedDraft && examStatus === 'draft') {
        setDraft(storedDraft)
        setEditing(true)
      } else {
        if (storedDraft) clearStoredDraft(examId)
        setDraft(next)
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

  const distributionTotal = useMemo(
    () => Object.values(draft.difficulty_distribution || {}).reduce((sum, value) => sum + Number(value || 0), 0),
    [draft.difficulty_distribution]
  )
  const requiredFieldsBlank = isBlank(draft.number_of_versions) || isBlank(draft.questions_per_exam)
  const validationError = requiredFieldsBlank
    ? 'Versions and Questions per exam are required.'
    : distributionTotal !== Number(draft.questions_per_exam)
      ? `Difficulty distribution totals ${distributionTotal}; expected ${draft.questions_per_exam}.`
      : null
  const finalized = examStatus !== 'draft'

  function update(field, value) {
    setDraft((current) => ({ ...current, [field]: value }))
    if (field === 'questions_per_exam') {
      setAutoFilledLevel(null)
      if (percentageMode) {
        setPercentageText(computePercentageText(draft.difficulty_distribution, value))
      }
    }
  }

  // Matches updateDifficulty's blank-on-delete behavior: clearing the input
  // stays blank instead of snapping to 0.
  function updateNumberField (field, value) {
    update(field, value === '' ? '' : Math.max(0, Number(value) || 0))
  }

  function applyDraft(nextDraft) {
    setDraft(nextDraft)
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
    setDifficultyValue(level, value === '' ? '' : Math.max(0, Number(value) || 0))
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
      setDraft((current) => ({
        ...current,
        difficulty_distribution: { ...current.difficulty_distribution, [level]: rawText === '' ? '' : 0 },
      }))
      setAutoFilledLevel(null)
      return
    }

    const counts = computeCountsFromPercentages(percentageText, total)
    setDraft((current) => ({
      ...current,
      difficulty_distribution: { ...current.difficulty_distribution, ...counts },
    }))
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

  // "Save Preset" both commits the draft to the exam (the old "Confirm and
  // Save") and, if the instructor names one, saves those same values as a
  // reusable preset (the old "Save as Preset") — one click instead of two
  // separately-labeled but usually-paired actions. The preset half runs
  // only after the exam save has actually succeeded, and its own failure
  // is reported without implying the (already-successful) exam save failed.
  async function saveAndPreset() {
    if (validationError || finalized) return
    if (!window.confirm('Save these parameter changes? Existing variants may need regeneration.')) return
    const payload = { ...draft, difficulty_distribution: sanitizeDistribution(draft.difficulty_distribution) }
    setSaving(true)
    setError('')
    try {
      const response = await patchExamConstructionConfig(examId, payload)
      setConfig(response.data)
      applyDraft(response.data)
      setEditing(false)
      setSelectedPresetId('')
      setMessage('Parameters saved and audit history updated.')
      await loadHistory()
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Unable to save exam parameters.'))
      setSaving(false)
      return
    }
    setSaving(false)

    const presetName = window.prompt('Also save these parameters as a reusable preset? Enter a name, or leave blank to skip.')
    if (!presetName?.trim()) return
    try {
      await createExamPreset({ name: presetName.trim(), configuration: payload })
      // Refresh only the preset list — createExamPreset already succeeded,
      // so a hiccup in this follow-up fetch must not blame the save itself.
      await loadPresets()
      setMessage('Parameters saved and preset created.')
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Parameters saved, but the preset could not be created.'))
    }
  }

  async function generateSeed() {
    if (finalized) return
    try {
      const response = await generateExamRandomizationSeed(examId)
      setConfig((current) => ({ ...current, randomization_seed: response.data.randomization_seed }))
      setDraft((current) => ({ ...current, randomization_seed: response.data.randomization_seed }))
      setMessage('New reproducible seed generated.')
      await loadHistory()
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Unable to generate a randomization seed.'))
    }
  }

  function openBlankEditing() {
    setSelectedPresetId('')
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
    setSelectedPresetId(String(preset.preset_id))
    applyDraft({ ...DEFAULTS, ...preset.configuration })
    setEditing(true)
    setLoadPresetOpen(false)
    setPreviewPresetId(null)
  }

  function clearAll() {
    if (window.confirm('Reset the draft configuration to blank?')) {
      applyDraft({ ...BLANK_DRAFT, difficulty_distribution: { ...BLANK_DRAFT.difficulty_distribution } })
      setSelectedPresetId('')
      setEditing(true)
    }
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

  async function applyPreset(presetId) {
    if (finalized || !window.confirm('Apply this preset to the draft exam?')) return
    try {
      const response = await applyExamPreset(examId, presetId)
      setConfig(response.data)
      applyDraft(response.data)
      await loadHistory()
      setMessage('Preset applied.')
    } catch (err) {
      setError(getBackendErrorMessage(err, 'Unable to apply preset.'))
    }
  }

  async function removePreset(presetId) {
    if (!window.confirm('Delete this preset?')) return
    try {
      await deleteExamPreset(presetId)
      await loadPresets()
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

  if (busy) return <p className={styles.muted}>Loading parameter controls...</p>

  return (
    <section className={styles.panel} aria-labelledby="parameter-controls-heading">
      <div className={styles.header}>
        <div><h2 id="parameter-controls-heading">Exam Parameters</h2></div>
        <div className={styles.actions}>
          {!finalized && (
            <div className={styles.presetToolbar}>
              <span className={styles.actionWithInfo}>
                <button type="button" className={styles.presetBtnPrimary} onClick={openBlankEditing}>Edit Parameters</button>
                <InfoTooltip text="Open the editable fields." />
              </span>
              <span className={styles.actionWithInfo}>
                <button
                  ref={loadPresetButtonRef}
                  type="button"
                  className={styles.presetBtnNeutral}
                  aria-haspopup="listbox"
                  aria-expanded={loadPresetOpen}
                  onClick={() => (loadPresetOpen ? closeLoadPreset() : setLoadPresetOpen(true))}
                >
                  Load Preset
                </button>
                <InfoTooltip text="Open the editable fields starting from a saved parameter template." />
              </span>
              <span className={styles.actionWithInfo}>
                <button type="button" className={styles.presetBtnNeutral} onClick={() => fileRef.current?.click()}>Import Config</button>
                <InfoTooltip text="Load parameter values from a previously exported JSON file." />
              </span>
              <input ref={fileRef} hidden type="file" accept="application/json" onChange={importConfig} />
            </div>
          )}
          <span className={styles.actionWithInfo}>
            <button type="button" className={styles.presetBtnNeutral} onClick={exportConfig}>Export Config</button>
            <InfoTooltip text="Download the current parameter values as a JSON file." />
          </span>
          <button
            type="button"
            onClick={() => setShowHistory(!showHistory)}
            title="Show a log of who changed each parameter and when."
          >
            {showHistory ? 'Hide History' : 'View History'}
          </button>
        </div>
      </div>
      {loadError && <p className={styles.error} role="alert">{loadError}</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {message && <p className={styles.success} role="status">{message}</p>}
      {finalized && <p className={styles.warning}>Finalized exams cannot edit parameters or generate seeds.</p>}

      {!editing ? (
        <div className={styles.statGrid}>
          <div className={styles.statCard}>
            <span className={styles.statLabel}>Versions<InfoTooltip text={PARAM_EXPLANATIONS.versions} /></span>
            <strong className={styles.statValue}>{config.number_of_versions}</strong>
          </div>
          <div className={styles.statCard}>
            <span className={styles.statLabel}>Questions per exam<InfoTooltip text={PARAM_EXPLANATIONS.questions} /></span>
            <strong className={styles.statValue}>{config.questions_per_exam}</strong>
          </div>
          <div className={styles.statCard}>
            <span className={styles.statLabel}>Shuffle strategy<InfoTooltip text={PARAM_EXPLANATIONS.shuffle} /></span>
            <strong className={styles.statValue}>{STRATEGIES[config.shuffle_strategy] || 'Questions and answers'}</strong>
          </div>
          <div className={styles.statCard}>
            <span className={styles.statLabel}>Difficulty distribution<InfoTooltip text={PARAM_EXPLANATIONS.difficulty} /></span>
            <strong className={styles.statValue}>
              {Object.entries(config.difficulty_distribution || {}).map(([key, value]) => `${key} ${value}`).join(' · ')}
            </strong>
          </div>
          <div className={styles.statCard}>
            <span className={styles.statLabel}>Randomization seed<InfoTooltip text={PARAM_EXPLANATIONS.seed} /></span>
            <strong className={styles.statValue}>{config.randomization_seed || 'Not set'}</strong>
          </div>
        </div>
      ) : (
        <div className={`${styles.form} ${styles.formAccent}`}>
          <div className={styles.paramGrid}>
            <div className={styles.quadrant}>
              <h3 className={styles.quadrantTitle}>Versions &amp; Questions</h3>
              <label>
                Versions<InfoTooltip text={PARAM_EXPLANATIONS.versions} />
                <input aria-label="Versions" type="number" min="1" max="100" value={draft.number_of_versions} onChange={(e) => updateNumberField('number_of_versions', e.target.value)} />
              </label>
              <label>
                Questions per exam<InfoTooltip text={PARAM_EXPLANATIONS.questions} />
                <input aria-label="Questions per exam" type="number" min="1" value={draft.questions_per_exam} onChange={(e) => updateNumberField('questions_per_exam', e.target.value)} />
              </label>
            </div>

            <div className={styles.quadrant}>
              <fieldset className={styles.quadrantFieldset} onBlur={percentageMode ? handleDifficultyPercentageBlur : handleDifficultyBlur}>
                <legend>
                  Difficulty distribution<InfoTooltip text={PARAM_EXPLANATIONS.difficulty} />
                  <button type="button" className={styles.percentageToggle} onClick={togglePercentageMode}>
                    {percentageMode ? 'Enter Count' : 'Enter Percentage'}
                  </button>
                </legend>
                {DIFFICULTY_LEVELS.map((level) => {
                  const previewCount = percentageMode ? percentagePreviewCount(level) : null
                  return (
                    <label key={level} className={styles.difficultyField}>
                      <span>{level}</span>
                      {autoFilledLevel === level && <span className={styles.autoFilledNote}>Auto-filled</span>}
                      {percentageMode ? (
                        <span className={styles.percentageInputRow}>
                          <input
                            aria-label={level}
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            value={percentageText[level]}
                            onChange={(e) => updateDifficultyPercentageText(level, e.target.value.replace(/[^0-9]/g, ''))}
                            onBlur={() => commitDifficultyPercentage(level)}
                          />
                          {previewCount !== null && (
                            <span className={styles.percentagePreview} aria-hidden="true">
                              ({previewCount} question{previewCount === 1 ? '' : 's'})
                            </span>
                          )}
                        </span>
                      ) : (
                        <input
                          type="number"
                          min="0"
                          value={draft.difficulty_distribution[level] ?? ''}
                          onChange={(e) => updateDifficulty(level, e.target.value)}
                        />
                      )}
                    </label>
                  )
                })}
              </fieldset>
            </div>

            <div className={styles.quadrant}>
              <h3 className={styles.quadrantTitle}>Shuffle &amp; Seed</h3>
              <label>
                Shuffle strategy<InfoTooltip text={PARAM_EXPLANATIONS.shuffle} />
                <select value={draft.shuffle_strategy} onChange={(e) => update('shuffle_strategy', e.target.value)}>
                  {Object.entries(STRATEGIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label>
                Randomization seed<InfoTooltip text={PARAM_EXPLANATIONS.seed} />
                <input value={draft.randomization_seed || ''} placeholder="Generate a seed or enter hex" onChange={(e) => update('randomization_seed', e.target.value || null)} />
              </label>
            </div>

            <div className={styles.quadrant}>
              <h3 className={styles.quadrantTitle}>Actions</h3>
              {validationError && <p className={styles.error}>{validationError}</p>}
              <div className={styles.quadrantActions}>
                <span className={styles.actionWithInfo}>
                  <button type="button" onClick={generateSeed}>Generate Random Seed</button>
                  <InfoTooltip text="Generate a new random seed used to reproduce this exact shuffle again later." />
                </span>
                <span className={styles.actionWithInfo}>
                  <button type="button" onClick={saveAndPreset} disabled={saving || Boolean(validationError)}>{saving ? 'Saving...' : 'Save Preset'}</button>
                  <InfoTooltip text="Save these parameter changes to the exam, optionally also saving them as a reusable preset." />
                </span>
                <span className={styles.actionWithInfo}>
                  <button type="button" onClick={() => { applyDraft(config); setEditing(false); setSelectedPresetId('') }}>Cancel</button>
                  <InfoTooltip text="Discard changes and go back to the saved values." />
                </span>
                <span className={styles.actionWithInfo}>
                  <button type="button" onClick={clearAll}>Clear All</button>
                  <InfoTooltip text="Clear the fields above back to blank." />
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {!finalized && presets.length > 0 && (
        <div className={styles.presetList}>
          {presets.map((preset) => (
            <div key={preset.preset_id}>
              <span>{preset.name}</span>
              <button type="button" onClick={() => applyPreset(preset.preset_id)} title="Apply this preset's values to the draft exam.">Apply</button>
              <button type="button" onClick={() => removePreset(preset.preset_id)} title="Delete this saved preset.">Delete</button>
            </div>
          ))}
        </div>
      )}
      {showHistory && (
        <>
          <div className={styles.actions}>
            <span className={styles.actionWithInfo}>
              <button type="button" onClick={exportHistory} disabled={!history.length}>Export History CSV</button>
              <InfoTooltip text="Download the parameter change history as a CSV file." />
            </span>
            <span className={styles.actionWithInfo}>
              <button
                ref={viewPresetsButtonRef}
                type="button"
                onClick={() => setPresetsPopoverOpen((current) => !current)}
              >
                View Presets
              </button>
              <InfoTooltip text="See every saved preset in one list." />
            </span>
          </div>
          <ol className={styles.history}>
            {history.map((entry) => (
              <li key={entry.change_id}><time>{new Date(entry.changed_at).toLocaleString()}</time> <strong>{entry.parameter_name}</strong>: {entry.old_value || 'unset'} → {entry.new_value || 'unset'}</li>
            ))}
          </ol>
        </>
      )}

      <PopoverCard
        open={loadPresetOpen}
        onClose={closeLoadPreset}
        anchorEl={loadPresetButtonRef.current}
      >
        <div className={styles.presetsPopover}>
          <div className={styles.presetsPopoverHeader}>
            <h3>Load Preset</h3>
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
                return (
                  <li key={preset.preset_id}>
                    <div className={styles.presetsPopoverRowMain}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={isPreviewing}
                        aria-expanded={isPreviewing}
                        className={styles.presetsPopoverLoad}
                        onClick={() => togglePresetPreview(preset.preset_id)}
                      >
                        <span className={styles.presetsPopoverName}>{preset.name}</span>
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
                            <dt>Versions</dt>
                            <dd>{isBlank(preset.configuration.number_of_versions) ? '—' : preset.configuration.number_of_versions}</dd>
                          </div>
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
                        <button type="button" className={styles.presetPreviewLoad} onClick={() => selectPreset(preset)}>
                          Load this preset
                        </button>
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
        open={presetsPopoverOpen}
        onClose={() => setPresetsPopoverOpen(false)}
        anchorEl={viewPresetsButtonRef.current}
      >
        <div className={styles.presetsPopover}>
          <div className={styles.presetsPopoverHeader}>
            <h3>All Presets</h3>
            <button
              type="button"
              className={styles.presetsPopoverClose}
              aria-label="Close"
              onClick={() => setPresetsPopoverOpen(false)}
            >
              ×
            </button>
          </div>
          {presets.length === 0 ? (
            <p className={styles.muted}>No presets yet.</p>
          ) : (
            <ol className={styles.presetsPopoverList}>
              {presets.map((preset) => (
                <li key={preset.preset_id}>
                  <span className={styles.presetsPopoverName}>{preset.name}</span>
                  <span className={styles.presetsPopoverSummary}>{formatPresetSummary(preset.configuration)}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </PopoverCard>
    </section>
  )
}
