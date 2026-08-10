import React from 'react'
import { Link } from 'react-router-dom'
import styles from './Breadcrumbs.module.css'

// Shared back-navigation trail used across all detail pages. Styled as an
// outlined bar of button-like links (rather than plain inline text) so it
// reads as navigation at a glance instead of blending into the page text —
// real <Link>s underneath so cmd/ctrl-click, middle-click, and "open in new
// tab" keep working like any other link.
//
// Non-last items normally navigate via `to` (a route). Some callers embed
// this same view inside another page's local state (e.g. the Courses
// Dashboard's inline Roster/Reports panels aren't mounted at their own
// route), where a route change isn't the right action — those pass
// `onClick` instead, rendered as a plain button with the identical look.
export default function Breadcrumbs ({ items = [] }) {
  if (items.length === 0) return null

  return (
    <nav className={styles.breadcrumbBox} aria-label="Breadcrumb">
      {items.map((item, index) => {
        const isLast = index === items.length - 1
        return (
          <React.Fragment key={`${item.label}-${index}`}>
            {!isLast && item.to ? (
              <Link to={item.to} state={item.state} className={styles.breadcrumbBtn}>
                {item.label}
              </Link>
            ) : !isLast && item.onClick ? (
              <button type="button" className={styles.breadcrumbBtn} onClick={item.onClick}>
                {item.label}
              </button>
            ) : (
              <span className={styles.breadcrumbCurrent} aria-current={isLast ? 'page' : undefined}>
                {item.label}
              </span>
            )}
            {!isLast && <span className={styles.breadcrumbSeparator} aria-hidden="true">{'>'}</span>}
          </React.Fragment>
        )
      })}
    </nav>
  )
}
