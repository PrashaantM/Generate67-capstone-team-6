import React, { useCallback, useEffect, useState } from 'react'
import {
  fetchVariants,
  generateVariants,
  regenerateVariants,
  fetchVariantDetail,
  fetchVariantAnswerKey,
  fetchGenerationHistory,
  activateGeneration,
  deleteGeneration,
} from '../../api/variants'
import { fetchExamConstructionConfig } from '../../api/client'
import styles from './ExamVariantPanel.module.css'

const MAX_VARIANTS = 100

const STRATEGIES = [
  { value: 'both', label: 'Shuffle questions and answers' },
  { value: 'questions', label: 'Shuffle questions only' },
  { value: 'answers', label: 'Shuffle answers only' },
]

function validateCount(rawCount) {
  const parsed = Number(rawCount)
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_VARIANTS) {
    return `Count must be between 1 and ${MAX_VARIANTS}.`
  }
  return null
}

function getStrategyFromConfig(config) {
  if (config.shuffle_questions && config.shuffle_answers) {
    return 'both'
  }

  if (config.shuffle_questions) {
    return 'questions'
  }

  if (config.shuffle_answers) {
    return 'answers'
  }

  return 'both'
}

export default function ExamVariantPanel({ examId, examStatus }) {
  const isFinalized = examStatus === 'finalized'
  const [variants, setVariants] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [successMessage, setSuccessMessage] = useState(null)
  const [submitting, setSubmitting] = useState(false)

  const [generateOpen, setGenerateOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [count, setCount] = useState('2')
  const [strategy, setStrategy] = useState('both')
  const [regenerateCount, setRegenerateCount] = useState('2')
  const [regenerateStrategy, setRegenerateStrategy] = useState('both')
  const [lastStrategy, setLastStrategy] = useState('both')
  const [countError, setCountError] = useState(null)

  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState(null)
  const [previewVariant, setPreviewVariant] = useState(null)

  const [answerKeyOpen, setAnswerKeyOpen] = useState(false)
  const [answerKeyLoading, setAnswerKeyLoading] = useState(false)
  const [answerKeyError, setAnswerKeyError] = useState(null)
  const [answerKey, setAnswerKey] = useState(null)

  // Issue #4, Sub-task 4.4: Generation History State
  const [viewMode, setViewMode] = useState('variants') // 'variants' or 'history'
  const [generations, setGenerations] = useState([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState(null)
  const [selectedGeneration, setSelectedGeneration] = useState(null)
  const [restoreOpen, setRestoreOpen] = useState(false)
  const [restoreNotes, setRestoreNotes] = useState('')
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)

  const loadVariants = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const variantData = await fetchVariants(examId)
      setVariants(variantData)

      try {
        const configResponse = await fetchExamConstructionConfig(examId)
        const savedConfig = configResponse.data
        const savedCount = String(savedConfig.number_of_versions || 1)
        const savedStrategy = getStrategyFromConfig(savedConfig)

        setCount(savedCount)
        setRegenerateCount(savedCount)
        setStrategy(savedStrategy)
        setRegenerateStrategy(savedStrategy)
        setLastStrategy(savedStrategy)
      } catch {
        setCount('1')
        setRegenerateCount('1')
        setStrategy('both')
        setRegenerateStrategy('both')
        setLastStrategy('both')
      }
    } catch (err) {
      const detail = err.response?.data?.detail
      setLoadError(typeof detail === 'string' ? detail : 'Failed to load variants')
      setVariants([])
    } finally {
      setLoading(false)
    }
  }, [examId])

  useEffect(() => {
    if (isFinalized) {
      loadVariants()
    } else {
      setLoading(false)
      setVariants([])
    }
  }, [isFinalized, loadVariants])

  function openGenerateModal() {
    setCountError(null)
    setActionError(null)
    setSuccessMessage(null)
    setGenerateOpen(true)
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
    try {
      const payload = { count: Number(count), strategy }
      const result = await generateVariants(examId, payload)
      setVariants(result.variants)
      setLastStrategy(strategy)
      setSuccessMessage(`Generated ${result.variants.length} variant(s).`)
      setGenerateOpen(false)
    } catch (err) {
      const detail = err.response?.data?.detail
      if (err.response?.status === 403) {
        setActionError('You can only generate variants for finalized exams you own.')
      } else {
        setActionError(typeof detail === 'string' ? detail : 'Failed to generate variants.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  function openRegenerateModal() {
    setCountError(null)
    setActionError(null)
    setSuccessMessage(null)
    setRegenerateCount(String(Math.max(variants.length || Number(count), 1)))
    setRegenerateStrategy(lastStrategy)
    setConfirmOpen(true)
  }

  async function handleRegenerateConfirm(e) {
    e.preventDefault()
    const error = validateCount(regenerateCount)
    if (error) {
      setCountError(error)
      return
    }

    setSubmitting(true)
    setActionError(null)
    setSuccessMessage(null)
    try {
      const payload = { count: Number(regenerateCount), strategy: regenerateStrategy }
      const result = await regenerateVariants(examId, payload)
      setVariants(result.variants)
      setLastStrategy(regenerateStrategy)
      setSuccessMessage(`Regenerated ${result.variants.length} variant(s).`)
      setConfirmOpen(false)
    } catch (err) {
      const detail = err.response?.data?.detail
      setActionError(typeof detail === 'string' ? detail : 'Failed to regenerate variants.')
      setConfirmOpen(false)
    } finally {
      setSubmitting(false)
    }
  }

  async function openPreview(variantId) {
    setPreviewOpen(true)
    setPreviewLoading(true)
    setPreviewError(null)
    setPreviewVariant(null)
    try {
      const detail = await fetchVariantDetail(examId, variantId)
      setPreviewVariant(detail)
    } catch (err) {
      const detail = err.response?.data?.detail
      setPreviewError(typeof detail === 'string' ? detail : 'Failed to load variant preview.')
    } finally {
      setPreviewLoading(false)
    }
  }

  function closePreview() {
    setPreviewOpen(false)
    setPreviewVariant(null)
    setPreviewError(null)
  }

  async function openAnswerKey(variantId) {
    setAnswerKeyOpen(true)
    setAnswerKeyLoading(true)
    setAnswerKeyError(null)
    setAnswerKey(null)
    try {
      const data = await fetchVariantAnswerKey(examId, variantId)
      setAnswerKey(data)
    } catch (err) {
      const detail = err.response?.data?.detail
      setAnswerKeyError(typeof detail === 'string' ? detail : 'Failed to load answer key.')
    } finally {
      setAnswerKeyLoading(false)
    }
  }

  function closeAnswerKey() {
    setAnswerKeyOpen(false)
    setAnswerKey(null)
    setAnswerKeyError(null)
  }

  // Issue #4, Sub-task 4.4: Generation History Handlers

  const loadGenerationHistory = useCallback(async () => {
    setHistoryLoading(true)
    setHistoryError(null)
    try {
      const data = await fetchGenerationHistory(examId)
      setGenerations(data.generations || [])
    } catch (err) {
      const detail = err.response?.data?.detail
      setHistoryError(typeof detail === 'string' ? detail : 'Failed to load generation history')
      setGenerations([])
    } finally {
      setHistoryLoading(false)
    }
  }, [examId])

  useEffect(() => {
    if (viewMode === 'history' && isFinalized) {
      loadGenerationHistory()
    }
  }, [viewMode, isFinalized, loadGenerationHistory])

  async function viewGenerationVariants(generation) {
    setLoading(true)
    setLoadError(null)
    try {
      const variantData = await fetchVariants(examId, generation.generation_id)
      setVariants(variantData)
      setViewMode('variants')
      setSuccessMessage(`Viewing ${variantData.length} variant(s) from generation on ${new Date(generation.generated_at).toLocaleString()}`)
    } catch (err) {
      const detail = err.response?.data?.detail
      setActionError(typeof detail === 'string' ? detail : 'Failed to load generation variants')
    } finally {
      setLoading(false)
    }
  }

  function openRestoreModal(generation) {
    setSelectedGeneration(generation)
    setRestoreNotes('')
    setActionError(null)
    setRestoreOpen(true)
  }

  function closeRestoreModal() {
    if (!submitting) {
      setRestoreOpen(false)
      setSelectedGeneration(null)
      setRestoreNotes('')
    }
  }

  async function handleRestoreConfirm(e) {
    e.preventDefault()
    if (!selectedGeneration) return

    setSubmitting(true)
    setActionError(null)
    setSuccessMessage(null)
    try {
      const result = await activateGeneration(examId, selectedGeneration.generation_id, restoreNotes || null)
      setSuccessMessage(result.message)
      setRestoreOpen(false)
      setSelectedGeneration(null)
      setRestoreNotes('')
      // Reload history and variants
      await loadGenerationHistory()
      await loadVariants()
    } catch (err) {
      const detail = err.response?.data?.detail
      setActionError(typeof detail === 'string' ? detail : 'Failed to restore generation')
      setRestoreOpen(false)
    } finally {
      setSubmitting(false)
    }
  }

  function openDeleteModal(generation) {
    setSelectedGeneration(generation)
    setActionError(null)
    setDeleteConfirmOpen(true)
  }

  function closeDeleteModal() {
    if (!submitting) {
      setDeleteConfirmOpen(false)
      setSelectedGeneration(null)
    }
  }

  async function handleDeleteConfirm(e) {
    e.preventDefault()
    if (!selectedGeneration) return

    setSubmitting(true)
    setActionError(null)
    setSuccessMessage(null)
    try {
      const result = await deleteGeneration(examId, selectedGeneration.generation_id)
      setSuccessMessage(result.message)
      setDeleteConfirmOpen(false)
      setSelectedGeneration(null)
      // Reload history
      await loadGenerationHistory()
    } catch (err) {
      const detail = err.response?.data?.detail
      setActionError(typeof detail === 'string' ? detail : 'Failed to delete generation')
      setDeleteConfirmOpen(false)
    } finally {
      setSubmitting(false)
    }
  }

  if (!isFinalized) {
    return (
      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Exam Variants</h2>
        <p className={styles.hint}>
          Finalize this exam before generating variants.
        </p>
      </section>
    )
  }

  return (
    <section className={styles.panel}>
      <div className={styles.panelHeader}>
        <div>
          <h2 className={styles.panelTitle}>Exam Variants</h2>
          <p className={styles.scopeHint}>
            Manage variants by generating, previewing, exporting, and assigning them to students.
            Use Regenerate to replace the full variant set. Manual editing of question order or
            answer labels is not supported in MVP.
          </p>
        </div>
        <div className={styles.actions}>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnPrimary}`}
            onClick={openGenerateModal}
            disabled={variants.length > 0 || viewMode === 'history'}
          >
            Generate Variants
          </button>
          {variants.length > 0 && (
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSecondary}`}
              onClick={openRegenerateModal}
              disabled={submitting || viewMode === 'history'}
            >
              Regenerate
            </button>
          )}
        </div>
      </div>

      {/* Issue #4, Sub-task 4.4: View Toggle */}
      <div className={styles.viewToggle}>
        <button
          type="button"
          className={`${styles.toggleBtn} ${viewMode === 'variants' ? styles.toggleBtnActive : ''}`}
          onClick={() => setViewMode('variants')}
        >
          Current Variants
        </button>
        <button
          type="button"
          className={`${styles.toggleBtn} ${viewMode === 'history' ? styles.toggleBtnActive : ''}`}
          onClick={() => setViewMode('history')}
        >
          Generation History
        </button>
      </div>

      {loadError && <div className={`${styles.alert} ${styles.alertError}`}>{loadError}</div>}
      {actionError && <div className={`${styles.alert} ${styles.alertError}`}>{actionError}</div>}
      {successMessage && (
        <div className={`${styles.alert} ${styles.alertSuccess}`}>{successMessage}</div>
      )}

      {/* Issue #4, Sub-task 4.4: Conditional View Rendering */}
      {viewMode === 'history' ? (
        <div className={styles.tableWrap}>
          {historyLoading ? (
            <div className={styles.loading}>Loading generation history…</div>
          ) : historyError ? (
            <div className={`${styles.alert} ${styles.alertError}`}>{historyError}</div>
          ) : generations.length === 0 ? (
            <div className={styles.emptyState}>No generation history available.</div>
          ) : (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Generated</th>
                  <th>By</th>
                  <th>Count</th>
                  <th>Strategy</th>
                  <th>Status</th>
                  <th>Variants</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {generations.map((gen) => (
                  <tr key={gen.generation_id}>
                    <td>{new Date(gen.generated_at).toLocaleString()}</td>
                    <td>{gen.generated_by_name || `User ${gen.generated_by_user_id}`}</td>
                    <td>{gen.count}</td>
                    <td>{gen.strategy}</td>
                    <td>
                      {gen.is_active ? (
                        <span className={styles.statusBadgeActive}>Active</span>
                      ) : (
                        <span className={styles.statusBadgeArchived}>Archived</span>
                      )}
                    </td>
                    <td>{gen.variant_count}</td>
                    <td>
                      <div className={styles.actionButtons}>
                        <button
                          type="button"
                          className={`${styles.btn} ${styles.btnSmall} ${styles.btnSecondary}`}
                          onClick={() => viewGenerationVariants(gen)}
                          title="View variants from this generation"
                        >
                          View
                        </button>
                        {!gen.is_active && (
                          <>
                            <button
                              type="button"
                              className={`${styles.btn} ${styles.btnSmall} ${styles.btnPrimary}`}
                              onClick={() => openRestoreModal(gen)}
                              disabled={submitting}
                              title="Restore this generation as active"
                            >
                              Restore
                            </button>
                            <button
                              type="button"
                              className={`${styles.btn} ${styles.btnSmall} ${styles.btnDanger}`}
                              onClick={() => openDeleteModal(gen)}
                              disabled={submitting}
                              title="Permanently delete this generation"
                            >
                              Delete
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : (
        <div className={styles.tableWrap}>
          {loading ? (
            <div className={styles.loading}>Loading variants…</div>
          ) : variants.length === 0 ? (
            <div className={styles.emptyState}>No variants generated yet.</div>
          ) : (
            <table className={styles.table}>
            <thead>
              <tr>
                <th>Variant</th>
                <th>Status</th>
                <th>Generated</th>
                <th>Preview</th>
                <th>Answer Key</th>
              </tr>
            </thead>
            <tbody>
              {variants.map((variant) => (
                <tr key={variant.variant_id}>
                  <td>
                    <span className={styles.variantLabel}>{variant.variant_label}</span>
                  </td>
                  <td>{variant.status}</td>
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
      )}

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
              Generate Variants
            </h3>
            <p className={styles.modalText}>
              Choose how many variants to create and how questions and answers should be shuffled.
            </p>
            <form onSubmit={handleGenerateSubmit} noValidate>
              <div className={styles.field}>
                <label className={styles.label} htmlFor="variant-count">
                  Number of Variants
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
              </div>
              <fieldset className={styles.field}>
                <legend className={styles.label}>Strategy</legend>
                <div className={styles.radioGroup}>
                  {STRATEGIES.map((option) => (
                    <label key={option.value} className={styles.radioOption}>
                      <input
                        type="radio"
                        name="variant-strategy"
                        value={option.value}
                        checked={strategy === option.value}
                        onChange={() => setStrategy(option.value)}
                      />
                      {option.label}
                    </label>
                  ))}
                </div>
              </fieldset>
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

      {confirmOpen && (
        <div
          className={styles.modalBackdrop}
          role="presentation"
          onClick={() => !submitting && setConfirmOpen(false)}
        >
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="regenerate-variants-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="regenerate-variants-title" className={styles.modalTitle}>
              Regenerate Variants?
            </h3>
            <p className={styles.modalText}>
              This replaces the current variant set with a fresh set. Confirm the count and shuffle
              strategy below.
            </p>
            <form onSubmit={handleRegenerateConfirm} noValidate>
              <div className={styles.field}>
                <label className={styles.label} htmlFor="regenerate-variant-count">
                  Number of Variants
                </label>
                <input
                  id="regenerate-variant-count"
                  type="number"
                  min={1}
                  max={MAX_VARIANTS}
                  className={`${styles.input} ${countError ? styles.inputError : ''}`}
                  value={regenerateCount}
                  onChange={(e) => {
                    setRegenerateCount(e.target.value)
                    setCountError(null)
                  }}
                />
                {countError && <span className={styles.fieldError}>{countError}</span>}
              </div>
              <fieldset className={styles.field}>
                <legend className={styles.label}>Strategy</legend>
                <div className={styles.radioGroup}>
                  {STRATEGIES.map((option) => (
                    <label key={option.value} className={styles.radioOption}>
                      <input
                        type="radio"
                        name="regenerate-variant-strategy"
                        value={option.value}
                        checked={regenerateStrategy === option.value}
                        onChange={() => setRegenerateStrategy(option.value)}
                      />
                      {option.label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className={styles.modalActions}>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnSecondary}`}
                  onClick={() => setConfirmOpen(false)}
                  disabled={submitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`${styles.btn} ${styles.btnPrimary}`}
                  disabled={submitting}
                >
                  {submitting ? 'Regenerating…' : 'Regenerate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {answerKeyOpen && (
        <div className={styles.modalBackdrop} role="presentation" onClick={closeAnswerKey}>
          <div
            className={`${styles.modal} ${styles.modalWide}`}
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
                      {answerKey.exam_title} — Version {answerKey.variant_label}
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

                <div className={styles.questionPreviewList}>
                  {answerKey.questions.map((question) => (
                    <article
                      key={question.question_number}
                      className={`${styles.questionPreviewCard} ${
                        question.is_valid ? '' : styles.questionPreviewInvalid
                      }`}
                    >
                      <div className={styles.questionPreviewHeader}>
                        <span className={styles.questionBadge}>Q{question.question_number}</span>
                        <span
                          className={`${styles.questionStatus} ${
                            question.is_valid ? styles.questionStatusValid : styles.questionStatusInvalid
                          }`}
                        >
                          {question.is_valid ? 'Complete' : 'Needs review'}
                        </span>
                      </div>

                      <p className={styles.questionPrompt}>{question.question_text}</p>

                      <div className={styles.answerKeySummary}>
                        <span className={styles.answerKeyLabel}>Correct label:</span>
                        {question.correct_labels.length > 0 ? (
                          <span className={styles.correctLabels}>
                            {question.correct_labels.join(', ')}
                          </span>
                        ) : (
                          <span className={styles.missingAnswer}>Missing</span>
                        )}
                      </div>

                      {question.correct_options.length > 0 && (
                        <div className={styles.optionStack}>
                          {question.correct_options.map((option) => (
                            <div
                              key={option.option_label}
                              className={`${styles.optionPreviewRow} ${styles.correctOption}`}
                            >
                              <span className={styles.answerMapping}>
                                <span className={styles.answerMappingLabel}>
                                  Selected label {option.option_label}
                                </span>
                                <span className={styles.answerMappingText}>
                                  Mapped option text: {option.option_text}
                                </span>
                              </span>
                              <span className={styles.correctMark}>✓</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </article>
                  ))}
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
            className={`${styles.modal} ${styles.modalWide}`}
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
                      {previewVariant.exam_title} — Version {previewVariant.variant_label}
                    </h3>
                  </div>
                </div>

                {previewVariant.instructions && (
                  <div className={styles.instructionsBox}>
                    <span>Instructions</span>
                    <p>{previewVariant.instructions}</p>
                  </div>
                )}

                <div className={styles.questionPreviewList}>
                  {previewVariant.questions.map((question) => (
                    <article key={question.question_number} className={styles.questionPreviewCard}>
                      <div className={styles.questionPreviewHeader}>
                        <span className={styles.questionBadge}>Q{question.question_number}</span>
                      </div>

                      <p className={styles.questionPrompt}>{question.question_text}</p>

                      <div className={styles.optionStack}>
                        {question.answer_options.map((option) => (
                          <div key={option.option_label} className={styles.optionPreviewRow}>
                            <span>{option.option_label}. {option.option_text}</span>
                          </div>
                        ))}
                      </div>
                    </article>
                  ))}
                </div>
              </>
            ) : null}
            <div className={styles.modalActions}>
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

      {/* Issue #4, Sub-task 4.4: Restore Generation Modal */}
      {restoreOpen && selectedGeneration && (
        <div className={styles.modalBackdrop} role="presentation" onClick={closeRestoreModal}>
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="restore-generation-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHeader}>
              <h3 id="restore-generation-title" className={styles.modalTitle}>
                Restore Generation
              </h3>
            </div>

            <div className={styles.modalBody}>
              <p className={styles.confirmText}>
                Are you sure you want to restore this generation as the active variant set?
              </p>
              <div className={styles.generationInfo}>
                <p><strong>Generated:</strong> {new Date(selectedGeneration.generated_at).toLocaleString()}</p>
                <p><strong>By:</strong> {selectedGeneration.generated_by_name || `User ${selectedGeneration.generated_by_user_id}`}</p>
                <p><strong>Variants:</strong> {selectedGeneration.variant_count}</p>
                <p><strong>Strategy:</strong> {selectedGeneration.strategy}</p>
              </div>
              <p className={styles.warningText}>
                The current active generation will be archived (not deleted).
              </p>

              <form onSubmit={handleRestoreConfirm}>
                <div className={styles.formGroup}>
                  <label htmlFor="restore-notes">
                    Notes (optional):
                  </label>
                  <textarea
                    id="restore-notes"
                    className={styles.textarea}
                    value={restoreNotes}
                    onChange={(e) => setRestoreNotes(e.target.value)}
                    placeholder="e.g., Restoring after accidental regeneration"
                    rows={3}
                    maxLength={500}
                  />
                </div>

                <div className={styles.modalActions}>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnSecondary}`}
                    onClick={closeRestoreModal}
                    disabled={submitting}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className={`${styles.btn} ${styles.btnPrimary}`}
                    disabled={submitting}
                  >
                    {submitting ? 'Restoring...' : 'Restore Generation'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Issue #4, Sub-task 4.4: Delete Generation Modal */}
      {deleteConfirmOpen && selectedGeneration && (
        <div className={styles.modalBackdrop} role="presentation" onClick={closeDeleteModal}>
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-generation-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHeader}>
              <h3 id="delete-generation-title" className={styles.modalTitle}>
                Delete Generation
              </h3>
            </div>

            <div className={styles.modalBody}>
              <p className={styles.confirmText}>
                Are you sure you want to permanently delete this generation?
              </p>
              <div className={styles.generationInfo}>
                <p><strong>Generated:</strong> {new Date(selectedGeneration.generated_at).toLocaleString()}</p>
                <p><strong>By:</strong> {selectedGeneration.generated_by_name || `User ${selectedGeneration.generated_by_user_id}`}</p>
                <p><strong>Variants:</strong> {selectedGeneration.variant_count}</p>
                <p><strong>Strategy:</strong> {selectedGeneration.strategy}</p>
              </div>
              <p className={styles.dangerText}>
                <strong>Warning:</strong> This action cannot be undone. All {selectedGeneration.variant_count} variant(s) in this generation will be permanently deleted.
              </p>
              <p className={styles.warningText}>
                You can only delete archived generations (not the active one).
              </p>

              <form onSubmit={handleDeleteConfirm}>
                <div className={styles.modalActions}>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnSecondary}`}
                    onClick={closeDeleteModal}
                    disabled={submitting}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className={`${styles.btn} ${styles.btnDanger}`}
                    disabled={submitting}
                  >
                    {submitting ? 'Deleting...' : 'Delete Permanently'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
