import React from 'react'
import styles from './ExamWizardSteps.module.css'

export default function ExamWizardSteps({ activeStep, steps }) {
  return (
    <div className={styles.stepBar} aria-label="Exam creation steps">
      {steps.map((step, index) => (
        <button
          key={step.key}
          type="button"
          className={step.key === activeStep ? styles.activeStep : styles.stepButton}
          onClick={step.onClick}
          disabled={!step.onClick || step.disabled}
        >
          <span>{index + 1}</span>
          <span className={styles.stepLabel}>{step.label}</span>
          {step.status && (
            <span className={styles.stepStatus}>{step.status}</span>
          )}
        </button>
      ))}
    </div>
  )
}
