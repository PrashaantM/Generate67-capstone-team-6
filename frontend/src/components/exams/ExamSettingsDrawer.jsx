import React, { useEffect, useId, useRef } from 'react'
import ExamSettingsForm from './ExamSettingsForm'
import ExamVariantPanel from './ExamVariantPanel'
import ExamVersionShuffleControls from './ExamVersionShuffleControls'
import styles from './ExamSettingsDrawer.module.css'

export default function ExamSettingsDrawer ({
  open,
  onClose,
  examId,
  examStatus,
  examTitle,
  examDate,
  instructions,
  tomorrowDate,
  onTitleChange,
  onDateChange,
  onInstructionsChange,
  onSaveMetadata,
  savingMetadata,
  constructionConfig,
}) {
  const titleId = useId()
  const panelRef = useRef(null)

  useEffect(() => {
    if (!open) return

    function handleKeyDown (event) {
      if (event.key === 'Escape') {
        onClose?.()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    panelRef.current?.focus()

    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!open) return null

  const { config, updateField, persistConfig } = constructionConfig

  async function handleSaveConstructionConfig () {
    await persistConfig()
  }

  return (
    <div className={styles.backdrop} role="presentation" onClick={onClose}>
      <div
        ref={panelRef}
        className={styles.drawer}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={event => event.stopPropagation()}
      >
        <div className={styles.header}>
          <h2 id={titleId}>Exam Settings</h2>
          <button
            type="button"
            className={styles.closeButton}
            onClick={onClose}
            aria-label="Close settings"
          >
            ×
          </button>
        </div>

        <div className={styles.body}>
          <section className={styles.section}>
            <h3>Exam Details</h3>
            <ExamSettingsForm
              examTitle={examTitle}
              examDate={examDate}
              instructions={instructions}
              tomorrowDate={tomorrowDate}
              onTitleChange={onTitleChange}
              onDateChange={onDateChange}
              onInstructionsChange={onInstructionsChange}
            />
            <div className={styles.sectionActions}>
              <button
                type="button"
                className={styles.primary}
                onClick={onSaveMetadata}
                disabled={savingMetadata}
              >
                {savingMetadata ? 'Saving...' : 'Save Details'}
              </button>
            </div>
          </section>

          <section className={styles.section}>
            <h3>Versions & Shuffle</h3>
            <ExamVersionShuffleControls
              numberOfVersions={config.number_of_versions}
              shuffleQuestions={config.shuffle_questions}
              shuffleAnswers={config.shuffle_answers}
              onNumberOfVersionsChange={value => updateField('number_of_versions', Math.max(1, Number(value) || 1))}
              onShuffleQuestionsChange={value => updateField('shuffle_questions', value)}
              onShuffleAnswersChange={value => updateField('shuffle_answers', value)}
            />
            <div className={styles.sectionActions}>
              <button
                type="button"
                className={styles.primary}
                onClick={handleSaveConstructionConfig}
              >
                Save Versions & Shuffle
              </button>
            </div>
          </section>

          <section className={styles.section}>
            <h3>Variants</h3>
            <ExamVariantPanel examId={examId} examStatus={examStatus} />
          </section>
        </div>
      </div>
    </div>
  )
}
