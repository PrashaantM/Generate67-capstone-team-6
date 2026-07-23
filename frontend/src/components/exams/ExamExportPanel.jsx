import React from 'react'
import useExamExport from '../../hooks/useExamExport'
import { formatVariantDisplayLabel } from '../../api/variants'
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
    </div>
  )
}
