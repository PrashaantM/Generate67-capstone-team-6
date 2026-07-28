import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNotifications } from '../../context/NotificationContext'
import styles from './NotificationViewport.module.css'

const SWIPE_DISMISS_THRESHOLD_PX = 80

function Toast ({ notification, onRemove }) {
  const { id, message, type, duration, action } = notification
  const [leaving, setLeaving] = useState(false)
  const [dragX, setDragX] = useState(0)
  const [dragging, setDragging] = useState(false)
  const touchStartXRef = useRef(null)
  const closeTimerRef = useRef(null)

  function requestClose () {
    setLeaving(true)
    // Fallback in case the transitionend listener doesn't fire (e.g.
    // prefers-reduced-motion strips the transition) so the toast is never
    // stuck on screen.
    closeTimerRef.current = setTimeout(() => onRemove(id), 220)
  }

  useEffect(() => {
    if (duration == null) return undefined
    const timer = setTimeout(requestClose, duration)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [duration])

  useEffect(() => () => clearTimeout(closeTimerRef.current), [])

  function handleTouchStart (event) {
    touchStartXRef.current = event.touches[0].clientX
    setDragging(true)
  }

  function handleTouchMove (event) {
    if (touchStartXRef.current == null) return
    setDragX(event.touches[0].clientX - touchStartXRef.current)
  }

  function handleTouchEnd () {
    setDragging(false)
    if (Math.abs(dragX) > SWIPE_DISMISS_THRESHOLD_PX) {
      requestClose()
    } else {
      setDragX(0)
    }
    touchStartXRef.current = null
  }

  return (
    <div
      className={`${styles.toast} ${styles[type] || styles.info} ${leaving ? styles.leaving : ''}`}
      role={type === 'error' ? 'alert' : 'status'}
      aria-live={type === 'error' ? 'assertive' : 'polite'}
      style={
        dragging
          ? { transform: `translateX(${dragX}px)`, opacity: Math.max(1 - Math.abs(dragX) / 200, 0.2), transition: 'none' }
          : leaving
            ? undefined
            : { transform: `translateX(${dragX}px)` }
      }
      onTransitionEnd={() => leaving && onRemove(id)}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      <span className={styles.message}>{message}</span>

      {action && (
        <button
          type="button"
          className={styles.actionButton}
          onClick={() => {
            action.onClick?.()
            requestClose()
          }}
        >
          {action.label}
        </button>
      )}

      <button
        type="button"
        className={styles.closeButton}
        aria-label="Dismiss notification"
        onClick={requestClose}
      >
        ×
      </button>
    </div>
  )
}

/** Mounted once near the app root; renders whatever NotificationContext holds. */
export default function NotificationViewport () {
  const { notifications, remove } = useNotifications()

  if (notifications.length === 0) return null

  return createPortal(
    <div className={styles.viewport} role="region" aria-label="Notifications">
      {notifications.map((notification) => (
        <Toast key={notification.id} notification={notification} onRemove={remove} />
      ))}
    </div>,
    document.body
  )
}
