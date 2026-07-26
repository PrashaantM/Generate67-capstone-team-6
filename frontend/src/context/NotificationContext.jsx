import React from "react"
import { createContext, useCallback, useContext, useMemo, useState } from 'react'

const NotificationContext = createContext(null)

let idCounter = 0

const DEFAULT_DURATION_MS = 5000
// Notifications with an action (e.g. Undo) stay up longer so there's time
// to actually respond, not just read them.
const ACTION_DURATION_MS = 8000

export function NotificationProvider ({ children }) {
  const [notifications, setNotifications] = useState([])

  const remove = useCallback((id) => {
    setNotifications((current) => current.filter((item) => item.id !== id))
  }, [])

  const show = useCallback((message, options = {}) => {
    const id = ++idCounter
    const { type = 'info', action = null } = options
    const duration = options.duration ?? (action ? ACTION_DURATION_MS : DEFAULT_DURATION_MS)

    setNotifications((current) => [
      ...current,
      { id, message, type, duration, action },
    ])

    return id
  }, [])

  const notify = useMemo(() => ({
    show,
    success: (message, options) => show(message, { ...options, type: 'success' }),
    error: (message, options) => show(message, { ...options, type: 'error' }),
    warning: (message, options) => show(message, { ...options, type: 'warning' }),
    info: (message, options) => show(message, { ...options, type: 'info' }),
  }), [show])

  const value = useMemo(
    () => ({ notify, notifications, remove }),
    [notify, notifications, remove]
  )

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  )
}

/** For producers: `const { notify } = useNotifications(); notify.success('Saved.')` */
export function useNotifications () {
  return useContext(NotificationContext)
}

/** Convenience for the common case of just wanting to fire notifications. */
export function useNotify () {
  return useContext(NotificationContext).notify
}
