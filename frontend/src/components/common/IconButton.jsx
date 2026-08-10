import React from 'react'
import { Link } from 'react-router-dom'
import Tooltip from './Tooltip'
import styles from './IconButton.module.css'

// Exported so screens that need to render one of these glyphs decoratively
// (not as a standalone button) can reuse the exact same path rather than
// hand-copying it -- e.g. the "Excluded/mandatory on top" toggle's inline
// icons, which must look identical to the per-row action icons below.
export const ICONS = {
  duplicate: 'M7 3h9a1 1 0 011 1v9M4 7h9a1 1 0 011 1v9a1 1 0 01-1 1H4a1 1 0 01-1-1V8a1 1 0 011-1z',
  finalize: 'M4 10.5l4 4 8-9',
  upload: 'M10 13V3m0 0L6 7m4-4l4 4M4 15v1a2 2 0 002 2h8a2 2 0 002-2v-1',
  analytics: 'M4 16V9m4 7V4m4 12v-6m4 6V7',
  archive: 'M3 5h14v3H3V5zm1 3h12v8a1 1 0 01-1 1H5a1 1 0 01-1-1V8zm4 3h4',
  unarchive: 'M3 5h14v3H3V5zm1 3h12v8a1 1 0 01-1 1H5a1 1 0 01-1-1V8zm3 6l3-3 3 3M10 11v5',
  remove: 'M4 6h12M8 6V4a1 1 0 011-1h2a1 1 0 011 1v2m4 0l-.7 10.1a1 1 0 01-1 .9H6.7a1 1 0 01-1-.9L5 6h10z',
  edit: 'M13.5 3.5l3 3L7 16H4v-3l9.5-9.5z M11.5 5.5l3 3',
  share: 'M12.4,4 a1.6,1.6 0 1,0 3.2,0 a1.6,1.6 0 1,0 -3.2,0 M4.4,10 a1.6,1.6 0 1,0 3.2,0 a1.6,1.6 0 1,0 -3.2,0 M12.4,16 a1.6,1.6 0 1,0 3.2,0 a1.6,1.6 0 1,0 -3.2,0 M7.4,9.2 L12.6,4.9 M7.4,10.8 L12.6,15.1',
  export: 'M10 12V3m0 0L7 6m3-3l3 3M4 14v2a2 2 0 002 2h8a2 2 0 002-2v-2',
  exclude: 'M10 2a8 8 0 100 16 8 8 0 000-16z M6.5 10h7',
  include: 'M10 2a8 8 0 100 16 8 8 0 000-16z M10 6.5v7 M6.5 10h7',
  mandatory: 'M10 2a8 8 0 100 16 8 8 0 000-16z M10 5v10 M6.3 7.3l7.4 5.4 M13.7 7.3l-7.4 5.4',
}

export default function IconButton ({
  icon,
  label,
  to,
  state,
  onClick,
  disabled = false,
  danger = false,
  type = 'button',
  className = '',
  tooltipPosition = 'top',
}) {
  const path = ICONS[icon]
  const combinedClassName = `${styles.button} ${danger ? styles.danger : ''} ${className}`
  const glyph = (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d={path} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )

  return (
    <Tooltip content={label} placement={tooltipPosition}>
      {to ? (
        <Link to={to} state={state} className={combinedClassName} aria-label={label}>
          {glyph}
        </Link>
      ) : (
        <button
          type={type}
          className={combinedClassName}
          aria-label={label}
          disabled={disabled}
          onClick={onClick}
        >
          {glyph}
        </button>
      )}
    </Tooltip>
  )
}
