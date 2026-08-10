import React from 'react'
import styles from './ColumnResizer.module.css'

// Draggable vertical divider between two flex columns, with a double-click
// (or reset button, once dragged away from the default) to snap back.
// Shared between any layout with a resizable column split -- see
// useResizableSplit for the paired drag/persist logic.
export default function ColumnResizer ({
  active = false,
  resettable = false,
  onMouseDown,
  onDoubleClick,
  onReset,
  ariaLabel,
  className = '',
}) {
  return (
    <div
      className={`${styles.resizer}${active ? ` ${styles.active}` : ''}${className ? ` ${className}` : ''}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={ariaLabel}
      onMouseDown={onMouseDown}
      onDoubleClick={onDoubleClick}
      title="Drag to resize. Double-click to reset."
    >
      <span className={styles.grip} aria-hidden="true" />
      {resettable && (
        <button
          type="button"
          className={styles.resetBtn}
          onClick={onReset}
          title="Reset layout to default"
          aria-label="Reset layout to default"
        >
          ⟲
        </button>
      )}
    </div>
  )
}
