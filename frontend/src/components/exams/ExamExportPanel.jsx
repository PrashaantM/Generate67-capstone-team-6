import React, { useState } from 'react'
import useExamExport from '../../hooks/useExamExport'
import { fetchVariantDetail, formatVariantDisplayLabel } from '../../api/variants'
import { fetchExamById, getBackendErrorMessage } from '../../api/client'
import Modal from '../common/Modal'
import ExamFrontPage from './ExamFrontPage'
import styles from './ExamExportPanel.module.css'

export default function ExamExportPanel ({ examId }) {
  const {
    variants,
    variantsLoading,
    selectedVariantId,
    setSelectedVariantId,
    downloading,
    downloadingAll,
    handleDownloadAllVariants,
    error,
    lastDownloadedFormat,
    handleDownload,
  } = useExamExport(examId)

  const selectedVariant = variants.find(
    variant => String(variant.variant_id) === String(selectedVariantId)
  )

  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState('')
  const [previewExam, setPreviewExam] = useState(null)
  const [previewVariant, setPreviewVariant] = useState(null)

  async function openPreview () {
    if (!selectedVariantId) return
    setPreviewOpen(true)
    setPreviewLoading(true)
    setPreviewError('')
    try {
      const [examResponse, variantDetail] = await Promise.all([
        fetchExamById(examId),
        fetchVariantDetail(examId, selectedVariantId),
      ])
      setPreviewExam(examResponse.data)
      setPreviewVariant(variantDetail)
    } catch (err) {
      setPreviewError(getBackendErrorMessage(err, 'Unable to load the exam preview.'))
    } finally {
      setPreviewLoading(false)
    }
  }

  function closePreview () {
    setPreviewOpen(false)
    setPreviewError('')
    setPreviewExam(null)
    setPreviewVariant(null)
  }

  return (
    <div className={styles.panel}>
      {error && <div className={styles.alertError}>{error}</div>}
      {lastDownloadedFormat && !error && (
        <div className={styles.alertSuccess}>
          {lastDownloadedFormat.toUpperCase()} downloaded.
        </div>
      )}

      <div className={styles.fieldGroup}>
        <label className={styles.label} htmlFor="export-variant-select">
          Variant
        </label>
        {variantsLoading ? (
          <p className={styles.muted}>Loading variants...</p>
        ) : (
          <select
            id="export-variant-select"
            className={styles.select}
            value={selectedVariantId}
            onChange={event => setSelectedVariantId(event.target.value)}
            disabled={variants.length === 0}
          >
            <option value="">— Select a variant —</option>
            {variants.map(variant => (
              <option key={variant.variant_id} value={variant.variant_id}>
                {formatVariantDisplayLabel(variant)}
              </option>
            ))}
          </select>
        )}
      </div>

      {selectedVariant && (
        <div className={styles.variantMeta}>
          <span className={styles.badge}>{formatVariantDisplayLabel(selectedVariant)}</span>
          <span className={styles.muted}>Status: {selectedVariant.status}</span>
        </div>
      )}

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.btnSecondary}
          disabled={!selectedVariantId}
          onClick={openPreview}
        >
          Preview
        </button>
        <button
          type="button"
          className={styles.btnPdf}
          disabled={!selectedVariantId || downloading !== null || downloadingAll !== null}
          onClick={() => handleDownload('pdf')}
        >
          {downloading === 'pdf' ? 'Generating PDF...' : 'Download Instructor PDF with Answer Key'}
        </button>
        <button
          type="button"
          className={styles.btnDocx}
          disabled={!selectedVariantId || downloading !== null || downloadingAll !== null}
          onClick={() => handleDownload('docx')}
        >
          {downloading === 'docx' ? 'Generating DOCX...' : 'Download Instructor DOCX with Answer Key'}
        </button>
      </div>

      {variants.length > 1 && (
        <div className={styles.allVariants}>
          <p className={styles.allVariantsHint}>
            Or download every variant of this exam at once (one file per variant):
          </p>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.btnSecondary}
              disabled={downloading !== null || downloadingAll !== null}
              onClick={() => handleDownloadAllVariants('pdf')}
            >
              {downloadingAll === 'pdf'
                ? `Downloading all ${variants.length} PDFs...`
                : `Download Entire Exam (${variants.length} Variants, PDF)`}
            </button>
            <button
              type="button"
              className={styles.btnSecondary}
              disabled={downloading !== null || downloadingAll !== null}
              onClick={() => handleDownloadAllVariants('docx')}
            >
              {downloadingAll === 'docx'
                ? `Downloading all ${variants.length} DOCXs...`
                : `Download Entire Exam (${variants.length} Variants, DOCX)`}
            </button>
          </div>
        </div>
      )}

      <Modal open={previewOpen} onClose={closePreview} title="Exam Preview" xwide>
        {previewLoading && <p className={styles.muted}>Loading preview...</p>}
        {previewError && <div className={styles.alertError}>{previewError}</div>}
        {previewExam && previewVariant && (
          <div className={styles.previewCanvas}>
            <ExamFrontPage
              courseName={previewExam.course_name}
              offeringSection={previewExam.offering_section}
              offeringTerm={previewExam.offering_term}
              offeringYear={previewExam.offering_year}
              examTitle={previewVariant.exam_title}
              examDate={previewExam.exam_date}
              totalMarks={previewExam.total_marks}
              instructions={previewVariant.instructions}
              variantLabel={formatVariantDisplayLabel(previewVariant)}
            />
            {/* Same paper-page treatment as the Finalize preview and the
                variant Preview/Answer Key modals -- the exported document's
                question pages, not just its cover, so this reads as what a
                downloaded PDF/DOCX actually looks like. */}
            <div className={styles.paperPage}>
              <ol className={styles.paperQuestionList}>
                {previewVariant.questions.map(question => (
                  <li key={question.question_number} className={styles.paperQuestionCard}>
                    <div className={styles.paperQuestionHeader}>
                      <span className={styles.paperQuestionNumber}>Q{question.question_number}</span>
                    </div>
                    <p className={styles.paperQuestionText}>{question.question_text}</p>
                    {question.answer_options?.length > 0 && (
                      <div className={styles.paperOptionStack}>
                        {question.answer_options.map((option, index) => (
                          <div key={option.answer_option_id ?? option.option_label} className={styles.paperOptionRow}>
                            <span className={styles.paperOptionLabel}>{String.fromCharCode(65 + index)}.</span>
                            <span>{option.option_text}</span>
                          </div>
                        ))}
                      </div>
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
