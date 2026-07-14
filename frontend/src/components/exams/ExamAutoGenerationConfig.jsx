import React from 'react'
import CollapsibleSection from './CollapsibleSection'
import DifficultyDistributionConfig from './DifficultyDistributionConfig'
import MandatoryQuestionsSelector from './MandatoryQuestionsSelector'
import MarksAssignmentConfig from './MarksAssignmentConfig'
import QuestionPoolSelector from './QuestionPoolSelector'
import { DIFFICULTY_LEVELS } from './autoGenerationUtils'
import styles from './ExamAutoGenerationPanel.module.css'

export default function ExamAutoGenerationConfig ({
  disabled,
  busy,
  availability,
  availableBankCounts,
  mixedQuestionCount,
  linkedPools,
  banksById,
  unlinkedBanks,
  selectedBankId,
  setSelectedBankId,
  handleLinkPool,
  handleUnlinkPool,
  config,
  updateQuestionsPerExam,
  updateDistribution,
  poolQuestions,
  mandatoryQuestionIds,
  toggleMandatoryQuestion,
  marksByDifficulty,
  updateMarks,
  nonMandatoryAttachedCount,
}) {
  return (
    <div className={styles.page}>
      {availability && (
        <section className={styles.section} aria-labelledby="availability-heading">
          <h3 id="availability-heading">Pool Availability</h3>
          <p>Live validation against linked banks and your configured distribution.</p>
          <p className={styles.bankSummary}>
            <strong>Banks available to link:</strong>{' '}
            {DIFFICULTY_LEVELS.map(
              (level) => `${availableBankCounts[level]} ${level}`
            ).join(' · ')}{' · '}
            {availableBankCounts.mixed} mixed
          </p>
          <div className={styles.availabilityGrid}>
            {DIFFICULTY_LEVELS.map((level) => (
              <div key={level} className={styles.availabilityCell}>
                <span className={styles.meta}>{level}</span>
                <strong>{availability.available_by_difficulty?.[level] ?? 0}</strong>
                <span className={styles.meta}>
                  questions · need {availability.required_by_difficulty?.[level] ?? 0}
                </span>
              </div>
            ))}
            <div className={styles.availabilityCell}>
              <span className={styles.meta}>mixed</span>
              <strong>{mixedQuestionCount}</strong>
              <span className={styles.meta}>unclassified questions</span>
            </div>
          </div>
          {!availability.is_valid && availability.errors?.length > 0 && (
            <div className={styles.inlineErrors}>
              <ul>
                {availability.errors.map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            </div>
          )}
          {availability.warnings?.length > 0 && (
            <p className={styles.warningText}>{availability.warnings.join(' ')}</p>
          )}
        </section>
      )}

      <CollapsibleSection title="Question Pools">
        <QuestionPoolSelector
          linkedPools={linkedPools.map((pool) => ({
            ...pool,
            difficulty: banksById.get(pool.bank_id)?.difficulty ?? null,
          }))}
          availableBanks={unlinkedBanks}
          selectedBankId={selectedBankId}
          onSelectedBankChange={setSelectedBankId}
          onLinkPool={handleLinkPool}
          onUnlinkPool={handleUnlinkPool}
          linking={busy || disabled}
        />
      </CollapsibleSection>

      <CollapsibleSection title="Difficulty Distribution">
        <DifficultyDistributionConfig
          questionsPerExam={config.questions_per_exam}
          distribution={config.difficulty_distribution}
          onQuestionsPerExamChange={updateQuestionsPerExam}
          onDistributionChange={updateDistribution}
          availability={availability}
        />
      </CollapsibleSection>

      <CollapsibleSection title="Mandatory Questions">
        <MandatoryQuestionsSelector
          questions={poolQuestions}
          selectedQuestionIds={mandatoryQuestionIds}
          onToggleQuestion={toggleMandatoryQuestion}
        />
      </CollapsibleSection>

      <CollapsibleSection title="Marks by Difficulty">
        <MarksAssignmentConfig
          marksByDifficulty={marksByDifficulty}
          onMarksChange={updateMarks}
        />
      </CollapsibleSection>

      {nonMandatoryAttachedCount > 0 && (
        <p className={styles.warningText}>
          This draft already has {nonMandatoryAttachedCount} non-mandatory question(s).
          Generating will require confirmation to replace them.
        </p>
      )}
    </div>
  )
}
