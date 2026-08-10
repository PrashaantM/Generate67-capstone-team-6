import React, { useEffect, useRef, useState } from 'react'
import useTooltip from './useTooltip'
import TooltipBubble from './TooltipBubble'
import styles from './EditableText.module.css'

export default function EditableText({
  value,
  onSave,
  disabled = false,
  type = 'text',
  ariaLabel,
  as: Tag = 'span',
  className = '',
}) {
  const normalizedValue = value == null ? '' : String(value)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(normalizedValue)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const inputRef = useRef(null)
  const tooltipText = disabled ? '' : 'Double-click to edit'
  const { triggerRef, tooltipRef, triggerProps, visible, ready, position } = useTooltip({
    content: tooltipText,
  })

  useEffect(() => {
    if (!editing) setDraft(normalizedValue)
  }, [normalizedValue, editing])

  useEffect(() => {
    if (editing) inputRef.current?.focus()
  }, [editing])

  function startEditing() {
    if (disabled) return
    setDraft(normalizedValue)
    setError(null)
    setEditing(true)
  }

  function cancel() {
    setDraft(normalizedValue)
    setError(null)
    setEditing(false)
  }

  async function commit() {
    const trimmed = String(draft ?? '').trim()
    if (trimmed === normalizedValue) {
      setEditing(false)
      return
    }
    setSaving(true)
    setError(null)
    try {
      await onSave(trimmed)
      setEditing(false)
    } catch (err) {
      setError(err?.message || 'Failed to save.')
      // Keep the field open on failure so the user can retry or press Escape to cancel.
    } finally {
      setSaving(false)
    }
  }

  if (editing) {
    return (
      <Tag className={`${styles.editingCell} ${className}`}>
        <input
          ref={inputRef}
          type={type}
          className={styles.input}
          value={draft ?? ''}
          onChange={(e) => {
            setDraft(e.target.value)
            setError(null)
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              commit()
            }
            if (e.key === 'Escape') {
              e.preventDefault()
              cancel()
            }
          }}
          disabled={saving}
          aria-label={ariaLabel}
        />
        {error && <span className={styles.error} role="alert">{error}</span>}
      </Tag>
    )
  }

  return (
    <>
      <Tag
        ref={triggerRef}
        className={`${styles.display} ${disabled ? '' : styles.editable} ${className}`}
        onDoubleClick={startEditing}
        tabIndex={disabled ? undefined : 0}
        onKeyDown={
          disabled
            ? undefined
            : (e) => {
                if (e.key === 'Enter') startEditing()
              }
        }
        {...triggerProps}
      >
        {normalizedValue}
      </Tag>
      <TooltipBubble content={tooltipText} tooltipRef={tooltipRef} visible={visible} ready={ready} position={position} />
    </>
  )
}
