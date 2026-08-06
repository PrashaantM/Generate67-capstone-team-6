import React, { useRef } from 'react'
import styles from './Tabs.module.css'

const ARROW_KEY_OFFSETS = { ArrowRight: 1, ArrowLeft: -1 }

export default function Tabs ({ value, onChange, options, ariaLabel, disabled = false, idPrefix = 'tabs', panelId }) {
  const buttonRefs = useRef({})

  function focusOption(index) {
    const option = options[index]
    buttonRefs.current[option.value]?.focus()
  }

  function handleKeyDown (event, index) {
    if (disabled) return

    let nextIndex
    if (event.key in ARROW_KEY_OFFSETS) {
      nextIndex = (index + ARROW_KEY_OFFSETS[event.key] + options.length) % options.length
    } else if (event.key === 'Home') {
      nextIndex = 0
    } else if (event.key === 'End') {
      nextIndex = options.length - 1
    } else {
      return
    }

    event.preventDefault()
    onChange(options[nextIndex].value)
    focusOption(nextIndex)
  }

  return (
    <div className={styles.tabs} role="tablist" aria-label={ariaLabel || 'Tabs'}>
      {options.map((option, index) => {
        const active = option.value === value
        const tabId = `${idPrefix}-tab-${option.value}`
        return (
          <button
            key={option.value}
            id={tabId}
            ref={(node) => { buttonRefs.current[option.value] = node }}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={panelId}
            tabIndex={active ? 0 : -1}
            className={`${styles.tab} ${active ? styles.active : ''}`}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            disabled={disabled}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
