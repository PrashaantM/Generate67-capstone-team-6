import React, { useRef, useState } from 'react'
import {
  fetchVariantDetail,
  fetchVariantAnswerKey,
  fetchOriginalExamDetail,
  fetchOriginalExamAnswerKey,
  formatVariantDisplayLabel,
  formatVariantStatusLabel,
  formatVariantStrategyLabel,
} from '../../api/variants'
import { getBackendErrorMessage } from '../../api/client'
import Modal from '../common/Modal'
import ExamFrontPage from './ExamFrontPage'
import QuestionWriteInArea from './QuestionWriteInArea'
import FormatToggle from './FormatToggle'
import previewStyles from './ExamExportPanel.module.css'
// Reuses the Answer Key's correct-answer highlighting classes from the
// variant Preview/Answer Key modals on ready/analytics-available exam pages
// (ExamVariantPanel) instead of redefining the same green/red treatment --
// only this component's own layout (the table + per-row export controls)
// is new.
import keyStyles from './ExamVariantPanel.module.css'
import styles from './ExportVariantList.module.css'

// formatVariantDisplayLabel needs a version_number/variant_label the
// original exam's response doesn't have (see fetchOriginalExamDetail) --
// this covers both real variants and the original without the caller
// needing to know which one it's showing.
function displayLabelFor (data, isOriginal) {
  return isOriginal ? 'V0' : formatVariantDisplayLabel(data)
}

// Shows the same Preview / Answer Key documents as the ready/analytics-
// available exam pages (front page + paper questions), but read-only -- the
// Exports page is for reviewing and downloading, not editing. One row per
// generated variant, each with its own Export controls, plus a checkbox so
// the page's "Export selected" buttons know which rows to include. The
// original (unshuffled) exam gets its own row above the table, since it's
// always exportable even before any variant has been generated.
export default function ExportVariantList ({
  examId,
  exam,
  variants,
  variantsLoading,
  variantsError,
  selectedVariantIds,
  onToggleSelect,
  onToggleSelectAll,
  onSelectRange,
  downloadingVariant,
  onDownloadVariant,
  downloadingOriginal,
  onDownloadOriginal,
  disabled = false,
}) {
  const [previewState, setPreviewState] = useState(null) // { loading, error, variant } | null
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewIsOriginal, setPreviewIsOriginal] = useState(false)
  const [answerKeyState, setAnswerKeyState] = useState(null)
  const [answerKeyOpen, setAnswerKeyOpen] = useState(false)
  const [answerKeyIsOriginal, setAnswerKeyIsOriginal] = useState(false)
  const [originalFormat, setOriginalFormat] = useState('pdf')
  // Anchor for shift-click range selection -- null until the first row click.
  const lastClickedIndexRef = useRef(null)

  const allSelected = variants.length > 0 && variants.every(variant => selectedVariantIds.has(variant.variant_id))

  // Clicking anywhere on a row toggles its selection, the same as its
  // checkbox -- except for the Preview/Answer Key/Export controls
  // themselves (marked data-row-selection-ignore), which keep their own
  // click behavior. Shift-click selects every row between the last click
  // and this one, for quickly multiselecting a range.
  function handleRowClick (event, variant, index) {
    if (event.target.closest('[data-row-selection-ignore]')) return
    if (event.shiftKey && lastClickedIndexRef.current != null && onSelectRange) {
      const [start, end] = [lastClickedIndexRef.current, index].sort((a, b) => a - b)
      onSelectRange(variants.slice(start, end + 1).map(item => item.variant_id))
    } else {
      onToggleSelect(variant.variant_id)
    }
    lastClickedIndexRef.current = index
  }

  // variantId is null for the original exam's row -- fetches the
  // unshuffled original instead of a generated variant.
  async function openPreview (variantId) {
    setPreviewOpen(true)
    setPreviewState({ loading: true, error: '', variant: null })
    setPreviewIsOriginal(variantId == null)
    try {
      const detail = variantId == null
        ? await fetchOriginalExamDetail(examId)
        : await fetchVariantDetail(examId, variantId)
      setPreviewState({ loading: false, error: '', variant: detail })
    } catch (err) {
      setPreviewState({ loading: false, error: getBackendErrorMessage(err, 'Failed to load variant preview.'), variant: null })
    }
  }

  async function openAnswerKey (variantId) {
    setAnswerKeyOpen(true)
    setAnswerKeyState({ loading: true, error: '', answerKey: null })
    setAnswerKeyIsOriginal(variantId == null)
    try {
      const data = variantId == null
        ? await fetchOriginalExamAnswerKey(examId)
        : await fetchVariantAnswerKey(examId, variantId)
      setAnswerKeyState({ loading: false, error: '', answerKey: data })
    } catch (err) {
      setAnswerKeyState({ loading: false, error: getBackendErrorMessage(err, 'Failed to load answer key.'), answerKey: null })
    }
  }

  function closePreview () {
    setPreviewOpen(false)
    setPreviewState(null)
  }

  function closeAnswerKey () {
    setAnswerKeyOpen(false)
    setAnswerKeyState(null)
  }

  function isDownloading (variantId, format) {
    return downloadingVariant?.variantId === variantId && downloadingVariant?.format === format
  }

  const previewVariant = previewState?.variant
  const answerKey = answerKeyState?.answerKey

  return (
    <div className={styles.wrap}>
      {/* Always available, even before any variant has been generated --
          the original exam's questions exist as soon as the exam is ready,
          independent of variant generation. */}
      <div className={styles.originalExamRow}>
        <div className={styles.originalExamLabel}>
          <span className={styles.originalExamTitle}>Original Exam (V0)</span>
          <span className={styles.originalExamHint}>The exam as authored, before variant shuffling.</span>
        </div>
        <div className={styles.originalExamActions}>
          <button type="button" className={`${keyStyles.btn} ${keyStyles.btnSecondary}`} onClick={() => openPreview(null)}>
            Preview
          </button>
          <button type="button" className={`${keyStyles.btn} ${keyStyles.btnSecondary}`} onClick={() => openAnswerKey(null)}>
            Answer Key
          </button>
          <FormatToggle value={originalFormat} onChange={setOriginalFormat} label="Original exam export format" disabled={disabled || Boolean(downloadingOriginal)} />
          <button
            type="button"
            className={previewStyles.btnPdf}
            disabled={disabled || Boolean(downloadingOriginal)}
            onClick={() => onDownloadOriginal(originalFormat)}
          >
            {downloadingOriginal ? 'Exporting…' : 'Export Original'}
          </button>
        </div>
      </div>

      {variantsError && <div className={`${keyStyles.alert} ${keyStyles.alertError}`}>{variantsError}</div>}

      {variantsLoading ? (
        <p className={keyStyles.hint}>Loading variants…</p>
      ) : variants.length > 0 && (
        <div className={keyStyles.tableWrap}>
          <table className={keyStyles.table}>
            <thead>
              <tr>
                <th className={styles.checkboxCell}>
                  <input
                    type="checkbox"
                    aria-label="Select all variants"
                    checked={allSelected}
                    onChange={onToggleSelectAll}
                  />
                </th>
                <th>Variant</th>
                <th>Status</th>
                <th>Strategy</th>
                <th>Generated</th>
                <th>Preview</th>
                <th>Answer Key</th>
                <th>Export</th>
              </tr>
            </thead>
            <tbody>
              {variants.map((variant, index) => (
                <tr
                  key={variant.variant_id}
                  className={`${styles.selectableRow} ${selectedVariantIds.has(variant.variant_id) ? styles.selectedRow : ''}`}
                  onClick={(event) => handleRowClick(event, variant, index)}
                >
                  <td className={styles.checkboxCell} data-row-selection-ignore>
                    <input
                      type="checkbox"
                      aria-label={`Select ${formatVariantDisplayLabel(variant)}`}
                      checked={selectedVariantIds.has(variant.variant_id)}
                      onChange={() => onToggleSelect(variant.variant_id)}
                    />
                  </td>
                  <td>
                    <span className={keyStyles.variantLabel}>{formatVariantDisplayLabel(variant)}</span>
                  </td>
                  <td>{formatVariantStatusLabel(variant.status)}</td>
                  <td>{formatVariantStrategyLabel(variant.strategy)}</td>
                  <td>{variant.generated_at ? new Date(variant.generated_at).toLocaleString() : '—'}</td>
                  <td data-row-selection-ignore>
                    <button type="button" className={`${keyStyles.btn} ${keyStyles.btnSecondary}`} onClick={() => openPreview(variant.variant_id)}>
                      Preview
                    </button>
                  </td>
                  <td data-row-selection-ignore>
                    <button type="button" className={`${keyStyles.btn} ${keyStyles.btnSecondary}`} onClick={() => openAnswerKey(variant.variant_id)}>
                      Answer Key
                    </button>
                  </td>
                  <td data-row-selection-ignore>
                    <div className={styles.rowExportActions}>
                      <button
                        type="button"
                        className={previewStyles.btnPdf}
                        disabled={disabled || Boolean(downloadingVariant)}
                        onClick={() => onDownloadVariant(variant.variant_id, 'pdf')}
                      >
                        {isDownloading(variant.variant_id, 'pdf') ? '…' : 'PDF'}
                      </button>
                      <button
                        type="button"
                        className={previewStyles.btnDocx}
                        disabled={disabled || Boolean(downloadingVariant)}
                        onClick={() => onDownloadVariant(variant.variant_id, 'docx')}
                      >
                        {isDownloading(variant.variant_id, 'docx') ? '…' : 'DOCX'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={previewOpen}
        onClose={closePreview}
        title={previewVariant ? `Preview — ${previewVariant.exam_title} — ${displayLabelFor(previewVariant, previewIsOriginal)}` : 'Preview'}
        xwide
      >
        {previewState?.loading && <p className={previewStyles.muted}>Loading preview...</p>}
        {previewState?.error && <div className={previewStyles.alertError}>{previewState.error}</div>}
        {previewVariant && (
          <div className={previewStyles.previewCanvas}>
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
              variantLabel={displayLabelFor(previewVariant, previewIsOriginal)}
            />
            <div className={previewStyles.paperPage}>
              <ol className={previewStyles.paperQuestionList}>
                {previewVariant.questions.map(question => (
                  <li key={question.question_number} className={previewStyles.paperQuestionCard}>
                    <div className={previewStyles.paperQuestionHeader}>
                      <span className={previewStyles.paperQuestionNumber}>Q{question.question_number}</span>
                    </div>
                    <p className={previewStyles.paperQuestionText}>{question.question_text}</p>
                    {question.answer_options?.length > 0 && (
                      <div className={previewStyles.paperOptionStack}>
                        {question.answer_options.map((option, index) => (
                          <div key={option.answer_option_id ?? option.option_label} className={previewStyles.paperOptionRow}>
                            <span className={previewStyles.paperOptionLabel}>{String.fromCharCode(65 + index)}.</span>
                            <span>{option.option_text}</span>
                          </div>
                        ))}
                      </div>
                    )}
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
        )}
      </Modal>

      <Modal
        open={answerKeyOpen}
        onClose={closeAnswerKey}
        title={answerKey ? `Answer Key — ${answerKey.exam_title} — ${displayLabelFor(answerKey, answerKeyIsOriginal)}` : 'Answer Key'}
        xwide
        titleActions={answerKey && (
          <span className={`${keyStyles.validationPill} ${answerKey.is_valid ? keyStyles.validationPillValid : keyStyles.validationPillInvalid}`}>
            {answerKey.is_valid ? 'Valid' : `${answerKey.issue_count} issue(s)`}
          </span>
        )}
      >
        {answerKeyState?.loading && <p className={previewStyles.muted}>Loading answer key...</p>}
        {answerKeyState?.error && <div className={previewStyles.alertError}>{answerKeyState.error}</div>}
        {answerKey && (
          <div className={previewStyles.previewCanvas}>
            <ExamFrontPage
              courseName={exam?.course_name}
              offeringSection={exam?.offering_section}
              offeringTerm={exam?.offering_term}
              offeringYear={exam?.offering_year}
              examTitle={answerKey.exam_title}
              examDate={exam?.exam_date}
              totalMarks={exam?.total_marks}
              instructions={exam?.instructions}
              standardRules={exam?.standard_rules}
              integrityStatement={exam?.integrity_statement}
              variantLabel={displayLabelFor(answerKey, answerKeyIsOriginal)}
            />
            <div className={previewStyles.paperPage}>
              <ol className={previewStyles.paperQuestionList}>
                {answerKey.questions.map(question => (
                  <li
                    key={question.question_number}
                    className={`${previewStyles.paperQuestionCard} ${question.is_valid ? '' : keyStyles.questionPreviewInvalid}`}
                  >
                    <div className={previewStyles.paperQuestionHeader}>
                      <span className={previewStyles.paperQuestionNumber}>Q{question.question_number}</span>
                      <span className={`${keyStyles.questionStatus} ${question.is_valid ? keyStyles.questionStatusValid : keyStyles.questionStatusInvalid}`}>
                        {question.is_valid ? 'Complete' : 'Needs review'}
                      </span>
                    </div>
                    <p className={previewStyles.paperQuestionText}>{question.question_text}</p>

                    {(question.answer_options || question.correct_options || []).length > 0 && (
                      <div className={previewStyles.paperOptionStack}>
                        {(question.answer_options || question.correct_options).map((option, index) => (
                          <div key={option.answer_option_id ?? option.option_label} className={previewStyles.paperOptionRow}>
                            <span className={previewStyles.paperOptionLabel}>{String.fromCharCode(65 + index)}.</span>
                            <span>{option.option_text}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Short answer and fill in the blank map no lettered
                        option, so their key is the accepted answers the
                        grader compares against rather than a correct label. */}
                    {question.graded_manually ? (
                      <>
                        <div className={keyStyles.paperAnswerKeySummary}>
                          <span className={keyStyles.answerKeyLabel}>Graded manually</span>
                        </div>

                        {question.accepted_answers?.length > 0 ? (
                          <div className={previewStyles.paperOptionStack}>
                            <span className={keyStyles.answerKeyLabel}>Accepted answers</span>
                            {question.accepted_answers.map(group => (
                              <div key={group.blank_key ?? 'answer'} className={previewStyles.paperOptionRow}>
                                {group.blank_key && (
                                  <span className={previewStyles.paperOptionLabel}>Blank ({group.blank_key})</span>
                                )}
                                <span>{group.answers.join(', ')}</span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className={keyStyles.paperAnswerKeySummary}>
                            <span className={keyStyles.missingAnswer}>Missing</span>
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        <div className={keyStyles.paperAnswerKeySummary}>
                          <span className={keyStyles.answerKeyLabel}>Correct label:</span>
                          {question.correct_labels?.length > 0 ? (
                            <span className={keyStyles.correctLabels}>{question.correct_labels.join(', ')}</span>
                          ) : (
                            <span className={keyStyles.missingAnswer}>Missing</span>
                          )}
                        </div>

                        {question.correct_options?.length > 0 && (
                          <div className={previewStyles.paperOptionStack}>
                            {question.correct_options.map(option => (
                              <div key={option.option_label} className={`${keyStyles.paperAnswerMappingRow} ${keyStyles.correctOption}`}>
                                <span className={keyStyles.answerMapping}>
                                  <span className={keyStyles.answerMappingLabel}>Selected label {option.option_label}</span>
                                  <span className={keyStyles.answerMappingText}>Mapped option text: {option.option_text}</span>
                                </span>
                                <span className={keyStyles.correctMark}>✓</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
