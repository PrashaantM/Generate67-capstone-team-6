import React from 'react'
import FormField from '../common/FormField'
import styles from './ExamSettingsForm.module.css'

export default function ExamVersionShuffleControls ({
  numberOfVersions,
  shuffleQuestions,
  shuffleAnswers,
  onNumberOfVersionsChange,
  onShuffleQuestionsChange,
  onShuffleAnswersChange,
}) {
  return (
    <div className={styles.group}>
      <FormField label="Number of Versions">
        <input
          type="number"
          min="1"
          value={numberOfVersions}
          onChange={event => onNumberOfVersionsChange(event.target.value)}
        />
      </FormField>

      <label>
        <input
          type="checkbox"
          checked={Boolean(shuffleQuestions)}
          onChange={event => onShuffleQuestionsChange(event.target.checked)}
        />
        {' '}Shuffle question order per version
      </label>

      <label>
        <input
          type="checkbox"
          checked={Boolean(shuffleAnswers)}
          onChange={event => onShuffleAnswersChange(event.target.checked)}
        />
        {' '}Shuffle answer order per version
      </label>
    </div>
  )
}
