import React from 'react'
import useExamExport from '../../hooks/useExamExport'
import styles from './ExamExportPanel.module.css'

export default function ExamExportPanel ({ examId }) {
  const {
    variants,
    variantsLoading,
    selectedVariantId,
    setSelectedVariantId,
    downloading,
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
                Variant {variant.variant_label}
              </option>
            ))}
          </select>
        )}
      </div>

      {selectedVariant && (
        <div className={styles.variantMeta}>
          <span className={styles.badge}>Variant {selectedVariant.variant_label}</span>
          <span className={styles.muted}>Status: {selectedVariant.status}</span>
        </div>
      )}

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.btnPdf}
          disabled={!selectedVariantId || downloading !== null}
          onClick={() => handleDownload('pdf')}
        >
          {downloading === 'pdf' ? 'Generating PDF...' : 'Download Instructor PDF with Answer Key'}
        </button>
        <button
          type="button"
          className={styles.btnDocx}
          disabled={!selectedVariantId || downloading !== null}
          onClick={() => handleDownload('docx')}
        >
          {downloading === 'docx' ? 'Generating DOCX...' : 'Download Instructor DOCX with Answer Key'}
        </button>
      </div>
    </div>
  )
}
