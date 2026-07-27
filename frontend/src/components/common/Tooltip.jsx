import React from 'react'
import useTooltip from './useTooltip'
import TooltipBubble from './TooltipBubble'
import styles from './Tooltip.module.css'

/**
 * Shared hover/focus tooltip. Wrap any trigger element(s) with this and
 * pass the tooltip text as `content`. Portals into document.body so it is
 * never clipped by an ancestor's overflow and always paints above
 * dialogs, drawers, tables, and sticky headers. Shows after an 800ms
 * hover delay, hides immediately on mouseleave/blur, and repositions
 * itself to stay fully inside the viewport.
 */
export default function Tooltip ({
  content,
  children,
  placement = 'top',
  disabled = false,
  className = '',
}) {
  const { triggerRef, tooltipRef, triggerProps, visible, ready, position } = useTooltip({
    content,
    disabled,
    placement,
  })

  return (
    <span ref={triggerRef} className={`${styles.trigger} ${className}`} {...triggerProps}>
      {children}
      <TooltipBubble content={content} tooltipRef={tooltipRef} visible={visible} ready={ready} position={position} />
    </span>
  )
}
