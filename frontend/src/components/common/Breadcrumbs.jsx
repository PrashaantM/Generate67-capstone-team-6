import React from 'react'
import { useNavigate } from 'react-router-dom'
import styles from './Breadcrumbs.module.css'

// Shared back-navigation trail used across all detail pages. Rendered as an
// outlined bar of buttons (rather than plain inline links) so it reads as
// navigation at a glance instead of blending into the page text.
export default function Breadcrumbs ({ items = [] }) {
  const navigate = useNavigate()

  if (items.length === 0) return null

  return (
    <nav className={styles.breadcrumbBox} aria-label="Breadcrumb">
      {items.map((item, index) => {
        const isLast = index === items.length - 1
        return (
          <React.Fragment key={`${item.label}-${index}`}>
            {item.to && !isLast ? (
              <button
                type="button"
                className={styles.breadcrumbBtn}
                onClick={() => navigate(item.to)}
              >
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
