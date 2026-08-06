import React from 'react'
import styles from './Tabs.module.css'

export default function Tabs ({ value, onChange, options, ariaLabel, disabled = false, idPrefix = 'tabs' }) {
  return (
    <div className={styles.tabs} role="tablist" aria-label={ariaLabel || 'Tabs'}>
      {options.map((option) => {
        const active = option.value === value
        const tabId = `${idPrefix}-tab-${option.value}`
        return (
          <button
            key={option.value}
            id={tabId}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            className={`${styles.tab} ${active ? styles.active : ''}`}
            onClick={() => onChange(option.value)}
            disabled={disabled}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
