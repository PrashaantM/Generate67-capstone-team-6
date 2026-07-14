import React from 'react'
import { distributionTotal } from './autoGenerationUtils'
import styles from './ExamAutoGenerationPanel.module.css'

export default function ExamAutoGenerationActions ({
  disabled,
  busy,
  previewLoading,
  configErrors,
  markErrors,
  config,
  handlePreview,
  handleGenerate,
}) {
  return (
    <div className={styles.actions}>
      <button
        type="button"
        className={styles.secondary}
        onClick={handlePreview}
        disabled={disabled || busy || previewLoading}
      >
        {previewLoading ? 'Previewing...' : 'Preview selection'}
      </button>
      <button
        type="button"
        className={styles.primary}
        onClick={() => handleGenerate()}
        disabled={
          disabled ||
          busy ||
          configErrors.length > 0 ||
          markErrors.length > 0 ||
          distributionTotal(config.difficulty_distribution) !== config.questions_per_exam
        }
      >
        {busy ? 'Generating...' : 'Generate exam draft'}
      </button>
    </div>
  )
}
