import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

const SHOW_DELAY_MS = 800
const VIEWPORT_MARGIN = 8
const TRIGGER_GAP = 8

function clamp (value, min, max) {
  return Math.min(Math.max(value, min), max)
}

/**
 * Hover/focus tooltip behavior, decoupled from markup so it can attach
 * directly to any trigger element (including ones, like <td>, that can't
 * be wrapped in an extra <span>). Shows after an 800ms hover delay, hides
 * immediately on mouseleave/blur; position is computed against the
 * viewport so callers can portal the bubble and keep it fully visible.
 */
export default function useTooltip ({ content, disabled = false, placement = 'top' } = {}) {
  const [visible, setVisible] = useState(false)
  const [position, setPosition] = useState(null)
  const triggerRef = useRef(null)
  const tooltipRef = useRef(null)
  const showTimerRef = useRef(null)

  const clearShowTimer = useCallback(() => {
    if (showTimerRef.current) {
      clearTimeout(showTimerRef.current)
      showTimerRef.current = null
    }
  }, [])

  const show = useCallback(() => {
    if (disabled || !content) return
    clearShowTimer()
    showTimerRef.current = setTimeout(() => setVisible(true), SHOW_DELAY_MS)
  }, [disabled, content, clearShowTimer])

  const hide = useCallback(() => {
    clearShowTimer()
    setVisible(false)
    setPosition(null)
  }, [clearShowTimer])

  useEffect(() => clearShowTimer, [clearShowTimer])

  useLayoutEffect(() => {
    if (!visible) return

    function reposition () {
      const trigger = triggerRef.current
      const tooltip = tooltipRef.current
      if (!trigger || !tooltip) return

      const triggerRect = trigger.getBoundingClientRect()
      const tooltipRect = tooltip.getBoundingClientRect()
      const vw = window.innerWidth
      const vh = window.innerHeight

      let side = placement
      let top
      if (side === 'top') {
        top = triggerRect.top - tooltipRect.height - TRIGGER_GAP
        if (top < VIEWPORT_MARGIN) {
          side = 'bottom'
          top = triggerRect.bottom + TRIGGER_GAP
        }
      } else {
        top = triggerRect.bottom + TRIGGER_GAP
        if (top + tooltipRect.height > vh - VIEWPORT_MARGIN) {
          side = 'top'
          top = triggerRect.top - tooltipRect.height - TRIGGER_GAP
        }
      }
      top = clamp(top, VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, vh - tooltipRect.height - VIEWPORT_MARGIN))

      let left = triggerRect.left + triggerRect.width / 2 - tooltipRect.width / 2
      left = clamp(left, VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, vw - tooltipRect.width - VIEWPORT_MARGIN))

      const arrowLeft = clamp(
        triggerRect.left + triggerRect.width / 2 - left,
        12,
        Math.max(12, tooltipRect.width - 12)
      )

      setPosition({ top, left, arrowLeft, side })
    }

    reposition()
    window.addEventListener('scroll', reposition, true)
    window.addEventListener('resize', reposition)
    return () => {
      window.removeEventListener('scroll', reposition, true)
      window.removeEventListener('resize', reposition)
    }
  }, [visible, placement])

  const triggerProps = {
    onMouseEnter: show,
    onMouseLeave: hide,
    onFocus: show,
    onBlur: hide,
  }

  return {
    triggerRef,
    tooltipRef,
    triggerProps,
    visible,
    ready: visible && position !== null,
    position,
  }
}
