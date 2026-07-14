import React, { useState } from 'react'
import styles from './QuestionSelectionWorkspace.module.css'

function joinClasses (...classes) {
  return classes.filter(Boolean).join(' ')
}

export default function QuestionSelectionWorkspace ({
  toolbar,
  actions,
  leftPane,
  leftPaneLabel = 'Filters',
  centerPane,
  rightPane,
  rightPaneLabel = 'Current Exam',
}) {
  const [isLeftOpen, setIsLeftOpen] = useState(false)
  const [isRightOpen, setIsRightOpen] = useState(false)

  return (
    <div className={styles.workspace}>
      <div className={styles.toolbar}>
        <div className={styles.toolbarPrimary}>{toolbar}</div>
        {actions && <div className={styles.toolbarActions}>{actions}</div>}
        <div className={styles.toolbarToggles}>
          {leftPane && (
            <button
              type="button"
              className={styles.paneToggle}
              onClick={() => setIsLeftOpen(true)}
            >
              {leftPaneLabel}
            </button>
          )}
          <button
            type="button"
            className={styles.paneToggle}
            onClick={() => setIsRightOpen(true)}
          >
            {rightPaneLabel}
          </button>
        </div>
      </div>

      <div className={joinClasses(styles.shell, !leftPane && styles.noLeft)}>
        {leftPane && (
          <>
            <div
              className={joinClasses(styles.backdrop, isLeftOpen && styles.backdropVisible)}
              onClick={() => setIsLeftOpen(false)}
              aria-hidden="true"
            />
            <div className={joinClasses(styles.leftPane, isLeftOpen && styles.paneOpen)}>
              {leftPane}
            </div>
          </>
        )}

        <div className={styles.centerPane}>{centerPane}</div>

        <div
          className={joinClasses(styles.backdrop, isRightOpen && styles.backdropVisible)}
          onClick={() => setIsRightOpen(false)}
          aria-hidden="true"
        />
        <div className={joinClasses(styles.rightPane, isRightOpen && styles.paneOpen)}>
          {rightPane}
        </div>
      </div>
    </div>
  )
}
