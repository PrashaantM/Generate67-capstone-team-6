import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  fetchVariants,
  generateVariants,
  fetchVariantGenerationJob,
  fetchVariantDetail,
  fetchVariantAnswerKey,
  fetchOriginalExamDetail,
  fetchOriginalExamAnswerKey,
  formatVariantDisplayLabel,
  formatVariantStatusLabel,
  formatVariantStrategyLabel,
} from '../../api/variants'
import { getBackendErrorMessage, duplicateExam } from '../../api/client'
import Tooltip from '../common/Tooltip'
import ExamFrontPage from './ExamFrontPage'
import QuestionWriteInArea from './QuestionWriteInArea'
import AnswerKeySummary from './AnswerKeySummary'
import styles from './ExamVariantPanel.module.css'
// The collapse chevron + tab-toggle row is the exact structure the draft
// question-selection panel uses (selectHeaderRow/sectionToggle/chevron/
// modeToggle/modeButton/modeActive) -- reused here via its stylesheet
// instead of the panel's own CSS module.
import layoutStyles from '../../pages/ExamDetailPage.module.css'

const MAX_VARIANTS = 100
const EMPTY_EDITS = { exam_title: null, instructions: null, standard_rules: null, integrity_statement: null, questions: {} }
const JOB_POLL_INTERVAL_MS = 1300
// Bounds how long the modal will wait for the worker before giving up and
// telling the user to check back later, instead of polling forever. A stuck
// worker (crash after claim, container misconfiguration, etc.) would
// otherwise leave the "Generating…" button spinning indefinitely with no
// way to close the modal. Generous enough for the largest allowed batch
// (MAX_VARIANTS) to finish under normal load.
const JOB_POLL_TIMEOUT_MS = 3 * 60 * 1000

class VariantGenerationTimeoutError extends Error {
  constructor() {
    super('Timed out waiting for variant generation to finish.')
    this.name = 'VariantGenerationTimeoutError'
  }
}

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'))
      return
    }
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        reject(signal.reason ?? new DOMException('Aborted', 'AbortError'))
      },
      { once: true }
    )
  })
}

// Polls the generate-variants job until the worker marks it completed or
// failed, returning the finished job. Generation itself now happens
// asynchronously in the worker (see backend/app/routers/exams.py and
// worker/app/tasks.py) instead of inline in the request handler, so the
// modal shows a brief "Generating…" state (the existing submitting-driven
// button label below) instead of an instant result.
//
// Bounded by JOB_POLL_TIMEOUT_MS (throws VariantGenerationTimeoutError past
// that) and cancellable via `signal` (throws an AbortError) so a caller that
// unmounts mid-poll can stop cleanly instead of leaking an endless loop.
async function pollVariantGenerationJob(examId, jobId, { signal } = {}) {
  const deadline = Date.now() + JOB_POLL_TIMEOUT_MS
  while (true) {
    const job = await fetchVariantGenerationJob(examId, jobId, { signal })
    if (job.status === 'completed' || job.status === 'failed') {
      return job
    }
    if (Date.now() >= deadline) {
      throw new VariantGenerationTimeoutError()
    }
    await wait(JOB_POLL_INTERVAL_MS, signal)
  }
}

function getOptionKey(option) {
  return option.answer_option_id ?? option.option_label
}

function syncCorrectOptionText(correctOptions = [], answerOptions = []) {
  const editedOptions = new Map(
    answerOptions.map((option) => [getOptionKey(option), option])
  )
  return correctOptions.map((option) => ({
    ...option,
    option_text: editedOptions.get(getOptionKey(option))?.option_text ?? option.option_text,
  }))
}

// formatVariantDisplayLabel needs a version_number/variant_label that the
// original exam's response doesn't have (see fetchOriginalExamDetail) --
// this covers both real variants and V0 without the caller needing to know
// which one it's showing.
function displayLabelFor(data, isOriginal) {
  return isOriginal ? 'V0' : formatVariantDisplayLabel(data)
}

/**
 * A fill in the blank question's prompt is not editable here.
 *
 * Its blanks are stored twice over: the (a)/(b) markers sit in the prompt,
 * while which blanks exist sits on the hidden accepted-answer rows. Editing one
 * without the other prints a paper whose sentence and answer slots disagree,
 * and this view has no way to keep the two in step. The question bank's form
 * does -- typing a marker there adds the matching blank -- so that is where
 * such a question is edited.
 *
 * Short answer questions have no blanks and so no such pairing: their prompt
 * stays editable, like any other question's.
 */
const FILL_IN_THE_BLANK_LOCK_NOTE =
  'Fill in the blank questions can only be edited in the question bank.'

function isFillInTheBlank(question) {
  return question?.question_type === 'cloze'
}

function hasEditedContent(editState) {
  return Object.keys(editState.questions).length > 0 ||
    editState.exam_title !== null ||
    editState.instructions !== null ||
    editState.standard_rules !== null ||
    editState.integrity_statement !== null
}

function validateCount(rawCount) {
  const parsed = Number(rawCount)
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_VARIANTS) {
    return `Count must be between 1 and ${MAX_VARIANTS}.`
  }
  return null
}

function mergeUniqueVariants(...variantGroups) {
  const variantsById = new Map()

  variantGroups.flat().forEach((variant) => {
    if (variant?.variant_id == null) return

    const existing = variantsById.get(variant.variant_id)
    variantsById.set(
      variant.variant_id,
      existing ? { ...existing, ...variant } : variant
    )
  })

  return Array.from(variantsById.values())
}

export default function ExamVariantPanel({ examId, exam, examTitle, examStatus, readOnly = false, onVariantCountChange }) {
  const navigate = useNavigate()
  const pollAbortRef = useRef(null)
  const isMountedRef = useRef(true)

  // Stop an in-flight generate-variants poll if the panel unmounts (e.g. the
  // instructor navigates away mid-generation) instead of letting the loop
  // keep running — and eventually calling setState — against a component
  // that's no longer mounted.
  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      pollAbortRef.current?.abort()
    }
  }, [])

  const isReady = examStatus === 'ready'
  const isAnalyticsAvailable = examStatus === 'analytics_available'
  // Variants generated once ready stay viewable through the rest of the
  // lifecycle (analytics available, archived) — only a still-editable draft
  // has none to show yet.
  const canViewVariants = examStatus !== 'draft'
  const [panelCollapsed, setPanelCollapsed] = useState(false)
  const [variants, setVariants] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [successMessage, setSuccessMessage] = useState(null)
  const [submitting, setSubmitting] = useState(false)

  const [generateOpen, setGenerateOpen] = useState(false)
  // One generated variant is valid; the original exam is displayed separately
  // as V0, so the first generated variant should default to V1.
  const [count, setCount] = useState('1')
  const [countError, setCountError] = useState(null)

  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState(null)
  const [previewVariant, setPreviewVariant] = useState(null)
  // The original exam (V0) has no variant_id/version_number of its own (see
  // fetchOriginalExamDetail/fetchOriginalExamAnswerKey), so its display
  // label can't be derived via formatVariantDisplayLabel like every other
  // row -- this flag is how the preview/answer-key JSX below tells the two
  // cases apart.
  const [previewIsOriginal, setPreviewIsOriginal] = useState(false)

  const [answerKeyOpen, setAnswerKeyOpen] = useState(false)
  const [answerKeyLoading, setAnswerKeyLoading] = useState(false)
  const [answerKeyError, setAnswerKeyError] = useState(null)
  const [answerKey, setAnswerKey] = useState(null)
  const [answerKeyIsOriginal, setAnswerKeyIsOriginal] = useState(false)
  const [edits, setEdits] = useState(EMPTY_EDITS)
  const [undoStack, setUndoStack] = useState([])
  const [previewSource, setPreviewSource] = useState(null)
  const [answerKeySource, setAnswerKeySource] = useState(null)
  const [copying, setCopying] = useState(false)
  const [copyMessage, setCopyMessage] = useState(null)

  function recordEdit(next) {
    setUndoStack((stack) => [...stack, edits])
    setEdits(next)
  }

  function updateQuestionEdit(examQuestionId, patch) {
    recordEdit({ ...edits, questions: { ...edits.questions, [examQuestionId]: { ...(edits.questions[examQuestionId] || {}), ...patch } } })
  }

  function applyEdits(data, editState = edits) {
    if (!data) return data
    return { ...data,
      exam_title: editState.exam_title ?? data.exam_title,
      instructions: editState.instructions ?? data.instructions,
      standard_rules: editState.standard_rules ?? data.standard_rules,
      integrity_statement: editState.integrity_statement ?? data.integrity_statement,
      questions: data.questions?.map((q) => {
        const questionKey = q.exam_question_id ?? q.question_number
        const edit = editState.questions[questionKey] || {}
        const options = edit.answer_options ?? q.answer_options
        return {
          ...q,
          ...edit,
          answer_options: options,
          correct_options: syncCorrectOptionText(q.correct_options, options),
        }
      }) }
  }

  function resetEditingState() {
    setEdits(EMPTY_EDITS)
    setUndoStack([])
  }

  function undoLastEdit() {
    if (undoStack.length === 0) return
    const previous = undoStack[undoStack.length - 1]
    setUndoStack(undoStack.slice(0, -1))
    setEdits(previous)
    setPreviewVariant(applyEdits(previewSource, previous))
    setAnswerKey(applyEdits(answerKeySource, previous))
  }

  async function createEditedDraftCopy () {
    if (!hasEditedContent(edits)) return
    setCopying(true)
    setCopyMessage(null)
    try {
      const trimmedTitle = edits.exam_title?.trim()
      const title = edits.exam_title !== null
        ? (trimmedTitle ? `${trimmedTitle} copy` : '')
        : undefined
      const response = await duplicateExam(examId, {
        keep_variants: false,
        exam_title: title,
        instructions: edits.instructions != null ? edits.instructions.trim() : undefined,
        standard_rules: edits.standard_rules != null ? edits.standard_rules.trim() : undefined,
        integrity_statement: edits.integrity_statement != null ? edits.integrity_statement.trim() : undefined,
        edited_questions: edits.questions,
      })
      const draft = response.data
      setCopyMessage(`Created draft copy “${draft.exam_title}”.`)
      resetEditingState()
      setPreviewVariant(null)
      setAnswerKey(null)
      setPreviewSource(null)
      setAnswerKeySource(null)
      setPreviewOpen(false)
      setAnswerKeyOpen(false)
    } catch (err) {
      setCopyMessage(getBackendErrorMessage(err, 'Unable to create the edited draft copy.'))
    } finally {
      setCopying(false)
    }
  }

  const loadVariants = useCallback(async ({
    preserveExisting = false,
    mergeWithExisting = false,
    showLoading = true,
    errorFallback = 'Failed to load variants',
    preferErrorFallback = false,
  } = {}) => {
    if (showLoading) setLoading(true)
    setLoadError(null)
    try {
      const variantData = await fetchVariants(examId)
      setVariants((currentVariants) => (
        mergeWithExisting
          ? mergeUniqueVariants(currentVariants, variantData)
          : mergeUniqueVariants(variantData)
      ))
      return variantData
    } catch (err) {
      setLoadError(
        preferErrorFallback
          ? errorFallback
          : getBackendErrorMessage(err, errorFallback)
      )
      if (!preserveExisting) setVariants([])
      return null
    } finally {
      if (showLoading) setLoading(false)
    }
  }, [examId])

  useEffect(() => {
    if (canViewVariants) {
      loadVariants()
    } else {
      setLoading(false)
      setVariants([])
    }
  }, [canViewVariants, loadVariants])

  function openGenerateModal() {
    setCountError(null)
    setActionError(null)
    setSuccessMessage(null)
    setGenerateOpen(true)
  }

  function handleExportVariantsClick() {
    navigate(`/exports?examId=${examId}`)
  }

  function closeGenerateModal() {
    if (!submitting) setGenerateOpen(false)
  }

  async function handleGenerateSubmit(e) {
    e.preventDefault()
    const error = validateCount(count)
    if (error) {
      setCountError(error)
      return
    }

    setSubmitting(true)
    setActionError(null)
    setSuccessMessage(null)

    pollAbortRef.current?.abort()
    const controller = new AbortController()
    pollAbortRef.current = controller

    try {
      const priorCount = variants.length
      const payload = { count: Number(count), strategy: 'both' }
      const queuedJob = await generateVariants(examId, payload)
      const job = await pollVariantGenerationJob(examId, queuedJob.job_id, {
        signal: controller.signal,
      })

      if (job.status === 'failed') {
        setActionError(job.error_message || 'Failed to generate variants.')
        return
      }

      const result = job.result
      const newVariants = mergeUniqueVariants(result.variants).map((variant, index) => ({
        ...variant,
        version_number: variant.version_number ?? priorCount + index + 1,
      }))
      const newCount = newVariants.length

      // Show successful generation immediately, then merge the authoritative
      // list without removing displayed rows if that refresh fails.
      setVariants((currentVariants) => mergeUniqueVariants(currentVariants, newVariants))
      // Keeps the parent's exam.variant_count in sync -- without this, the
      // parent's copy stays stale at 0 after generating here, and the
      // lifecycle button (Complete Exam) re-blocks with "generate a variant
      // first" even though one was just created.
      onVariantCountChange?.(priorCount + newCount)
      await loadVariants({
        preserveExisting: true,
        mergeWithExisting: true,
        showLoading: false,
        errorFallback:
          'Variants were generated, but the latest list could not be refreshed. Displayed variants were preserved.',
        preferErrorFallback: true,
      })

      const startLabel = priorCount + 1
      const endLabel = priorCount + newCount
      const labelText =
        newCount === 1
          ? `V${startLabel}`
          : `V${startLabel}–V${endLabel}`
      setSuccessMessage(`Generated ${newCount} new variant(s) (${labelText}).`)
      setGenerateOpen(false)
    } catch (err) {
      // The component unmounted (or a newer submit superseded this one) —
      // the abort was intentional, not a failure worth surfacing, and the
      // component may no longer be mounted to receive setState calls.
      if (
        err.name === 'AbortError' ||
        err.name === 'CanceledError' ||
        err.code === 'ERR_CANCELED' ||
        !isMountedRef.current
      ) {
        return
      }
      if (err.name === 'VariantGenerationTimeoutError') {
        setActionError(
          'Variant generation is taking longer than expected. It may still ' +
          'finish in the background — check back in a few minutes, or try again.'
        )
      } else if (err.response?.status === 403) {
        setActionError('You can only generate variants for ready exams you own.')
      } else {
        setActionError(getBackendErrorMessage(err, 'Failed to generate variants.'))
      }
    } finally {
      if (isMountedRef.current && pollAbortRef.current === controller) {
        setSubmitting(false)
      }
    }
  }

  // variantId is null for the original exam's V0 row -- fetches the
  // unshuffled original instead of a generated variant, same as
  // openAnswerKey below.
  async function openPreview(variantId) {
    resetEditingState()
    setPreviewOpen(true)
    setPreviewLoading(true)
    setPreviewError(null)
    setPreviewVariant(null)
    setPreviewIsOriginal(variantId == null)
    try {
      const detail = variantId == null
        ? await fetchOriginalExamDetail(examId)
        : await fetchVariantDetail(examId, variantId)
      setPreviewSource(detail)
      setPreviewVariant(detail)
    } catch (err) {
      setPreviewError(getBackendErrorMessage(err, 'Failed to load variant preview.'))
    } finally {
      setPreviewLoading(false)
    }
  }

  function closePreview() {
    resetEditingState()
    setPreviewOpen(false)
    setPreviewVariant(null)
    setPreviewSource(null)
    setPreviewError(null)
  }

  async function openAnswerKey(variantId) {
    resetEditingState()
    setAnswerKeyOpen(true)
    setAnswerKeyLoading(true)
    setAnswerKeyError(null)
    setAnswerKey(null)
    setAnswerKeyIsOriginal(variantId == null)
    try {
      const data = variantId == null
        ? await fetchOriginalExamAnswerKey(examId)
        : await fetchVariantAnswerKey(examId, variantId)
      setAnswerKeySource(data)
      setAnswerKey(data)
    } catch (err) {
      setAnswerKeyError(getBackendErrorMessage(err, 'Failed to load answer key.'))
    } finally {
      setAnswerKeyLoading(false)
    }
  }

  function closeAnswerKey() {
    resetEditingState()
    setAnswerKeyOpen(false)
    setAnswerKey(null)
    setAnswerKeySource(null)
    setAnswerKeyError(null)
  }


  if (!canViewVariants) {
    return (
      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Exam Variants</h2>
        <p className={styles.hint}>
          Mark this exam as ready before generating variants.
        </p>
      </section>
    )
  }

  function handleUploadResultsClick() {
    navigate(`/exams/${examId}/results/upload`, {
      state: { examTitle, uploadOrigin: 'exam-detail' },
    })
  }

  function handleViewAnalyticsClick() {
    navigate(`/exams/${examId}/analysis`)
  }

  // Only a ready exam can still generate new variants or accept a results
  // upload; once analytics are available, View Analytics replaces Upload
  // Results. Export Variants stays available across every viewable status,
  // for managers and read-only viewers alike.
  const canGenerate = isReady && !readOnly

  return (
    <section className={styles.panel}>
      <div className={layoutStyles.selectHeaderRow}>
        <button
          type="button"
          className={layoutStyles.sectionToggle}
          onClick={() => setPanelCollapsed(current => !current)}
          aria-expanded={!panelCollapsed}
        >
          <span className={layoutStyles.chevron} aria-hidden="true">{panelCollapsed ? '▸' : '▾'}</span>
          Exam Variants
        </button>

        {/* Sits right after the toggle, same position as Manual Selection/
            Auto-generation on the draft panel -- not pushed to the far
            right. Generate Variants, Export Variants, and Upload Results
            (or View Analytics once graded) are all independently available
            actions once the exam is ready, not exclusive tabs -- shown
            together as a disconnected row of outlined buttons. */}
        <div className={styles.variantActionsRow} aria-label="Exam variants actions">
          {canGenerate && (
            <Tooltip content="Generate new exam variants">
              <button
                type="button"
                className={styles.variantActionBtn}
                onClick={openGenerateModal}
                disabled={submitting}
              >
                Generate Variants
              </button>
            </Tooltip>
          )}
          <button
            type="button"
            className={styles.variantActionBtn}
            onClick={handleExportVariantsClick}
          >
            Export Variants
          </button>
          {isReady && !readOnly && (
            <button
              type="button"
              className={styles.variantActionBtn}
              onClick={handleUploadResultsClick}
            >
              Upload Results
            </button>
          )}
          {isAnalyticsAvailable && !readOnly && (
            <button
              type="button"
              className={styles.variantActionBtn}
              onClick={handleViewAnalyticsClick}
            >
              View Analytics
            </button>
          )}
        </div>

        <div className={layoutStyles.headerSpacer} aria-hidden="true" />
      </div>

      {!panelCollapsed && <>

      {loadError && <div className={`${styles.alert} ${styles.alertError}`}>{loadError}</div>}
      {successMessage && (
        <div className={`${styles.alert} ${styles.alertSuccess}`}>{successMessage}</div>
      )}
      {copyMessage && <div className={`${styles.alert} ${copyMessage.startsWith('Unable') ? styles.alertError : styles.alertSuccess}`}>{copyMessage}</div>}

      <div className={styles.tableWrap}>
        {loading ? (
          <div className={styles.loading}>Loading variants…</div>
        ) : (
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Variant</th>
                <th>Status</th>
                <th>Strategy</th>
                <th>Generated</th>
                <th>Preview</th>
                <th>Answer Key</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <span className={styles.variantLabel}>V0</span>
                </td>
                <td>—</td>
                <td>—</td>
                <td>
                  <Tooltip content="Original exam (not shuffled)">
                    <span>—</span>
                  </Tooltip>
                </td>
                <td>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnSecondary}`}
                    onClick={() => openPreview(null)}
                  >
                    Preview
                  </button>
                </td>
                <td>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnSecondary}`}
                    onClick={() => openAnswerKey(null)}
                  >
                    Answer Key
                  </button>
                </td>
              </tr>
              {variants.map((variant) => (
                <tr key={variant.variant_id}>
                  <td>
                    <span className={styles.variantLabel}>
                      {formatVariantDisplayLabel(variant)}
                    </span>
                  </td>
                  <td>{formatVariantStatusLabel(variant.status)}</td>
                  <td>
                    <Tooltip content={variant.generation_id ? `Generation #${variant.generation_id}` : ''}>
                      <span>
                        {formatVariantStrategyLabel(variant.strategy)}
                        {variant.generation_count != null ? (
                          <span className={styles.hint}>
                            {` · batch of ${variant.generation_count}`}
                          </span>
                        ) : null}
                      </span>
                    </Tooltip>
                  </td>
                  <td>{new Date(variant.generated_at).toLocaleString()}</td>
                  <td>
                    <button
                      type="button"
                      className={`${styles.btn} ${styles.btnSecondary}`}
                      onClick={() => openPreview(variant.variant_id)}
                    >
                      Preview
                    </button>
                  </td>
                  <td>
                    <button
                      type="button"
                      className={`${styles.btn} ${styles.btnSecondary}`}
                      onClick={() => openAnswerKey(variant.variant_id)}
                    >
                      Answer Key
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      </>}

      {generateOpen && (
        <div className={styles.modalBackdrop} role="presentation" onClick={closeGenerateModal}>
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="generate-variants-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="generate-variants-title" className={styles.modalTitle}>
              Generate Exam Variants
            </h3>
            <p className={styles.modalText}>
              Generate new exam variants with optimally shuffled questions and answers.
              The algorithm automatically reduces similarities between variants and avoids consecutive questions with the same correct answer.
            </p>
            <form onSubmit={handleGenerateSubmit} noValidate aria-busy={submitting}>
              <div className={styles.field}>
                <label className={styles.label} htmlFor="variant-count">
                  Number of Variants to Generate
                </label>
                <input
                  id="variant-count"
                  type="number"
                  min={1}
                  max={MAX_VARIANTS}
                  className={`${styles.input} ${countError ? styles.inputError : ''}`}
                  value={count}
                  onChange={(e) => {
                    setCount(e.target.value)
                    setCountError(null)
                  }}
                />
                {countError && <span className={styles.fieldError}>{countError}</span>}
                {actionError && <span className={styles.fieldError}>{actionError}</span>}
              </div>
              <div className={styles.modalActions}>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnSecondary}`}
                  onClick={closeGenerateModal}
                  disabled={submitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`${styles.btn} ${styles.btnPrimary}`}
                  disabled={submitting}
                >
                  {submitting ? 'Generating…' : 'Generate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {answerKeyOpen && (
        <div className={styles.modalBackdrop} role="presentation" onClick={closeAnswerKey}>
          <div
            className={`${styles.modal} ${styles.modalWide} ${styles.modalXWide}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="answer-key-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHeader}>
              <div>
                <p className={styles.modalEyebrow}>Variant Validation</p>
                <h3 id="answer-key-title" className={styles.modalTitle}>
                  Answer Key
                </h3>
              </div>
              {answerKey && (
                <span
                  className={`${styles.validationPill} ${
                    answerKey.is_valid ? styles.validationPillValid : styles.validationPillInvalid
                  }`}
                >
                  {answerKey.is_valid ? 'Valid' : `${answerKey.issue_count} issue(s)`}
                </span>
              )}
              <div className={styles.actions}>
                {!readOnly && <>
                <button type="button" className={`${styles.btn} ${styles.btnPrimary}`} onClick={createEditedDraftCopy} disabled={copying || !hasEditedContent(edits)}>{copying ? 'Creating copy…' : 'Create edited draft copy'}</button>
                <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={undoLastEdit} disabled={undoStack.length === 0}>Undo edit</button>
                </>}
                <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={closeAnswerKey}>Close</button>
              </div>
            </div>

            {answerKeyLoading && <div className={styles.loading}>Loading answer key…</div>}
            {answerKeyError && (
              <div className={`${styles.alert} ${styles.alertError}`}>{answerKeyError}</div>
            )}

            {answerKey && (
              <div className={styles.answerKeyContent}>
                <div className={styles.previewBanner}>
                  <div>
                    <h4 className={styles.previewTitle}>
                      {answerKey.exam_title} — {displayLabelFor(answerKey, answerKeyIsOriginal)}
                    </h4>
                    <p className={styles.previewSubtitle}>
                      Validate the same answer-key mapping used for exports and result grading.
                    </p>
                  </div>
                </div>

                <div
                  className={`${styles.validationBanner} ${
                    answerKey.is_valid ? styles.validationBannerValid : styles.validationBannerInvalid
                  }`}
                  role={answerKey.is_valid ? 'status' : 'alert'}
                >
                  <span className={styles.validationIcon}>
                    {answerKey.is_valid ? '✓' : '!'}
                  </span>
                  <span>
                    {answerKey.is_valid
                      ? 'Answer key is valid.'
                      : `Answer key has ${answerKey.issue_count} issue(s).`}
                  </span>
                </div>

                {answerKey.issues.length > 0 && (
                  <div className={styles.issuePanel}>
                    <strong>Validation issues</strong>
                    <ul className={styles.issueList}>
                      {answerKey.issues.map((issue) => (
                        <li key={`${issue.question_number}-${issue.issue}`}>
                          Q{issue.question_number}: {issue.issue}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Same paper-page treatment as the Finalize preview -- the
                    front page and the question pages read as one continuous
                    printed document instead of a paper front page floating
                    above an app-styled question list. */}
                <div className={styles.frontPageCanvas}>
                  <ExamFrontPage
                    courseName={exam?.course_name}
                    offeringSection={exam?.offering_section}
                    offeringTerm={exam?.offering_term}
                    offeringYear={exam?.offering_year}
                    examTitle={answerKey.exam_title}
                    examDate={exam?.exam_date}
                    totalMarks={exam?.total_marks}
                    instructions={edits.instructions ?? exam?.instructions}
                    standardRules={edits.standard_rules ?? exam?.standard_rules}
                    integrityStatement={edits.integrity_statement ?? exam?.integrity_statement}
                    editable={!readOnly}
                    disabled={readOnly}
                    onExamTitleChange={(value) => {
                      recordEdit({ ...edits, exam_title: value })
                      setAnswerKey({ ...answerKey, exam_title: value })
                    }}
                    onInstructionsChange={(value) => recordEdit({ ...edits, instructions: value })}
                    onStandardRulesChange={(value) => recordEdit({ ...edits, standard_rules: value })}
                    onIntegrityStatementChange={(value) => recordEdit({ ...edits, integrity_statement: value })}
                    variantLabel={displayLabelFor(answerKey, answerKeyIsOriginal)}
                  />
                  <div className={styles.paperPage}>
                  <ol className={styles.paperQuestionList}>
                  {answerKey.questions.map((question) => (
                    <li
                      key={question.question_number}
                      className={`${styles.paperQuestionCard} ${
                        question.is_valid ? '' : styles.questionPreviewInvalid
                      }`}
                    >
                      <div className={styles.paperQuestionHeader}>
                        <span className={styles.paperQuestionNumber}>Q{question.question_number}</span>
                        <span
                          className={`${styles.questionStatus} ${
                            question.is_valid ? styles.questionStatusValid : styles.questionStatusInvalid
                          }`}
                        >
                          {question.is_valid ? 'Complete' : 'Needs review'}
                        </span>
                      </div>

                      {isFillInTheBlank(question) ? (
                        <>
                          <p className={styles.paperStaticText}>{question.question_text}</p>
                          {!readOnly && (
                            <p className={styles.editLockNote}>{FILL_IN_THE_BLANK_LOCK_NOTE}</p>
                          )}
                        </>
                      ) : (
                        <textarea
                          readOnly={readOnly}
                          aria-label={`Question ${question.question_number}`}
                          className={styles.paperEditText}
                          value={question.question_text}
                          onChange={(e) => {
                            const value = e.target.value
                            const questionKey = question.exam_question_id ?? question.question_number
                            updateQuestionEdit(questionKey, { question_text: value })
                            setAnswerKey({
                              ...answerKey,
                              questions: answerKey.questions.map((q) => (
                                (q.exam_question_id ?? q.question_number) === questionKey
                                  ? { ...q, question_text: value }
                                  : q
                              )),
                            })
                          }}
                        />
                      )}

                      <div className={styles.paperOptionStack}>
                        {(question.answer_options || question.correct_options || []).map((option, index) => (
                          <div key={option.answer_option_id ?? option.option_label} className={styles.paperOptionRow}>
                            <span className={styles.paperOptionLabel}>{String.fromCharCode(65 + index)}.</span>
                            <input
                              readOnly={readOnly}
                              aria-label={`Answer ${question.question_number} ${option.option_label}`}
                              className={styles.paperEditInput}
                              value={option.option_text}
                              onChange={(e) => {
                                const questionKey = question.exam_question_id ?? question.question_number
                                const optionKey = option.answer_option_id ?? option.option_label
                                const answer_options = (question.answer_options || question.correct_options || []).map((o) => (
                                  (o.answer_option_id ?? o.option_label) === optionKey
                                    ? { ...o, option_text: e.target.value }
                                    : o
                                ))
                                const correct_options = syncCorrectOptionText(
                                  question.correct_options,
                                  answer_options
                                )
                                updateQuestionEdit(questionKey, { answer_options })
                                setAnswerKey({
                                  ...answerKey,
                                  questions: answerKey.questions.map((q) => (
                                    (q.exam_question_id ?? q.question_number) === questionKey
                                      ? { ...q, answer_options, correct_options }
                                      : q
                                  )),
                                })
                              }}
                            />
                          </div>
                        ))}
                      </div>

                      <AnswerKeySummary
                        question={question}
                        styles={{
                          summary: styles.paperAnswerKeySummary,
                          label: styles.answerKeyLabel,
                          missing: styles.missingAnswer,
                          correctLabels: styles.correctLabels,
                          optionStack: styles.paperOptionStack,
                          optionRow: styles.paperOptionRow,
                          optionLabel: styles.paperOptionLabel,
                          mappingRow: `${styles.paperAnswerMappingRow} ${styles.correctOption}`,
                          mapping: styles.answerMapping,
                          mappingLabel: styles.answerMappingLabel,
                          mappingText: styles.answerMappingText,
                          acceptedStack: styles.acceptedAnswerStack,
                          acceptedRow: styles.acceptedAnswerRow,
                          acceptedBlank: styles.acceptedAnswerBlank,
                          correctMark: styles.correctMark,
                        }}
                      />
                    </li>
                  ))}
                  </ol>
                  </div>
                </div>
              </div>
            )}

            <div className={styles.modalActions}>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSecondary}`}
                onClick={closeAnswerKey}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {previewOpen && (
        <div className={styles.modalBackdrop} role="presentation" onClick={closePreview}>
          <div
            className={`${styles.modal} ${styles.modalWide} ${styles.modalXWide}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="variant-preview-title"
            onClick={(e) => e.stopPropagation()}
          >
            {previewLoading ? (
              <div className={styles.loading}>Loading preview…</div>
            ) : previewError ? (
              <div className={`${styles.alert} ${styles.alertError}`}>{previewError}</div>
            ) : previewVariant ? (
              <>
                <div className={styles.modalHeader}>
                  <div>
                    <p className={styles.modalEyebrow}>Student Copy Preview</p>
                    <h3 id="variant-preview-title" className={styles.modalTitle}>
                      {previewVariant.exam_title} — {displayLabelFor(previewVariant, previewIsOriginal)}
                    </h3>
                  </div>
                  <div className={styles.actions}>
                    {!readOnly && <>
                    <button type="button" className={`${styles.btn} ${styles.btnPrimary}`} onClick={createEditedDraftCopy} disabled={copying || !hasEditedContent(edits)}>{copying ? 'Creating copy…' : 'Create edited draft copy'}</button>
                    <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={undoLastEdit} disabled={undoStack.length === 0}>Undo edit</button>
                    </>}
                    <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={closePreview}>Close</button>
                  </div>
                </div>

                {/* Same paper-page treatment as the Finalize preview -- the
                    front page and the question pages read as one continuous
                    printed document, matching what a student's actual copy
                    looks like. Instructions are edited directly on the page
                    itself instead of a separate textarea floating above it. */}
                <div className={styles.frontPageCanvas}>
                  <ExamFrontPage
                    courseName={exam?.course_name}
                    offeringSection={exam?.offering_section}
                    offeringTerm={exam?.offering_term}
                    offeringYear={exam?.offering_year}
                    examTitle={previewVariant.exam_title}
                    examDate={exam?.exam_date}
                    totalMarks={exam?.total_marks}
                    instructions={previewVariant.instructions}
                    standardRules={previewVariant.standard_rules}
                    integrityStatement={previewVariant.integrity_statement}
                    editable={!readOnly}
                    disabled={readOnly}
                    onExamTitleChange={(value) => {
                      recordEdit({ ...edits, exam_title: value })
                      setPreviewVariant({ ...previewVariant, exam_title: value })
                    }}
                    onInstructionsChange={(value) => { recordEdit({ ...edits, instructions: value }); setPreviewVariant({ ...previewVariant, instructions: value }) }}
                    onStandardRulesChange={(value) => { recordEdit({ ...edits, standard_rules: value }); setPreviewVariant({ ...previewVariant, standard_rules: value }) }}
                    onIntegrityStatementChange={(value) => { recordEdit({ ...edits, integrity_statement: value }); setPreviewVariant({ ...previewVariant, integrity_statement: value }) }}
                    variantLabel={displayLabelFor(previewVariant, previewIsOriginal)}
                  />
                  <div className={styles.paperPage}>
                  <ol className={styles.paperQuestionList}>
                  {previewVariant.questions.map((question) => (
                    <li key={question.question_number} className={styles.paperQuestionCard}>
                      <div className={styles.paperQuestionHeader}>
                        <span className={styles.paperQuestionNumber}>Q{question.question_number}</span>
                      </div>

                      {isFillInTheBlank(question) ? (
                        <>
                          <p className={styles.paperStaticText}>{question.question_text}</p>
                          {!readOnly && (
                            <p className={styles.editLockNote}>{FILL_IN_THE_BLANK_LOCK_NOTE}</p>
                          )}
                        </>
                      ) : (
                        <textarea readOnly={readOnly} aria-label={`Question ${question.question_number}`} className={styles.paperEditText} value={question.question_text} onChange={(e) => { const value = e.target.value; const questionKey = question.exam_question_id ?? question.question_number; updateQuestionEdit(questionKey, { question_text: value }); setPreviewVariant({ ...previewVariant, questions: previewVariant.questions.map((q) => (q.exam_question_id ?? q.question_number) === questionKey ? { ...q, question_text: value } : q) }) }} />
                      )}

                      <div className={styles.paperOptionStack}>
                        {question.answer_options.map((option, index) => (
                          <div key={option.answer_option_id ?? option.option_label} className={styles.paperOptionRow}>
                            <span className={styles.paperOptionLabel}>{String.fromCharCode(65 + index)}.</span>
                            <input readOnly={readOnly} aria-label={`Answer ${question.question_number} ${option.option_label}`} className={styles.paperEditInput} value={option.option_text} onChange={(e) => { const questionKey = question.exam_question_id ?? question.question_number; const optionKey = option.answer_option_id ?? option.option_label; const answer_options = question.answer_options.map((o) => (o.answer_option_id ?? o.option_label) === optionKey ? { ...o, option_text: e.target.value } : o); updateQuestionEdit(questionKey, { answer_options }); setPreviewVariant({ ...previewVariant, questions: previewVariant.questions.map((q) => (q.exam_question_id ?? q.question_number) === questionKey ? { ...q, answer_options } : q) }) }} />
                          </div>
                        ))}
                      </div>

                      {/* A hand-graded question has nothing to edit above, so
                          this is the only thing marking where the student
                          writes -- same shape as the exported paper. */}
                      <QuestionWriteInArea
                        questionType={question.question_type}
                        blankKeys={question.blank_keys}
                        hasOptions={question.answer_options?.length > 0}
                      />
                    </li>
                  ))}
                  </ol>
                  </div>
                </div>
              </>
            ) : null}
            <div className={styles.modalActions}>
              {!readOnly && <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={undoLastEdit} disabled={undoStack.length === 0}>Undo edit</button>}
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSecondary}`}
                onClick={closePreview}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

    </section>
  )
}
