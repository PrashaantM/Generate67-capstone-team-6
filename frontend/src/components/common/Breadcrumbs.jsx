import React from 'react'
import { NavLink } from 'react-router-dom'
import styles from './Breadcrumbs.module.css'

export default function Breadcrumbs ({ items = [] }) {
  if (items.length === 0) return null

  return (
    <nav className={styles.breadcrumb} aria-label="Breadcrumb">
      {items.map((item, index) => {
        const isLast = index === items.length - 1
        return (
          <React.Fragment key={`${item.label}-${index}`}>
            {item.to && !isLast ? (
              <NavLink to={item.to} className={styles.breadcrumbLink}>
                {item.label}
              </NavLink>
            ) : (
              <span className={isLast ? styles.breadcrumbCurrent : styles.breadcrumbLink}>
                {item.label}
              </span>
            )}
            {!isLast && <span className={styles.breadcrumbSeparator}>{'>'}</span>}
          </React.Fragment>
        )
      })}
    </nav>
  )
}
