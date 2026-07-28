import React from 'react'
import { createPortal } from 'react-dom'
import styles from './Tooltip.module.css'

/** Portal-rendered bubble driven by useTooltip's returned state/refs. */
export default function TooltipBubble ({ content, tooltipRef, visible, ready, position }) {
  if (!visible || !content) return null

  return createPortal(
    <span
      ref={tooltipRef}
      role="tooltip"
      className={`${styles.tooltip} ${ready ? styles.ready : ''} ${position?.side === 'bottom' ? styles.bottom : styles.top}`}
      style={
        ready
          ? { top: position.top, left: position.left, '--arrow-left': `${position.arrowLeft}px` }
          : { top: -9999, left: -9999 }
      }
    >
      {content}
    </span>,
    document.body
  )
}
