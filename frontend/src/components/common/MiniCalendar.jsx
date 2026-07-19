import React, { useEffect, useMemo, useRef, useState } from 'react'
import styles from './MiniCalendar.module.css'

const WEEKDAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const MONTH_LABELS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

function parseDate (value) {
  if (!value) return null
  const [year, month, day] = value.split('-').map(Number)
  if (!year || !month || !day) return null
  const date = new Date(year, month - 1, day)
  return Number.isNaN(date.getTime()) ? null : date
}

function formatDate (date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function buildMonthGrid (year, month) {
  const firstOfMonth = new Date(year, month, 1)
  const startOffset = firstOfMonth.getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()

  const cells = []
  for (let i = 0; i < startOffset; i += 1) cells.push(null)
  for (let day = 1; day <= daysInMonth; day += 1) cells.push(new Date(year, month, day))
  return cells
}

export default function MiniCalendar ({ value, onChange, min, placeholder = 'YYYY-MM-DD' }) {
  const [open, setOpen] = useState(false)
  const [yearMenuOpen, setYearMenuOpen] = useState(false)
  const [textValue, setTextValue] = useState(value || '')
  const selectedDate = parseDate(value)
  const minDate = parseDate(min)
  const [viewDate, setViewDate] = useState(selectedDate || minDate || new Date())
  const wrapRef = useRef(null)
  const yearMenuRef = useRef(null)

  useEffect(() => { setTextValue(value || '') }, [value])

  useEffect(() => {
    if (open) {
      setViewDate(selectedDate || minDate || new Date())
    } else {
      setYearMenuOpen(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => {
    if (!open) return
    function handlePointerDown (event) {
      if (!wrapRef.current?.contains(event.target)) setOpen(false)
    }
    function handleEscape (event) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [open])

  // The year list stays capped to a small, always-scrollable box (rather
  // than a native <select> popup, which some environments render tall
  // enough to span the whole page once it has thousands of <option>s).
  useEffect(() => {
    if (!yearMenuOpen) return
    function handlePointerDown (event) {
      if (!yearMenuRef.current?.contains(event.target)) setYearMenuOpen(false)
    }
    function handleEscape (event) {
      if (event.key === 'Escape') setYearMenuOpen(false)
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [yearMenuOpen])

  useEffect(() => {
    if (!yearMenuOpen) return
    yearMenuRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'center' })
  }, [yearMenuOpen])

  const cells = useMemo(
    () => buildMonthGrid(viewDate.getFullYear(), viewDate.getMonth()),
    [viewDate]
  )

  const yearOptions = useMemo(() => {
    const currentYear = new Date().getFullYear()
    const viewYear = viewDate.getFullYear()
    // Extend the lower bound so the displayed year always has a matching
    // <option>, even if the exam's date falls outside it. The upper bound
    // goes as high as a 4-digit year allows — the <select> is natively
    // scrollable, so a long list is fine.
    const startYear = Math.min(currentYear - 1, viewYear)
    const endYear = 9999
    const years = []
    for (let year = startYear; year <= endYear; year += 1) years.push(year)
    return years
  }, [viewDate])

  function isDisabled (date) {
    if (!minDate) return false
    return date < new Date(minDate.getFullYear(), minDate.getMonth(), minDate.getDate())
  }

  function selectDate (date) {
    if (isDisabled(date)) return
    const formatted = formatDate(date)
    onChange(formatted)
    setTextValue(formatted)
    setOpen(false)
  }

  function handleTextBlur () {
    if (!textValue) {
      onChange('')
      return
    }
    const parsed = parseDate(textValue)
    if (parsed) {
      onChange(formatDate(parsed))
    } else {
      setTextValue(value || '')
    }
  }

  return (
    <div className={styles.wrap} ref={wrapRef}>
      <div className={styles.inputRow}>
        <input
          type="text"
          className={styles.textInput}
          value={textValue}
          placeholder={placeholder}
          onChange={(event) => setTextValue(event.target.value)}
          onBlur={handleTextBlur}
        />
        <button
          type="button"
          className={styles.calendarTrigger}
          aria-label="Open calendar"
          onClick={() => setOpen((current) => !current)}
        >
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <rect x="3" y="4.5" width="14" height="12" rx="1.5" />
            <path d="M6 3v3M14 3v3M3 8.5h14" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      {open && (
        <div className={styles.popover} role="dialog" aria-label="Choose a date">
          <div className={styles.popoverHeader}>
            <button
              type="button"
              className={styles.navButton}
              aria-label="Previous month"
              onClick={() => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, 1))}
            >
              ‹
            </button>

            <div className={styles.monthYearControl}>
              <select
                aria-label="Month"
                value={viewDate.getMonth()}
                onChange={(event) => setViewDate(new Date(viewDate.getFullYear(), Number(event.target.value), 1))}
              >
                {MONTH_LABELS.map((label, index) => (
                  <option key={label} value={index}>{label}</option>
                ))}
              </select>
              <div className={styles.yearControl} ref={yearMenuRef}>
                <button
                  type="button"
                  className={styles.yearTrigger}
                  aria-haspopup="listbox"
                  aria-expanded={yearMenuOpen}
                  aria-label="Year"
                  onClick={() => setYearMenuOpen((current) => !current)}
                >
                  {viewDate.getFullYear()}
                </button>
                {yearMenuOpen && (
                  <ul className={styles.yearMenu} role="listbox" aria-label="Year options">
                    {yearOptions.map((year) => {
                      const isSelectedYear = year === viewDate.getFullYear()
                      return (
                        <li key={year}>
                          <button
                            type="button"
                            role="option"
                            aria-selected={isSelectedYear}
                            className={`${styles.yearOption} ${isSelectedYear ? styles.yearOptionSelected : ''}`}
                            onClick={() => {
                              setViewDate(new Date(year, viewDate.getMonth(), 1))
                              setYearMenuOpen(false)
                            }}
                          >
                            {year}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            </div>

            <button
              type="button"
              className={styles.navButton}
              aria-label="Next month"
              onClick={() => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 1))}
            >
              ›
            </button>
          </div>

          <div className={styles.weekdayRow}>
            {WEEKDAY_LABELS.map((label, index) => (
              <span key={`${label}-${index}`}>{label}</span>
            ))}
          </div>

          <div className={styles.dayGrid}>
            {cells.map((date, index) => {
              if (!date) return <span key={`empty-${index}`} />
              const isSelected = selectedDate && formatDate(date) === formatDate(selectedDate)
              const disabled = isDisabled(date)
              return (
                <button
                  key={date.toISOString()}
                  type="button"
                  className={`${styles.dayButton} ${isSelected ? styles.daySelected : ''}`}
                  disabled={disabled}
                  onClick={() => selectDate(date)}
                >
                  {date.getDate()}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
