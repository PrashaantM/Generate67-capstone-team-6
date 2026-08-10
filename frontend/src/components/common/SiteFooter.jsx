import React from 'react'
import { Link } from 'react-router-dom'
import styles from './SiteFooter.module.css'

const REPO_URL = 'https://github.com/UBCO-COSC499-S2026/capstone-team-6'
// Repo default branch is `dev`; `main/LICENSE` is still an empty placeholder.
const LICENSE_URL = `${REPO_URL}/blob/dev/LICENSE`

// Display order was agreed on by the team; it is deliberately not alphabetical.
// Rendered as two rows of three under the "Developed by" label, so the split
// below is the layout, not just data grouping.
const TEAM_ROWS = [
  [
    {
      name: 'Prashaant Mudgala',
      linkedin: 'https://www.linkedin.com/in/prashaantmudgala/',
    },
    {
      name: 'Gabriel Sofekun',
      linkedin: 'https://www.linkedin.com/in/gabrielsofekun/',
    },
    {
      name: 'Kohei Sawabe',
      linkedin: 'https://www.linkedin.com/in/koheisawabe/',
    },
  ],
  [
    {
      name: 'Khushi Lakshmi Kishan',
      linkedin: 'https://www.linkedin.com/in/khushilakshmikishan/',
    },
    {
      name: 'Thanmay Gopal',
      linkedin: 'https://www.linkedin.com/in/thanmaygopal30/',
    },
    {
      name: 'Ishaan Singh Yadav',
      linkedin: 'https://www.linkedin.com/in/ishaan-singh-yadav-6b3009176/',
    },
  ],
]

/**
 * Tiny credit/licence strip.
 *
 * This module owns the look of the strip itself (type, spacing, links) and
 * nothing about where it sits. Each host passes a `className` from its own CSS
 * module for placement, so changing how one screen positions the footer cannot
 * move it on another.
 */
export default function SiteFooter({ className = '' }) {
  return (
    <footer className={`${styles.footer}${className ? ` ${className}` : ''}`}>
      <div className={styles.group}>
        <span>© 2026 Capstone Team 6</span>
        <a
          className={styles.link}
          href={LICENSE_URL}
          target="_blank"
          rel="noreferrer"
        >
          MIT License
        </a>
        {/* In-app route, so <Link> -- an <a href> would full-page reload the SPA. */}
        <Link className={styles.link} to="/legal">
          Legal notice
        </Link>
        <a className={styles.link} href={REPO_URL} target="_blank" rel="noreferrer">
          Source
        </a>
      </div>

      <div className={styles.team}>
        <span className={styles.teamLabel}>Developed by</span>
        {TEAM_ROWS.map((row, rowIndex) => (
          <div className={styles.teamRow} key={rowIndex}>
            {row.map(({ name, linkedin }, i) => (
              <React.Fragment key={linkedin}>
                {i > 0 && <span className={styles.sep} aria-hidden="true">·</span>}
                <a
                  className={styles.link}
                  href={linkedin}
                  target="_blank"
                  rel="noreferrer"
                  title={`${name} on LinkedIn`}
                >
                  {name}
                </a>
              </React.Fragment>
            ))}
          </div>
        ))}
      </div>
    </footer>
  )
}
